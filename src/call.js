import {supabase} from './config'

async function relay(match_id){
 const {data:{session}}=await supabase.auth.getSession()
 const r=await fetch('/api/turn',{method:'POST',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:JSON.stringify({match_id})})
 if(!r.ok)throw Error('Video relay unavailable. Please try again later.')
 return {iceServers:(await r.json()).iceServers,iceTransportPolicy:'relay'}
}

// Exchange one complete description per side, including gathered ICE candidates.
export async function connect(s,stream,initiator,send,onTrack,fail){
 const config=await relay(s.id)
 if(s.closed)return
 const pc=s.pc=new RTCPeerConnection(config)
 for(const track of stream.getTracks())pc.addTrack(track,stream)
 pc.ontrack=e=>{if(!s.closed)onTrack(e.streams[0])}
 const timeout=setTimeout(()=>fail('Connection timed out. Try again.'),32000)
 s.cancel=()=>{clearTimeout(timeout);pc.close()}
 pc.onconnectionstatechange=()=>{
  if(pc.connectionState==='connected')clearTimeout(timeout)
  if(pc.connectionState==='failed')fail('Connection lost. Try again.')
 }
 async function publish(){
  await pc.setLocalDescription()
  if(pc.iceGatheringState!=='complete')await new Promise(resolve=>{
   const timer=setTimeout(resolve,5500)
   pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==='complete'){clearTimeout(timer);resolve()}}
  })
  if(!s.closed)await send(pc.localDescription.toJSON())
 }
 if(initiator)await publish()
 return async description=>{
  if(s.closed||pc.remoteDescription)return
  await pc.setRemoteDescription(description)
  if(!initiator)await publish()
 }
}
