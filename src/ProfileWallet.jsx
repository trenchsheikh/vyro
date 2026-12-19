import {collect} from './Payments'
import {track} from './usage'
import {useEffect,useRef,useState} from 'react'
import {Wallet,Check,X} from 'lucide-react'
import {supabase} from './config'

async function request(body){
 const {data,error}=await supabase.functions.invoke('profile-wallet',{body})
 if(error||!data||data.error)throw Error('Wallet verification unavailable. Please try again.')
 return data
}

export function ProfileWallet({user}){
 const [state,set]=useState({loading:true})
 useEffect(()=>{
   if(user.is_anonymous)return
   let current=true
   request({op:'read'}).then(data=>{if(current)set(data)}).catch(()=>{if(current)set({error:true})})
   return ()=>{current=false}
 },[user.id])
 if(user.is_anonymous)return null
 async function unlink(){
   set({...state,busy:true})
   try{await request({op:'unlink'});set({})}catch{set({...state,error:true})}
 }
 return <div>
  <label>Wallet address<input readOnly value={state.address||''} placeholder={state.loading?'Loading…':state.error?'Wallet unavailable':'Not connected'} style={{fontSize:13}}/></label>
  {state.address&&<button type="button" style={{color:'var(--accent)',padding:'8px 0'}} disabled={state.busy} onClick={unlink}>{state.busy?'Unlinking…':'Unlink wallet'}</button>}
  {state.error&&state.address&&<small role="alert">Couldn’t unlink. Please try again.</small>}
 </div>
}

export function WalletDialog({user,openAuth,close,game,size,prize,kind,ledger,reload}){
 const ref=useRef(null)
 const [asset,choose]=useState('USDC'),[busy,set]=useState(''),[notice,show]=useState(null)
 useEffect(()=>{const el=ref.current;el.showModal();return()=>el.close()},[])
 async function connect(){
   if(busy)return
   show(null)
   if(!user||user.is_anonymous){close();openAuth('login');return}
   const provider=window.phantom?.solana
   if(!provider?.isPhantom)return show(['Phantom unavailable','Open Veyro in the Phantom mobile browser or install the extension.'])
   try{
     track('connect_wallet');set('Connecting…')
     const {publicKey}=await provider.connect()
     const address=publicKey.toBase58()
     set('Verifying wallet…')
     const {message}=await request({op:'challenge',address})
     const prefix=['veyrochat.com','Link this Solana wallet to my Veyro profile.','This does not authorise payments.','Account: '+user.id,'Wallet: '+address,'Challenge: '].join('\n')
     if(!message.startsWith(prefix)||! /^[a-f0-9-]{36}$/.test(message.slice(prefix.length)))throw Error()
     const {signature}=await provider.signMessage(new TextEncoder().encode(message),'utf8')
     if(provider.publicKey?.toBase58()!==address)throw Error()
     const saved=await request({op:'verify',address,signature:Array.from(signature,n=>n.toString(16).padStart(2,'0')).join('')})
     if(saved.address!==address)throw Error()
     if(kind&&ledger.enabled){
       await collect(provider,address,asset,kind,size,ledger.net,set)
       reload();close();return
     }
     set('Checking balance…')
     const res=await fetch('/api/entry-balance',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({address,asset}),signal:AbortSignal.timeout(10000)})
     if(!res.ok)throw Error()
     const data=await res.json()
     if(typeof data.enough!=='boolean')throw Error()
     show(data.enough?['Wallet linked','Balance confirmed. No seat reserved or payment taken.']:
      ['Insufficient balance','You need '+data.required+' '+asset+' on Solana, plus network fees. No payment taken.'])
   }catch(e){
     if(e.message==='pending'){reload();show(['Check payment activity','Submission is unconfirmed. Don’t pay again until you’ve checked your wallet and the activity list.']);return}
     if(e.message==='insufficient'){show(['Insufficient balance','Check the selected token and your SOL for network fees.']);return}
     if(e.name==='NotAllowedError'){show(['Camera and microphone required','Enable both permissions before entry. No payment taken.']);return}
     show(e?.code===4001||e.message==='cancelled'?['Request cancelled','No payment taken.']:['Couldn’t complete wallet check','Please try again. No funds were moved.'])
   }finally{set('')}
 }
 return <dialog className="cup-rules" aria-labelledby="wallet-heading" ref={ref} onCancel={e=>busy?e.preventDefault():close()}>
  <div style={{textAlign:'center'}}>
   <button className="close-rules" disabled={!!busy} onClick={close} aria-label="Close wallet"><X size={18}/></button>
   <Wallet size={30} style={{color:'var(--accent)',marginBottom:12}}/>
   <h2 id="wallet-heading">Connect wallet</h2>
   <p>{game} · {size} players · ${prize} prize</p>
   <div role="group" aria-label="Solana entry currency" style={{display:'flex',gap:10,margin:'12px 0'}}>
    {['USDC','SOL'].map(a=><button className="soft" style={{flex:1,justifyContent:'center',borderColor:asset===a?'var(--accent)':'var(--rim)'}} key={a} aria-pressed={asset===a} disabled={!!busy} onClick={()=>{choose(a);show(null)}}>{asset===a&&<Check size={16}/>}{a}</button>)}
   </div>
   <p style={{fontSize:14,marginBottom:18}}>{kind&&ledger.enabled?(ledger.net==='devnet'?'Devnet · Test tokens only. Link your wallet, then approve a test entry.':'Link your wallet, then approve a separate $10 transaction plus network fees.'):'Sign to save your wallet and check your $10 balance. No payment today.'}</p>
   <p style={{margin:'0 0 12px',fontSize:13,fontWeight:650}}>Keep this tab open. No refunds for leaving after all {size} seats lock.</p>
   <details style={{textAlign:'left',marginBottom:16,padding:'12px 14px',border:'1px solid var(--rim)',borderRadius:14,background:'var(--frost)',fontSize:14}}>
    <summary style={{cursor:'pointer',fontWeight:650}}>Refunds & match rules</summary>
    <p style={{fontSize:13}}>Players using the same token are matched together. Unfilled lobbies refund after 10 minutes. Network fees are separate. For paid matches, cancel before all {size} seats lock for a full entry refund to the paying wallet. Refunds will be requested immediately. Network confirmation may take longer.</p>
    <p style={{fontSize:13}}>Once all {size} seats lock, leaving or disconnecting forfeits your entry without a refund. Keep this tab open, use a stable connection and follow the tournament rules.</p>
    <p style={{fontSize:13}}>Refund missing? Email <a style={{color:'var(--accent)',overflowWrap:'anywhere'}} href="mailto:support@veyrochat.com?subject=Tournament%20refund">support@veyrochat.com</a> with your transaction ID.</p>
   </details>
   {notice&&<div role="alert" style={{background:'var(--frost)',padding:14,borderRadius:15,marginBottom:16}}><strong>{notice[0]}</strong><p>{notice[1]}</p></div>}
   <button className="btn primary" disabled={!!busy} onClick={connect}>{busy||(!user||user.is_anonymous?'Sign in to connect':'Connect Phantom')}</button>
  </div>
 </dialog>
}