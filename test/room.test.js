import test from 'node:test'
import assert from 'node:assert/strict'
import { watchRoom,search } from '../src/roomSession.js'
const flush=()=>new Promise(resolve=>setImmediate(resolve))
test('private user channel only triggers a refresh and ignores stale events',async()=>{
 let wake,status,removed=false
 const channel={on(kind,event,cb){assert.equal(kind,'broadcast');assert.equal(event.event,'wake');wake=cb;return this},subscribe(cb){status=cb}}
 const events=[]
 const client={realtime:{async setAuth(){}},channel(name,options){assert.equal(name,'veyro:account-id');assert.equal(options.config.private,true);return channel},async removeChannel(c){removed=c===channel}}
 const stop=watchRoom(client,'account-id',e=>events.push(e))
 await flush()
 status('SUBSCRIBED');wake({payload:{}});status('CLOSED');stop();wake()
 assert.deepEqual(events,[true,true,false]);assert.equal(removed,true)
})
test('a queue response after cancellation cannot restore an old session',async()=>{
 const calls=[]
 let done
 const api=async(action,payload)=>{
  calls.push({action,id:payload.session_id})
  if(action==='queue')return new Promise(resolve=>{done=resolve})
 }
 const s={after:0}
 search(s,api,{},()=>assert.fail('late state'),()=>assert.fail('late error'))
 s.closed=true;s.detach()
 done({state:'matched'});await flush()
 assert.deepEqual(calls.map(c=>c.action),['queue','leave','leave'])
 assert.ok(calls[0].id&&calls.every(c=>c.id===calls[0].id))
})
