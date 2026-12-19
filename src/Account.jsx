import {useState,useRef,useEffect} from 'react'
import {Camera,Diamond,UserRound,X} from 'lucide-react'
import {supabase,rpc} from './config'
import Entry from './Entry'
import {Challenge} from './Access'
import './account.css'

export function AccountDialog({user,mode,setMode,close,after,onGuest,Logo}){
 const [msg,tell]=useState(''),[busy,wait]=useState(false),[token,setToken]=useState(''),[attempt,retry]=useState(0)
 const link=mode==='link',signup=mode==='signup',forgot=mode==='forgot',reset=mode==='reset'
 const challenge=!reset&&!link
 const title=({signup:'Create your account',link:'Save your profile',forgot:'Reset password',reset:'Choose a password',email:'Welcome back'})[mode]
 async function submit(e){
  e.preventDefault()
  const form=new FormData(e.currentTarget),email=form.get('email')?.trim(),password=form.get('password')
  if(reset&&password!==form.get('repeat'))return tell('Passwords do not match.')
  const redirectTo=location.origin+'/',captchaToken=token||undefined,auth=supabase.auth
  wait(true);tell('')
  try{
   const result=reset?await auth.updateUser({password}):
     link?await auth.updateUser({email},{emailRedirectTo:redirectTo}):
     forgot?await auth.resetPasswordForEmail(email,{redirectTo,captchaToken}):
     signup?await auth.signUp({email,password,options:{emailRedirectTo:redirectTo,captchaToken}}):
     await auth.signInWithPassword({email,password,options:{captchaToken}})
   if(result.error)throw result.error
   if(link||forgot||signup&&!result.data.session){
    localStorage.setItem('veyro:mail',JSON.stringify({mode,time:Date.now()}))
    tell('Check your inbox. Open the link in this browser to finish.')
   }else{close();after()}
  }catch(err){tell(err.status===429?'Please wait before trying again.':err.message||'Please try again.')}
  finally{wait(false);setToken('');retry(n=>n+1)}
 }
 return <div className="overlay" onClick={()=>!busy&&close()}><div role="dialog" aria-modal="true" aria-label={title||'Join Veyro'} className="modal" onClick={e=>e.stopPropagation()}>
 <button className="close icon-btn" disabled={busy} onClick={close} aria-label="Close"><X size={18} strokeWidth={1.8} aria-hidden="true"/></button><Logo/>
 {!title?<Entry mode={mode} setMode={setMode} onGuest={onGuest}/>:<>
 <h2>{title}</h2>
 {link&&<p>Verify your email, then set a password. Your guest profile stays with you.</p>}
 {user?.is_anonymous&&mode==='email'&&<p>Signing into an existing account replaces this guest session. Guest data won’t transfer.</p>}
 {!reset&&import.meta.env.VITE_PUBLIC_MAIL!=='true'&&<small>Verification and reset emails are currently limited to the Veyro team.</small>}
 <form onSubmit={submit}>
 {!reset&&<label>Email<input type="email" required name="email" autoComplete="email"/></label>}
 {!forgot&&!link&&<label>Password<input name="password" type="password" minLength={signup||reset?12:1} maxLength={128} placeholder={signup||reset?'At least 12 characters':''} autoComplete={signup||reset?'new-password':'current-password'} required/></label>}
 {reset&&<label>Confirm password<input name="repeat" type="password" autoComplete="new-password" required/></label>}
 {signup&&<label className="check"><input type="checkbox" required/>I am 18 or older and agree to the Terms of Service.</label>}
 {challenge&&<Challenge key={attempt} onToken={setToken}/>}
 <button className="btn primary" disabled={busy||!!(challenge&&import.meta.env.VITE_TURNSTILE_SITE_KEY&&!token)}>{busy?'Please wait…':link?'Verify email':reset?'Save password':forgot?'Send reset link':signup?'Create account':'Sign in'}</button>
 </form>
 {msg&&<div className="notice" role="status">{msg}</div>}
 {!reset&&<div className="modal-switch">
 {mode==='email'&&<><button disabled={busy} onClick={()=>setMode('forgot')}>Forgot password?</button> · <button disabled={busy} onClick={()=>setMode(user?.is_anonymous?'link':'signup')}>Create account</button></>}
 {mode!=='email'&&<button disabled={busy} onClick={()=>setMode('email')}>Sign in instead</button>}
 <p><button disabled={busy} onClick={()=>setMode(user?.is_anonymous?'upgrade':'login')}>Other options</button></p>
 </div>}</>}
 <p style={{fontSize:12,lineHeight:1.5,margin:'16px 0 0'}}>By continuing, you agree to the <a style={{color:'inherit'}} href="/termsofservice" target="_blank" rel="noopener">Terms of Service</a>. Read our <a style={{color:'inherit'}} href="/privacypolicy" target="_blank" rel="noopener">Privacy Policy</a>.</p>
 </div></div>
}

