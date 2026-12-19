import {useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {Bell,Eye,Award,X} from 'lucide-react'
import {rpc,countryName,countryFlag} from './config'
import './social.css'

const awards={1:'First impression',5:'Rising star',25:'Crowd favourite'}
function since(stamp){
 const minutes=Math.floor((Date.now()-Date.parse(stamp))/60000)
 if(minutes<1)return 'Now'
 if(minutes<60)return minutes+'m'
 if(minutes<1440)return Math.floor(minutes/60)+'h'
 return Math.floor(minutes/1440)+'d'
}

function Sheet({title,close,children}){
 const dialog=useRef(null)
 useEffect(()=>{
  const el=dialog.current
  el.showModal()
  return ()=>el.close()
 },[])
 return createPortal(<dialog className="social-sheet" ref={dialog} aria-label={title} onCancel={close}
  onClick={e=>{if(e.target===dialog.current)close()}}>
  <section>
   <div className="social-title"><h2>{title}</h2><button onClick={close} aria-label="Close"><X size={19}/></button></div>
   {children}
  </section>
 </dialog>,document.body)
}

export function PeerProfile({peer,matchId,children}){
 const [open,show]=useState(false)
 const [photo,setPhoto]=useState(null)
 const [badges,setBadges]=useState([])
 function visit(){
  show(true)
  setPhoto(null)
  if(matchId)rpc('veyro_account',{op:'visit',value:matchId}).then(info=>{setBadges(info.badges);setPhoto(info.photo)}).catch(()=>setBadges(null))
 }
 return <>
  <button type="button" className="peer-card" aria-label={'View profile of '+peer.display_name} title="Profile visits are visible to your match" onClick={visit}>{children}</button>
  {open&&<Sheet title="Your match" close={()=>show(false)}>
   <div className="profile-view">
    {photo?<img className="match-photo" src={photo} alt=""/>:<b>{peer.display_name.slice(0,1).toUpperCase()}</b>}
    <h3 dir="auto">{peer.display_name}</h3>
    <p>{countryFlag(peer.country)} {countryName(peer.country)}{peer.gender&&peer.gender!=='Hidden'?' · '+peer.gender:''}</p>
    {badges?.map(n=><span key={n}><Award size={18}/>{awards[n]}</span>)}
    <small>{!matchId?'Preview only':badges===null?'Profile activity unavailable.':'Your match can see that you viewed their profile.'}</small>
   </div>
  </Sheet>}
 </>
}

export function Notifications(){
 const [open,show]=useState(false)
 const [items,set]=useState([])
 const [tab,filter]=useState('All')
 const [error,warn]=useState(false)
 const [busy,wait]=useState(false)
 const [retry,reload]=useState(0)
 useEffect(()=>{
  let disposed=false,pending=false
  async function refresh(){
   if(pending||document.hidden)return
   pending=true
   try{
    const events=await rpc('veyro_activity',{mark_read:open})
    if(!disposed){set(events||[]);warn(false)}
   }catch{if(!disposed)warn(true)}
   finally{pending=false;if(!disposed)wait(false)}
  }
  wait(open)
  refresh()
  const id=setInterval(refresh,45000)
  document.addEventListener('visibilitychange',refresh)
  return ()=>{disposed=true;clearInterval(id);document.removeEventListener('visibilitychange',refresh)}
 },[open,retry])
 const visible=items.filter(e=>tab==='All'||(tab==='Badges'?e.badge:e.visitor))
 return <>
  <button type="button" className="social-bell" aria-label="Notifications" onClick={()=>{filter('All');show(true)}}>
   <Bell size={19}/>{!open&&items.some(e=>!e.seen)&&<i/>}
  </button>
  {open&&<Sheet title="Notifications" close={()=>show(false)}>
   <div className="social-tabs">{['All','Profile views','Badges'].map(t=><button key={t} aria-pressed={tab===t} onClick={()=>filter(t)}>{t}</button>)}</div>
   <div className="social-feed" aria-live="polite">
    {busy?<p>Loading…</p>:error?<p>Activity is unavailable. <button onClick={()=>reload(n=>n+1)}>Try again</button></p>:
     visible.length?visible.map(({stamp,seen,visitor,badge},i)=>
      <article key={stamp+i} className={badge?'earned':''}>
       <span>{badge?<Award/>:<Eye/>}</span>
       <div><strong>{badge?awards[badge]:visitor}</strong>
        <p>{badge?'Badge earned for '+badge+(badge===1?' profile visitor.':' distinct profile visitors.'):'Viewed your profile'}</p></div>
       <time dateTime={stamp}>{since(stamp)}{!seen&&<i/>}</time>
      </article>):<p>{tab==='Badges'?'Earn badges when 1, 5 and 25 different people view your profile.':'When a match taps your profile, you’ll see their name here.'}</p>}
   </div>
  </Sheet>}
 </>
}

