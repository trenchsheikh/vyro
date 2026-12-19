import {useEffect,useRef,useState,useMemo} from 'react'
import {ArrowLeft,ArrowRight,Check} from 'lucide-react'
import {IdentityCard} from './Account'
import {rpc} from './config'
import './onboarding.css'

const topics=["Music","Gaming","Travel","Football","Films","Fitness","Art","Food","Anime","Tech","Fashion","Photography","Books","Basketball","Dance","Comedy","Chess","AI","Business","Nature","Motorsport","Cooking","Languages","Pets","Design","Science","Podcasts","Hiking","TV shows","VR"]
export function readTopics(value=''){
 return topics.filter(t=>value.toLowerCase().split(',').some(x=>x.trim()===t.toLowerCase())).slice(0,3)
}
export function Interests({selected,update,disabled=false}){
 return <fieldset disabled={disabled} className="topic-picker">
  <legend>Pick 3 interests <span aria-live="polite">{selected.length} / 3</span></legend>
  <div>{topics.map(t=>{
    const active=selected.includes(t)
    return <button key={t} type="button" aria-pressed={active} disabled={!active&&selected.length===3}
      onClick={()=>update(active?selected.filter(v=>v!==t):[...selected,t])}>
      {active&&<Check size={14} aria-hidden="true"/>}{t}
    </button>
  })}</div>
 </fieldset>
}
function initials(name){
 const canvas=document.createElement('canvas')
 canvas.width=canvas.height=320
 const ctx=canvas.getContext('2d')
 const gradient=ctx.createLinearGradient(20,0,280,320)
 gradient.addColorStop(0,'#aa8eff');gradient.addColorStop(1,'#4823bd')
 ctx.fillStyle=gradient;ctx.fillRect(0,0,320,320)
 ctx.fillStyle='#fff';ctx.textBaseline='middle';ctx.textAlign='center';ctx.font='bold 132px system-ui'
 ctx.fillText(name.trim().split(/\s+/).slice(0,2).map(word=>Array.from(word)[0]).join('').toUpperCase(),160,155,255)
 return canvas.toDataURL('image/jpeg',.9)
}
export default function Onboarding({user,profile,photo,signOut,complete}){
 const p=profile.profile
 const modal=useRef(null),title=useRef(null)
 const [step,go]=useState(1),[busy,setBusy]=useState(false),[error,tell]=useState('')
 const [name,setName]=useState(p?.display_name&&p.display_name!=='Veyro user'?p.display_name:'')
 const [adult,confirm]=useState(!!p?.age_confirmed_at)
 const [draft,change]=useState(undefined),[avatar,setAvatar]=useState(false)
 const [selected,pick]=useState(()=>readTopics(p?.interests||''))
 const valid=name.trim().length>=2&&name.trim().length<=40&&!/[\p{Cc}\p{Cf}]/u.test(name)
 const picture=useMemo(()=>avatar&&valid?initials(name):draft===undefined?photo:draft,[avatar,valid,name,draft,photo])
 useEffect(()=>{
   const el=modal.current
   el.showModal()
   return ()=>el.close()
 },[])
 useEffect(()=>{modal.current.scrollTop=0;title.current.focus({preventScroll:true})},[step])
 async function submit(e){
  e.preventDefault()
  if(busy||!adult||!valid||!picture)return
  if(step===1){tell('');go(2);return}
  if(selected.length!==3)return
  setBusy(true);tell('')
  try{
   const result=await rpc('complete_onboarding',{username:name.trim(),choices:selected,adult,picture:picture===photo?null:picture})
   if(!result?.profile?.onboarded_at)throw Error('Your profile could not be loaded. Please retry.')
   complete(result,picture)
  }catch(e){tell(e.message);setBusy(false)}
 }
 return <dialog ref={modal} className="member welcome-sheet profile-sheet" aria-labelledby="setup-title" onCancel={e=>e.preventDefault()}>
  <div className="setup-top">
   <span>Veyro</span><small>Step {step} of 2</small>
   <button disabled={busy} onClick={signOut}>{user.is_anonymous?'Leave':'Sign out'}</button>
  </div>
  <div aria-hidden="true" className="step-meter"><i/><i className={step===2?'done':''}/></div>
  <h1 tabIndex={-1} ref={title} id="setup-title">{step===1?'Set up your profile':'What are you into?'}</h1>
  <p>{step===1?'Your matches can see your username and picture.':'Give your matches a conversation starter.'}</p>
  {step===1&&<>
   <label className="username-field">Username<input form="setup-form" required autoComplete="nickname" placeholder="Choose a username" minLength={2} maxLength={40} value={name} onChange={e=>setName(e.target.value)}/></label>
   <IdentityCard draft user={user} p={p} displayName={name.trim()} photo={picture} setPhoto={val=>{change(val);setAvatar(false)}}/>
   {!picture&&<button type="button" className="use-avatar" disabled={!valid} onClick={()=>setAvatar(true)}>Use my initials instead</button>}
  </>}
  <form id="setup-form" onSubmit={submit}>
   {step===1&&!p?.age_confirmed_at&&<label className="check"><input type="checkbox" checked={adult} required onChange={e=>confirm(e.target.checked)}/> I confirm that I am 18 or older.</label>}
   {step===2&&<Interests selected={selected} update={pick} disabled={busy}/>}
   {error&&<p role="alert">{error}</p>}
   <div className="setup-actions">
    {step===2&&<button className="btn secondary" type="button" disabled={busy} onClick={()=>{tell('');go(1)}}><ArrowLeft size={17}/>Back</button>}
    <button className="btn primary" type="submit" disabled={busy||!valid||!picture||!adult||step===2&&selected.length!==3}>
     {busy?'Saving…':step===1?'Continue':'Finish setup'}<ArrowRight size={17}/>
    </button>
   </div>
  </form>
 </dialog>
}