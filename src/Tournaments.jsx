import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {UserRound,Timer,ChevronLeft,Check,ChevronDown,ChartNoAxesColumn,ShieldCheck,Video,GitFork,X,BookOpen} from 'lucide-react'
import {rpc} from './config'
import Chat from './Chat'
import {titles} from './games'
import {cupHub} from './cupHub'
function GameMark({kind}){
 return <svg aria-hidden="true" viewBox="0 0 32 32" className={'game-mark mark-'+kind} fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
  {kind==='chess'?<><path d="M8 24c0-6 8-6 9-12l-7 5-5-3 7-8 1-4 5 3c8 2 9 11 8 19Z" fill="currentColor" strokeWidth="1.3"/><path d="M7 28h20"/><circle fill="var(--surface)" stroke="none" cx="13.5" cy="9" r="1.4"/></>:
   kind==='pairs'?<><rect x="5" y="5" width="15" height="21" rx="3" transform="rotate(-14 12 15)" opacity=".55"/><g transform="rotate(10 20 17)"><rect x="12" y="6" width="15" height="22" rx="3" fill="var(--surface)"/><path d="m19.5 13 3 4-3 4-3-4Z" fill="currentColor"/></g></>:
   kind==='four'?Array.from({length:12},(_,i)=><circle key={i} cx={4+i%4*8} cy={8+Math.floor(i/4)*8} r="3.1" stroke="none" fill="currentColor" opacity={i>=8?1:.34}/>):
   <><path d="m5 5 8 8m0-8-8 8m14 6 8 8m0-8-8 8"/><circle cx="23" cy="9" r="4.7"/><circle cx="9" cy="23" r="4.7"/></>}
 </svg>
}

const rulesKey='veyro:cup-rules:1'
function accepted(){try{return sessionStorage.getItem(rulesKey)==='yes'}catch{return false}}
function Rules({dismiss,accept,joining}){
 const ref=useRef(null)
 useEffect(()=>{
   const el=ref.current
   el.showModal()
   return ()=>el.close()
 },[])
 return <dialog ref={ref} className="cup-rules" aria-labelledby="rules-heading" onCancel={dismiss} onClick={e=>{if(e.target===ref.current)dismiss()}}>
  <div>
   <button className="close-rules" aria-label="Close rules" onClick={dismiss}><X size={19}/></button>
   <svg viewBox="0 0 256 72" className="rule-art" fill="none" aria-hidden="true">
    {[false,true].map(flip=><g key={String(flip)} transform={flip?'translate(256 0) scale(-1 1)':''} stroke="currentColor" strokeWidth="2">
      <path d="M12 13H50Q56 13 56 19V53Q56 59 50 59H12M56 36H103" opacity=".45"/>
      <path d="M12 13H50Q56 13 56 19V30Q56 36 62 36H103" strokeLinecap="round"/>
      <circle cx="12" cy="13" r="5" fill="currentColor"/><circle cx="12" cy="59" r="5" opacity=".45"/>
    </g>)}
    <path fill="currentColor" d="M128 7 155 22V50L128 65 101 50V22Z"/>
    <path stroke="white" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" d="m117 36 8 8 15-16"/>
   </svg>
   <h2 id="rules-heading">Tournament rules</h2>
   <ul>
    <li><Video/><div><b>Live video · 18+ only</b>Joining enables your camera and microphone. Your display name appears in the bracket and on the leaderboard if you win.</div></li>
    <li><GitFork/><div><b>Single elimination</b>Play starts when the lobby fills. Seats are shuffled and some players may skip the opening round. Win to advance.</div></li>
    <li><Timer/><div><b>Three minutes per match</b>The clock starts when both players connect. On a draw or timeout, less time spent on turns wins. An exact tie goes to the first seat.</div></li>
    <li><ShieldCheck/><div><b>Play fair</b>No outside help, cheating or harassment. Leaving a match forfeits it. You have 45 seconds to connect.</div></li>
   </ul>
   <button className="btn primary" onClick={accept}>{joining?'Accept and continue':'OK, got it'}</button>
  </div>
 </dialog>
}

function Rankings({leaders}){
 return <section className="arena-panel rankings">
  <h2><ChartNoAxesColumn size={20}/>Leaderboard</h2>
  {leaders.length?<ol>{leaders.map((r,i)=><li key={i}><span>{i+1}</span><bdi>{r.name}</bdi><small>{r.wins} {r.wins===1?'win':'wins'}</small></li>)}</ol>:
   <div className="no-results"><b>No wins yet</b><p>Winners appear here after each final.</p></div>}
 </section>
}

