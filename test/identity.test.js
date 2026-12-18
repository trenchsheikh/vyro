import {test} from 'node:test'
import assert from 'node:assert/strict'
import {guestName,beginOAuth,finishOAuth} from '../src/identity.js'

test('guest entry rejects blank names, minors and invalid ages',()=>{
 assert.equal(guestName('  Jo   Lee ','18'),'Jo Lee')
 for(const age of ['','17','18.5','1e2','121','-30'])assert.throws(()=>guestName('Jo',age))
 for(const name of ['   ','a','ab\u202e','a'.repeat(41)])assert.throws(()=>guestName(name,'25'))
})
test('Google and X each require a pending login and single-use PKCE exchange',async()=>{
 const store=new Map()
 globalThis.sessionStorage={setItem:(k,v)=>store.set(k,v),getItem:k=>store.get(k)||null,removeItem:k=>store.delete(k)}
 globalThis.location={origin:'https://example.test',pathname:'/',search:'?code=valid',hash:'#chat'}
 globalThis.history={replaceState(){}}
 for(const provider of ['google','x']){
  location.hash='#chat'
  const client={auth:{
   signInWithOAuth:async args=>{assert.equal(args.provider,provider);assert.equal(args.options.redirectTo,'https://example.test/');return {}},
   exchangeCodeForSession:async code=>{assert.equal(code,'valid');return {data:{session:{}}}}
  }}
  await beginOAuth(client,provider)
  await finishOAuth(client)
  assert.equal(location.hash,'chat')
  await assert.rejects(finishOAuth(client))
 }
})
