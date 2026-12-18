import Tournaments from './Tournaments'
import {Sun,Moon} from 'lucide-react'
import {useTheme,toggleTheme} from './theme'
import Entry from './Entry'
import {finishOAuth} from './identity'
import {Authenticator,Challenge} from './Access'
import {useEffect,useRef,useState} from 'react';
import {ArrowRight,Shuffle,Camera,CameraOff,Check,ChevronDown,ChevronRight,Compass,Diamond,Earth,Flag,Globe,Heart,LockKeyhole,Menu,MessageCircle,Mic,MicOff,MoreHorizontal,PhoneOff,ScanFace,Shield,ShieldCheck,Sparkles,UserRound,Users,Video,VideoOff,X,Zap} from 'lucide-react';
import {supabase,countries,regions,countryFlag,countryName,premiumPrice} from './config.js';
import {api} from './api.js';
import Chat from './Chat.jsx';

const route=()=>location.hash.slice(1).split('?')[0]||'home';
const go=page=>{location.hash=page;window.scrollTo({top:0,behavior:'instant'});};
import {Notifications} from './Social'
import './stage.css'
function XLink(){
 return <a className="x-social" href="https://x.com/veyrochat" target="_blank" rel="noopener noreferrer" aria-label="Veyro on X"><svg viewBox="0 0 24 24" width="17" fill="currentColor" aria-hidden="true"><path d="M18.9 2H22l-7.65 8.74L23.35 22h-7.04l-5.52-7.21L4.47 22H1.36l7.98-9.12L.7 2h7.22l5 6.61zm-1.1 18h1.94L6.87 3.88H4.8z"/></svg></a>
}
const Logo=()=> <button className="logo" onClick={()=>go('home')} aria-label="Veyro home"><img src="/veyro.webp" alt=""/><span>Veyro</span></button>;
const Button=({children,secondary=false,className='',...props})=><button className={`btn ${secondary?'secondary':'primary'} ${className}`} {...props}>{children}</button>;
function Header({guest,user,profile,openAuth,signOut}){
 const light=useTheme()==="light"
 const [menu,setMenu]=useState(false);
 useEffect(()=>{const close=()=>setMenu(false);const key=e=>{if(e.key==='Escape')close()};window.addEventListener('hashchange',close);window.addEventListener('keydown',key);return()=>{window.removeEventListener('hashchange',close);window.removeEventListener('keydown',key)}},[]);
 return <header><div className="nav" onClick={e=>{if(!e.target.closest('.menu'))setMenu(false)}}><Logo/>
 <nav className={menu?'open':''}>{['Home','Discover','Premium','Tournaments',...(profile?.admin?['Admin']:[])].map(x=><button key={x} aria-current={route()===x.toLowerCase()?'page':undefined} onClick={()=>go(x.toLowerCase())}>{x}</button>)}</nav>
 <div className="nav-actions"><button className="theme-switch" type="button" role="switch" aria-checked={light} aria-label="Light mode" title={light?"Switch to dark mode":"Switch to light mode"} onClick={toggleTheme}><Sun size={15}/><Moon size={15}/></button>{route()==='home'&&<XLink/>}{user&&<Notifications key={user.id}/>}{guest?<><span className="guest-name">{guest}</span><button className="login" onClick={()=>openAuth('login')}>Sign in</button><Button secondary onClick={signOut}>Leave</Button></>:user?<><button className="profile-link" aria-label="Profile" onClick={()=>go('profile')}><UserRound size={17}/><span>{profile?.profile?.display_name||'Profile'}</span></button><Button secondary onClick={signOut}>Log out</Button></>:<><button className="login" onClick={()=>openAuth('login')}>Sign in</button><Button onClick={()=>openAuth('guest')}>Guest</Button></>}<button className="icon-btn menu" aria-label="Menu" aria-expanded={menu} onClick={()=>setMenu(!menu)}>{menu?<X/>:<Menu/>}</button></div></div></header>
}
function Footer(){return <footer><Logo/><div className="footer-links"><XLink/>{['Tournaments','Privacy','Terms','Premium'].map(x=><button key={x} onClick={()=>go(x.toLowerCase())}>{x}</button>)}</div><span>© {new Date().getFullYear()} Veyro</span></footer>}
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
 <p>One-to-one video chat. A new face with every hello.</p>
 <div className="start"><Button onClick={()=>go('chat')}><Video fill="currentColor" size={21}/>Start video chat</Button><Button secondary onClick={()=>go('premium')}><Diamond size={20}/>Premium</Button></div>
 <button className="rules" onClick={()=>go('safety')}><ShieldCheck size={17}/>18+ only <i/> Community guidelines <ChevronRight size={14}/></button></div>
 <button className="down" aria-label="Scroll to conversation starters" onClick={()=>document.getElementById('starters').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})}><ChevronDown/></button></section>
 <section id="starters"><div><h2>Need an opener?</h2><button className="shuffle" onClick={()=>choose((topic+1)%topics.length)}><Shuffle size={18}/>Another question</button></div>
 <blockquote aria-live="polite"><span key={topic}>“{topics[topic]}”</span></blockquote></section></>
}
function AuthModal({onGuest,mode,setMode,close,after}){const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[adult,setAdult]=useState(false);const signup=mode==='signup'
 const [captcha,token]=useState(''),[attempt,retry]=useState(0)
 const requiresCaptcha=!!(supabase&&import.meta.env.VITE_TURNSTILE_SITE_KEY)
 const closed=signup&&supabase&&import.meta.env.VITE_ALLOW_SIGNUP!=='true'

 async function submit(e){e.preventDefault();setMessage('');if(!supabase){setMessage('Account services are not configured yet. Please try again once Veyro is connected.');return;}if(closed||requiresCaptcha&&!captcha)return;if(signup&&!adult){setMessage('Please confirm you are at least 18.');return;}setBusy(true);try{const result=signup?await supabase.auth.signUp({email,password,options:{emailRedirectTo:location.origin+'/',captchaToken:captcha||undefined}}):await supabase.auth.signInWithPassword({email,password,options:{captchaToken:captcha||undefined}});if(result.error)throw result.error;if(!result.data.session){setMessage('Check your inbox to confirm your email, then log in.');return;}after();close();}catch(e){setMessage(e.message);token('');retry(n=>n+1);}finally{setBusy(false);}}
 return <div className="overlay" onClick={close}><div className="modal" onClick={e=>e.stopPropagation()} role="dialog" aria-modal="true" aria-label={signup?'Sign up':mode==='guest'?'Guest profile':'Sign in'}><button className="close icon-btn" onClick={close} aria-label="Close"><X/></button><Logo/>{mode==='guest'||mode==='login'?<Entry mode={mode} setMode={setMode} onGuest={onGuest}/>:<><h2>{signup?'Join Veyro.':'Welcome back.'}</h2><p>{signup?(closed?'Email registration':'Create your free Veyro account.'):'Log in to continue discovering.'}</p>{closed?<div role="status" className="notice">Email registration is invite-only. You can still join as a guest.</div>:<form onSubmit={submit}><label>Email<input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Password<input type="password" required minLength={signup?12:1} maxLength={128} autoComplete={signup?'new-password':'current-password'} value={password} onChange={e=>setPassword(e.target.value)}/></label>{signup&&<label className="check"><input type="checkbox" checked={adult} onChange={e=>setAdult(e.target.checked)} required/> I am 18 or older and agree to the community rules.</label>}<Challenge key={attempt} onToken={token}/><Button disabled={busy||requiresCaptcha&&!captcha}>{busy?'Please wait…':signup?'Create account':'Log in'} <ArrowRight size={17}/></Button></form>}{message&&<div className="notice" role="status">{message}</div>}<p className="modal-switch">{signup?'Already have an account?':'New to Veyro?'} <button onClick={()=>{setMode(signup?'email':'signup');setMessage('');token('');retry(n=>n+1);setPassword('')}}>{signup?'Log in':'Sign up'}</button></p><p className="modal-switch"><button onClick={()=>{setMode('login');setPassword('');setMessage('');token('')}}>Other sign-in options</button></p></>}</div></div>}
