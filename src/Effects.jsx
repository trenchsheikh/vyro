import {useRef,useState} from 'react'
import {WandSparkles,SwitchCamera,X,RotateCw} from 'lucide-react'
import './effects.css'

const tones={Natural:null,Sunset:'#fc914d55',Ice:'#5793fe66',Rose:'#ea699877',Mono:'gray'}
const scenes=['Original','Violet','Sky','Midnight']
const defaults={tone:'Natural',scene:'Original',turn:0}

// Render locally. Only the composite goes to the peer, via the existing sender.
async function render(track,settings,fail){
 const video=document.createElement('video'),canvas=document.createElement('canvas')
 video.muted=video.playsInline=true
 video.srcObject=new MediaStream([track])
 const ctx=canvas.getContext('2d')
 let matte,frame,out,last=-100
 function stop(){
  cancelAnimationFrame(frame)
  video.pause()
  video.srcObject=null
  out?.stop()
  matte?.close()
 }
 function paint(now){
  const {tone,scene,turn}=settings
  const w=video.videoWidth,h=video.videoHeight
  if(!w||!h||video.readyState<2)return
  const scale=Math.min(1,960/Math.max(w,h))
  const width=Math.round((turn%2?h:w)*scale/2)*2,height=Math.round((turn%2?w:h)*scale/2)*2
  if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
  const mask=matte?.paint(video,now)
  ctx.save()
  ctx.translate(width/2,height/2)
  ctx.rotate(turn*Math.PI/2)
  const rect=[-w*scale/2,-h*scale/2,w*scale,h*scale]
  ctx.drawImage(video,...rect)
  if(tones[tone]){
   ctx.globalCompositeOperation=tone==='Mono'?'saturation':'soft-light'
   ctx.fillStyle=tones[tone]
   ctx.fillRect(...rect)
  }
  if(mask){
   ctx.globalCompositeOperation='destination-in'
   ctx.drawImage(mask,...rect)
  }
  ctx.restore()
  if(mask){
   ctx.save()
   ctx.globalCompositeOperation='destination-over'
   const gradient=ctx.createRadialGradient(width*.2,0,0,width*.2,0,Math.max(width,height))
   const colors=scene==='Violet'?['#bd89ff','#371675']:scene==='Sky'?['#aceaff','#3066a9']:['#334358','#060815']
   gradient.addColorStop(0,colors[0]);gradient.addColorStop(1,colors[1])
   ctx.fillStyle=gradient;ctx.fillRect(0,0,width,height)
   ctx.restore()
  }
 }
 function loop(now){
  try{
   if(now-last>=40&&track.enabled){last=now;paint(now)}
   frame=requestAnimationFrame(loop)
  }catch{stop();fail()}
 }
 try{
  if(settings.scene!=='Original')matte=await (await import('./segment')).createMatte()
  if(track.readyState!=='live')throw Error()
  await video.play()
  const now=performance.now()
  paint(now);last=now
  out=canvas.captureStream(24).getVideoTracks()[0]
  frame=requestAnimationFrame(loop)
  return {out,stop}
 }catch(e){stop();throw e}
}

