import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {Trophy,ChessKnight,Layers,Grid3X3,Grip,ArrowUpRight,Users,Timer,ChevronLeft,Medal,Coins,Check,Radio} from 'lucide-react'
import {rpc} from './config'
import Chat from './Chat'
import {titles} from './games'
import {cupHub} from './cupHub'
const icons={chess:ChessKnight,pairs:Layers,four:Grip,three:Grid3X3}
const tournament=(op,cid=null,arg=null)=>rpc('tournament',{op,cid,arg})
const prize=r=>r.practice?r.size*5+' credits':r.cents?'$'+(r.cents/100).toFixed(2):'Unfunded'
const stop=stream=>stream?.getTracks().forEach(track=>track.stop())
function Bracket({data}){
 const [elapsed,set]=useState(0)
 useEffect(()=>{
   set(0)
   const t=setInterval(()=>set(n=>n+250),250)
   return ()=>clearInterval(t)
 },[data.now])
 const total=Math.ceil(Math.log2(data.size))
 return <div className="bracket">{Array.from({length:total},(_,i)=>{
   const count=2**(total-i-1)
   return <section key={i}><strong>{count===1?'Final':count===2?'Semi-finals':count===4?'Quarter-finals':'Opening round'}</strong>
   <div>{Array.from({length:count},(_,idx)=>{
     const game=data.rounds.find(g=>g.round===i+1&&g.index===idx+1)
     const s=game?Math.max(0,Math.ceil((Date.parse(game.deadline)-Date.parse(data.now)-elapsed)/1000)):0
     return <article key={idx} className={game?.mine?'mine':''}>
       <small>{game?game.reason||((game.playing?'Live · ':'Connecting · ')+Math.floor(s/60)+':'+String(s%60).padStart(2,'0')):'Up next'}</small>
       {['a','b'].map((side,n)=><div key={side} className={game?.winner===n?'advanced':''}>{game?game[side]||'—':'TBD'}{game?.winner===n&&<Check size={15}/>}</div>)}
     </article>
   })}</div></section>
 })}</div>
}
function Claim({data,update}){
 const [address,write]=useState(''),[confirm,verify]=useState(false),[busy,set]=useState(false),[error,warn]=useState('')
 if(data.practice)return <p>{prize(data)} added to your play balance.</p>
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
 const [list,setList]=useState(null),[data,update]=useState(null),[error,warn]=useState(''),[busy,setBusy]=useState(false)
 const [tab,choose]=useState('Free'),[kind,pick]=useState('chess')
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
 const active=list?.mine?.find(r=>!r.finished)
 const rooms=list?.rooms.filter(r=>r.practice===(tab==='Play credits')&&(r.kind===kind||r.count>0)).sort((a,b)=>b.count-a.count||a.size-b.size)
 const Icon=icons[data?.kind||kind]
 return <section className="page tour">
   {error&&<p className="notice" role="alert">{error}</p>}
   {data?<><div className="cup-hero glass">
     <span className="medallion">{data.won?<Trophy/>:<Icon/>}</span>
     <small>{titles[data.kind]} · {data.size} players · {prize(data)}</small>
     <h1>{data.won?'You won the tournament!':data.finished?data.champion?data.champion+' wins!':'Tournament closed':data.out?'Knocked out':data.stage?'Through to the next round':'Waiting for players'}</h1>
     {!data.stage?<><div className="seats">{Array.from({length:data.size},(_,i)=><i key={i} className={i<data.count?'taken':''}/>)}</div>
       <p role="status">{data.count} / {data.size} joined · {data.size-data.count} more to start</p></>:
       !data.finished&&!data.out&&<p>Stay here. Your next video call starts automatically when the round ends.</p>}
     {data.won&&<Claim data={data} update={update}/>}
     <button className="soft" disabled={busy} onClick={leave}><ChevronLeft size={16}/>{data.out||data.finished?'All lobbies':data.stage?'Forfeit tournament':'Leave lobby'}</button>
   </div>
   <Bracket data={data}/>
   </>:<>
   <div className="tour-heading"><span className="medallion"><Trophy/></span><div><h1>Tournaments</h1><p>Three minutes per game. One champion.</p></div></div>
   <div className="tour-tabs">{['Free','Play credits','Leaderboard'].map(t=><button key={t} aria-pressed={tab===t} onClick={()=>choose(t)}>{t}</button>)}</div>
   {active&&<button className="btn primary" disabled={busy} onClick={()=>join(active,true)}>Resume {titles[active.kind]}</button>}
   {list?.mine?.filter(r=>r.finished).map(r=><button key={r.id} className="soft" disabled={busy} onClick={()=>join(r,true)}>View {titles[r.kind]} win · {new Date(r.finished).toLocaleDateString()}</button>)}
   {!list?<p role="status">{!error&&'Finding lobbies…'}</p>:tab==='Leaderboard'?<div className="glass standings">
    <h2><Medal/> Live leaderboard</h2>{list.leaders.length?list.leaders.map((r,i)=><div key={i}><b>{i+1}</b>{r.name}<strong>{r.wins} {r.wins===1?'win':'wins'}</strong></div>):<p>The first champion will appear here.</p>}</div>:<>
    <div className="game-select">{Object.entries(titles).map(([k,t])=>{const Glyph=icons[k];return <button aria-pressed={kind===k} key={k} onClick={()=>pick(k)}><span className={'art '+k}><Glyph/></span>{t}</button>})}</div>
    <div className="lobby-heading"><h2><Radio/> Open lobbies</h2>{tab==='Play credits'&&<small><Coins size={16}/>{list.balance} credits</small>}</div>
    <p>{tab==='Free'?'Free entry. Prize pools grow with confirmed creator contributions.':'Practice wagers only. Play credits have no cash value. Entry costs 10 credits. The champion gets 50% of the pot.'}</p>
    <div className="lobby-list">{rooms.map(r=>{
      const Glyph=icons[r.kind]
      return <article key={r.id} className="glass">
       <div><span className={'art '+r.kind}><Glyph/></span><h3>{titles[r.kind]}</h3><small><Timer size={15}/>3 min</small></div>
       <div className="lobby-stats"><span><Users size={17}/> {r.count} / {r.size} joined</span><span><Trophy size={16}/> {prize(r)}</span></div>
       <div className="seats">{Array.from({length:r.size},(_,i)=><i key={i} className={i<r.count?'taken':''}/>)}</div>
       <button className="btn primary" disabled={!!active||busy} onClick={()=>join(r)}>{r.practice?'Join for 10 credits':'Join tournament'} <ArrowUpRight size={17}/></button>
      </article>
    })}</div>
    <p className="tour-note">18+ · Joining enables camera and microphone for automatic video rounds. Your display name appears in the bracket and on the winners’ leaderboard.</p>
    <details className="glass"><summary>How knockout rounds work</summary><p>Seats are shuffled at the start. Some players advance automatically to complete the bracket. Each match starts when both calls connect. Win by the usual game rules. At 3:00 or on a draw, the player who spent less time on their turns advances. An exact tie goes to the first seat. Leaving forfeits the game. Missed connections close after 45 seconds.</p></details>
   </>}
   </>}
 </section>
}
