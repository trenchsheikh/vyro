import {apply,replay} from '../../../src/rules.js'
const url=Deno.env.get('SUPABASE_URL')!
const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Cache-Control':'no-store'}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{headers})
 const reply=(status:number)=>Response.json({ok:status===200},{status,headers})
 const token=req.headers.get('authorization')
 if(req.method!=='POST'||!token?.startsWith('Bearer '))return reply(401)
 try{
   const user=await fetch(url+'/auth/v1/user',{headers:{apikey:key,Authorization:token}})
   if(!user.ok)return reply(401)
   const {id:actor}=await user.json()
   const {bid,revision,move}=await req.json()
   if(!actor||typeof bid!=='string'||bid.length!==36||!Number.isInteger(revision))return reply(400)
   async function rpc(patch:unknown){
     const res=await fetch(url+'/rest/v1/rpc/cup_move',{method:'POST',
       headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},
       body:JSON.stringify({actor,bid,revision,patch})})
     if(!res.ok)throw Error('Stale move')
     return res.json()
   }
   const {kind,seed,moves}=await rpc(null)
   const game=replay(kind,seed,moves,null)
   const next=apply(game,move)
   if(!next)return reply(422)
   await rpc({move,result:next.result,turn:next.turn,visible:next.cards?{[move]:next.cards[move]}:{}})
   return reply(200)
 }catch{return reply(409)}
})
