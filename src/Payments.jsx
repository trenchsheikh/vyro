import {useState,useEffect,useRef} from 'react'
import {supabase} from './config'
import {titles} from './rules'
export async function cash(op,args={}){
 const {data,error}=await supabase.functions.invoke('cup-settlement',{body:{op,...args}})
 if(error||!data||data.error)throw Error(data?.error||'unavailable')
 return data
}
const money=(asset,units)=>Number(units/(asset==='USDC'?1e6:1e9)).toLocaleString('en-US',{maximumFractionDigits:9})+' '+asset
export async function collect(provider,wallet,asset,kind,size,net,progress){
 const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:true})
 stream.getTracks().forEach(t=>t.stop())
 progress('Getting quote…')
 const {Transaction}=await import('@solana/web3.js')
 const intent=await cash('quote',{wallet,asset,kind,size})
 let submitted=false
 try{
  if(intent.net!==net||provider.publicKey?.toBase58()!==wallet)throw Error('changed')
  const tx=Transaction.from(Uint8Array.from(atob(intent.wire),c=>c.charCodeAt(0)))
  if(tx.feePayer.toBase58()!==wallet)throw Error('changed')
  const amount=money(asset,intent.units)
  if(!confirm([net==='devnet'?'DEVNET · Test funds only':'SOLANA MAINNET · Real funds',
    titles[kind]+' · '+size+' players','Entry to Veyro custody: '+amount,
    'Network fee: '+money('SOL',intent.fee),
    'Half of all entries goes to the winner and half to Veyro. SOL prize value varies.',
    'Cancel before the last seat locks for the original entry amount. Network fees are separate. An unfilled lobby times out after 10 minutes. Keep this tab open.',
    'Approve this one-time entry in Phantom?'].join('\n\n')))throw Error('cancelled')
  progress('Approve in Phantom…')
  const signed=await provider.signTransaction(tx)
  const wire=btoa(String.fromCharCode(...signed.serialize({requireAllSignatures:false})))
  progress('Submitting payment…')
  submitted=true
  await cash('submit',{id:intent.id,wire})
 }catch(error){
  if(!submitted)await cash('discard',{id:intent.id}).catch(()=>{})
  if(submitted)throw Error('pending')
  throw error
 }
}
export function useLedger(user,paused){
 const [info,set]=useState({items:[]}),[revision,refresh]=useState(0)
 useEffect(()=>{
   if(!user||user.is_anonymous||paused)return
   let end=false,timer
   async function load(){
    try{
     const data=await cash('status')
     if(end)return
     set(data)
     if(data.available)timer=setTimeout(load,data.items.some(j=>j.state==='signed'||j.status==='entered'&&!j.finished||j.status==='refund_pending')?3000:30000)
    }catch{if(!end){set(old=>({...old,enabled:false,stale:true}));timer=setTimeout(load,15000)}}
   }
   load()
   return ()=>{end=true;clearTimeout(timer)}
 },[user?.id,user?.is_anonymous,paused,revision])
 return [info,()=>refresh(x=>x+1)]
}
export function Activity({info,reload,resume,busy,dialog}){
 const [note,set]=useState(''),[waiting,wait]=useState(false)
 const attempted=useRef(null)
 const active=info.items.find(j=>j.flow==='entry'&&!j.finished&&j.status==='entered')
 useEffect(()=>{
  if(!active?.locked_at||busy||dialog||attempted.current===active.id)return
  attempted.current=active.id
  resume({id:active.lobby,kind:active.kind},true)
 },[active?.locked_at,active?.id,busy,dialog])
 useEffect(()=>{
  if(!active&&!info.items.some(x=>x.flow==='entry'&&x.state==='signed'))return
  function warn(e){e.preventDefault();e.returnValue=true}
  window.addEventListener('beforeunload',warn)
  return ()=>window.removeEventListener('beforeunload',warn)
 },[active,info])
 async function cancel(){
  wait(true)
  try{const result=await cash('cancel',{id:active.id});set(result.locked?'All seats have locked. Return to the match.':'Refund queued to your original wallet.');reload()}
  catch{set('Cancellation not confirmed. Check activity and retry or email support@veyrochat.com.')}
  finally{wait(false)}
 }
 if(!info.items.length)return null
 return <article className="arena-panel" style={{padding:18,marginBottom:18}}>
 <h2>Payment activity · {info.net}</h2>
 {info.stale&&<p role="alert">Unable to refresh. Check again before paying.</p>}
 {active&&<><p>{titles[active.kind]} · {active.seats}/{active.capacity} seats · Keep this tab open</p>
 {active.locked_at?<button disabled={busy} className="soft" onClick={()=>resume({id:active.lobby,kind:active.kind},true)}>Enter bracket</button>:
 <button disabled={waiting} className="soft" onClick={cancel}>Cancel & refund {money(active.asset,active.units)}</button>}</>}
 <p role="status">{note}</p>
 <details open={!!active||info.items[0].state!=='final'}><summary>Recent transactions</summary>
 {info.items.map(j=><p key={j.id}>{titles[j.kind]} · {j.flow} · {money(j.asset,j.units)} · {j.state==='final'?j.won?'Winner · Check prize status':j.finished?'Finished':j.status?.replaceAll('_',' ')||'Confirmed':j.state==='signed'?'Awaiting confirmation':j.state}
 {j.tx&&<> · <a target="_blank" rel="noreferrer" href={'https://explorer.solana.com/tx/'+j.tx+'?cluster='+info.net}>Receipt</a></>}</p>)}
 </details></article>
}
export function PaymentReview(){
 const [data,set]=useState(null),[note,say]=useState('')
 async function load(){
   try{const d=await cash('review');set(d);say(d.available===false?'Settlement is not configured.':'')}
   catch{say('Use a moderator account with two-factor authentication.')}
 }
 async function approve(c){
  if(!confirm('Approve the winner and treasury transfers for '+c.id+' on '+data.net+'? This is irreversible.'))return
  try{await cash('approve',{id:c.id,confirm:true});await load();say('Queued for settlement.')}
  catch{say('Approval not confirmed. Reload and check the queue.')}
 }
 return <div className="panel"><h2>Tournament settlement</h2><button className="btn secondary" onClick={load}>Review payouts</button>
 <p role="status">{note}</p>
 {data?.cups?.length===0&&<p>No payouts awaiting approval.</p>}
 {data?.cups?.map(c=><div key={c.id}><p>{data.net} · {titles[c.kind]} · {c.capacity} players · {c.id}</p>
 <p>Winner {money(c.currency,Math.ceil(c.units/2))} · Treasury {money(c.currency,Math.floor(c.units/2))}</p>
 <button className="btn primary" onClick={()=>approve(c)}>Approve settlement</button></div>)}
 {data?.issues?.map(j=><p key={j.id} style={{overflowWrap:'anywhere'}}>{j.flow} · {j.state} · {j.tx||j.id}</p>)}</div>
}