function Profile({profile,user,refresh,openAuth}){const p=profile?.profile;const [name,setName]=useState(p?.display_name||''),[country,setCountry]=useState(p?.country||'GB'),[language,setLanguage]=useState(p?.language||'English'),[interests,setInterests]=useState(p?.interests||''),[adult,setAdult]=useState(!!p?.age_confirmed_at),[msg,setMsg]=useState(''),[appeal,setAppeal]=useState(''),[busy,setBusy]=useState(false);useEffect(()=>{if(p){setName(p.display_name);setCountry(p.country);setLanguage(p.language);setInterests(p.interests);setAdult(true);}},[p?.user_id,p?.updated_at]);
 async function save(e){e.preventDefault();setBusy(true);setMsg('');try{await api('save_profile',{display_name:name,country,language,interests,adult});await refresh();setMsg('Profile saved.');}catch(e){setMsg(e.message);}finally{setBusy(false);}}
 if(!user)return <Empty icon={UserRound} title="Your profile" text="Sign in to manage your account and preferences." action={()=>openAuth('login')} label="Log in"/>;
 return <section className="page narrow"><h1>Your profile</h1><p className="sub">Make your conversations more personal.</p><div className="panel"><div className="profile-heading"><div className="avatar"><UserRound size={38}/></div><div><h3>{p?.display_name||'Your Veyro account'}</h3><p>{user.email}</p><span className="tag">{profile?.premium?'Premium':'Free member'}</span></div></div>{p?.suspended?<><div className="notice danger">Your account is suspended. You may submit an appeal.</div><label>Appeal<textarea value={appeal} onChange={e=>setAppeal(e.target.value)} maxLength={1000}/></label><Button onClick={async()=>{try{await api('appeal',{details:appeal});setMsg('Appeal submitted.');setAppeal('')}catch(e){setMsg(e.message)}}}>Submit appeal</Button></>:<form onSubmit={save}><label>Display name<input required minLength={2} maxLength={40} value={name} onChange={e=>setName(e.target.value)}/></label><label>Country<select value={country} onChange={e=>setCountry(e.target.value)}>{countries.map(c=><option key={c[0]} value={c[0]}>{c[3]} {c[1]}</option>)}</select></label><label>Language<input required maxLength={50} value={language} onChange={e=>setLanguage(e.target.value)}/></label><label>Interests (optional)<input placeholder="Travel, music, gaming…" maxLength={160} value={interests} onChange={e=>setInterests(e.target.value)}/></label><label className="check"><input type="checkbox" checked={adult} required onChange={e=>setAdult(e.target.checked)}/> I confirm that I am 18 or older.</label><Button disabled={busy}>{busy?'Saving…':'Save profile'}</Button></form>}{msg&&<div className="notice" role="status">{msg}</div>}<div className="notice"><Shield size={18}/> {p?.guest_declared?'Age self-declared. You must be at least 18.':p?.age_verified_at?'Age verified.':'Adult verification is required before live matching. Beta access is enabled by the Veyro team after verification.'}</div>{(import.meta.env.RELAY_UNAVAILABLE||profile?.matching_enabled===false)&&<p className="notice">Live matching is paused.</p>}<Button secondary onClick={()=>go('chat')}>Go to chat <ArrowRight size={16}/></Button></div>{!profile?.admin&&!user.is_anonymous&&<Authenticator/>}</section>}
