export async function openDevices(devices,active){
 if(!devices?.getUserMedia)throw Error('Open Veyro in a browser with camera and microphone support.')
 try{
  return await devices.getUserMedia({video:{facingMode:'user',width:{ideal:1280}},audio:{echoCancellation:true}})
 }catch(error){
  if(!active())throw error
  if(['NotReadableError','AbortError','OverconstrainedError','NotFoundError'].includes(error.name)){
   try{return await devices.getUserMedia({video:true,audio:true})}
   catch(retry){error=retry}
  }
  if(['NotAllowedError','SecurityError'].includes(error.name))
   throw Error('Allow camera and microphone in site settings, then retry.')
  if(error.name==='NotFoundError'){
   const inputs=await devices.enumerateDevices?.().catch(()=>[])||[]
   const missing=['videoinput','audioinput'].filter(kind=>!inputs.some(d=>d.kind===kind))
   if(missing.length===1)throw Error(missing[0]==='videoinput'?'No camera detected. Connect one and retry.':'No microphone detected. Connect one and retry.')
   throw Error('Check that a camera and microphone are connected and enabled.')
  }
  throw Error('Couldn’t start camera or mic. Close other calls or recording apps and retry.')
 }
}
