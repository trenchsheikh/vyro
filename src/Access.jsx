import {useTheme} from './theme'
import {useEffect,useState,useRef} from 'react'
import {supabase} from './config'

const sitekey=import.meta.env.VITE_TURNSTILE_SITE_KEY
let loading
function loadChallenge(){
 if(window.turnstile)return Promise.resolve(window.turnstile)
 if(!loading)loading=new Promise((resolve,reject)=>{
  const js=document.createElement('script')
  js.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
  js.async=true
  const timer=setTimeout(fail,15000)
  function fail(){
   clearTimeout(timer)
   js.onload=js.onerror=null
   js.remove()
   loading=null
   reject(Error('Security check unavailable'))
  }
  js.onload=()=>{
   if(!window.turnstile?.render)return fail()
   clearTimeout(timer)
   resolve(window.turnstile)
  }
  js.onerror=fail
  document.head.appendChild(js)
 })
 return loading
}
export function Challenge({onToken}){
 const theme=useTheme()
 const root=useRef(null)
 const [failed,setFailed]=useState(false),[attempt,retry]=useState(0)
 useEffect(()=>{
  if(!sitekey||!supabase)return
  let disposed=false,id,widget,timer
  onToken('')
  setFailed(false)
  function fail(){
   if(!disposed){
    clearTimeout(timer)
    onToken('')
    setFailed(true)
   }
   return true
  }
  loadChallenge().then(api=>{
   if(disposed)return
   widget=api
   timer=setTimeout(fail,45000)
   id=widget.render(root.current,{
    sitekey,theme,size:root.current.clientWidth<300?'compact':'flexible',
    retry:'never','refresh-expired':'auto','refresh-timeout':'manual',
    callback:token=>{
     if(disposed)return
     clearTimeout(timer)
     onToken(token)
     setFailed(false)
    },
    'error-callback':fail,'timeout-callback':fail,
    'expired-callback':()=>{
     if(disposed)return
     onToken('')
     clearTimeout(timer)
     timer=setTimeout(fail,30000)
    }
   })
  }).catch(fail)
  return ()=>{
   disposed=true
   clearTimeout(timer)
   if(id!=null)widget.remove(id)
  }
 },[onToken,theme,attempt])
 if(!sitekey||!supabase)return null
 return <div className="security-check">
  <div ref={root}/>
  {failed&&<div role="alert">Verification didn’t finish. Check your connection or content blockers.
   <button type="button" className="btn secondary" onClick={()=>retry(n=>n+1)}>Retry verification</button>
  </div>}
 </div>
}

// Enrol from the account page before a trusted operator grants moderator rights.
export function Authenticator({admin=false,children}){
 const [state,set]=useState('checking'),[factor,save]=useState(null),[code,enter]=useState(''),[error,warn]=useState(''),[busy,lock]=useState(false)
 useEffect(()=>{
  let live=true
  async function read(){
   const {data,error}=await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
   if(error)throw error
   if(!live)return
   if(data.currentLevel==='aal2'){set('verified');return}
   const factors=await supabase.auth.mfa.listFactors()
   if(factors.error)throw factors.error
   if(!live)return
   const totp=factors.data.totp.find(f=>f.status==='verified')
   save(totp);set(totp?'challenge':'setup')
  }
  read().catch(()=>{if(live)set('failed')})
  return ()=>{live=false}
 },[])
 async function enroll(){
  lock(true);warn('')
  try{
   const {data,error}=await supabase.auth.mfa.enroll({factorType:'totp',issuer:'Veyro'})
   if(error)throw error
   save(data);set('challenge')
  }catch{warn('Could not set up an authenticator. Please try again later.')}
  finally{lock(false)}
 }
 async function submit(event){
  event.preventDefault();lock(true);warn('')
  try{
   const {error}=await supabase.auth.mfa.challengeAndVerify({factorId:factor.id,code})
   if(error)throw error
   save(null);set('verified')
  }catch{warn('Verification failed. Check the latest code and retry.')}
  finally{lock(false);enter('')}
 }
 if(admin&&state==='verified')return children
 return <section className={admin?'page narrow':'panel'}>
  <h2>Two-factor authentication</h2>
  {state==='checking'&&<p>Checking your session…</p>}
  {state==='failed'&&<p role="alert">Unable to check your session. Log in again.</p>}
  {state==='verified'&&<p>Verified for this session.</p>}
  {state==='setup'&&(admin?<p>Contact the operator to restore moderator access.</p>:<button className="btn secondary" disabled={busy} onClick={enroll}>Set up authenticator</button>)}
  {state==='challenge'&&<form onSubmit={submit}>
   {factor.totp&&<><p>Scan this code with your authenticator app. Keep it private.</p><img width="200" height="200" alt="Authenticator setup code" src={factor.totp.qr_code}/></>}
   <label>Authenticator code<input autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" required maxLength={6} value={code} onChange={e=>enter(e.target.value)}/></label>
   <button className="btn primary" disabled={busy}>Verify</button>
  </form>}
  {error&&<p role="alert">{error}</p>}
 </section>
}