function Empty({icon:Icon,title,text,action,label}){return <section className="page empty"><div className="feature-icon"><Icon size={32}/></div><h1>{title}</h1><p>{text}</p>{action&&<Button onClick={action}>{label}<ArrowRight size={17}/></Button>}</section>}
function Discover(){return <section className="page"><div className="section-heading"><h1>Discover the world.</h1><p>Every connection starts with a hello.</p></div><div className="discover-card"><Globe size={48}/><h2>Let the world surprise you.</h2><p>Enter your name and age to chat as a guest.</p><Button onClick={()=>go('chat')}><MessageCircle size={19}/> Start video chat <ArrowRight size={18}/></Button></div></section>}
const benefits=['Worldwide random matching','Video and text chat','Report and block anytime'];
function Premium({profile}){return <section className="page premium-page"><div className="section-heading"><span className="eyebrow"><Diamond size={16}/> Veyro Premium</span><h1>Make every connection <span>count.</span></h1><p>Worldwide chat stays free. Upgrade only if you want more control over who you meet.</p></div><div className="plans"><article className="plan"><h2>Free</h2><div className="price">£0 <small>/ forever</small></div><p>Meet someone new, anywhere.</p><ul>{benefits.map(x=><li key={x}><Check size={19}/>{x}</li>)}</ul><Button secondary onClick={()=>go('chat')}>Start video chat</Button></article><article className="plan featured"><div className="plan-top"><h2><Diamond size={23}/> Premium</h2><span className="tag">More choice</span></div><div className="price">{premiumPrice||'Coming soon'} {premiumPrice&&<small>/ month</small>}</div><p>Choose where your next conversation takes you.</p><ul>{['Unlimited messages','Global Match Pass · Choose any country','Age range preferences','Ad-free experience'].map(x=><li key={x}><Check size={19}/>{x}</li>)}</ul><Button disabled>{profile?.premium?'Premium active':'Membership not yet available'} <LockKeyhole size={16}/></Button><p className="small-print">Subscriptions are not yet open. No payment is taken.</p></article></div></section>}
const safetyItems=[['Adults only','Veyro is intended for people aged 18 and over. Guest ages are self-reported. Report anyone you suspect is under 18.'],['You are always in control','End a chat immediately, skip a conversation, or block someone you do not want to meet again.'],['Report anything unsafe','Use the flag button in the chat. Choose a reason. Use Block separately to prevent another match.'],['Respect others','No harassment, hate, threats, sexual content, scams or sharing another person’s private information.']];
function Safety(){return <section className="page"><div className="section-heading"><div className="feature-icon centered"><ShieldCheck size={30}/></div><h1>Safety comes first.</h1><p>Participants can join without proving their age. Leave immediately if you feel uncomfortable.</p></div><div className="feature-grid safety-grid">{safetyItems.map(([h,t])=><article className="feature-card" key={h}><h3>{h}</h3><p>{t}</p></article>)}</div><div className="panel faq"><h2>Frequently asked questions</h2>{[['Is Veyro free?','Worldwide random matching is free. Country, region and age range preferences require Premium.'],['Who can see my messages?','Messages are shared with your match. They can take screenshots, so keep private information to yourself.'],['What happens if I report someone?','Your report is saved for review. Block separately to end the call and prevent another match with that account.'],['How do I appeal a suspension?','Open your account profile and submit an appeal for review.']].map(([q,a])=><details key={q}><summary>{q}<ChevronDown size={17}/></summary><p>{a}</p></details>)}</div></section>}
function Legal({page}){const privacy=page==='privacy';return <section className="page narrow"><h1>{privacy?'Privacy':'Terms of use'}</h1><div className="notice">Pre-launch draft — not a final legal policy. Public launch requires specialist review and operator/contact details.</div><div className="panel legal">{privacy?<><h2>Information we use</h2><p>Country sharing is optional. If you allow it, Veyro estimates your country from your IP address and shares that country with your match. Guest sessions can persist on this browser until you log out. Your exact age is checked on your device and discarded. A broad age range may be used for matching. Opening a match’s profile sends them a visit notification with your display name. We keep the latest 50 distinct visitors per account and award badges at 1, 5 and 25 visitors. A guest session can store your display name and adult declaration for matching. Veyro uses account details, self-reported profile information, matching status, text messages and safety reports to operate the service. Live messages are stored temporarily for delivery and removed during subsequent matching activity after 15 minutes. Video and audio use WebRTC. Veyro does not record calls. Live calls use a relay and temporary connection data. Other participants may record their screen. Two-tab previews stay in this browser. Report and block records support safety.</p><h2>Your choices</h2><p>Leave a chat, report or block someone, and log out. Account deletion and data-rights requests will need an operator support contact before launch.</p></>:<><h2>Eligibility and conduct</h2><p>Veyro is for adults aged 18 and older. Respect other members and do not harass, impersonate, spam, share sexual content or distribute private information.</p><h2>Membership</h2><p>Worldwide random chat is free. Premium billing is not currently open. Price, renewal, cancellation and refund terms must be displayed before any checkout is enabled.</p><h2>Moderation</h2><p>Accounts may be suspended where safety reports warrant action. Suspended users can submit an appeal through their profile.</p></>}</div></section>}
function Admin({profile}){const [data,setData]=useState({reports:[],appeals:[]}),[msg,setMsg]=useState('');const seq=useRef(0)
 async function load(){
  const current=++seq.current
  try{const next=await api('admin_list');if(seq.current===current){setData(next);setMsg('')}}
  catch(e){if(seq.current===current){setData({reports:[],appeals:[]});setMsg(e.message)}}
 }useEffect(()=>{if(profile?.admin){load();const timer=setInterval(load,30000);return()=>{seq.current++;clearInterval(timer)}}},[profile?.admin]);if(!profile?.admin)return <Empty icon={LockKeyhole} title="Restricted area" text="Only authorized Veyro moderators can access this area."/>;async function review(action,payload){try{await api(action,payload);await load();}catch(e){seq.current++;setData({reports:[],appeals:[]});setMsg(e.message);}}
return <section className="page"><div className="section-heading"><h1>Moderation dashboard</h1><p>Review safety reports and suspension appeals.</p></div><div className="panel"><div className="section-title"><h2>Reports ({data.reports.length})</h2><Button secondary onClick={load}>Refresh</Button></div>{data.reports.length===0&&<p>No reports in the queue.</p>}{data.reports.map(r=><div className="report-row" key={r.id}><div><strong>{r.reason}</strong><p>{r.details||'No extra details'}</p><small>{new Date(r.created_at).toLocaleString()} · {r.status}</small><small>Subject: {r.subject}</small></div>{r.status==='open'&&<div className="inline-buttons"><Button secondary onClick={()=>review('admin_review',{id:r.id,status:'resolved'})}>Resolve</Button><Button onClick={()=>{if(confirm('Suspend this user?'))review('admin_review',{id:r.id,status:'suspended'})}}>Suspend</Button></div>}</div>)}</div><div className="panel"><h2>Appeals ({data.appeals.length})</h2>{data.appeals.length===0&&<p>No appeals.</p>}{data.appeals.map(a=><div className="report-row" key={a.id}><div><p>{a.details}</p><small>{a.user_id} · {a.decision||'pending'}</small></div>{!a.reviewed_at&&<div className="inline-buttons"><Button secondary onClick={()=>review('admin_appeal',{id:a.id,decision:'upheld'})}>Uphold</Button><Button onClick={()=>review('admin_appeal',{id:a.id,decision:'reinstated'})}>Reinstate</Button></div>}</div>)}</div>{msg&&<p className="notice">{msg}</p>}</section>}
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
   const next=await api('profile')
   if(id===identity.current&&epoch===version.current)setProfile(next)
  }catch{if(epoch===version.current)setProfile(null)}
 }
 useEffect(()=>{
  if(!supabase)return
  const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
   const next=session?.user||null,id=next?.id||null
   if(id!==identity.current){
    identity.current=id;version.current++
    setProfile(null);setAuth(null);notify('')
   }
   if(next)changeGuest(null)
   setUser(next)
   if(event==='MFA_CHALLENGE_VERIFIED')setTimeout(refresh,0)
  })
  finishOAuth(supabase).catch(()=>notify('Sign-in could not be completed. Please try again.'))
  return()=>{subscription.unsubscribe();version.current++}
 },[])
 useEffect(()=>{if(user)refresh()},[user?.id])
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
 const props={user,guest:user?null:guest,profile,openAuth:mode=>{window.dispatchEvent(new Event('veyro:leave'));setAuth(mode)},refresh};
 return <div className={page==='chat'||(playing&&page==='tournaments')?'app room':'app'}><div className="aurora" aria-hidden="true"/><Header {...props} signOut={signOut}/><main>{authError&&<p role="alert" className="notice danger">{authError}</p>}{page==='chat'?<Chat country={origin} setCountry={setOrigin} pref={destination} setPref={setDestination} key={user?.id||(guest?"guest":"visitor")} {...props}/>:page==='tournaments'?<Tournaments {...props} key={user?.id||'spectator'} setPlaying={setPlaying}/>:page==='profile'?<Profile key={user?.id||"guest"} {...props}/>:page==='premium'?<Premium {...props}/>:page==='discover'?<Discover/>:page==='safety'?<Safety/>:page==='privacy'||page==='terms'?<Legal page={page}/>:page==='admin'?(profile?.admin?<Authenticator key={user.id} admin><Admin profile={profile}/></Authenticator>:<Admin profile={profile}/>):<Home/>}</main>{page!=='chat'&&!playing&&<Footer/>}{auth&&<AuthModal onGuest={enterGuest} mode={auth} setMode={setAuth} close={()=>setAuth(null)} after={()=>{if(page!=='chat'&&page!=='tournaments')go('profile');}}/>}</div>}
