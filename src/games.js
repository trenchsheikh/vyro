import {Chess} from 'chess.js'

export const titles = {chess:'Chess', four:'Four in a Row', pairs:'Memory Pairs', three:'Tic-Tac-Toe'}

function deck(id) {
  // Both peers shuffle the same deck from the invitation seed.
  let seed = parseInt(id.slice(0,8),16)
  const cards = Array.from({length:16},(_,i)=>i%8)
  for(let i=15;i>0;i--){
    seed = (Math.imul(1664525,seed)+1013904223)>>>0
    const j = seed%(i+1)
    ;[cards[i],cards[j]]=[cards[j],cards[i]]
  }
  return cards
}

function start(kind,id) {
  return {kind,id,turn:0,seq:0,result:null,win:[],last:[],
    chess:kind==='chess'?new Chess():null,
    cells:Array(kind==='three'?9:kind==='four'?42:16).fill(null),
    cards:kind==='pairs'?deck(id):null,score:[0,0],flip:null}
}

function apply(game,move) {
  const {kind,chess,turn,cards}=game
  const cells=game.cells.slice()
  const next={...game,cells,turn:1-turn,seq:game.seq+1}
  if(chess){
    if(typeof move!=='string'||!/^([a-h][1-8]){2}[qrbn]?$/.test(move))return
    const legal=chess.moves({square:move.slice(0,2),verbose:true}).find(m=>m.lan===move)
    if(!legal)return
    chess.move(legal)
    next.last=[legal.from,legal.to]
    if(chess.isCheckmate())next.result=turn
    else if(chess.isDraw())next.result='draw'
    return next
  }
  const width=kind==='four'?7:kind==='three'?3:4
  if(!Number.isInteger(move)||move<0||move>=(kind==='four'?7:cells.length)||cells[move]!==null)return
  if(cards){
    const first=game.flip
    if(first===move)return
    if(first===null)return {...next,flip:move,last:[],turn}
    next.flip=null
    next.last=[first,move]
    if(cards[first]===cards[move]){
      cells[first]=cells[move]=turn
      next.turn=turn
      const score=next.score=game.score.slice()
      score[turn]++
      if(!cells.includes(null))next.result=score[0]===score[1]?'draw':Number(score[1]>score[0])
    }
    return next
  }
  let at=move
  if(kind==='four')while(cells[at+width]===null)at+=width
  cells[at]=turn
  next.last=[at]
  for(const [dx,dy] of [[1,0],[0,1],[1,1],[-1,1]]){
    const line=[at]
    for(const dir of [-1,1]){
      for(let i=1;i<4;i++){
        const x=at%width+i*dir*dx,y=Math.floor(at/width)+i*dir*dy
        if(x<0||x>=width||cells[y*width+x]!==turn)break
        line.push(y*width+x)
      }
    }
    if(line.length>=(width===3?3:4))return {...next,result:turn,win:line}
  }
  if(!cells.includes(null))next.result='draw'
  return next
}

// One reliable, ordered transport per call. Only moves cross the wire.
// Each client validates the sender's seat, invitation, sequence and rules.
export function arcade(priority){
  let state={ready:false,open:false},send,timer,closed=false
  const listeners=new Set()
  function set(patch){
    state={...state,...patch}
    listeners.forEach(fn=>fn())
  }
  function clear(note){
    clearTimeout(timer)
    set({game:null,pending:null,note,open:!!note})
  }
  function event(msg,local){
    const {game,pending}=state
    if(!msg||typeof msg.id!=='string'||!/^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(msg.id))return false
    const {type,id,kind}=msg
    if(type==='invite'){
      if(typeof kind!=='string'||!Object.hasOwn(titles,kind)||game?.result===null)return false
      // Crossed invites converge on the caller's offer.
      if(pending&&(local||!pending.mine||priority))return false
      clearTimeout(timer)
      set({pending:{kind,id,mine:local},open:true,game:null,note:''})
      if(local)timer=setTimeout(()=>act('end'),45000)
    }else if(type==='end'&&(pending?.id===id||game?.id===id)){
      clear(local?'':game?'Game ended':pending.mine?'Invitation declined':'Invitation closed')
    }else if(type==='accept'&&pending?.id===id&&pending.mine!==local){
      clearTimeout(timer)
      set({game:start(pending.kind,id),seat:local?1:0,pending:null,open:true})
    }else if(type==='move'&&game?.id===id&&game.result===null&&msg.seq===game.seq&&game.turn===(local?state.seat:1-state.seat)){
      const next=apply(game,msg.move)
      if(!next)return false
      set({game:next})
    }else return false
    return true
  }
  function act(type,value){
    if(!state.ready||closed)return
    const msg=type==='invite'?{type,id:crypto.randomUUID(),kind:value}:
      {type,id:state.pending?.id||state.game?.id,seq:state.game?.seq,move:value}
    if(event(msg,true)){
      try{send(JSON.stringify(msg))}catch{offline()}
    }
  }
  function offline(){
    clearTimeout(timer)
    if(!closed)set({ready:false,game:null,pending:null,note:'Game connection lost'})
  }
  let count=0,until=0
  return {
    get:()=>state,subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn)},
    toggle(){set({open:!state.open,note:''})},act,
    attach(fn){if(!closed){send=fn;set({ready:true})}},
    receive(raw){
      if(closed||!state.ready||typeof raw!=='string'||raw.length>200)return
      if(Date.now()>until){until=Date.now()+1000;count=0}
      if(++count>60)return offline()
      let data
      try{data=JSON.parse(raw)}catch{return}
      event(data,false)
    },
    offline,dispose(){closed=true;clearTimeout(timer);listeners.clear()}
  }
}
