import {useEffect,useRef,useState} from 'react'
import {Globe,MapPin,Search,Check,ChevronDown,X} from 'lucide-react'
import {countries,regions,countryName,countryFlag} from './config'

export default function Location({country,setCountry,pref,setPref,premium,band,setBand,age,setAge,introAge,changeIntroAge}){
 const box=useRef(null),lookup=useRef(null)
 const [tab,select]=useState(''),[query,filter]=useState(''),[notice,status]=useState('')
 const [pending,wait]=useState(false)
 const bands=['18-24','25-34','35-44','45-54','55+']
 const upgrade=()=>{close();location.hash='premium'}
 const options=bands.map(b=><option key={b}>{b}</option>)
 const place=code=>!code?'🌐 Worldwide':regions.includes(code)?'🌐 '+code:countryFlag(code)+' '+countryName(code)
 const choices=[['','Worldwide','','🌐'],...(premium?regions.map(r=>[r,r,'','🌐']):[]),...countries.filter(c=>c[0]!=='OTHER')]
 useEffect(()=>{
  if(tab)box.current.showModal()
  return ()=>lookup.current?.abort()
 },[tab])
 function close(){
  lookup.current?.abort()
  lookup.current=null
  wait(false);status('');filter('');select('')
  box.current.close()
 }
 async function locate(){
  const controller=lookup.current=new AbortController()
  const timeout=setTimeout(()=>controller.abort(),8500)
  wait(true)
  try{
   const r=await fetch('/api/location',{method:'POST',headers:{'X-Veyro-Location':'allow'},signal:controller.signal,cache:'no-store'})
   if(!r.ok)throw Error()
   const data=await r.json()
   if(lookup.current!==controller)return
   if(!countries.some(c=>c[0]===data.country&&c[0]!=='OTHER'))throw Error()
   setCountry(data.country);close()
  }catch{
   if(lookup.current===controller){setCountry('');status('Location unavailable. You appear as Worldwide.');wait(false)}
  }finally{clearTimeout(timeout)}
 }
 return <>
 <div className="locations">
  <button aria-label="Location" onClick={()=>select('origin')}><span><MapPin size={15}/>Location</span><strong>{place(country)}</strong><ChevronDown size={16}/></button>
  <button aria-label="Match with" onClick={()=>select('target')}><span><Globe size={15}/>Match with</span><strong>{place(pref)}{age&&premium?' · '+age:''}</strong><ChevronDown size={16}/></button>
 </div>
 <dialog className="geo" ref={box} aria-labelledby="geo-title" onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===box.current)close()}}>
 <div className="geo-inner">
  <div className="geo-head"><h2 id="geo-title">{tab==='origin'?'Your location':'Match with'}</h2><button aria-label="Close location" onClick={close}><X size={19}/></button></div>
  {tab==='origin'?<>
   <p>Use your IP address to estimate your country and show it to your match. Your exact location stays private. VPNs can affect the result.</p>
   {notice&&<p role="status">{notice}</p>}
   <button className="btn primary" onClick={locate} disabled={pending}><MapPin size={18}/>{pending?'Checking…':'Allow country lookup'}</button>
   <button className="btn secondary" onClick={()=>{setCountry('');close()}}>Stay Worldwide</button>
  </>:<>
   <div className="age-options">
    <label>My age range<select value={band} onChange={e=>setBand(e.target.value)}><option value="">Private</option>{options}</select></label>
    {premium?<label>Match ages<select value={age} onChange={e=>setAge(e.target.value)}><option value="">Any adult</option>{options}</select></label>:<button className="btn secondary" onClick={upgrade}>Age range ✦</button>}
   </div>
   <label className="intro-age">Age shown on calls in this tab
    <select aria-label="Age shown on calls" value={introAge} onChange={e=>changeIntroAge(e.target.value)}>
     <option value="">Private</option>{Array.from({length:103},(_,i)=><option key={i}>{18+i}</option>)}
    </select>
   </label>
   {premium&&<button className="btn primary" onClick={close}>Done</button>}
   {!premium&&<p>Worldwide is free. Choose a country with Premium.</p>}
   <label className="geo-search"><Search size={18}/><input aria-label="Search countries" type="search" placeholder="Search countries" value={query} onChange={e=>filter(e.target.value)}/></label>
   <div className="geo-list">{choices.filter(([code,name])=>(name+' '+code).toLowerCase().includes(query.toLowerCase().trim())).map(([code,name,,flag])=>
    <button key={code} aria-pressed={code===pref} onClick={()=>{if(code&&!premium)return upgrade();setPref(code);close()}}><span aria-hidden="true">{flag}</span>{name}{code===pref&&<Check size={17}/>}</button>)}
   <p>No locations found</p></div>
  </>}
 </div></dialog>
 </>
}
