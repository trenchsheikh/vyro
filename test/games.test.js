import {test} from 'node:test'
import assert from 'node:assert/strict'
import {arcade} from '../src/games.js'

function pair(kind){
 const a=arcade(true),b=arcade(false)
 a.attach(b.receive)
 b.attach(a.receive)
 a.act('invite',kind)
 b.act('accept')
 const check=()=>{
   const x=a.get().game,y=b.get().game
   assert.deepEqual({...x,chess:x.chess?.fen()},{...y,chess:y.chess?.fen()})
   return x
 }
 function move(m){
   const state=check()
   ;[a,b][state.turn].act('move',m)
   return check()
 }
 return {a,b,move,check}
}
test('chess validates turns, stale events and mate',()=>{
 const {a,b,check,move}=pair('chess')
 b.act('move','e2e4')
 move('e2e5')
 assert.equal(check().seq,0)
 move('f2f3')
 a.receive(JSON.stringify({type:'move',id:check().id,seq:0,move:'e7e5'}))
 assert.equal(check().seq,1)
 move('e7e5')
 move('g2g4')
 assert.equal(move('d8h4').result,1)
 assert.equal(move('e1e2').seq,4)
})
test('four in a row respects gravity and diagonal wins',()=>{
 const {move,check}=pair('four')
 for(const col of [0,1,1,2,3,2,2,3,4,3,3])move(col)
 assert.equal(check().result,0)
})
test('pairs uses a shared deck and keeps turn after matching',()=>{
 const {move,check}=pair('pairs')
 const {cards}=check()
 move(0)
 assert.equal(move(0).seq,1)
 move(cards.findIndex(v=>v!==cards[0]))
 for(let i=0;i<8;i++){
   move(cards.indexOf(i))
   move(cards.lastIndexOf(i))
 }
 assert.equal(check().result,1)
})
test('tic tac toe draw, rematch, close',()=>{
 const {move,check,a,b}=pair('three')
 for(const i of [0,1,2,4,3,5,7,6,8])move(i)
 assert.equal(check().result,'draw')
 b.act('invite','three')
 a.act('accept')
 assert.equal(check().seq,0)
 a.act('end')
 assert.equal(b.get().game,null)
})
test('crossed offers converge and cancellation clears both sides',()=>{
 const a=arcade(true),b=arcade(false),queue=[]
 a.attach(raw=>queue.push(()=>b.receive(raw)))
 b.attach(raw=>queue.push(()=>a.receive(raw)))
 a.act('invite','chess')
 b.act('invite','four')
 queue.splice(0).forEach(fn=>fn())
 assert.equal(a.get().pending.id,b.get().pending.id)
 b.act('end')
 queue.shift()()
 assert.equal(a.get().pending,null)
})
