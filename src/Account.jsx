import {clearMail} from './identity'
import {useState,useRef,useEffect} from 'react'
import {Camera,UserRound,X} from 'lucide-react'
import {supabase,rpc} from './config'
import Entry from './Entry'
import {Challenge} from './Access'
import './account.css'

export function AccountDialog({user,mode,setMode,close,after,onGuest,Logo}){
 const [msg,tell]=useState(''),[busy,wait]=useState(false),[token,setToken]=useState(''),[attempt,retry]=useState(0)
 const returning=mode==='resume'||mode==='expired'
 const link=mode==='link',signup=mode==='signup',forgot=mode==='forgot',reset=mode==='reset'
 const challenge=!reset&&!link
 const title=({resume:'Finish signing in',expired:'This link didn’t work',signup:'Create your account',link:'Save your profile',forgot:'Reset password',reset:'Choose a password',email:'Welcome back'})[mode]
 const blocked=busy||!!(challenge&&import.meta.env.VITE_TURNSTILE_SITE_KEY&&!token)
 async function submit(e){
  e.preventDefault()
  if(blocked)return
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
    try{localStorage.setItem('veyro:mail',JSON.stringify({mode,time:Date.now(),userId:link?user.id:undefined}))}catch{}
    tell(link?'Check your inbox. Confirm your email, then return here to choose a password.':forgot?'If your account uses email, open the latest reset link in this browser.':'Check your inbox. Open the latest link in this browser or sign in with your password after confirming.')
   }else{clearMail();close();after()}
  }catch(err){tell(err.code==='invalid_credentials'?'Email or password didn’t match. Check your email address, reset your password, or use your original sign-in method.':err.code==='email_not_confirmed'?'Confirm your email using the latest link in your inbox, then sign in.':err.status===429?'Please wait before trying again.':err.message||'Please try again.')}
  finally{wait(false);setToken('');retry(n=>n+1)}
 }
 return <div className="overlay" onClick={()=>!busy&&close()}><div role="dialog" aria-modal="true" aria-label={title||'Join Veyro'} className="modal" onClick={e=>e.stopPropagation()}>
 <button className="close icon-btn" disabled={busy} onClick={close} aria-label="Close"><X size={18} strokeWidth={1.8} aria-hidden="true"/></button><Logo/>
 {!title?<Entry mode={mode} setMode={setMode} onGuest={onGuest}/>:<>
 <h2>{title}</h2>
 {returning&&<p role="status">{mode==='expired'?'The link may have expired or already been used. If you confirmed your email, sign in below.':'If you confirmed your email, sign in with the password you chose to continue.'} Upgrading a guest profile? Return to the original tab to set your password or use Forgot password here.</p>}
 {link&&<p>Verify your email, then set a password. Your guest profile stays with you.</p>}
 {user?.is_anonymous&&mode==='email'&&<p>Signing into an existing account replaces this guest session. Guest data won’t transfer.</p>}
 {!reset&&import.meta.env.VITE_PUBLIC_MAIL!=='true'&&<small>Verification and reset emails are currently limited to the Veyro team.</small>}
 <form onSubmit={submit}>
 {!reset&&<label>Email<input type="email" required name="email" autoComplete="email"/></label>}
 {!forgot&&!link&&<label>Password<input name="password" type="password" minLength={signup||reset?12:1} maxLength={128} placeholder={signup||reset?'At least 12 characters':''} autoComplete={signup||reset?'new-password':'current-password'} required/></label>}
 {reset&&<label>Confirm password<input name="repeat" type="password" autoComplete="new-password" required/></label>}
 {signup&&<label className="check"><input type="checkbox" required/>I agree to the Terms of Service.</label>}
 {challenge&&<Challenge key={attempt} onToken={setToken}/>}
 <button className="btn primary" disabled={blocked}>{busy?'Please wait…':link?'Verify email':reset?'Save password':forgot?'Send reset link':signup?'Create account':'Sign in'}</button>
 </form>
 {msg&&<div className="notice" role="status">{msg}</div>}
 {!reset&&<div className="modal-switch">
 {(mode==='email'||returning)&&<><button disabled={busy} onClick={()=>setMode('forgot')}>Forgot password?</button> · <button disabled={busy} onClick={()=>setMode(user?.is_anonymous?'link':'signup')}>Create account</button></>}
 {mode!=='email'&&!returning&&<button disabled={busy} onClick={()=>setMode('email')}>Sign in instead</button>}
 <p><button disabled={busy} onClick={()=>setMode(user?.is_anonymous?'upgrade':'login')}>Other options</button></p>
 </div>}</>}
 <p style={{fontSize:12,lineHeight:1.5,margin:'16px 0 0'}}>By continuing, you agree to the <a style={{color:'inherit'}} href="/termsofservice" target="_blank" rel="noopener">Terms of Service</a>. Read our <a style={{color:'inherit'}} href="/privacypolicy" target="_blank" rel="noopener">Privacy Policy</a>.</p>
 </div></div>
}

