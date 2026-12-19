import {saveIntroAge} from './introAge'
import {useState,useEffect} from 'react'
import {ArrowRight,UserRound,Mail} from 'lucide-react'
import {providers,supabase} from './config'
import {guestName,beginOAuth} from './identity'
import {Challenge} from './Access'
import './entry.css'

function Google(){
 return <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true">
 <path fill="#4285F4" d="M23.5 12.3q0-1.3-.2-2.3H12v4.6h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.8q3.6-3.3 3.6-8.9"/>
 <path fill="#34A853" d="M12 24q4.8 0 7.9-2.8l-3.8-3a7.2 7.2 0 0 1-10.8-3.8h-4v3.1A12 12 0 0 0 12 24"/>
 <path fill="#FBBC05" d="M5.3 14.4a7 7 0 0 1 0-4.8V6.5h-4a12 12 0 0 0 0 11z"/>
 <path fill="#EA4335" d="M5.3 9.6A7.1 7.1 0 0 1 12 4.8q2.7 0 4.6 1.8L20 3.2A11.6 11.6 0 0 0 12 0 12 12 0 0 0 1.3 6.5z"/>
 </svg>
}
export default function Entry({mode,setMode,onGuest}){
 const [methods,set]=useState(null),[busy,wait]=useState(false),[error,warn]=useState('')
 const [captcha,token]=useState(''),[attempt,retry]=useState(0)
 const guest=mode==='guest', upgrade=mode==='upgrade'
 useEffect(()=>{
  if(guest)return
  let active=true
  providers().then(data=>{if(active)set(data)}).catch(()=>{if(active)set({})})
  return ()=>{active=false}
 },[guest])
 async function social(provider){
  wait(true)
  try{await beginOAuth(supabase,provider,upgrade)}
  catch{wait(false);warn('Could not start sign-in. Please try again.')}
 }
 async function submit(e){
  e.preventDefault()
  const data=new FormData(e.currentTarget)
  try{
   const name=guestName(data.get('name'),data.get('age'))
   wait(true)
   if(supabase){
    const {data:session,error}=await supabase.auth.signInAnonymously({options:{captchaToken:captcha||undefined,data:{display_name:name,adult:true}}})
    if(error)throw Error(error.status===429?'Too many attempts. Wait before trying again.':'Guest sign-in unavailable. Try again shortly.')
    const age=Number(data.get('age'))
    saveIntroAge(session.user.id,data.has('shareAge')?age:'')
    const band=age<25?'18-24':age<35?'25-34':age<45?'35-44':age<55?'45-54':'55+'
    try{sessionStorage.setItem('veyro:band:'+session.user.id,band);window.dispatchEvent(new Event('veyro:band'))}catch{}
   }
   onGuest(supabase?null:name)
  }catch(err){warn(err.message);wait(false);token('');retry(n=>n+1)}
 }
 return <>
  <h2>{guest?'Your guest profile':upgrade?'Save your profile':'Welcome to Veyro'}</h2>
  <p>{guest?'Choose a name others can see. Your age range helps match you. Your exact age is private unless you share it.':upgrade?'Your name, photo and preferences stay with you. After upgrading, live chat requires separate adult approval.':'18+ only. No account needed to chat.'}</p>
  {guest?<form onSubmit={submit} className="guest-form">
   <label>Display name<input name="name" placeholder="Your first name or nickname" autoComplete="nickname" required maxLength={40}/></label>
   <label>Age<input name="age" placeholder="18+" inputMode="numeric" maxLength={3} autoComplete="off" required/></label>
   {supabase&&<label className="share-intro-age"><input type="checkbox" name="shareAge"/>Show my age to matches in this tab</label>}
   {supabase&&<Challenge key={attempt} onToken={token}/>}
   <button className="btn primary" disabled={busy||!!(supabase&&import.meta.env.VITE_TURNSTILE_SITE_KEY&&!captcha)}>{busy?'Joining…':'Continue as guest'} <ArrowRight size={18}/></button>
   <small>18+ only. Ages are self-reported. Follow the community rules.</small>
  </form>:<div className="entry-options">
   {!upgrade&&<><button className="btn primary" disabled={busy} onClick={()=>setMode('guest')}><UserRound size={18}/>Continue as guest</button>
   <span>or sign in</span></>}
   {['google'].filter(id=>methods?.[id]).map(id=><button key={id} className="btn secondary" disabled={busy||!methods?.[id]} onClick={()=>social(id)}>
    {id==='google'?<Google/>:<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M18.9 2H22l-7.4 8.5L23 22h-6.6l-5.2-6.9L5.1 22H2l7.8-8.9L1.6 2h6.8l4.7 6.3zM17.5 20h1.9L7.3 3.9h-2z"/></svg>}
    Continue with {id==='google'?'Google':'X'}{methods&&!methods[id]&&<small>Unavailable</small>}
   </button>)}
   <button className="btn secondary" disabled={busy} onClick={()=>setMode(upgrade?'link':'email')}><Mail size={18}/>Continue with email</button>
   {upgrade&&<button disabled={busy} onClick={()=>setMode('email')}>Sign into an existing account</button>}
  </div>}
  {error&&<div className="notice" role="alert">{error}</div>}
  {guest&&<p className="modal-switch"><button disabled={busy} onClick={()=>{warn('');setMode('login')}}>Other sign-in options</button></p>}
 </>
}

