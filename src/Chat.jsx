import {openDevices} from './media'
import {rpc as safetyRpc} from './config.js'
import {track} from './usage'
import {readIntroAge,saveIntroAge} from './introAge'
import {arcade} from './games'
import {Games,GameButton} from './Games.jsx'
import {PeerProfile} from './Social'
import {useEffects} from './Effects'
import MatchGlobe from './MatchGlobe'
import {search,watchRoom} from './roomSession'
import './room.css'
import './mobile-call.css'
import Location from './Location'
import {Reactions,Overlays,useCallLayout} from './CallTools'
import {Maximize2,Minimize2,History,MessageCircle,PhoneOff,SkipForward} from 'lucide-react'
import {connect} from './call'
import {useState,useRef,useEffect} from 'react';
import {Mic,MicOff,Video,VideoOff,ArrowRight,SendHorizontal,Earth,Flag,Ban,Mars,Venus,UserRound,ChevronDown,MessagesSquare,Shuffle,X} from 'lucide-react';
import {api} from './api';
import {countryName,supabase,regions} from './config';
import {matchingPreference} from './matching';
const flags=import.meta.glob('../node_modules/flag-icons/flags/4x3/*.svg',{query:'?url',import:'default',eager:true});
function Badge({code}){
 const url=flags['../node_modules/flag-icons/flags/4x3/'+code?.toLowerCase()+'.svg'];
 return url?<img className="nation" src={url} alt=""/>:<Earth size={20}/>;
}
function Nameplate({info,self=false}){
 return <span className="nameplate">
  <span className="country-orb"><Badge code={info.country}/></span>
  <span className="plate-copy"><strong><bdi>{self?'You':info.display_name}</bdi>{info.introAge&&<span className="plate-age" title="Self-reported age">, {info.introAge}</span>}</strong>
   <small>{countryName(info.country)}</small>
  </span>
 </span>
}
function Introduction({peer,matchId,playing}){
 return <div className={'call-intro'+(playing?' revealing':'')}>
  <div className="join-halo" aria-hidden="true"/>
  <div className="join-caption"><i/>Joining with</div>
  <PeerProfile matchId={matchId} peer={peer}><Nameplate info={peer}/></PeerProfile>
 </div>
}
export function SkipButton({compact,session,locked,onFailure}){
 const skipAt=session.skipAt
 const waiting=!Number.isFinite(skipAt)
 const [remaining,setRemaining]=useState(3)
 const [pending,setPending]=useState(false)
 useEffect(()=>{
  if(waiting)return
  let timer
  function tick(){
   const ms=skipAt-performance.now()
   const n=Math.max(0,Math.ceil(ms/1000))
   setRemaining(n)
   if(n>0)timer=setTimeout(tick,ms-(n-1)*1000+1)
  }
  tick()
  return ()=>clearTimeout(timer)
 },[session,skipAt,waiting])
 async function skip(){
  if(waiting||session.closed||locked||pending||session.skipping||performance.now()<session.skipAt)return
  setPending(true)
  try{await session.requestSkip();if(session.skipped)track('skip')}
  catch{if(!session.closed){session.wake?.();onFailure?.("Couldn’t skip. Please try again.")}}
  finally{setPending(false)}
 }
 return <button className={compact?'skip skip-match':'skip-match'} disabled={waiting||!!remaining||pending||locked}
   aria-label={waiting?'Waiting for video':remaining?'Skip in '+remaining+' seconds':'Skip'} onClick={skip}>
   {waiting?'Skip …':remaining?'Skip '+remaining:pending?'…':'Skip'}{!remaining&&!pending&&<SkipForward size={16}/>}
 </button>
}

