import {createClient} from 'npm:@supabase/supabase-js@2.120.1'
import {PublicKey} from 'npm:@solana/web3.js@1.98.4'
import {network,quote,submit,runJob} from './chain.mjs'
const env=k=>Deno.env.get(k)||''
const headers={'Access-Control-Allow-Origin':'https://veyrochat.com','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store'}
const reply=(data,status=200)=>Response.json(data,{headers,status})
const net=env('CUP_CLUSTER')||'devnet'
const url=env('CUP_RPC_URL')||(net==='devnet'?'https://api.devnet.solana.com':'')
const esc=env('CUP_ESCROW_PUBLIC'),treasury=env('CUP_TREASURY')
const configured=!!(url&&esc&&treasury&&env('CUP_SIGNER')&&esc!==treasury)
const db=createClient(env('SUPABASE_URL'),env('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false,autoRefreshToken:false}})
async function call(op,actor,arg={}){
 const {data,error}=await db.rpc('cup_cash',{op,actor,net,esc,arg})
 if(error)throw Error('database')
 return data
}
async function context(){
 const ctx=await network(net,url,env('CUP_SIGNER'))
 if(ctx.signer.publicKey.toBase58()!==esc||!PublicKey.isOnCurve(new PublicKey(treasury).toBytes()))throw Error('configuration')
 return ctx
}
async function work(ctx){
 await call('tick',null)
 const tasks=await call('work',null)
 const results=await Promise.allSettled(tasks.map(job=>runJob(ctx,job,call)))
 if(results.some(r=>r.status==='rejected'))console.warn('Settlement tasks deferred',results.filter(r=>r.status==='rejected').length)
}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{headers})
 if(req.method!=='POST')return reply({error:'POST required'},405)
 try{
  if(Number(req.headers.get('content-length'))>5000)return reply({error:'size'},413)
  const body=await req.json()
  const {op,id}=body
  if(!configured)return reply({enabled:false,available:false,items:[],net})
  if(op==='worker'){
   if(!await call('ticket',null,{id}))return reply({error:'ticket'},403)
   await work(await context());return reply({ok:true})
  }
  const token=req.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1]
  if(!token)return reply({error:'login'},401)
  const {data:{user},error}=await db.auth.getUser(token)
  if(error||!user||user.is_anonymous)return reply({error:'login'},401)
  const actor=user.id
  const mine=(task,arg)=>call(task,actor,arg)
  const enabled=async()=>env('CUP_ACCEPT_ENTRIES')==='yes'&&
   (net==='devnet'||(net==='mainnet-beta'&&env('CUP_RELEASE_REVIEWED')==='yes'))&&await mine('access')
  if(op==='status')return reply({available:true,enabled:await enabled(),net,items:await mine('status')})
  if(op==='discard')return reply({ok:await mine('discard',{id})})
  if(op==='cancel'){
    const result=await mine('cancel',{id})
    if(result==='locked')return reply({locked:true})
    EdgeRuntime.waitUntil(context().then(work).catch(()=>console.warn('Refund queued')))
    return reply({queued:true})
  }
  if(op==='approve'||op==='review'){
    const {data:claims,error:authError}=await db.auth.getClaims(token)
    if(authError||claims?.claims?.aal!=='aal2')return reply({error:'MFA'},403)
    if(op==='review')return reply({net,...await mine('review')})
    if(body.confirm!==true)return reply({error:'approval'},400)
    const ctx=await context()
    await mine('approve',{id,treasury})
    EdgeRuntime.waitUntil(work(ctx))
    return reply({queued:true})
  }
  if(!['quote','submit'].includes(op)||!await enabled())return reply({error:'unavailable'},403)
  const ctx=await context()
  if(op==='quote')return reply(await quote(ctx,actor,body,call))
  const receipt=await submit(ctx,actor,body,call)
  EdgeRuntime.waitUntil(work(ctx))
  return reply(receipt)
 }catch(e){return reply({error:e.message==='insufficient'?'insufficient':'unavailable'})}
})