export function useEffects({media,self,session,off,ready,finish}){
 const current=useRef(null),box=useRef(null),preview=useRef(null)
 const [options,setOptions]=useState(defaults),[busy,setBusy]=useState(false),[error,warn]=useState('')
 function reset(){
  const c=current.current
  current.current=null
  c?.pipeline?.stop();c?.raw.stop()
  c?.pendingSource?.stop();c?.pendingTrack?.stop()
  if(self.current)self.current.style.transform=''
  if(preview.current)preview.current.srcObject=null
  if(box.current?.open)box.current.close()
  setOptions(defaults);setBusy(false);warn('')
 }
 function enabled(value){
  const c=current.current
  if(c)for(const t of [c.raw,c.pendingSource,c.pendingTrack])if(t)t.enabled=value
 }
 async function apply(next,flip=false){
  const stream=media.current
  if(!stream||busy||off)return
  const previous=stream.getVideoTracks()[0]
  const c=current.current??={raw:previous}
  let source=c.raw,pipeline
  const valid=()=>c===current.current&&media.current===stream
  const failed=()=>{if(valid())finish('Camera effect interrupted. Please restart the camera.')}
  setBusy(true);warn('')
  try{
   if(flip){
    const {deviceId,facingMode}=source.getSettings()
    const cameras=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput')
    if(!valid())return
    const other=cameras[(cameras.findIndex(d=>d.deviceId===deviceId)+1)%cameras.length]
    const constraint=facingMode?{facingMode:{exact:facingMode==='environment'?'user':'environment'}}:{deviceId:{exact:other?.deviceId}}
    if(!facingMode&&(!other||other.deviceId===deviceId))throw Error()
    source=(await navigator.mediaDevices.getUserMedia({video:constraint})).getVideoTracks()[0]
    source.onended=failed
    if(!valid()){source.stop();return}
    c.pendingSource=source
    source.enabled=previous.enabled
   }
   if(next.scene!=='Original'||next.tone!=='Natural'||next.turn)pipeline=await render(source,next,failed)
   const track=pipeline?.out||source
   if(!valid())throw Error()
   c.pendingTrack=track
   track.enabled=source.enabled=previous.enabled
   const sender=session.current?.pc?.getSenders().find(s=>s.track===previous)
   if(sender)await sender.replaceTrack(track)
   if(!valid())throw Error()
   if(track!==previous){
    stream.removeTrack(previous)
    stream.addTrack(track)
   }
   c.pipeline?.stop()
   if(flip)c.raw.stop()
   c.pipeline=pipeline;c.raw=source
   self.current.style.transform=source.getSettings().facingMode==='environment'?'none':''
   self.current.srcObject=stream
   preview.current.srcObject=stream
   setOptions(next)
  }catch{
   pipeline?.stop()
   if(flip)source!==c.raw&&source.stop()
   if(valid())warn(flip?'No other camera available. Try rotating the picture.':'This effect is unavailable on your device. Try a different filter.')
  }finally{
   c.pendingSource=c.pendingTrack=null
   if(valid())setBusy(false)
  }
 }
 function open(){
  warn('')
  box.current.showModal()
  preview.current.srcObject=media.current
 }
 return {reset,enabled,
  button:<button disabled={off||busy} aria-label="Camera effects" title="Camera effects" onClick={open}><WandSparkles size={19}/></button>,
  dialog:ready&&<dialog className="effects" ref={box} aria-labelledby="fx-title" onClose={()=>{if(preview.current)preview.current.srcObject=null}}>
   <div className="fx-title"><h2 id="fx-title">Camera effects</h2><button aria-label="Close effects" onClick={()=>box.current.close()}><X size={20}/></button></div>
   <video muted autoPlay playsInline ref={preview}/>
   <fieldset disabled={busy||off}>
    <div className="fx-tools"><button onClick={()=>apply(options,true)}><SwitchCamera size={18}/> Flip camera</button><button onClick={()=>apply({...options,turn:(options.turn+1)%4})}><RotateCw size={17}/> Rotate</button></div>
    <h3>Filters</h3>
    <div className="fx-options">{Object.keys(tones).map(tone=><button key={tone} aria-pressed={options.tone===tone} onClick={()=>apply({...options,tone})}><i style={{backgroundColor:tones[tone],filter:tone==='Mono'?'grayscale(1)':''}}/>{tone}</button>)}</div>
    <h3>Background</h3>
    <div className="fx-options scenes">{scenes.map(scene=><button key={scene} aria-pressed={options.scene===scene} onClick={()=>apply({...options,scene})}><i/>{scene}</button>)}</div>
    <button className="fx-clear" onClick={()=>apply(defaults)}>Remove effects</button>
   </fieldset>
   <small role="status">{busy?'Preparing camera…':error||'Effects are visible to your match. Backgrounds may miss details.'}</small>
  </dialog>
 }
}