const sizes=[6,10,12]
const entry=10
function splitPool(size){
 if(!sizes.includes(size)||size%2)throw Error('Unsupported lobby')
 const prize=size*entry/2
 return {prize,vault:size*entry-prize,multiple:prize/entry}
}
function BalanceNotice({notice,close}){
 const ref=useRef(null)
 useEffect(()=>{const el=ref.current;el.showModal();return()=>el.close()},[])
 return <dialog aria-labelledby="funds-heading" className="cup-rules" ref={ref} onCancel={close} onClick={e=>{if(e.target===ref.current)close()}}>
  <div style={{textAlign:'center'}}>
   <ShieldCheck size={30} style={{color:'var(--accent)',marginBottom:12}}/>
   <h2 id="funds-heading">{notice.title}</h2>
   <p role="status" style={{margin:'12px 0 22px'}}>{notice.detail}</p>
   <button className="btn primary" onClick={close}>Got it</button>
  </div>
 </dialog>
}
function WagerDetails({size}){
 const [asset,select]=useState('USDC'),[pending,setPending]=useState(false),[notice,show]=useState(null)
 const [address,write]=useState('')
 const {prize,multiple}=splitPool(size)
 async function check(e){
   e.preventDefault()
   if(pending)return
   setPending(true)
   try{
     let key=address.trim()
     if(!key){
       const provider=window.phantom?.solana
       if(!provider?.isPhantom)return show({title:'Phantom unavailable',detail:'Use the Phantom extension or its mobile browser, or enter a public Solana address.'})
       try{key=(await provider.connect()).publicKey.toBase58()}
       catch{return show({title:'Wallet not connected',detail:'Try again when you’re ready. No funds were moved.'})}
     }
     const result=await fetch('/api/entry-balance',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({address:key,asset}),signal:AbortSignal.timeout(10000)})
     if(result.status===400)return show({title:'Invalid address',detail:'Check the public Solana address and try again.'})
     if(!result.ok)throw Error()
     const {enough,required}=await result.json()
     if(typeof enough!=='boolean'||!(required>0))throw Error()
     const amount=required.toLocaleString('en-US',{maximumFractionDigits:9})+' '+asset
     const short=key.slice(0,5)+'…'+key.slice(-5)
     show(enough?{title:'Balance confirmed',detail:short+' has at least '+amount+' for entry, excluding network fees. Paid entry is closed. No funds were moved.'}:
       {title:'Insufficient funds',detail:'You need '+amount+' on Solana for this entry. Check the balance of '+short+' or choose another token.'})
   }catch{show({title:'Balance unavailable',detail:'We couldn’t check the network or price right now. Please try again shortly.'})}
   finally{setPending(false)}
 }
 return <>
  <section className="arena-panel hall-status">
   <h2><ShieldCheck size={20}/>Winner’s prize</h2>
   <div style={{display:'flex',alignItems:'center',gap:14,marginTop:12}} aria-live="polite">
    <strong style={{fontSize:38,letterSpacing:'-.05em'}}>${prize}</strong>
    <b style={{color:'var(--active)',background:'var(--frost)',borderRadius:12,padding:'5px 10px'}}>{multiple}×</b>
   </div>
   <p>{size} players · $10 entry</p>
   <p style={{fontSize:13}}>Veyro plans to use the remaining entry funds for $VEYRO buybacks after the token launches.</p>
   <p style={{color:'var(--accent)',fontWeight:650}}>$VEYRO · Coming soon</p>
  </section>
  <section className="arena-panel">
   <h2>Solana balance</h2>
   <p>Check 10 USDC or $10 worth of SOL at the current spot price. Network fees are separate.</p>
   <form className="claim" style={{width:'100%',marginTop:12}} onSubmit={check}>
    <div role="group" aria-label="Entry currency" style={{display:'flex',gap:8}}>
     {['USDC','SOL'].map(a=><button key={a} type="button" className="soft" aria-pressed={a===asset} disabled={pending} style={{justifyContent:'center',flex:1,margin:0,borderColor:a===asset?'var(--accent)':'var(--rim)'}} onClick={()=>select(a)}>{a===asset&&<Check size={14}/>}{a}</button>)}
    </div>
    <label style={{fontSize:13}}>Public Solana address (optional)
     <input placeholder="Use Phantom instead" autoComplete="off" value={address} pattern="[1-9A-HJ-NP-Za-km-z]{32,44}" disabled={pending} onChange={e=>write(e.target.value.trim())}/>
    </label>
    <button className="btn primary" disabled={pending}>{pending?'Checking…':address?'Check balance':'Check with Phantom'}</button>
   </form>
   <p style={{fontSize:12}}>Read-only check. Never enter a private key or recovery phrase.</p>
  </section>
  {notice&&<BalanceNotice notice={notice} close={()=>show(null)}/>}
 </>
}

