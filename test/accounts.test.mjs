import {test} from 'node:test'
import assert from 'node:assert/strict'
import {guestName,beginOAuth,finishOAuth} from '../src/identity.js'

function setup(){
 const memory=new Map()
 globalThis.sessionStorage=globalThis.localStorage={getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)}
 globalThis.location={origin:'https://example.test',pathname:'/',hash:'#profile',search:'?code=ok'}
 globalThis.history={replaceState(){}}
 return {auth:{exchangeCodeForSession:async code=>({data:{session:code==='ok'}})}}
}
test('guest entry validates age and normalises the nickname',()=>{
 assert.equal(guestName('  Blue   Sky ','20'),'Blue Sky')
 assert.throws(()=>guestName('test','17'))
})
test('link guest identity without creating a different login',async()=>{
 const client=setup()
 let provider
 client.auth.linkIdentity=async p=>{provider=p.provider;return {}}
 await beginOAuth(client,'google',true)
 assert.equal(provider,'google')
 await finishOAuth(client)
 assert.equal(location.hash,'profile')
 await assert.rejects(finishOAuth(client))
})
test('email verification and recovery callbacks use the initiating browser',async()=>{
 for(const mode of ['link','forgot','signup']){
  const client=setup()
  localStorage.setItem('veyro:mail',JSON.stringify({mode,time:Date.now()}))
  assert.equal(await finishOAuth(client),mode==='signup'?undefined:'reset')
  assert.equal(localStorage.getItem('veyro:mail'),null)
 }
})
test('reject expired or unrequested return codes',async()=>{
 const client=setup()
 await assert.rejects(finishOAuth(client))
 localStorage.setItem('veyro:mail',JSON.stringify({mode:'forgot',time:0}))
 await assert.rejects(finishOAuth(client))
})
