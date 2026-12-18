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

export function start(kind,id) {
  return {kind,id,turn:0,seq:0,result:null,win:[],last:[],
    chess:kind==='chess'?new Chess():null,
    cells:Array(kind==='three'?9:kind==='four'?42:16).fill(null),
    cards:kind==='pairs'?deck(id):null,score:[0,0],flip:null}
}

export function apply(game,move) {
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


export function replay(kind,id,moves,visible){
  let game=start(kind,id)
  if(game.cards && visible) game.cards=game.cards.map((_,i)=>visible[i])
  for(const move of moves) game=apply(game,move)
  return game
}