async function picture(file){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>8*1024*1024)throw Error('Choose a JPG, PNG or WebP up to 8 MB.')
 const img=await createImageBitmap(file)
 try{
  const side=Math.min(img.width,img.height),canvas=document.createElement('canvas')
  canvas.width=canvas.height=320
  canvas.getContext('2d').drawImage(img,(img.width-side)/2,(img.height-side)/2,side,side,0,0,320,320)
  const src=canvas.toDataURL('image/jpeg',.83)
  return src.length<=131072?src:canvas.toDataURL('image/jpeg',.55)
 }finally{img.close()}
}
export function usePicture(id){
 const [record,set]=useState({})
 useEffect(()=>{
  let current=true
  if(id)rpc('veyro_account',{op:'photo'}).then(photo=>{if(current)set({id,photo})}).catch(()=>{})
  return ()=>{current=false}
 },[id])
 return [id&&record.id===id?record.photo:null,photo=>set({id,photo})]
}
export function IdentityCard({p,user,openAuth,photo,setPhoto}){
 const file=useRef(),[busy,wait]=useState(false),[msg,tell]=useState('')
 async function change(blob){
  wait(true);tell('')
  try{
   const value=blob?await picture(blob):null
   await rpc('veyro_account',{op:'set_photo',value})
   setPhoto(value)
  }catch(e){tell(e.message)}finally{wait(false)}
 }
 return <div className="panel identity-card">
 <div className="member-line">
 <button className="member-photo" disabled={busy||p?.suspended} onClick={()=>file.current.click()} aria-label="Upload profile photo">
 {photo?<img src={photo} alt=""/>:p?.display_name?.[0]?.toUpperCase()||<UserRound/>}<i><Camera size={16}/></i></button>
 <input hidden type="file" ref={file} accept="image/jpeg,image/png,image/webp" onChange={e=>{const f=e.target.files[0];if(f)change(f);e.target.value=''}}/>
 <div><span className="tag">{user.is_anonymous?'Guest':'Free member'}</span><h2>{p?.display_name||'Your profile'}</h2><small>{user.email||'Only on this browser'}</small></div></div>
 <div className="photo-actions"><button disabled={busy||p?.suspended} onClick={()=>file.current.click()}>{busy?'Saving…':photo?'Change photo':'Add photo'}</button>{photo&&<button disabled={busy} onClick={()=>change(null)}>Remove</button>}</div>
 <small>Photos are square and visible to your current match.</small>
 {msg&&<p role="alert">{msg}</p>}
 {user.is_anonymous&&<button className="btn primary" onClick={()=>openAuth('upgrade')}>Save your profile</button>}
 <div className="member-plan"><Diamond size={17}/> Premium <small>Coming soon</small></div>
 </div>
}
export function Security({signOut,openAuth}){
 const [msg,tell]=useState(''),[busy,wait]=useState(false)
 async function remove(e){
  e.preventDefault();wait(true)
  try{await rpc('veyro_account',{op:'delete',value:new FormData(e.currentTarget).get('confirm')});await signOut()}
  catch(e){tell(e.message);wait(false)}
 }
 return <div className="panel security">
 <h2>Account</h2>
 <button className="btn secondary" onClick={()=>openAuth('reset')}>Set or change password</button>
 <button className="btn secondary" onClick={signOut}>Sign out</button>
 <details><summary>Delete account</summary><form onSubmit={remove}>
 <label>This permanently deletes your login, profile and photo. Type DELETE to confirm.<input name="confirm" required pattern="DELETE" autoComplete="off"/></label>
 <button disabled={busy} className="btn secondary">Permanently delete account</button>
 {msg&&<p role="alert">{msg}</p>}</form></details></div>
}
