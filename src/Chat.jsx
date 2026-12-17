import {connect} from './call'
import {useState,useRef,useEffect} from 'react';
import {Mic,MicOff,Video,VideoOff,ArrowRight,SendHorizontal,Earth,Flag,Ban,Mars,Venus,UserRound,ChevronDown,MessagesSquare,ShieldCheck,Shuffle,X} from 'lucide-react';
import {api} from './api';
import {countries,countryName,supabase,regions} from './config';
import {matchingPreference} from './matching';
const flags=import.meta.glob('../node_modules/flag-icons/flags/4x3/*.svg',{query:'?url',import:'default',eager:true});
function Badge({code}){
 const url=flags['../node_modules/flag-icons/flags/4x3/'+code?.toLowerCase()+'.svg'];
 return url?<img className="nation" src={url} alt=""/>:<Earth size={20}/>;
}
function Person({info,self}){
 return <div className="person"><Badge code={info.country}/><div><strong>{self?'You':info.display_name}</strong><small>{countryName(info.country)}{info.gender!=='Hidden'&&info.gender?' · '+info.gender:''}</small></div></div>
}
const options=countries.filter(c=>c[0]!=='OTHER').map(([code,name])=><option key={code} value={code}>{name}</option>);
export default function Chat({profile,user,openAuth,refresh}){
 const p=profile?.profile;
 const [country,setCountry]=useState(''),[gender,setGender]=useState('Hidden'),[pref,setPref]=useState('');
 const [stage,setStage]=useState('setup'),[peer,setPeer]=useState(null),[draft,write]=useState(''),[messages,setMessages]=useState([]),[error,warn]=useState(''),[busy,setBusy]=useState(false),[report,setReport]=useState(false);
 const session=useRef(null),feed=useRef(null);
 const local=!supabase,invite=local?new URLSearchParams(location.hash.split('?')[1]).get('preview'):null;
 const media=useRef(null),self=useRef(null),remote=useRef(null),generation=useRef(0)
 const [ready,setReady]=useState(false),[muted,mute]=useState(false),[off,pause]=useState(false),[seen,show]=useState(false),[blocked,unlock]=useState(false)
 function release(){
  generation.current++
  media.current?.getTracks().forEach(t=>t.stop())
  media.current=null
  setReady(false);mute(false);pause(false)
 }
 async function enable(){
  const id=++generation.current
  setBusy(true);warn('')
  try{
   let shared
   try{if(invite)shared=window.opener?.['veyroPreview_'+invite]}catch{}
   const stream=shared?.active?shared.clone():await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:1280}},audio:{echoCancellation:true}})
   if(id!==generation.current){stream.getTracks().forEach(t=>t.stop());return}
   self.current.srcObject=media.current=stream
   stream.getTracks().forEach(t=>t.onended=()=>{if(media.current===stream)finish('Device disconnected. Reconnect to try again.')})
   setReady(true)
  }catch(e){warn(e.name==='NotAllowedError'?'Allow camera and microphone in site settings, then retry.':'Camera or mic unavailable. Check your devices and close other calls.')}
  finally{if(id===generation.current)setBusy(false)}
 }
 function toggle(kind){
  const t=media.current.getTracks().find(t=>t.kind===kind)
  t.enabled=!t.enabled
  if(kind==='audio')mute(!t.enabled);else pause(!t.enabled)
 }
 function link(s,initiator){
  const fail=message=>{if(s===session.current)finish(message)}
  s.receive=connect(s,media.current,initiator,description=>api('signal',{match_id:s.id,description}),stream=>{
    const el=remote.current;el.srcObject=stream;el.play().catch(()=>{if(!s.closed)unlock(true)})
  },fail).catch(()=>fail('Video connection failed. Check your network and retry.'))
 }
 async function receive(s,description){
  try{const apply=await s.receive;if(apply&&!s.closed)await apply(description)}
  catch{if(!s.closed)finish('Could not connect video. Please retry.')}
 }
 const me={display_name:p?.display_name||'Guest',country,gender};
 useEffect(()=>{if(p)setCountry(c=>c||(p.country==='OTHER'?'':p.country))},[p?.country]);
 useEffect(()=>{const view=window.visualViewport;const size=()=>{document.documentElement.style.setProperty('--view',(view?.height||innerHeight)+'px');document.documentElement.style.setProperty('--offset',(view?.offsetTop||0)+'px')};size();view?.addEventListener('resize',size);view?.addEventListener('scroll',size);const leave=()=>{release();stop();setStage('setup');setBusy(false)};window.addEventListener('pagehide',leave);return()=>{view?.removeEventListener('resize',size);view?.removeEventListener('scroll',size);window.removeEventListener('pagehide',leave);leave()}},[]);
 useEffect(()=>{if(feed.current)feed.current.scrollTop=feed.current.scrollHeight},[messages]);
 function stop(){
  const s=session.current;if(!s)return;session.current=null;clearTimeout(s.timer);s.closed=true;s.cancel?.()
  if(remote.current)remote.current.srcObject=null
  show(false);unlock(false)
  if(s.channel){delete window[s.key];s.channel.postMessage({type:'end'});s.channel.close()}
  else return api('leave').catch(()=>{});
 }
 async function finish(note=''){
  release();setStage('setup');setReport(false);setPeer(null);setMessages([]);write('');warn(note);setBusy(true);await stop();setBusy(false);
  if(invite)history.replaceState(null,'','#chat');
 }
 function preview(s){
  const token=invite||crypto.randomUUID();const ch=s.channel=new BroadcastChannel('veyro-'+token);
  // A preview is two windows of this origin on the same device.
  // Hand off the existing stream to avoid opening the hardware twice.
  s.key='veyroPreview_'+token
  window[s.key]=media.current
  ch.onmessage=({data})=>{
   if(session.current!==s)return;
   if(data.type==='end')return finish('The other tab left the chat.');
   if(data.type==='join'&&!invite&&!s.linked)ch.postMessage({type:'accept',info:me});
   if((data.type===(invite?'accept':'join'))&&!s.linked){s.linked=true;clearTimeout(s.timer);setPeer(data.info);setStage('talk')
    try{
     const other=(invite?window.opener:s.other)?.[s.key]
     if(!other)throw Error()
     remote.current.srcObject=other
    }catch{finish('Reopen the preview in this browser.')}}

   if(data.type==='message'&&s.linked)setMessages(old=>[...old,{body:data.body}]);
  };
  s.timer=setTimeout(()=>finish('Preview expired. Try again with both tabs open.'),90000);
  if(invite)ch.postMessage({type:'join',info:me});
  else if(!(s.other=window.open(location.origin+location.pathname+'#chat?preview='+token,'_blank')))finish('Allow pop-ups to open the other side of the preview.');
 }
 async function start(){
  if(!media.current)return enable();
  if(!local&&!user)return openAuth('login');
  if(!local&&!p?.age_verified_at){location.hash='profile';return}
  if(!country)return warn('Choose your country first.');
  if(session.current){setBusy(true);await stop();setBusy(false);if(!media.current)return}
  const s=session.current={after:0};warn('');setMessages([]);setPeer(null);write('');setStage('waiting');
  if(local){try{preview(s)}catch(e){finish(e.message)}return}
  const kind=regions.includes(pref)?'region':'country';
  async function tick(first){
   try{
    const data=first?await api('queue',{country,gender,...matchingPreference(kind,pref,profile.premium)}):await api('poll',{after:s.after});
    if(s!==session.current)return;
    if(first)refresh();
    if(data.state==='ended')return finish('Chat ended. You can start another.');
    if(data.state==='matched'){
      if(!s.id){s.id=data.match_id;link(s,data.initiator)}
      if(s.id!==data.match_id)return finish('Another session started.')
      if(data.signal&&!s.received){s.received=true;await receive(s,data.signal);if(s.closed)return}
      setPeer(data.peer);setStage('talk');
      if(data.messages.length){s.after=data.messages.at(-1).id;setMessages(old=>old.concat(data.messages))}
    }
    s.timer=setTimeout(()=>tick(false),1200);
   }catch(e){if(session.current===s)finish(e.message)}
  }
  tick(true);
 }
 async function send(e){
  e.preventDefault();const body=draft.trim(),s=session.current;if(!body||busy||!s)return;
  setBusy(true);warn('');
  try{if(local)s.channel.postMessage({type:'message',body});else await api('send',{match_id:s.id,body});
   if(session.current===s){setMessages(old=>[...old,{body,mine:true}]);write('')}
  }catch(e){warn(e.message)}finally{setBusy(false)}
 }
 async function safety(action,reason){
  try{await api(action,{match_id:session.current.id,reason});await finish(action==='report'?'Reported and blocked.':'User blocked.')}catch(e){warn(e.message)}finally{setReport(false)}
 }
 return <section className={'studio '+stage}>
 <div className="screens">
 <div className="screen">
 <video ref={remote} muted={local} playsInline autoPlay onPlaying={()=>show(true)}/>
 {!seen&&<div className="standby"><MessagesSquare/><strong>{peer?'Connecting…':stage==='waiting'?'Searching…':'Your next match'}</strong></div>}
 {blocked&&<button className="btn primary" onClick={()=>remote.current.play().then(()=>unlock(false)).catch(()=>warn('Enable audio playback in your browser.'))}>Play call</button>}
 </div>
 <div className="screen mirror">
 <video ref={self} playsInline muted autoPlay/>
 {(!ready||off)&&<div className="standby"><VideoOff/><strong>{ready?'Camera paused':'Camera off'}</strong></div>}
 <div className="devices">
 {ready?<><button aria-label={muted?'Unmute':'Mute'} aria-pressed={muted} onClick={()=>toggle('audio')}>{muted?<MicOff/>:<Mic/>}</button>
 <button aria-label={off?'Resume camera':'Pause camera'} aria-pressed={off} onClick={()=>toggle('video')}>{off?<VideoOff/>:<Video/>}</button>
 {stage==='setup'&&<button aria-label="Stop preview" onClick={release}><X/></button>}</>:null}
 </div>
 </div></div>
 <div className="desk">
 {stage==='setup'?<div className="onboard">
 <div className="welcome"><h1>Ready to talk?</h1><p>18+ only · Be kind. No nudity or harassment.</p></div>
 <div className="fields">
 <label>Your country<div className="pick"><Badge code={country}/><select aria-label="Your country" value={country} onChange={e=>{setCountry(e.target.value);warn('')}}><option value="">Select country</option>{options}</select><ChevronDown size={17}/></div></label>
 <div><div className="fieldtitle">I am</div><div className="choice">{[['Boy',Mars],['Girl',Venus],['Hidden',UserRound]].map(([name,Icon])=><button key={name} aria-pressed={gender===name} onClick={()=>setGender(name)}><Icon size={18}/>{name}</button>)}</div></div>
 {profile?.premium&&<label>Match with<select value={pref} onChange={e=>setPref(e.target.value)}><option value="">Worldwide</option>{regions.map(r=><option key={r}>{r}</option>)}{options}</select></label>}
 <button className="btn primary" disabled={busy} onClick={start}>{!ready?'Enable camera & mic':local?invite?'Join preview':'Preview in two tabs':!user?'Log in to chat':!p?.age_verified_at?'View verification status':'Find a match'}<ArrowRight size={19}/></button>
 <small role="status">{error||(local?invite?'Same-device preview · Audio muted to prevent echo.':'Two-tab demo · Same camera, audio muted.':'Your match sees your country and live video.')}</small>
 </div></div>:stage==='waiting'?<div className="waitingbox"><MessagesSquare size={44}/><h2>{local?'Waiting for the other tab…':'Finding a match…'}</h2><p>{local?'Complete the second profile in this browser.':pref?'Waiting for someone in '+countryName(pref).replace('Worldwide',pref)+'.':'Searching worldwide.'}</p><button className="btn secondary" onClick={()=>finish()}>Cancel</button></div>:
 <div className="conversation">
 <div className="people"><Person info={peer}/><Person self info={me}/></div>
 <div className="transcript" ref={feed} role="log" aria-label="Messages">
 {!messages.length&&<div className="emptychat"><MessagesSquare size={36}/><h2>Say hello to {peer.display_name}</h2><button onClick={()=>write('Hey! What’s your favourite place in '+countryName(peer.country)+'?')}>Try an opener <Shuffle size={15}/></button></div>}
 {messages.map((m,i)=><div key={i} className={m.mine?'outgoing':'incoming'}><small>{m.mine?'You':peer.display_name}</small><div dir="auto">{m.body}</div></div>)}</div>
 {error&&<small role="alert">{error}</small>}
 <form className="composer" onSubmit={send}><input placeholder="Write a message…" aria-label="Message" maxLength={1000} value={draft} onChange={e=>write(e.target.value)} readOnly={busy} autoComplete="off"/><button aria-label="Send" disabled={!draft.trim()||busy}><SendHorizontal size={21}/></button></form>
 <div className="chattools">{local?<small>Two-tab preview</small>:<><button onClick={()=>setReport(true)}><Flag size={16}/>Report</button><button onClick={()=>confirm('Block this person and leave?')&&safety('block')}><Ban size={16}/>Block</button></>}<button className="exit" onClick={()=>finish()}><X size={17}/>End</button>{!local&&<button onClick={start}>Next <ArrowRight size={16}/></button>}</div>
 {report&&<div className="overlay"><div className="modal" role="dialog"><h2>Report and block</h2>{['Harassment','Nudity or sexual content','Underage user','Spam or scam','Other'].map(r=><button key={r} className="btn secondary" onClick={()=>safety('report',r)}>{r}</button>)}<button className="btn" onClick={()=>setReport(false)}>Cancel</button></div></div>}
 </div>}
 </div></section>
}