export default function Chat({profile,user,guest,openAuth,refresh,country,setCountry,pref,setPref,cup}){
 const p=profile?.profile
 const previewGuest=guest&&!user
 const eligible=profile?.live_eligible===true&&!p?.suspended
 const paused=import.meta.env.RELAY_UNAVAILABLE || profile?.matching_enabled===false
 const [gender,setGender]=useState('Other')
 const [introAge,setIntroAge]=useState(()=>readIntroAge(user?.id))
 function changeIntroAge(value){
  saveIntroAge(user?.id,value)
  setIntroAge(value)
 }
 const bandKey='veyro:band:'+user?.id
 const [band,changeBand]=useState(()=>{
  try{return sessionStorage.getItem(bandKey)||''}catch{return ''}
 })
 function setBand(next){
  changeBand(next)
  if(user)try{sessionStorage.setItem(bandKey,next)}catch{}
 }
 useEffect(()=>{
  function sync(){try{changeBand(sessionStorage.getItem(bandKey)||'')}catch{}}
  window.addEventListener('veyro:band',sync)
  return ()=>window.removeEventListener('veyro:band',sync)
 },[bandKey])
 const [age,setAge]=useState('')
 useEffect(()=>{if(!profile?.premium){setPref('');setAge('')}},[profile?.premium,setPref])
 const [stage,setStage]=useState('setup'),[peer,setPeer]=useState(null),[draft,write]=useState(''),[messages,setMessages]=useState([]),[error,warn]=useState(''),[busy,setBusy]=useState(false),[report,setReport]=useState(false);
 const {root,pip,move,compact,expanded,toggle:expand,panel,panelTo}=useCallLayout(stage)
 const previouslyEnabled=useRef(false),input=useRef(null),sequence=useRef(0)
 function append(items){
  const batch=items.map(m=>({...m,key:++sequence.current,until:Date.now()+10000}))
  setMessages(old=>old.concat(batch))
 }
 const session=useRef(null),feed=useRef(null);
 const local=!supabase
 const token=local?new URLSearchParams(location.hash.split('?')[1]).get('preview'):null
 const invite=/^[0-9a-f-]{36}$/.test(token)?token:null
 const online=useRef(false), dialog=useRef(null), saving=useRef(false)
 const [last,setLast]=useState(null),[savingReport,setSavingReport]=useState(false)
 const [reportError,setReportError]=useState('')
 const rememberKey=user?.id?'veyro:last:'+user.id:null
 function remember(match){
  setLast(match)
  try{
   if(match)sessionStorage.setItem(rememberKey,JSON.stringify(match))
   else sessionStorage.removeItem(rememberKey)
  }catch{}
 }
 useEffect(()=>{
  if(!rememberKey)return
  try{
   const saved=JSON.parse(sessionStorage.getItem(rememberKey))
   if(saved?.id && saved.time>Date.now()-86400000)setLast(saved)
  }catch{}
 },[rememberKey])
 const media=useRef(null),self=useRef(null),remote=useRef(null),generation=useRef(0)
 const [ready,setReady]=useState(false),[muted,mute]=useState(false),[off,pause]=useState(false),[seen,show]=useState(false),[blocked,unlock]=useState(false)
 const fx=useEffects({media,self,session,off,ready,finish})
 function release(){
  fx.reset()
  generation.current++
  media.current?.getTracks().forEach(t=>t.stop())
  media.current=null
  if(self.current)self.current.srcObject=null
  setReady(false);mute(false);pause(false)
 }
 async function enable(){
  const id=++generation.current
  setBusy(true);warn('')
  try{
   if(invite){
    if(!window.opener?.['veyroPreview_'+invite]?.active)return warn('This preview expired. Start again in the first tab.')
    // Clone only when the preview actually joins. No capture survives a
    // cancellation in the other window while this tab is still in setup.
    setReady(true)
    return
   }
   const stream=await openDevices(navigator.mediaDevices,()=>id===generation.current)
   if(id!==generation.current){stream.getTracks().forEach(t=>t.stop());return}
   self.current.srcObject=media.current=stream
   stream.getTracks().forEach(t=>t.onended=()=>{if(media.current===stream)finish('Device disconnected. Reconnect to try again.')})
   previouslyEnabled.current=true
   setReady(true)
   return true
  }catch(e){
   if(id!==generation.current)return
   track('media_error')
   warn(e.message)
  }
  finally{if(id===generation.current)setBusy(false)}
 }
 function toggle(kind){track(kind==='audio'?'mic_toggle':'camera_toggle')
  const t=media.current?.getTracks().find(t=>t.kind===kind)
  if(!t)return
  t.enabled=!t.enabled
  if(kind==='video')fx.enabled(t.enabled)
  if(kind==='audio')mute(!t.enabled);else pause(!t.enabled)
 }
 function play(s,stream){
  const el=remote.current
  if(!s||s.closed||session.current!==s||!el||!stream)return
  if(el.srcObject!==stream){
   s.cancelFrame?.()
   el.srcObject=stream
   // WebRTC can deliver audio well before the first visible video frame.
   if(!s.videoShown){
    let active=true,frame
    const events=['playing','loadeddata','resize','timeupdate']
    s.cancelFrame=()=>{
     active=false
     if(frame!=null)el.cancelVideoFrameCallback?.(frame)
     for(const event of events)el.removeEventListener(event,present)
     s.cancelFrame=null
    }
    function present(){
     if(!active||s.closed||session.current!==s||el.srcObject!==stream)return
     if(el.paused||el.readyState<2||!el.videoWidth||!el.videoHeight){
      if(el.requestVideoFrameCallback)frame=el.requestVideoFrameCallback(present)
      return
     }
     s.cancelFrame()
     s.videoShown=true
     s.skipAt=performance.now()+3000
     show(true)
    }
    if(el.requestVideoFrameCallback)frame=el.requestVideoFrameCallback(present)
    else for(const event of events)el.addEventListener(event,present)
   }
  }
  el.play().then(()=>{if(!s.closed)unlock(false)}).catch(()=>{if(!s.closed)unlock(true)})
 }
 function matched(s,data){
  if(s.closed)return
  const fail=message=>{if(!s.closed){if(s.connectionFailed)return s.connectionFailed(message);track('network_error');finish(message)}}
  if(!s.id){
   s.id=data.match_id
   s.skipAt=Infinity
   s.games=cup?.hub||arcade(data.initiator)
   s.introAge=introAge
   s.onAge=value=>{if(!s.closed&&session.current===s)setPeer(prev=>prev?{...prev,introAge:value}:prev)}
   setPeer(data.peer)
   setStage('talk')
   s.receive=connect(s,media.current,data.initiator,
    description=>api('signal',{match_id:s.id,description}),
    stream=>play(s,stream),fail,{supabase,onConnected:()=>{if(data.initiator&&!s.connected)track('video');s.connected=true;cup?.connected()}}
   ).catch(()=>fail('Video connection failed. Check your network and retry.'))
  }
  // Keep heartbeats and disconnect notifications flowing while ICE gathers.
  if(data.signal&&!s.received){
   s.received=true
   s.receive.then(apply=>{if(apply&&!s.closed)return apply(data.signal)})
    .catch(()=>fail('Could not connect video. Please retry.'))
  }
  if(data.messages?.length){
   s.after=data.messages.at(-1).id
   append(data.messages)
  }
 }
 const me={display_name:p?.display_name||'Guest',country:(cup?p?.country:country)||'OTHER',gender,introAge};

 useEffect(()=>{
  if(paused)finish('Live matching is paused. Check again later.')
 },[paused])
 useEffect(()=>watchRoom(supabase,user?.id,status=>{
  online.current=status
  const s=session.current
  if(s){s.realtime=status;s.wake?.()}
 }),[user?.id])
 useEffect(()=>{
  const view=window.visualViewport
  const size=()=>{
   document.documentElement.style.setProperty('--view',(view?.height||innerHeight)+'px')
   document.documentElement.style.setProperty('--offset',(view?.offsetTop||0)+'px')
  }
  const leave=()=>finish()
  const key=e=>{
   if(e.key==='Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]') && (session.current||media.current)){
    e.preventDefault()
    if(session.current?.games?.get().open)return session.current.games.toggle()
    finish()
   }
  }
  size()
  view?.addEventListener('resize',size)
  view?.addEventListener('scroll',size)
  window.addEventListener('pagehide',leave)
  window.addEventListener('keydown',key)
  window.addEventListener('veyro:leave',leave)
  return()=>{
   view?.removeEventListener('resize',size)
   view?.removeEventListener('scroll',size)
   window.removeEventListener('pagehide',leave)
   window.removeEventListener('keydown',key)
   window.removeEventListener('veyro:leave',leave)
   stop()
   release()
  }
 },[])
 useEffect(()=>{if(feed.current)feed.current.scrollTop=feed.current.scrollHeight},[messages,panel])
 useEffect(()=>{if(panel==='write'||(!compact&&panel))input.current?.focus()},[panel])
 useEffect(()=>{if(report)dialog.current?.showModal()},[report])
 function stop(){
  const s=session.current
  if(!s)return
  session.current=null
  s.closed=true
  s.cancelFrame?.()
  clearTimeout(s.timer)
  clearInterval(s.check)
  s.games?.dispose()
  s.cancel?.()
  s.detach?.()
  if(s.id)remember({id:s.id,time:Date.now()})
  if(remote.current)remote.current.srcObject=null
  show(false);unlock(false)
  if(s.channel){
   delete window[s.key]
   s.channel.postMessage({type:'end'})
   s.channel.close()
  }
 }
 function finish(note=''){
  if(cup)cup.refresh()
  stop();release()
  setStage('setup');setReport(false);setPeer(null);setMessages([]);write('');warn(note);setBusy(false)
  if(invite&&location.hash.startsWith('#chat?'))history.replaceState(null,'','#chat')
 }
 useEffect(()=>{
  if(!cup)return
  const s=session.current={after:0,realtime:online.current,cupSession:cup.game.session}
  setStage('waiting')
  const stream=media.current=cup.stream.clone()
  for(const track of stream.getTracks()){
    track.enabled=true
    track.onended=()=>finish('Device disconnected.')
  }
  self.current.srcObject=stream
  setReady(true)
  search(s,api,{},data=>matched(s,data),finish)
 },[])
 function preview(s){
  const token=invite||crypto.randomUUID();const ch=s.channel=new BroadcastChannel('veyro-'+token);
  // A preview is two windows of this origin on the same device.
  // Hand off the existing stream to avoid opening the hardware twice.
  s.key='veyroPreview_'+token
  if(invite){
   const shared=window.opener?.[s.key]
   if(!shared?.active)return finish('This preview expired.')
   media.current=shared.clone()
   self.current.srcObject=media.current
   mute(!media.current.getAudioTracks()[0]?.enabled)
   pause(!media.current.getVideoTracks()[0]?.enabled)
  }
  window[s.key]=media.current
  s.games=arcade(!invite)
  s.games.attach(text=>ch.postMessage({type:"game",text}))
  ch.onmessage=({data})=>{
   if(session.current!==s)return;
   if(data.type==='game'&&s.linked)return s.games.receive(data.text)
   if(data.type==='end')return finish('The other tab left the chat.');
   if(data.type==='join'&&!invite&&!s.linked)ch.postMessage({type:'accept',info:me});
   if((data.type===(invite?'accept':'join'))&&!s.linked){s.linked=true;clearTimeout(s.timer);setPeer(data.info);setStage('talk')
    try{
     const other=(invite?window.opener:s.other)?.[s.key]
     if(!other)throw Error()
     play(s,other)
     s.check=setInterval(()=>{
      const sibling=invite?window.opener:s.other
      if(!s.closed&&(!sibling||sibling.closed||!other.active))finish('The other tab left the chat.')
     },1500)
    }catch{finish('Reopen the preview in this browser.')}}

   if(data.type==='message'&&s.linked)append([{body:data.body}]);
  };
  s.timer=setTimeout(()=>{if(!s.closed)finish('Preview expired. Try again with both tabs open.')},90000);
  if(invite)ch.postMessage({type:'join',info:me});
  else if(!(s.other=window.open(location.origin+location.pathname+'#chat?preview='+token,'_blank')))finish('Allow pop-ups to open the other side of the preview.');
 }
 async function start(){
  if(stage==='talk')return
  if(saving.current||session.current&&!session.current.id)return
  if(!local&&previewGuest)return ready?release():enable()
  if(!local&&!user)return openAuth('login')
  if(paused||(!local&&!profile)){
   setBusy(true);warn('')
   refresh().finally(()=>setBusy(false))
   return
  }
  if(!local&&!eligible){location.hash='profile';return}
  if(!ready){
   if(busy)return
   if(!previouslyEnabled.current||local)return enable()
   if(!await enable())return
  }
  if(!invite&&!media.current?.active)return finish('Please enable your camera again.')
  stop()
  const s=session.current={after:0,realtime:online.current}
  setBusy(false);warn('');setMessages([]);setPeer(null);write('');setStage('waiting')
  if(local){
   try{preview(s)}catch{finish('Please reopen the preview in this browser.')}
   return
  }
  const kind=regions.includes(pref)?'region':'country'
  queueSession(s,{country:country||'OTHER',gender,age_band:band,pref_age:profile.premium?age:'',...matchingPreference(kind,pref,profile.premium)})
 }
 function queueSession(s,preference){
  search(s,api,preference,data=>matched(s,data),finish,()=>{
   if(s.closed||session.current!==s)return
   if(!media.current?.active)return finish('Please enable your camera again.')
   stop()
   setBusy(false);warn('');setMessages([]);setPeer(null);write('');panelTo('');setStage('waiting')
   const next=session.current={after:0,realtime:online.current}
   queueSession(next,preference)
  })
 }
 async function send(e,reaction){
  e?.preventDefault()
  const body=reaction||draft.trim(),s=session.current
  if(!body||busy||!s||s.sending)return
  s.sending=true
  setBusy(true);warn('')
  try{
   if(local)s.channel.postMessage({type:'message',body})
   else {
    if(!s.notice){
     if(!window.confirm('Veyro keeps messages and reactions for 7 days for abuse reports and disputes. Reported chats may be kept through review and for 90 days afterwards. Authorised moderators can review reported messages. Continue sending?'))return
     s.notice=true
    }
    await api('send',{match_id:s.id,body,safety_notice:'7d-v1'})
   }
   if(!s.closed){append([{body,mine:true}]);if(!reaction){write('');if(panel==='write')panelTo('')}}
  }catch(e){if(!s.closed)warn(e.message)}
  finally{if(!s.closed){s.sending=false;setBusy(false)}}
 }
 function openSafety(action,id){
  if(!id)return
  if(action==='block'&&!cup)finish()
  setReportError('')
  setReport({action,id})
 }
 async function safety(reason){
  if(saving.current||!report)return
  saving.current=true
  setSavingReport(true)
  let timeout
  try{
   await Promise.race([
    api(report.action,{match_id:report.id,reason}),
    new Promise((_,reject)=>{timeout=setTimeout(reject,12000)})
   ])
   if(report.action==='block')remember(null)
   setReport(false)
   warn(report.action==='report'?'Report saved.':'User blocked.')
  }catch{setReportError('Could not submit. Check your connection and retry before the reporting window ends.')}
  finally{clearTimeout(timeout);saving.current=false;setSavingReport(false)}
 }
 const [recent,setRecent]=useState(null)
 async function previousChats(){
  try{setRecent(await safetyRpc('reportable_chats'))}catch{warn('Recent chats unavailable. Please retry.')}
 }
 const lastReport=last&&!local&&<button className="last-report" onClick={()=>openSafety('report',last.id)}><Flag size={14}/>Report last chat</button>
 const devices=ready&&media.current&&<>
  <button aria-label={muted?'Unmute':'Mute'} aria-pressed={muted} onClick={()=>toggle('audio')}>{muted?<MicOff/>:<Mic/>}</button>
  <button aria-label={off?'Resume camera':'Pause camera'} aria-pressed={off} onClick={()=>toggle('video')}>{off?<VideoOff/>:<Video/>}</button>
  {fx.button}
 </>
 const safetyButtons=!local&&<>
  <button aria-label="Report" onClick={()=>openSafety('report',session.current?.id)}><Flag size={17}/>{!compact&&'Report'}</button>
  <button aria-label="Block" onClick={()=>openSafety('block',session.current?.id)}><Ban size={17}/>{!compact&&'Block'}</button>
 </>
 const chatForm=<form className="composer" onSubmit={send}>

  <input ref={input} placeholder="Write a message…" aria-label="Message" maxLength={1000} value={draft} onChange={e=>write(e.target.value)} readOnly={busy} autoComplete="off"/>
  <button aria-label="Send" disabled={!draft.trim()||busy}><SendHorizontal size={21}/></button>
 </form>
 return <section ref={root} className={'studio '+stage+(compact?' immersive':'')+(expanded?' expanded':'')}>
 <div className="screens">
 <div className="screen">
 {stage!=='talk'&&lastReport}
 {stage==='setup'&&user&&!local&&<button className="last-report" onClick={previousChats}><Flag size={14}/>Report an earlier chat</button>}
 {recent&&<dialog className="modal room-report" ref={el=>{if(el&&!el.open)el.showModal()}} onCancel={()=>setRecent(null)}>
 <h2>Report an earlier chat</h2><p>Chats with messages retained in the last seven days. Times are local.</p>
 {!recent.length&&<p>No eligible chats.</p>}
 <div style={{maxHeight:'42vh',overflow:'auto'}}>{recent.map(r=><button className="btn secondary" key={r.match} onClick={()=>{setRecent(null);openSafety('report',r.match)}}>{new Date(r.started).toLocaleString()}</button>)}</div>
 <button className="btn" onClick={()=>setRecent(null)}>Close</button></dialog>}
 {stage==='talk'&&!compact&&<button className="expand-call" aria-label={expanded?"Exit full screen":"Full screen"} onClick={expand}>{expanded?<Minimize2 size={18}/>:<Maximize2 size={18}/>}</button>}
 <video ref={remote} muted={local} playsInline autoPlay/>
 {stage==='talk'?<Introduction key={session.current?.id||session.current?.key} peer={peer} matchId={session.current?.id} playing={seen||blocked}/>:<MatchGlobe stage={stage}/>}
 {stage==='talk'&&<Overlays messages={messages} name={peer.display_name} compact={panel!=='history'}/>}
 {blocked&&<button className="btn primary" onClick={()=>play(session.current,remote.current.srcObject)}>Play call</button>}
 </div>
 <div className="screen mirror" ref={pip} {...move}>
 <video ref={self} playsInline muted autoPlay/>
 {(!ready||off)&&<div className="standby camera-rest"><img src="/camera-off.webp" alt="" draggable={false}/><strong>{ready?'Camera paused':'Camera off'}</strong></div>}
 {stage==='talk'&&<Nameplate info={me} self/>}
 {!compact&&<div className="devices">{devices}{ready&&stage==='setup'&&<button aria-label="Stop preview" onClick={()=>{previouslyEnabled.current=false;release()}}><X/></button>}</div>}
 </div></div>
 <div className="desk">
 {cup&&stage==='setup'?<div className="search-strip" role="status">{error||'Returning to bracket…'}</div>:stage==='setup'?<div className="onboard">
 <div className="welcome"><h1>{guest||user?.is_anonymous?'Hi, '+(guest||p?.display_name||'guest')+'!':'Ready to talk?'} <span aria-hidden="true">👋</span></h1></div>
 <div className="fields">
 <Location introAge={introAge} changeIntroAge={changeIntroAge} country={country} setCountry={setCountry} pref={pref} setPref={setPref} premium={profile?.premium} band={band} setBand={setBand} age={age} setAge={setAge}/>
 <div role="group" aria-label="I am"><div className="fieldtitle">I am</div><div className="choice">{[['Boy',Mars],['Girl',Venus],['Other',UserRound]].map(([name,Icon])=><button key={name} aria-pressed={gender===name} onClick={()=>setGender(name)}><Icon size={18}/>{name}</button>)}</div></div>
 <button className="btn primary" disabled={busy||savingReport} onClick={start}>{!local&&previewGuest?(ready?'Stop preview':'Preview camera & mic'):!local&&!user?'Continue':!local&&!profile?'Check access':paused?'Check availability':!local&&!eligible?'Open profile':!ready&&(!previouslyEnabled.current||local)?'Enable camera & mic':local?invite?'Join preview':'Preview in two tabs':'Find a match'}<ArrowRight size={19}/></button>
 <small role="status">{error||(previewGuest?'Offline preview. Leave and rejoin to connect.':!local&&!user?null:local?invite?'Same-device preview · Audio muted to prevent echo.':'Two-tab demo · Same camera, audio muted.':paused?'Live matching is paused. Check again later.':!profile?'Checking access. Retry if needed.':null)}</small>
 <div className="clean-note"><b>18+</b> Keep it clean</div>
 </div></div>:stage==='waiting'?<div className="search-strip">
  <div role="status" className="search-state">
   <span className="search-signal" aria-hidden="true"><Earth size={19}/></span>
   <span>{cup?'Connecting to your opponent…':local?'Waiting for the other tab':pref?'Searching in '+(regions.includes(pref)?pref:countryName(pref)):'Searching worldwide'}{age?' · '+age:''}<span className="search-dots" aria-hidden="true"><i/><i/><i/></span></span>
  </div>
  <button className="cancel-search" onClick={()=>{track("search_cancel");finish()}}><X size={15}/>Cancel</button>
 </div>:
 <div className={'conversation '+(panel||'')}>
 {compact?<div className="above-call">
  <button className="hangup" aria-label="End" onClick={()=>{track("call_end");finish()}}><PhoneOff size={19}/></button>
  <GameButton hub={session.current.games}/>
  {safetyButtons}
 </div>:null}
 {panel&&<div className="chat-body">
 <div className="chat-head"><strong>{panel==='history'?'Chat history':'Message'}</strong><button aria-label="Close chat" onClick={()=>panelTo('')}><X size={18}/></button></div>
 {(panel==='history')&&<>
 <div className="transcript" ref={feed} role="log" aria-label="Messages">
 {!messages.length&&<div className="emptychat"><MessagesSquare size={36}/><h2>Say hello to {peer.display_name}</h2><button onClick={()=>write('Hey! What’s your favourite place in '+countryName(peer.country)+'?')}>Try an opener <Shuffle size={15}/></button></div>}
 {messages.map((m,i)=><div key={m.key} className={m.mine?'outgoing':'incoming'}><small>{m.mine?'You':peer.display_name}</small><div dir="auto">{m.body}</div></div>)}</div>
 </>}
 {chatForm}
 </div>}
 {error&&<small role="alert">{error}</small>}
 <Games hub={session.current.games} name={peer.display_name}/>
 {compact?<div className="call-dock">
 <button aria-label="Open chat" aria-pressed={panel==='write'} onClick={()=>{track('chat_open');panelTo(panel==='write'?'':'write')}}><MessageCircle/></button>
 <button aria-label="Chat history" aria-pressed={panel==='history'} onClick={()=>panelTo(panel==='history'?'':'history')}><History/></button>
 {devices}
 <Reactions send={send} busy={busy}/>
 {!local&&!cup&&<SkipButton compact key={session.current.id} session={session.current} onFailure={warn} locked={savingReport||!!report}/>}
 </div>:<div className="chattools">
 <GameButton hub={session.current.games}/>
 <button aria-label="Open chat" aria-expanded={!!panel} onClick={()=>panelTo(panel?'':'history')}><MessageCircle size={18}/>Messages</button>
 <Reactions send={send} busy={busy}/>
 {local?<small>Two-tab preview</small>:safetyButtons}<button className="exit" onClick={()=>finish()}><X size={17}/>End</button>{!local&&!cup&&<SkipButton key={session.current.id} session={session.current} onFailure={warn} locked={savingReport||!!report}/>}</div>}
 </div>}
 </div>
 {fx.dialog}
 {report&&<dialog ref={dialog} aria-labelledby="safety-title" className="modal room-report" onCancel={e=>{e.preventDefault();if(!saving.current)setReport(false)}}>
  <h2 id="safety-title">{report.action==='block'?'Block this person?':'Report this person'}</h2>
  <p>{report.action==='block'?'Call ended. You won’t match with this account again once confirmed.':'Choose a reason to save your report. To stop matching with this account, use Block.'}</p>
  {report.action==='block'?<button className="btn primary" disabled={savingReport} onClick={()=>safety()}>Confirm block</button>:
   ['Harassment','Nudity or sexual content','Underage user','Spam or scam','Other'].map(r=><button key={r} className="btn secondary" disabled={savingReport} onClick={()=>safety(r)}>{r}</button>)}
  {reportError&&<p role="alert">{reportError}</p>}
  <button className="btn" disabled={savingReport} onClick={()=>setReport(false)}>Cancel</button>
 </dialog>}
 </section>
}
