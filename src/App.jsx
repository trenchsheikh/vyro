import {PaymentReview} from './Payments'
import {rpc as reviewRpc} from './config.js'
import {track} from './usage'
import {ProfileWallet} from './ProfileWallet'
import Tournaments from './Tournaments'
import {Sun,Moon,LogOut} from 'lucide-react'
import {useTheme,toggleTheme} from './theme'
import {questions} from '../seo/questions.mjs'
import {finishOAuth,pendingMail,clearMail} from './identity'
import {Authenticator} from './Access'
import {useEffect,useRef,useState} from 'react';
import {ArrowRight,Shuffle,Camera,CameraOff,Check,ChevronDown,ChevronRight,Compass,Diamond,Earth,Flag,Globe,Heart,LockKeyhole,Menu,MessageCircle,Mic,MicOff,MoreHorizontal,PhoneOff,ScanFace,Shield,ShieldCheck,Sparkles,UserRound,Users,Video,VideoOff,X,Zap} from 'lucide-react';
import {supabase,countries,regions,countryFlag,countryName} from './config.js';
import {api} from './api.js';
import Chat from './Chat.jsx';

const route=()=>location.hash.slice(1).split('?')[0]||'home';
const go=page=>{location.hash=page;window.scrollTo({top:0,behavior:'instant'});};
import {Notifications} from './Social'
import './stage.css'
function XLink(){
 return <a className="x-social" href="https://x.com/veyrochat" target="_blank" rel="noopener noreferrer" aria-label="Veyro on X"><svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true"><path fillRule="evenodd" d="M18.9 2H22l-7.65 8.74L23.35 22h-7.04l-5.52-7.21L4.47 22H1.36l7.98-9.12L.7 2h7.22l5 6.61zM4.84 4l12.45 16h1.92L6.9 4z"/></svg></a>
}
const Logo=()=> <button className="logo" onClick={()=>go('home')} aria-label="Veyro home"><img src="/veyro.webp" alt=""/><span>Veyro</span></button>;
const Button=({children,secondary=false,className='',...props})=><button className={`btn ${secondary?'secondary':'primary'} ${className}`} {...props}>{children}</button>;
function Header({photo,guest,user,profile,openAuth,signOut}){
 const light=useTheme()==="light"
 const [menu,setMenu]=useState(false);
 useEffect(()=>{const close=()=>setMenu(false);const key=e=>{if(e.key==='Escape')close()};window.addEventListener('hashchange',close);window.addEventListener('keydown',key);return()=>{window.removeEventListener('hashchange',close);window.removeEventListener('keydown',key)}},[]);
 const bar=useRef(null)
 useEffect(()=>{
  if(!menu)return
  const outside=e=>{if(!bar.current?.contains(e.target))setMenu(false)}
  document.addEventListener('pointerdown',outside)
  return ()=>document.removeEventListener('pointerdown',outside)
 },[menu])
 return <header><div ref={bar} className={user?'nav signed':'nav'} onClick={e=>{if(!e.target.closest('.menu'))setMenu(false)}}><Logo/>
 <nav className={menu?'open':''}>{['Home','Premium','Tournaments',...(profile?.admin?['Admin']:[])].map(x=><button key={x} aria-current={route()===x.toLowerCase()?'page':undefined} onClick={()=>go(x.toLowerCase())}>{x}</button>)}{user&&<div className="account-options">
  <button onClick={()=>go('profile')}><UserRound size={17}/> Profile</button>
  <button onClick={signOut}><LogOut size={17}/> Log out</button>
 </div>}</nav>
 <div className="nav-actions"><button className="theme-switch" type="button" role="switch" aria-checked={light} aria-label="Light mode" title={light?"Switch to dark mode":"Switch to light mode"} onClick={toggleTheme}><Sun size={15}/><Moon size={15}/></button>{route()==='home'&&<XLink/>}{user&&<Notifications key={user.id}/>}{guest?<><span className="guest-name">{guest}</span><button className="login" onClick={()=>openAuth('login')}>Sign in</button><Button secondary onClick={signOut}>Leave</Button></>:user?<><button className="profile-link" aria-label="Profile" onClick={()=>go('profile')}>{photo?<img className="mini-photo" src={photo} alt=""/>:<UserRound size={17}/>}<span>{profile?.profile?.display_name||'Profile'}</span></button></>:<><button className="login" onClick={()=>openAuth('login')}>Sign in</button><Button onClick={()=>openAuth('guest')}>Guest</Button></>}<button className="icon-btn menu" aria-label="Menu" aria-expanded={menu} onClick={()=>setMenu(!menu)}>{menu?<X/>:<Menu/>}</button></div></div></header>
}
function Footer(){return <footer><Logo/><div className="footer-links"><XLink/><a href="/about">About Veyro</a><a className="journal-link" href="/blog">Blog</a>{['Tournaments','Privacy','Terms','Premium'].map(x=>x==='Privacy'||x==='Terms'?<a key={x} style={{color:'inherit',textDecoration:'none'}} href={x==='Privacy'?'/privacypolicy':'/termsofservice'}>{x==='Privacy'?'Privacy Policy':'Terms of Service'}</a>:<button key={x} onClick={()=>go(x.toLowerCase())}>{x}</button>)}</div><span>© {new Date().getFullYear()} Veyro</span></footer>}
const greetings=['Hey! 👋','Hola! ☀️','Bonjour! ✨','Ciao! 👋','Olá! 💜','مرحبا 👋'];
const topics=['What’s one place in your city that tourists always miss?','Which song have you had on repeat this week?','What would you cook for someone visiting your country?','What’s the funniest thing that happened to you today?','What’s a word in your language you wish everyone knew?'];
function Home(){
 const [hello,say]=useState(0),[topic,choose]=useState(0);
 function move(e){if(e.pointerType!=='mouse')return;const el=e.currentTarget;el.style.setProperty('--dx',(e.clientX/innerWidth-.5)*14+'px');el.style.setProperty('--dy',(e.clientY/innerHeight-.5)*10+'px')}
 return <><section className="scene" onPointerMove={move}>
 <div className="atlas">
 <div className="network">
 <img src="/world.webp" width="1774" height="887" fetchPriority="high" alt="Landmarks in the US, Brazil, the UAE, Japan and Italy connected by glowing chat signals"/>
 {[[23.8,62.2],[35,44],[50.6,36.5],[65.9,44],[76.9,62.4]].map(([x,y],i)=>
 <i key={x} aria-hidden="true" style={{left:x+'%',top:y+'%',animationDelay:(i*.85)+'s'}}/> )}
 </div>
 <button className="greeting" aria-label="Show another greeting" title="Try another greeting" onClick={()=>say((hello+1)%greetings.length)}><span aria-live="polite" key={hello}>{greetings[hello]}</span></button></div>
 <div className="intro"><h1>Meet people<br/><em>worldwide.</em></h1>
 <p>Veyro is free one-to-one video chat for adults. Meet a stranger, talk or play a game together.</p>
 <div className="start"><Button onClick={()=>go('chat')}><Video fill="currentColor" size={21}/>Start video chat</Button><Button secondary onClick={()=>{track('premium_click');go('premium')}}><Diamond size={20}/>Premium</Button></div>
 <button className="rules" onClick={()=>go('safety')}><ShieldCheck size={17}/>18+ only <i/> Community guidelines <ChevronRight size={14}/></button></div>
 <button className="down" aria-label="Scroll to conversation starters" onClick={()=>document.getElementById('starters').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})}><ChevronDown/></button></section>
 <section id="starters"><div><h2>Need an opener?</h2><button className="shuffle" onClick={()=>choose((topic+1)%topics.length)}><Shuffle size={18}/>Another question</button></div>
 <blockquote aria-live="polite"><span key={topic}>“{topics[topic]}”</span></blockquote></section>
 <section className="answers"><h2>Video chat questions</h2>{questions.map(([q,a])=><details key={q}><summary>{q}</summary><p>{a}</p></details>)}<div className="guide-links"><a href="/blog/meet-new-people-online">Meet new people online</a><a href="/blog/random-video-chat-sites">Compare chat sites</a><a href="/blog/twostrangers-alternative">TwoStrangers vs Veyro</a></div><a href="/blog">Explore the Veyro blog ↗</a></section></>
}
import {AccountDialog,IdentityCard,Security,usePicture,DeleteAccount} from './Account'
import Onboarding,{Interests,readTopics} from './Onboarding'
function Profile({profile,user,refresh,openAuth,photo,setPhoto,signOut}){
 if(!user)return <Empty icon={UserRound} title="Your profile" text="Sign in to manage your account and preferences." action={()=>openAuth('login')} label="Log in"/>
 if(!profile)return <Empty icon={UserRound} title="Loading your profile" text="If your details don’t appear, check your connection." action={refresh} label="Retry"/>
 return <Editor {...{profile,user,refresh,openAuth,photo,setPhoto,signOut}}/>
}