function Hall({list,join,busy,failed,wager,setWager}){
 const [kind,pick]=useState(''),[size,setSize]=useState(10)
 const [agreed,agree]=useState(accepted)
 const [rules,show]=useState(()=>!agreed)
 const active=list?.mine?.find(r=>!r.finished)
 const rooms=(list?.rooms||[]).filter(r=>!r.practice&&(!kind||kind===r.kind))
   .sort((a,b)=>b.count-a.count||Object.keys(titles).indexOf(a.kind)-Object.keys(titles).indexOf(b.kind)||a.size-b.size)
 function enter(room,resume=false){
   if(!agreed)return show({room,resume})
   join(room,resume)
 }
 function acknowledge(){
   try{sessionStorage.setItem(rulesKey,'yes')}catch{}
   agree(true);show(false)
   if(rules.room)join(rules.room,rules.resume)
 }
 return <>
  {rules&&<Rules dismiss={()=>show(false)} accept={acknowledge} joining={!!rules.room}/>}
  <div className="hall-heading">
    <div><h1>Tournaments</h1><p>Single elimination <span>·</span> 3-minute video matches</p></div>
    <button className="rules-link" onClick={()=>show(true)}><BookOpen size={17}/>Rules</button>
  </div>
  {active&&<button className="btn primary resume-cup" disabled={busy} onClick={()=>enter(active,true)}>Resume {titles[active.kind]}</button>}
  {list?.mine?.filter(r=>r.finished).map(r=><button key={r.id} className="soft" disabled={busy} onClick={()=>join(r,true)}>View {titles[r.kind]} win · {new Date(r.finished).toLocaleDateString()}</button>)}
  <div className="hall-layout">
    <section className="arena-panel rooms-panel">
     <div className="lobby-bar">
      <div role="group" aria-label="Entry type">{['Free entry','Wager entry'].map((text,i)=><button key={text} aria-pressed={wager===!!i} onClick={()=>setWager(!!i)}>{text}</button>)}</div>
      <label><select aria-label="Filter by game" value={kind} onChange={e=>pick(e.target.value)}><option value="">All games</option>{Object.entries(titles).map(([key,t])=><option key={key} value={key}>{t}</option>)}</select><ChevronDown size={15}/></label>
     </div>
     {wager?<div>
       <div className="credit-info">
        <strong>Players per tournament</strong>
        <div role="group" aria-label="Players per tournament" style={{display:'flex',gap:10}}>
          {sizes.map(n=><button key={n} className="soft" style={{flex:1,justifyContent:'center',borderColor:n===size?'var(--accent)':'var(--rim)',color:n===size?'var(--accent)':'inherit'}} aria-pressed={n===size} onClick={()=>setSize(n)}>{n}{size===n&&<Check size={16}/>}</button>)}
        </div>
        <p style={{margin:0}}>Paid entries are closed. You can check your balance without sending funds or reserving a seat.</p>
       </div>
       <div className="lobby-list">
        {Object.entries(titles).filter(([key])=>!kind||kind===key).map(([key,title])=><article key={key} className="room-row">
          <div className="game-cell"><GameMark kind={key}/><div><h3>{title}</h3><small>{size} players · $10 entry</small></div></div>
          <span className="seat-cell" style={{color:'var(--active)'}}>{splitPool(size).multiple}×</span>
          <span className="pool-cell">${splitPool(size).prize} prize</span>
          <button className="join-row" style={{opacity:.65,cursor:'default'}} disabled>Closed</button>
        </article>)}
       </div>
     </div>:
     <div className="lobby-list">
       <div className="room-row lobby-key" aria-hidden="true"><span>Game</span><span>Players</span><span>Prize</span><span/></div>
       {!rooms.length&&<p className="list-status" role="status">{list?'No open lobbies for this game.':failed?'Lobbies unavailable. Retrying…':'Loading open lobbies…'}</p>}
       {rooms.map(r=><article key={r.id} className="room-row">
         <div className="game-cell"><GameMark kind={r.kind}/><div><h3>{titles[r.kind]}</h3><small>{r.size} players · Free entry</small></div></div>
         <div className="seat-cell"><span>{r.count} / {r.size}<span className="sr-joined"> joined</span></span><progress max={r.size} value={r.count} aria-label="Seats filled"/></div>
         <span className="pool-cell">{r.cents?prize(r):'No prize'}</span>
         <button className="join-row" aria-label={'Join '+titles[r.kind]+' · '+r.size+' players'} disabled={!!active||busy} onClick={()=>enter(r)}>Join</button>
       </article>)}
     </div>}
    </section>
    <aside>{wager?<WagerDetails size={size}/>:<>
      <section className="arena-panel hall-status"><h2><i/>Live lobbies</h2>
       <dl>{[['Open',rooms.length],['Players waiting',rooms.reduce((n,r)=>n+r.count,0)]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{list?value:'—'}</dd></div>)}</dl>
      </section>
      {list&&<Rankings leaders={list.leaders}/>}
      <p className="join-note">18+ only. Camera and microphone required. Matches start automatically when all seats are filled.</p>
    </>}</aside>
  </div>
 </>
}

