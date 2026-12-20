import test from 'node:test'
import assert from 'node:assert/strict'
import {openDevices} from '../src/media.js'

test('capture retries a device startup error with default audio and video',async()=>{
 const calls=[]
 const stream=await openDevices({async getUserMedia(options){
  calls.push(options)
  if(calls.length===1)throw new DOMException('busy','NotReadableError')
  return 'stream'
 }},()=>true)
 assert.equal(stream,'stream')
 assert.deepEqual(calls[1],{video:true,audio:true})
})
test('permission denial and cancelled capture do not prompt again',async()=>{
 for(const name of ['NotAllowedError','AbortError']){
  let count=0
  await assert.rejects(openDevices({async getUserMedia(){
   count++
   throw new DOMException('stopped',name)
  }},()=>name==='NotAllowedError'),name==='NotAllowedError'?/site settings/:/stopped/)
  assert.equal(count,1)
 }
})
test('missing input is identified when the browser lists available devices',async()=>{
 for(const [kind,missing] of [['videoinput',/No microphone/],['audioinput',/No camera/]]){
  await assert.rejects(openDevices({
   async getUserMedia(){throw new DOMException('missing','NotFoundError')},
   async enumerateDevices(){return [{kind}]}
  },()=>true),missing)
 }
})
