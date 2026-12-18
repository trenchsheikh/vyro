import {Carved} from './Carved'
import React,{useEffect,useState,useSyncExternalStore} from 'react'
import {Gamepad2,Minus,ChessKnight,ChessKing,ChessQueen,ChessPawn,ChessBishop,ChessRook,
  Grid3X3,Layers,Grip,ChevronRight,X,Circle,Check} from 'lucide-react'
import {titles} from './games'

const art={chess:ChessKnight,four:Grip,pairs:Layers,three:Grid3X3}
const hints={chess:'White moves first',four:'Drop four in a line',pairs:'Find matching cards',three:'Line up three'}
const pieces={p:ChessPawn,q:ChessQueen,r:ChessRook,n:ChessKnight,b:ChessBishop,k:ChessKing}
const names={p:'Pawn',q:'Queen',r:'Rook',n:'Knight',b:'Bishop',k:'King'}
const symbols=['🍒','🥝','🍋','🍉','🍇','🍊','🍓','🍍']

export function GameButton({hub}){
 const {open,game,pending}=useSyncExternalStore(hub.subscribe,hub.get)
 return <button className="game-launch" aria-label="Games" title="Games" aria-expanded={open} onClick={hub.toggle}>
   <Gamepad2 size={21}/>{!open&&(pending||game)&&<i/>}
 </button>
}

function Chessboard({game,seat,play}){
 const [from,select]=useState(null),[promote,choose]=useState('')
 const moves=from?game.chess.moves({square:from,verbose:true}):[]
 function click(square,piece){
   const target=moves.find(m=>m.to===square)
   if(target?.promotion)choose(from+square)
   else if(target)play(target.lan)
   select(!target&&square!==from&&piece?.color===game.chess.turn()?square:null)
 }
 const tiles=game.chess.board().flat()
 if(seat)tiles.reverse()
 return <div className="tiles chess">
 {tiles.map((piece,i)=>{
   const pos=seat?63-i:i
   const square='abcdefgh'[pos%8]+(8-Math.floor(pos/8))
   const Piece=pieces[piece?.type]
   const active=from===square||game.last.includes(square)
   return <button key={square} aria-label={square} title={square+(piece?' '+names[piece.type]:'')}
     disabled={game.result!==null||game.turn!==seat||!!promote}
     className={[(pos+Math.floor(pos/8))%2?'dark':'',active?'lit':'',moves.some(m=>m.to===square)?'target':''].join(' ')}
     onClick={()=>click(square,piece)}>
     {Piece&&<Carved piece={piece}/>}
     {i%8===0&&<small>{square[1]}</small>}{i>=56&&<small className="file">{square[0]}</small>}
   </button>
 })}
 {promote&&<div className="promote">{['q','n','r','b'].map(t=>{
   const Icon=pieces[t]
   return <button key={t} aria-label={names[t]} onClick={()=>{play(promote+t);choose('')}}><Icon/></button>
 })}</div>}
 </div>
}

function Tiles({game,seat,play}){
 const {cells,kind,cards,win,last,flip,turn,seq,result}=game
 const [hidden,hide]=useState(-1)
 useEffect(()=>{
   if(!cards||!last.length)return
   const timer=setTimeout(()=>hide(seq),950)
   return ()=>clearTimeout(timer)
 },[seq,cards,last])
 const locked=turn!==seat||result!==null
 const mismatch=cards&&last.length&&cells[last[0]]===null&&hidden!==seq
 return <div className={'tiles '+kind}>
 {cells.map((owner,i)=>{
   const at=kind==='four'?i%7:i
   const up=owner!==null||flip===i||(last.includes(i)&&hidden!==seq)
   const label=kind==='four'?'Column '+(at+1):cards?'Card '+(i+1):'Square '+(i+1)
   return <button key={i} aria-label={label} disabled={locked||cells[at]!==null||flip===i||!!mismatch}
     tabIndex={kind==='four'&&i>=7?-1:0}
     className={'seat'+owner+(win.includes(i)?' won':'')+(up?' up':'')+(last.includes(i)?' latest':'')}
     onClick={()=>play(at)}>
     {cards?(up?symbols[cards[i]]:<Layers/>):kind==='four'?<i/>:owner===0?<X/>:owner===1?<Circle/>:null}
   </button>
 })}
 </div>
}

function Countdown({ends}){
 const [now,set]=useState(Date.now)
 useEffect(()=>{const t=setInterval(()=>set(Date.now()),250);return()=>clearInterval(t)},[])
 const left=Math.max(0,Math.ceil((ends-now)/1000))
 return <span className="chess-clock">{Math.floor(left/60)}:{String(left%60).padStart(2,'0')}</span>
}
export function Games({hub,name}){
 const {open,ready,pending,game,note,seat,cup,ends}=useSyncExternalStore(hub.subscribe,hub.get)
 const {act}=hub
 if(!open)return null
 const kind=game?.kind||pending?.kind
 const Icon=art[kind]||Gamepad2
 const Board=kind==='chess'?Chessboard:Tiles
 const done=game&&game.result!==null
 const status=done?(game.result==='draw'?'Draw':game.result===seat?'You won!':name+' won'):
   game?.turn===seat?'Your turn':name+'’s turn'
 const role=game&&kind==='pairs'?'You '+game.score[seat]+'  ·  '+game.score[1-seat]+' '+name:
   kind==='chess'?(seat?'Black':'White')+(game?.chess.inCheck()?' · Check':''):
   kind==='three'?(seat?'O':'X'):(seat?'Mint':'Coral')
 return <section className="arcade" role="region" aria-label="Two-player games">
   <div className="game-title"><Icon size={21}/>{titles[kind]||(cup?'Tournament':'Games')}{ends&&<Countdown ends={ends}/>}
     <button aria-label="Minimise games" onClick={hub.toggle}><Minus size={18}/></button>
   </div>
   {cup&&!game?<div className="invitation" role="status">Waiting for both video connections…</div>:pending?<div className="invitation" role="status">
     <span className={'art '+kind}><Icon/></span>
     <strong>{pending.mine?'Waiting for '+name+'…':name+' invited you to play '+titles[kind]}</strong>
     <div><button onClick={()=>act('end')}>{pending.mine?'Cancel invite':'Decline'}</button>
     {!pending.mine&&<button className="yes" onClick={()=>act('accept')}><Check size={17}/>Accept</button>}</div>
   </div>:game?<div className="match-board">
     <div className="game-status" role="status"><b>{status}</b><span>{role}</span></div>
     <Board key={game.id} game={game} seat={seat} play={value=>act('move',value)}/>
     {cup?<small className="game-foot">{note||"Knockout · End call to forfeit"}</small>:<div className="game-actions"><button onClick={()=>act('end')}>{done?'Close game':'Leave game'}</button>
     {done&&<button className="yes" onClick={()=>act('invite',kind)}>Play again</button>}</div>}
   </div>:<>
     <div className="game-sub" role="status">{note||(!ready?'Connecting games…':'Invite '+name+' to play')}</div>
     <div className="game-list">{Object.entries(titles).map(([key,title])=>{
       const Glyph=art[key]
       return <button key={key} aria-label={'Invite to '+title} disabled={!ready} onClick={()=>act('invite',key)}>
         <span className={'art '+key}><Glyph/></span><span>{title}<small>{hints[key]}</small></span><ChevronRight size={18}/>
       </button>
     })}</div>
   </>}
 </section>
}