const tournament=(op,cid=null,arg=null)=>rpc('tournament',{op,cid,arg})
const prize=r=>r.practice?'Practice':r.cents?'$'+(r.cents/100).toFixed(2):'Unfunded'
const stop=stream=>stream?.getTracks().forEach(track=>track.stop())
function Bracket({data}){
 const [elapsed,set]=useState(0)
 useEffect(()=>{
   set(0)
   const t=setInterval(()=>set(n=>n+250),250)
   return ()=>clearInterval(t)
 },[data.now])
 const total=Math.ceil(Math.log2(data.size))
 return <div className="bracket" role="region" aria-label="Tournament bracket" tabIndex={0}>{Array.from({length:total},(_,i)=>{
   const count=2**(total-i-1)
   return <section key={i}><strong><span>0{i+1}</span>{count===1?'Final':count===2?'Semi-finals':count===4?'Quarter-finals':'Opening round'}</strong>
   <div>{Array.from({length:count},(_,idx)=>{
     const game=data.rounds.find(g=>g.round===i+1&&g.index===idx+1)
     const s=game?Math.max(0,Math.ceil((Date.parse(game.deadline)-Date.parse(data.now)-elapsed)/1000)):0
     return <div key={idx} className="bracket-slot">
      {game?<article className={game.mine?'mine':''}>
       <small>{game.reason||((game.playing?'Live · ':'Connecting · ')+Math.floor(s/60)+':'+String(s%60).padStart(2,'0'))}</small>
       {['a','b'].map((side,n)=><div key={side} className={game?.winner===n?'advanced':''}><bdi title={game[side]}>{game[side]||'—'}</bdi>{game?.winner===n&&<Check size={15}/>}</div>)}
      </article>:<article className="open-pair" aria-label={'Pairing '+(idx+1)+' pending'}>
        <UserRound aria-hidden="true"/>vs<UserRound aria-hidden="true"/>
      </article>}
     </div>
   })}</div></section>
 })}</div>
}
function Claim({data,update}){
 const [address,write]=useState(''),[confirm,verify]=useState(false),[busy,set]=useState(false),[error,warn]=useState('')
 if(data.practice)return <p>Practice tournament complete. No cash prize.</p>
 if(data.claim)return <p>Prize request · {data.claim}</p>
 async function submit(e){
   e.preventDefault()
   if(!confirm)return verify(true)
   set(true)
   try{update(await tournament('claim',data.id,address.trim()))}
   catch{warn('Check your public address and try again.');verify(false)}
   finally{set(false)}
 }
 return <form className="claim" onSubmit={submit}>
   <p>{data.cents?'Target payout within 24 hours of confirmation, subject to eligibility and fair-play review.':'This event has no funded prize. Saving a wallet is optional and does not create a payout.'}</p>
   <label>Public Solana wallet address<input required autoComplete="off" placeholder="Paste public address" pattern="[1-9A-HJ-NP-Za-km-z]{32,44}" value={address} onChange={e=>{write(e.target.value.trim());verify(false);warn('')}}/></label>
   {confirm&&<p>Confirm this receiving address. It cannot be changed after submission. <b>{address}</b></p>}
   {error&&<p role="alert">{error}</p>}
   <button className="btn primary" disabled={busy}>{confirm?'Confirm address':'Review address'}</button>
 </form>
}
function Round({data,stream,refresh,setPlaying,...props}){
 const [hub]=useState(()=>cupHub(refresh))
 const connected=useRef(false)
 useLayoutEffect(()=>{setPlaying(true);return()=>setPlaying(false)},[])
 useEffect(()=>{
   hub.sync(data)
   if(connected.current&&!data.game.started){const retry=setTimeout(()=>refresh('ready',data.game.id),850);return()=>clearTimeout(retry)}
 },[data.now])
 return <Chat {...props} country={props.profile?.profile?.country||'OTHER'} setCountry={()=>{}} setPref={()=>{}} pref=""
   cup={{hub,game:data.game,stream,refresh,connected:()=>{connected.current=true;refresh('ready',data.game.id)}}}/>
}
export default function Tournaments({setPlaying,...props}){
 const [wager,setWager]=useState(false)
 const [list,setList]=useState(null),[data,update]=useState(null),[error,warn]=useState(''),[busy,setBusy]=useState(false)
 const media=useRef(null),id=useRef(null),version=useRef(0),alive=useRef(true)
 function release(){stop(media.current);media.current=null}
 async function refresh(op='watch',arg=null){
   const current=++version.current
   try{
     const value=await tournament(id.current?op:'list',id.current,arg)
     if(!alive.current||current!==version.current)return
     if(id.current){
       if(value.out||value.finished)release()
       update(value)
     }else setList(value)
     warn('')
   }catch(e){if(alive.current&&current===version.current)warn(e.message)}
 }
 useEffect(()=>{
   refresh()
   return ()=>{alive.current=false;release()}
 },[])
 useEffect(()=>{
   if(busy||data?.finished)return
   let done=false,t
   async function next(){
     await refresh()
     if(!done)t=setTimeout(next,data?.game?1200:data?1800:4000)
   }
   t=setTimeout(next,data?.game?1200:data?1800:4000)
   return ()=>{done=true;clearTimeout(t)}
 },[busy,data?.game?.id,data?.id,data?.finished])
 async function join(room,resume=false){
   if(!props.user)return props.openAuth('guest')
   setBusy(true);warn('')
   try{
     if(!room.finished){
       const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'},audio:{echoCancellation:true}})
       if(!alive.current)return stop(stream)
       stream.getTracks().forEach(track=>track.enabled=false)
       media.current=stream
     }
     const value=await tournament(resume?'watch':'join',room.id)
     if(!alive.current)return
     id.current=room.id;version.current++
     update(value)
     if(value.finished||value.out)release()
   }catch(e){release();warn(e.name==='NotAllowedError'?'Allow camera and microphone to enter.':e.message)}
   finally{setBusy(false)}
 }
 async function leave(){
   setBusy(true)
   try{
     if(!data.finished)await tournament('leave',id.current)
     release();id.current=null;update(null);await refresh()
   }catch(e){warn(e.message)}
   finally{setBusy(false)}
 }
 if(data?.game&&media.current)return <Round {...props} key={data.game.id} data={data} stream={media.current} refresh={refresh} setPlaying={setPlaying}/>
 return <section className="page tour">
   {error&&<p className="notice" role="alert">{error}</p>}
   {data?<><div className="cup-hero glass">
     <div className="cup-heading"><span className="event-emblem">{data.won?<Check/>:<GameMark kind={data.kind}/>}</span><div>
     <small>{titles[data.kind]} · {data.size} players · {prize(data)}</small>
     <h1>{data.won?'You won the tournament!':data.finished?data.champion?data.champion+' wins!':'Tournament closed':data.out?'Knocked out':data.stage?'Through to the next round':'Waiting for players'}</h1>
     </div></div>
     {!data.stage?<div className="cup-progress">
       <p role="status"><b>{data.count} / {data.size} joined</b><span>{data.size-data.count} more to start</span></p>
       <div className="seats" aria-hidden="true">{Array.from({length:data.size},(_,i)=><i key={i} className={i<data.count?'taken':''}/>)}</div>
     </div>:!data.finished&&!data.out&&<p className="cup-next">Stay here. Your next video call starts automatically when the round ends.</p>}
     <button className="soft" disabled={busy} onClick={leave}><ChevronLeft size={16}/>{data.out||data.finished?'All lobbies':data.stage?'Forfeit tournament':'Leave lobby'}</button>
     {data.won&&<div className="cup-result"><Claim data={data} update={update}/></div>}
   </div>
   <Bracket data={data}/>
   </>:<Hall {...{wager,setWager}} list={list} join={join} busy={busy} failed={!!error}/>}
 </section>
}