function Editor({profile,user,refresh,openAuth,photo,setPhoto,signOut}){
 const p=profile.profile
 const [settings,showSettings]=useState(false)
 const [name,setName]=useState(p?.display_name||'')
 const [country,setCountry]=useState(p?.country||'OTHER')
 const [language,setLanguage]=useState(p?.language||'English')
 const [interests,setInterests]=useState(()=>readTopics(p?.interests||''))
 const [msg,setMsg]=useState(''),[appeal,setAppeal]=useState(''),[busy,setBusy]=useState(false)
 async function save(e){
  e.preventDefault();setBusy(true);setMsg('')
  try{
   await api('save_profile',{display_name:name.trim(),country,language:language.trim(),interests:interests.join(', '),adult:true})
   await refresh();setMsg('Profile saved.')
  }catch(e){setMsg(e.message)}finally{setBusy(false)}
 }
 return <section className="page member">
  <div className="member-top">
   <h1>My profile</h1>
   {!user.is_anonymous&&<div className="member-tabs">
    <button aria-pressed={!settings} onClick={()=>showSettings(false)}>About me</button>
    <button aria-pressed={settings} onClick={()=>showSettings(true)}>Security</button>
   </div>}
  </div>
  <div hidden={settings} className="profile-sheet">
   <IdentityCard {...{user,p,photo,setPhoto,openAuth}} displayName={name.trim()}/>
   {p?.suspended?<><div className="notice danger">Your account is suspended. You may submit an appeal.</div><label>Appeal<textarea value={appeal} onChange={e=>setAppeal(e.target.value)} maxLength={1000}/></label><Button onClick={async()=>{try{await api('appeal',{details:appeal});setMsg('Appeal submitted.');setAppeal('')}catch(e){setMsg(e.message)}}}>Submit appeal</Button></>:<form onSubmit={save} onChange={()=>setMsg('')}>
    <label>Username<input required minLength={2} maxLength={40} autoComplete="nickname" placeholder="What should we call you?" value={name} onChange={e=>setName(e.target.value)}/></label>
    <ProfileWallet key={user.id} user={user}/>
    <div className="member-pair">
     <label>Country<select value={country} onChange={e=>setCountry(e.target.value)}>{countries.map(c=><option key={c[0]} value={c[0]}>{c[3]} {c[0]==='OTHER'?'Hidden':c[1]}</option>)}</select></label>
     <label>Language<input required maxLength={50} value={language} onChange={e=>setLanguage(e.target.value)}/></label>
    </div>
    <Interests selected={interests} update={v=>{setInterests(v);setMsg('')}} disabled={busy}/>
    <div className="member-buttons">
     <Button disabled={busy||interests.length!==3}>{busy?'Saving…':'Save profile'}</Button>
     <Button type="button" secondary onClick={()=>go('chat')}>Go to chat <ArrowRight size={16}/></Button>
    </div>
   </form>}
   {msg&&<div className="notice" role="status">{msg}</div>}
   {(import.meta.env.RELAY_UNAVAILABLE||profile.matching_enabled===false)&&<p className="notice">Live matching is paused.</p>}
  </div>
  {settings&&!user.is_anonymous&&<>{!profile.admin&&<Authenticator/>}<Security {...{signOut,openAuth}}/></>}
  {!user.is_anonymous&&<DeleteAccount signOut={signOut}/>}
 </section>
}
function Empty({icon:Icon,title,text,action,label}){return <section className="page empty"><div className="feature-icon"><Icon size={32}/></div><h1>{title}</h1><p>{text}</p>{action&&<Button onClick={action}>{label}<ArrowRight size={17}/></Button>}</section>}
function Discover(){return <section className="page"><div className="section-heading"><h1>Discover the world.</h1><p>Every connection starts with a hello.</p></div><div className="discover-card"><Globe size={48}/><h2>Let the world surprise you.</h2><p>Enter your name and age to chat as a guest.</p><Button onClick={()=>go('chat')}><MessageCircle size={19}/> Start video chat <ArrowRight size={18}/></Button></div></section>}
const benefits=['Worldwide random matching','Video and text chat','Report and block anytime'];
function Premium({profile}){return <section className="page premium-page"><div className="section-heading"><span className="eyebrow"><Diamond size={16}/> Veyro Premium</span><h1>Make every connection <span>count.</span></h1><p>Worldwide chat stays free. Premium is coming soon.</p></div><div className="plans"><article className="plan"><h2>Free</h2><div className="price">£0 <small>/ forever</small></div><p>Meet someone new, anywhere.</p><ul>{benefits.map(x=><li key={x}><Check size={19}/>{x}</li>)}</ul><Button secondary onClick={()=>go('chat')}>Start video chat</Button></article><article className="plan featured"><div className="plan-top"><h2><Diamond size={23}/> Premium</h2><span className="tag">More choice</span></div><div className="price">Coming soon</div><p>Choose where your next conversation takes you.</p><ul>{['Unlimited messages','Global Match Pass · Choose any country','Age range preferences','Ad-free experience'].map(x=><li key={x}><Check size={19}/>{x}</li>)}</ul><Button disabled>Coming soon <LockKeyhole size={16}/></Button><p className="small-print">Subscriptions are not yet open. No payment is taken.</p></article></div></section>}
const safetyItems=[['Adults only','Veyro is intended for people aged 18 and over. Guest ages are self-reported. Report anyone you suspect is under 18.'],['You are always in control','End a chat immediately, skip a conversation, or block someone you do not want to meet again.'],['Report anything unsafe','Use the flag button in the chat. Choose a reason. Use Block separately to prevent another match.'],['Respect others','No harassment, hate, threats, sexual content, scams or sharing another person’s private information.']];
function Safety(){return <section className="page"><div className="section-heading"><div className="feature-icon centered"><ShieldCheck size={30}/></div><h1>Safety comes first.</h1><p>Participants can join without proving their age. Leave immediately if you feel uncomfortable.</p></div><div className="feature-grid safety-grid">{safetyItems.map(([h,t])=><article className="feature-card" key={h}><h3>{h}</h3><p>{t}</p></article>)}</div><div className="panel faq"><h2>Frequently asked questions</h2>{[['Is Veyro free?','Worldwide random matching is free. Country, region and age range preferences require Premium.'],['Who can see my messages?','Messages are shared with your match. They can take screenshots, so keep private information to yourself.'],['What happens if I report someone?','Your report is saved for review. Block separately to end the call and prevent another match with that account.'],['How do I appeal a suspension?','Open your account profile and submit an appeal for review.']].map(([q,a])=><details key={q}><summary>{q}<ChevronDown size={17}/></summary><p>{a}</p></details>)}</div></section>}
function Legal({page}){
 const href=page==='privacy'?'/privacypolicy':'/termsofservice'
 useEffect(()=>{window.location.replace(href)},[href])
 return <a href={href}>View {page==='privacy'?'Privacy Policy':'Terms of Service'}</a>
}
function Evidence({id}){
 const [rows,set]=useState(null),[issue,flag]=useState(''),[pending,wait]=useState(false)
 async function load(after=0){
   wait(true);flag('')
   try{set(await reviewRpc('case_messages',{case_id:id,after_id:after}))}
   catch{flag('Open cases require moderator access and two-factor authentication.')}
   finally{wait(false)}
 }
 return <div style={{overflowWrap:'anywhere',marginTop:10}}>
 {rows===null?<Button secondary disabled={pending} onClick={()=>load()}>Review messages · Access logged</Button>:<>
 <Button secondary onClick={()=>set(null)}>Hide messages</Button>
 <div style={{maxHeight:340,overflow:'auto'}}>{!rows.length&&<p>No more retained messages.</p>}{rows.map(m=><p key={m.id}><small>{m.author} · {new Date(m.created_at).toLocaleString()}</small><br/><bdi>{m.body}</bdi></p>)}</div>
 {rows.length===100&&<Button secondary disabled={pending} onClick={()=>load(rows.at(-1).id)}>Next 100</Button>}</>}
 {issue&&<p role="alert">{issue}</p>}</div>
}
function Admin({profile}){const [data,setData]=useState({reports:[],appeals:[]}),[msg,setMsg]=useState('');const seq=useRef(0)
 async function load(){
  const current=++seq.current
  try{const next=await api('admin_list');if(seq.current===current){setData(next);setMsg('')}}
  catch(e){if(seq.current===current){setData({reports:[],appeals:[]});setMsg(e.message)}}
 }useEffect(()=>{if(profile?.admin){load();const timer=setInterval(load,30000);return()=>{seq.current++;clearInterval(timer)}}},[profile?.admin]);if(!profile?.admin)return <Empty icon={LockKeyhole} title="Restricted area" text="Only authorized Veyro moderators can access this area."/>;async function review(action,payload){try{await api(action,payload);await load();}catch(e){seq.current++;setData({reports:[],appeals:[]});setMsg(e.message);}}
return <section className="page"><div className="section-heading"><h1>Moderation dashboard</h1><p>Review safety reports and suspension appeals.</p></div><PaymentReview/><div className="panel"><div className="section-title"><h2>Reports ({data.reports.length})</h2><Button secondary onClick={load}>Refresh</Button></div>{data.reports.length===0&&<p>No reports in the queue.</p>}{data.reports.map(r=><div className="report-row" key={r.id}><div><strong>{r.reason}</strong><p>{r.details||'No extra details'}</p><small>{new Date(r.created_at).toLocaleString()} · {r.status}</small><small>Subject: {r.subject}</small>{r.status==='open'&&<Evidence id={r.id}/>}</div>{r.status==='open'&&<div className="inline-buttons"><Button secondary onClick={()=>review('admin_review',{id:r.id,status:'resolved'})}>Resolve</Button><Button onClick={()=>{if(confirm('Suspend this user?'))review('admin_review',{id:r.id,status:'suspended'})}}>Suspend</Button></div>}</div>)}</div><div className="panel"><h2>Appeals ({data.appeals.length})</h2>{data.appeals.length===0&&<p>No appeals.</p>}{data.appeals.map(a=><div className="report-row" key={a.id}><div><p>{a.details}</p><small>{a.user_id} · {a.decision||'pending'}</small></div>{!a.reviewed_at&&<div className="inline-buttons"><Button secondary onClick={()=>review('admin_appeal',{id:a.id,decision:'upheld'})}>Uphold</Button><Button onClick={()=>review('admin_appeal',{id:a.id,decision:'reinstated'})}>Reinstate</Button></div>}</div>)}</div>{msg&&<p className="notice">{msg}</p>}</section>}
export default function App(){const [page,setPage]=useState(route),[auth,setAuth]=useState(null),[user,setUser]=useState(null),[profile,setProfile]=useState(null);
 useEffect(()=>{const h=()=>setPage(route());window.addEventListener('hashchange',h);return()=>window.removeEventListener('hashchange',h);},[]);
 const [guest,setGuest]=useState(null)
 function changeGuest(name){
  setGuest(name)
  try{if(name)sessionStorage.setItem('veyro:guest',name);else sessionStorage.removeItem('veyro:guest')}catch{}
 }
 function enterGuest(name){
  if(name)changeGuest(name)
  setAuth(null);notify('');if(page!=='tournaments')go('chat')
 }
 const identity=useRef(null),version=useRef(0)
 const [authError,notify]=useState('')
 async function refresh(){
  const id=identity.current,epoch=++version.current
  if(!id)return
  try{
   const next=await api('profile').catch(async error=>{
    if(epoch!==version.current)throw error
    await new Promise(resolve=>setTimeout(resolve,400))
    if(epoch!==version.current)throw error
    return api('profile')
   })
   if(id===identity.current&&epoch===version.current){setProfile(next);return next}
  }catch{return null}
 }
 useEffect(()=>{
  if(!supabase)return
  const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
   const next=session?.user||null,id=next?.id||null
   if(id!==identity.current){
    identity.current=id;version.current++
    setProfile(null);setAuth(null);notify('')
   }
   if(next){changeGuest(null);if(event==='SIGNED_IN')notify('')}
   setUser(next)
   if(event==='MFA_CHALLENGE_VERIFIED')setTimeout(refresh,0)
  })
  let active=true
  async function handleReturn(){
   let mode
   try{mode=await finishOAuth(supabase)}catch{mode='resume'}
   if(!mode)return
   // Let the initial session settle before opening the dialog.
   await supabase.auth.getSession().catch(()=>{})
   if(active){setPage(route());setAuth(mode)}
  }
  handleReturn()
  return()=>{active=false;subscription.unsubscribe();version.current++}
 },[])
 useEffect(()=>{if(user)refresh()},[user?.id,user?.is_anonymous])
 // A guest may have confirmed their email in a different browser.
 useEffect(()=>{
  if(!user?.is_anonymous)return
  let active=true,busy=false
  async function resumeGuest(){
   const mail=pendingMail()
   if(busy||document.hidden||mail?.mode!=='link'||mail.userId!==user.id)return
   busy=true
   try{
    const {data:{user:verified}}=await supabase.auth.getUser()
    if(!active||verified?.id!==user.id||!verified.email_confirmed_at||verified.is_anonymous)return
    const {data:{session}}=await supabase.auth.refreshSession()
    if(active&&session?.user.id===user.id&&!session.user.is_anonymous){
     clearMail();go('profile');setAuth('reset')
    }
   }catch{}finally{busy=false}
  }
  resumeGuest()
  window.addEventListener('focus',resumeGuest)
  document.addEventListener('visibilitychange',resumeGuest)
  return()=>{active=false;window.removeEventListener('focus',resumeGuest);document.removeEventListener('visibilitychange',resumeGuest)}
 },[user?.id,user?.is_anonymous])
 async function signOut(){
  window.dispatchEvent(new Event('veyro:leave'))
  version.current++;setProfile(null);changeGuest(null);go('home');if(!user)return
  try{
   const {error}=await supabase.auth.signOut({scope:'local'})
   if(error)throw error
   try{sessionStorage.removeItem('veyro:band:'+user.id)}catch{}
   setUser(null)
  }catch{notify('Could not log out. Please reconnect and try again.')}
 }
 const [playing,setPlaying]=useState(false)
 const [origin,setOrigin]=useState(''),[destination,setDestination]=useState('')
 useEffect(()=>{if(page!=='chat'){setOrigin('');setDestination('')}},[page])
 const [photo,setPhoto]=usePicture(user?.id)
 const props={user,photo,setPhoto,signOut,guest:user?null:guest,profile,openAuth:mode=>{window.dispatchEvent(new Event('veyro:leave'));setAuth(mode)},refresh};
 const needsSetup=user&&profile&&!profile.profile?.suspended&&!profile.profile?.onboarded_at&&!auth
 function complete(result,picture){
  if(identity.current!==user.id)return
  version.current++
  setPhoto(picture);setProfile(result);notify('')
 }
 return <div className={!needsSetup&&(page==='chat'||(playing&&page==='tournaments'))?'app room':'app'}><div className="aurora" aria-hidden="true"/><Header {...props} signOut={signOut}/><main>{authError&&<p role="alert" className="notice danger">{authError}</p>}{needsSetup?<Onboarding {...props} key={user.id} complete={complete}/>:page==='chat'?<Chat country={origin} setCountry={setOrigin} pref={destination} setPref={setDestination} key={user?.id||(guest?"guest":"visitor")} {...props}/>:page==='tournaments'?<Tournaments {...props} key={user?.id||'spectator'} setPlaying={setPlaying}/>:page==='profile'?<Profile key={user?.id||"guest"} {...props}/>:page==='premium'?<Premium {...props}/>:page==='discover'?<Discover/>:page==='safety'?<Safety/>:page==='privacy'||page==='terms'?<Legal page={page}/>:page==='admin'?(profile?.admin?<Authenticator key={user.id} admin><Admin profile={profile}/></Authenticator>:<Admin profile={profile}/>):<Home/>}</main>{page!=='chat'&&!playing&&<Footer/>}{auth&&<AccountDialog key={auth} user={user} Logo={Logo} onGuest={enterGuest} mode={auth} setMode={setAuth} close={()=>setAuth(null)} after={()=>{if(page!=='chat'&&page!=='tournaments')go('profile');}}/>}</div>}

