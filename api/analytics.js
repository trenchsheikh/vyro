import {createHmac,timingSafeEqual,scrypt,randomUUID} from 'node:crypto'
import {promisify} from 'node:util'

const cookie='__Host-veyro-insights'
const same=(a,b)=>a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b))
export default async function analytics(req,res){
 res.setHeader('Cache-Control','private,no-store')
 res.setHeader('X-Robots-Tag','noindex')
 if(req.method!=='POST'||req.headers.origin!=='https://veyrochat.com'||!/^application\/json\b/i.test(req.headers['content-type']||''))return res.status(403).end()
 const [proof,hash]=(process.env.METRICS_SERVER||'').split('.')
 if(!proof||!hash)return res.status(503).end()
 const mac=s=>createHmac('sha256',proof).update(s).digest('hex')
 const ip=(req.headers['x-vercel-forwarded-for']||req.headers['x-forwarded-for']||'unknown').split(',')[0].trim()
 const input=req.body||{}
 if(JSON.stringify(input).length>1024)return res.status(413).end()
 async function rpc(op,args){
   const headers={'Content-Type':'application/json',apikey:process.env.VITE_SUPABASE_PUBLISHABLE_KEY}
   if(op==='event'&&/^Bearer [\w.-]+$/.test(req.headers.authorization||''))headers.authorization=req.headers.authorization
   const r=await fetch(process.env.VITE_SUPABASE_URL+'/rest/v1/rpc/veyro_metrics',{method:'POST',headers,body:JSON.stringify({proof,op,args}),signal:AbortSignal.timeout(6000),redirect:'error'})
   if(!r.ok)throw Error('Reporting unavailable')
   return r.json()
 }
 const set=(v,ttl)=>res.setHeader('Set-Cookie',cookie+'='+v+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+ttl)
 try{
   if(input.op==='event'){
     const {tab,page,event,device}=input
     if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(tab)||![page,event,device].every(v=>typeof v==='string'&&v.length<25))return res.status(400).end()
     const ok=await rpc('event',{tab,page,event,device,key:mac('events'+ip)})
     return res.status(ok?204:429).end()
   }
   if(input.op==='logout'){set('',0);return res.status(204).end()}
   if(input.op==='login'){
     if(!await rpc('login',{key:mac('login'+ip)}))return res.status(429).end()
     if(!/^[a-zA-Z0-9_-]{1,80}$/.test(input.name)||typeof input.password!=='string')return res.status(401).end()
     const attempt=(await promisify(scrypt)(input.name+':'+input.password,proof,32)).toString('hex')
     if(!same(attempt,hash))return res.status(401).end()
     const id=(Date.now()+3600000)+'.'+randomUUID()
     set(id+'.'+mac('session'+id),3600)
     return res.status(204).end()
   }
   const token=(req.headers.cookie||'').split(/;\s*/).find(x=>x.startsWith(cookie+'='))?.slice(cookie.length+1)||''
   const [expiry,nonce,signature]=token.split('.')
   if(!/^\d{13}\.[a-f0-9-]{36}\.[a-f0-9]{64}$/.test(token)||Number(expiry)<=Date.now()||!same(signature,mac('session'+expiry+'.'+nonce)))return res.status(401).end()
   return res.json(await rpc('report',{range:String(input.range)}))
 }catch{return res.status(503).end()}
}