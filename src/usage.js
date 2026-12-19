import {supabase} from './config'
let token='',tab=''
export function track(event){
 if(!tab||document.visibilityState==='hidden'&&event!=='exit')return
 const route=location.hash.slice(1).split('?')[0]||'home'
 const page=['home','profile','chat','tournaments','premium','safety','privacy','terms'].includes(route)?route:'other'
 const headers={'Content-Type':'application/json'}
 if(token)headers.Authorization='Bearer '+token
 fetch('/api/analytics',{method:'POST',headers,credentials:'omit',keepalive:event==='exit',body:JSON.stringify({tab,event,page,device:innerWidth<760?'mobile':'desktop'})}).catch(()=>{})
}
if(typeof window!=='undefined'&&location.hostname==='veyrochat.com'&&globalThis.crypto?.randomUUID){
 tab=crypto.randomUUID()
 let ready=false
 function update(){track(document.hidden?'exit':'pulse')}
 supabase?.auth.onAuthStateChange((action,s)=>{
   token=s?.access_token||''
   if(ready)update()
   else {ready=true;track('page')}
 })
 if(!supabase)track('page')
 window.addEventListener('hashchange',()=>track('page'))
 window.addEventListener('pagehide',()=>track('exit'))
 window.addEventListener('pageshow',e=>{if(e.persisted)update()})
 document.addEventListener('visibilitychange',update)
 setInterval(()=>track('pulse'),20000)
}
if(typeof window!=="undefined")window.veyroMetric=track
