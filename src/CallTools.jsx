import {track} from './usage'
import {useState,useEffect,useRef} from 'react'
import {Smile,X} from 'lucide-react'
const reactions=['❤️','😂','🔥','👏','😍','👍','😮','👋']

export function Reactions({send,busy}){
 const [open,set]=useState(false)
 const ref=useRef(null)
 useEffect(()=>{
  if(!open)return
  const outside=e=>{if(!ref.current?.contains(e.target))set(false)}
  const key=e=>{if(e.key==='Escape'){e.preventDefault();set(false)}}
  document.addEventListener('pointerdown',outside)
  document.addEventListener('keydown',key)
  return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',key)}
 },[open])
 return <div className="react-box" ref={ref}>
 <button type="button" aria-label="Reactions" aria-expanded={open} onClick={()=>set(!open)}>{open?<X/>:<Smile/>}</button>
 {open&&<div className="reaction-menu">{reactions.map(r=><button type="button" key={r} disabled={busy} aria-label={'React '+r} onClick={()=>{track('reaction');send(null,r);set(false)}}>{r}</button>)}</div>}
 </div>
}

export function Overlays({messages,name,compact}){
 const [now,tick]=useState(Date.now)
 const recent=messages.slice(-12).filter(m=>m.until>now)
 useEffect(()=>{
  const next=messages.slice(-12).find(m=>m.until>now)
  if(!next)return
  const timer=setTimeout(()=>tick(Date.now()),Math.max(1,next.until-Date.now()))
  return ()=>clearTimeout(timer)
 },[messages,now])
 const emoji=m=>reactions.includes(m.body)
 return <>
 <div className="bursts" aria-hidden="true">{recent.filter(emoji).slice(-4).map(m=><span key={m.key}>{m.body}</span>)}</div>
 {compact&&<div className="call-notes" aria-live="polite">{recent.filter(m=>!emoji(m)).slice(-3).map(m=><div key={m.key} dir="auto"><b>{m.mine?'You':name}</b> {m.body}</div>)}</div>}
 </>
}

export function useCallLayout(stage){
 const root=useRef(null),pip=useRef(null),drag=useRef(null)
 const [expanded,expand]=useState(false),[panel,panelTo]=useState('')
 const [phone,mobile]=useState(()=>matchMedia('(max-width:760px), (max-height:500px) and (pointer:coarse)').matches)
 const compact=stage==='talk'&&phone&&!expanded
 function place(x,y){
  const el=pip.current
  if(!el)return
  const parent=el.parentElement
  const left=Math.min(Math.max(10,x),parent.clientWidth-el.offsetWidth-10)
  const top=Math.min(Math.max(10,y),parent.clientHeight-el.offsetHeight-10)
  el.style.left=left+'px';el.style.top=top+'px'
 }
 useEffect(()=>{
  const mq=matchMedia('(max-width:760px), (max-height:500px) and (pointer:coarse)')
  const resize=()=>mobile(mq.matches)
  const full=()=>expand(document.fullscreenElement===root.current)
  mq.addEventListener('change',resize)
  document.addEventListener('fullscreenchange',full)
  return ()=>{mq.removeEventListener('change',resize);document.removeEventListener('fullscreenchange',full)}
 },[])
 useEffect(()=>{
  if(!compact){pip.current?.removeAttribute('style');panelTo('');return}
  const el=pip.current
  const obs=new ResizeObserver(()=>{if(el.style.left)place(el.offsetLeft,el.offsetTop)})
  obs.observe(el.parentElement)
  return ()=>obs.disconnect()
 },[compact])
 function shrink(){
  expand(false)
  if(document.fullscreenElement===root.current)document.exitFullscreen().catch(()=>{})
 }
 useEffect(()=>{if(stage!=='talk'){shrink();panelTo('')}},[stage])
 useEffect(()=>{
  const key=e=>{
   if(e.key!=='Escape'||e.defaultPrevented)return
   if(panel){panelTo('');e.preventDefault()}
   else if(expanded){shrink();e.preventDefault()}
  }
  document.addEventListener('keydown',key)
  return ()=>document.removeEventListener('keydown',key)
 },[panel,expanded])
 function toggle(){
  if(expanded)return shrink()
  expand(true)
  root.current.requestFullscreen?.().catch(()=>{})
 }
 const move=compact?{
  tabIndex:0,role:'group','aria-label':'Move self view',
  onPointerDown:e=>{
   if(!e.isPrimary||e.button!==0)return
   const el=pip.current
   el.setPointerCapture(e.pointerId)
   drag.current=[e.clientX-el.offsetLeft,e.clientY-el.offsetTop]
  },
  onPointerMove:e=>{
   if(drag.current&&pip.current.hasPointerCapture(e.pointerId))place(e.clientX-drag.current[0],e.clientY-drag.current[1])
  },
  onLostPointerCapture:()=>{drag.current=null},
  onKeyDown:e=>{
   const vector={ArrowLeft:[-20,0],ArrowRight:[20,0],ArrowUp:[0,-20],ArrowDown:[0,20]}[e.key]
   if(vector){e.preventDefault();place(pip.current.offsetLeft+vector[0],pip.current.offsetTop+vector[1])}
  }
 }:{}
 return {root,pip,move,phone,compact,expanded,toggle,panel,panelTo}
}
