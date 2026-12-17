import {useState,useRef,useEffect} from 'react';
import {ArrowRight,SendHorizontal,Earth,Flag,Ban,Mars,Venus,UserRound,ChevronDown,MessagesSquare,ShieldCheck,Shuffle,X} from 'lucide-react';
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
 const me={display_name:p?.display_name||'Guest',country,gender};
 useEffect(()=>{if(p)setCountry(c=>c||(p.country==='OTHER'?'':p.country))},[p?.country]);
 useEffect(()=>{const view=window.visualViewport;const size=()=>{document.documentElement.style.setProperty('--view',(view?.height||innerHeight)+'px');document.documentElement.style.setProperty('--offset',(view?.offsetTop||0)+'px')};size();view?.addEventListener('resize',size);view?.addEventListener('scroll',size);window.addEventListener('pagehide',stop);return()=>{view?.removeEventListener('resize',size);view?.removeEventListener('scroll',size);window.removeEventListener('pagehide',stop);stop()}},[]);
 useEffect(()=>{if(feed.current)feed.current.scrollTop=feed.current.scrollHeight},[messages]);
 function stop(){
  const s=session.current;if(!s)return;session.current=null;clearTimeout(s.timer);
  if(s.channel){s.channel.postMessage({type:'end'});s.channel.close()}
  else return api('leave').catch(()=>{});
 }
 async function finish(note=''){
  setStage('setup');setReport(false);setPeer(null);setMessages([]);write('');warn(note);setBusy(true);await stop();setBusy(false);
  if(invite)history.replaceState(null,'','#chat');
 }
 function preview(s){
  const token=invite||crypto.randomUUID();const ch=s.channel=new BroadcastChannel('vyro-'+token);
  ch.onmessage=({data})=>{
   if(session.current!==s)return;
   if(data.type==='end')return finish('The other tab left the chat.');
   if(data.type==='join'&&!invite&&!s.linked)ch.postMessage({type:'accept',info:me});
   if((data.type===(invite?'accept':'join'))&&!s.linked){s.linked=true;clearTimeout(s.timer);setPeer(data.info);setStage('talk')}
   if(data.type==='message'&&s.linked)setMessages(old=>[...old,{body:data.body}]);
  };
  s.timer=setTimeout(()=>finish('Preview expired. Try again with both tabs open.'),90000);
  if(invite)ch.postMessage({type:'join',info:me});
  else if(!window.open(location.origin+location.pathname+'#chat?preview='+token,'_blank'))finish('Allow pop-ups to open the other side of the preview.');
 }
 async function start(){
  if(!local&&!user)return openAuth('login');
  if(!local&&!p?.age_verified_at){location.hash='profile';return}
  if(!country)return warn('Choose your country first.');
  if(session.current)await stop();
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
      s.id=data.match_id;setPeer(data.peer);setStage('talk');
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
 return <section className={'textroom '+stage}>
 {stage==='setup'?<div className="onboard">
 <div className="welcome"><h1>Say hello.</h1><p>Choose what your match will see.</p></div>
 <div className="fields">
 <label>Your country<div className="pick"><Badge code={country}/><select aria-label="Your country" value={country} onChange={e=>{setCountry(e.target.value);warn('')}}><option value="">Select country</option>{options}</select><ChevronDown size={17}/></div></label>
 <div><div className="fieldtitle">I am</div><div className="choice">{[['Boy',Mars],['Girl',Venus],['Hidden',UserRound]].map(([name,Icon])=><button key={name} aria-pressed={gender===name} onClick={()=>setGender(name)}><Icon size={18}/>{name}</button>)}</div></div>
 {profile?.premium&&<label>Match with<select value={pref} onChange={e=>setPref(e.target.value)}><option value="">Worldwide</option>{regions.map(r=><option key={r}>{r}</option>)}{options}</select></label>}
 <button className="btn primary" disabled={busy} onClick={start}>{local?invite?'Join preview':'Preview in two tabs':!user?'Log in to chat':!p?.age_verified_at?'View verification status':'Find a match'}<ArrowRight size={19}/></button>
 <small role="status">{error||(local?invite?'Choose the second profile to join this browser preview.':'Local preview only. Live matching is offline.':'Your selected country is visible to your match.')}</small>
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
 </section>
}