function CropPhoto({image,close,save,busy,msg}){
 const dialog=useRef(null),canvas=useRef(null),drag=useRef(null)
 const [frame,setFrame]=useState({x:0,y:0,zoom:1})
 const side=Math.min(image.width,image.height)
 function move(x,y,zoom){
  const bound=d=>Math.max(0,(d-side/zoom)/2)
  const clamp=(n,d)=>Math.max(-bound(d),Math.min(n,bound(d)))
  setFrame({x:clamp(x,image.width),y:clamp(y,image.height),zoom})
 }
 useEffect(()=>{
  const el=dialog.current
  el.showModal()
  return ()=>el.close()
 },[])
 useEffect(()=>{
  const ctx=canvas.current.getContext('2d'),size=side/frame.zoom
  ctx.fillStyle='#171422'
  ctx.fillRect(0,0,320,320)
  ctx.drawImage(image,(image.width-size)/2+frame.x,(image.height-size)/2+frame.y,size,size,0,0,320,320)
 },[image,frame,side])
 function start(e){
  if(!e.isPrimary||busy)return
  e.currentTarget.setPointerCapture(e.pointerId)
  drag.current={left:e.clientX,top:e.clientY,...frame}
 }
 function pan(e){
  const d=drag.current
  if(!d||!e.currentTarget.hasPointerCapture(e.pointerId))return
  const scale=side/d.zoom/e.currentTarget.clientWidth
  move(d.x+(d.left-e.clientX)*scale,d.y+(d.top-e.clientY)*scale,d.zoom)
 }
 function apply(){
  const ctx=canvas.current.getContext('2d')
  ctx.save()
  ctx.beginPath()
  ctx.rect(0,0,320,320)
  ctx.arc(160,160,160,0,Math.PI*2)
  ctx.fill('evenodd')
  ctx.restore()
  let value=canvas.current.toDataURL('image/jpeg',.86)
  if(value.length>131072)value=canvas.current.toDataURL('image/jpeg',.55)
  save(value)
 }
 return <dialog ref={dialog} className="crop-dialog" aria-label="Adjust photo" onCancel={e=>{e.preventDefault();if(!busy)close()}}>
  <h2>Adjust photo</h2>
  <small>Drag to reposition. Only the circle will be shared.</small>
  <canvas ref={canvas} width="320" height="320" tabIndex={0} aria-label="Move photo with arrow keys"
   onPointerDown={start} onPointerMove={pan} onLostPointerCapture={()=>{drag.current=null}}
   onKeyDown={e=>{
    const delta={ArrowLeft:[1,0],ArrowRight:[-1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[e.key]
    if(!delta||busy)return
    e.preventDefault()
    const step=side/frame.zoom/40
    move(frame.x+delta[0]*step,frame.y+delta[1]*step,frame.zoom)
   }}/>
  <label>Zoom<input type="range" min="1" max="5" step=".01" value={frame.zoom} disabled={busy} onChange={e=>move(frame.x,frame.y,Number(e.target.value))}/></label>
  {msg&&<p role="alert">{msg}</p>}
  <div className="member-buttons"><button className="btn secondary" disabled={busy} onClick={close}>Cancel</button>
   <button className="btn primary" disabled={busy} onClick={apply}>{busy?'Saving…':'Use photo'}</button></div>
 </dialog>
}
export function usePicture(id){
 const [record,set]=useState({})
 useEffect(()=>{
  let current=true
  if(id)rpc('veyro_account',{op:'photo'}).then(photo=>{if(current)set(old=>old.id===id?old:{id,photo})}).catch(()=>{})
  return ()=>{current=false}
 },[id])
 return [id&&record.id===id?record.photo:null,photo=>set({id,photo})]
}
export function IdentityCard({displayName,p,user,openAuth,photo,setPhoto,draft=false}){
 const file=useRef(),[busy,wait]=useState(false),[msg,tell]=useState('')
 const [image,crop]=useState(null)
 useEffect(()=>()=>image?.close(),[image])
 async function choose(file){
  tell('')
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>8*1024*1024)return tell('Choose a JPG, PNG or WebP up to 8 MB.')
  wait(true)
  try{crop(await createImageBitmap(file))}catch{tell('Unable to open this photo. Try a different image.')}finally{wait(false)}
 }
 async function change(value){
  wait(true);tell('')
  try{
   if(!draft)await rpc('veyro_account',{op:'set_photo',value})
   setPhoto(value);crop(null)
  }catch(e){tell(e.message)}finally{wait(false)}
 }
 return <div className="identity-card">
 <div className="member-line">
 <button className="member-photo" disabled={busy||p?.suspended} onClick={()=>file.current.click()} aria-label="Upload profile photo">
 {photo?<img src={photo} alt=""/>:displayName?.[0]?.toUpperCase()||<UserRound/>}<i><Camera size={16}/></i></button>
 <input hidden type="file" ref={file} accept="image/jpeg,image/png,image/webp" onChange={e=>{const f=e.target.files[0];if(f)choose(f);e.target.value=''}}/>
 <div><h2>{draft?'Profile picture':displayName||'Your profile'}</h2>
 <div className="photo-actions"><button disabled={busy||p?.suspended} onClick={()=>file.current.click()}>{busy?'Saving…':photo?'Change photo':'Add photo'}</button>{photo&&<button disabled={busy} onClick={()=>change(null)}>Remove</button>}</div>
 </div></div>
 {image&&<CropPhoto {...{image,msg,busy}} close={()=>{crop(null);tell('')}} save={change}/>}
 {!image&&msg&&<p role="alert">{msg}</p>}
 {!draft&&user.is_anonymous&&<button className="btn primary" onClick={()=>openAuth('upgrade')}>Save your profile</button>}

 </div>
}
export function DeleteAccount({signOut}){
 const [msg,tell]=useState(''),[busy,wait]=useState(false)
 async function remove(e){
  e.preventDefault();wait(true)
  try{await rpc('veyro_account',{op:'delete',value:new FormData(e.currentTarget).get('confirm')});await signOut()}
  catch(e){tell(e.message);wait(false)}
 }
 return <div className="security delete-account">
 <details><summary>Delete account</summary><form onSubmit={remove}>
 <label>This permanently deletes your login, profile and photo. This cannot be undone. Type DELETE to confirm.<input name="confirm" required pattern="DELETE" autoComplete="off"/></label>
 <button disabled={busy} className="btn secondary">Permanently delete account</button>
 {msg&&<p role="alert">{msg} {msg.includes('manual review')&&<a href="mailto:support@veyrochat.com">Contact support</a>}</p>}</form></details></div>
}

export function Security({signOut,openAuth}){
 return <div className="panel security">
 <h2>Account</h2>
 <button className="btn secondary" onClick={()=>openAuth('reset')}>Set or change password</button>
 <button className="btn secondary" onClick={signOut}>Sign out</button>
 </div>
}
