// Only a participant in an active verified match can request a temporary relay.
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store')
 if(req.method!=='POST') return res.status(405).end()
 const {TURN_KEY_ID,TURN_KEY_API_TOKEN,VITE_SUPABASE_URL,VITE_SUPABASE_PUBLISHABLE_KEY}=process.env
 if(!TURN_KEY_ID||!TURN_KEY_API_TOKEN||!VITE_SUPABASE_URL||!VITE_SUPABASE_PUBLISHABLE_KEY)return res.status(503).end()
 const authorization=req.headers.authorization
 if(!authorization?.startsWith('Bearer '))return res.status(401).end()
 const auth=await fetch(VITE_SUPABASE_URL+'/rest/v1/rpc/vyro',{
  method:'POST',headers:{authorization,apikey:VITE_SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json'},
  body:JSON.stringify({action:'relay',payload:{match_id:req.body?.match_id}})
 })
 if(!auth.ok||!(await auth.json()).ok)return res.status(403).end()
 const result=await fetch('https://rtc.live.cloudflare.com/v1/turn/keys/'+encodeURIComponent(TURN_KEY_ID)+'/credentials/generate-ice-servers',{
  method:'POST',headers:{Authorization:'Bearer '+TURN_KEY_API_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({ttl:7200})
 })
 if(!result.ok)return res.status(502).end()
 const {iceServers}=await result.json()
 return res.json({iceServers})
}
