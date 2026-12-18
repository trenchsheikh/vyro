import {chromium} from 'playwright-core'
import bin from '@sparticuz/chromium'
import assert from 'node:assert/strict'
const site=process.env.TEST_URL||'http://127.0.0.1:5179/'
const b=await chromium.launch({executablePath:await bin.executablePath(),args:[...bin.args,'--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'],proxy:process.env.TEST_URL?{server:process.env.HTTPS_PROXY}:undefined})
try{
 const p=await b.newPage({ignoreHTTPSErrors:true})
 p.setDefaultTimeout(30000)
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 const click=name=>p.getByRole('button',{name,exact:true}).click()
 if(!process.env.TEST_URL){
  await p.route('**/auth/v1/settings',route=>route.fulfill({json:{external:{google:true,x:true,anonymous_users:true}}}))
  await p.route('**/auth/v1/signup*',route=>{
   const {data}=route.request().postDataJSON()
   assert.deepEqual(data,{display_name:'Dani',adult:true})
   return route.fulfill({json:{access_token:'local-guest',refresh_token:'local-refresh',expires_in:3600,token_type:'bearer',user:{id:'test-guest',is_anonymous:true}}})
  })
  await p.route('**/rest/v1/rpc/vyro',route=>route.fulfill({json:{live_eligible:true,matching_enabled:true,profile:{display_name:'Dani',country:'OTHER',guest_declared:true}}}))
  await p.route('**/auth/v1/logout*',route=>route.fulfill({status:204}))
 }
 for(const width of [375,1440]){
  await p.setViewportSize({width,height:812})
  await p.goto(site+'#chat',{waitUntil:'domcontentloaded'})
  await click('Continue')
  await p.getByText('Continue with Google',{exact:false}).waitFor()
  await p.getByText('Continue with X',{exact:false}).waitFor()
  await click('Continue with email')
  await p.getByLabel('Email',{exact:true}).waitFor()
  await click('Other sign-in options')
  await click('Continue as guest')
  await p.getByLabel('Display name').fill('Dani')
  await p.getByLabel('Age',{exact:true}).fill('17')
  await click('Continue as guest')
  await p.getByRole('alert').waitFor()
  await p.getByLabel('Age',{exact:true}).fill('24')
  await click('Continue as guest')
  await p.getByText('Hi, Dani!').waitFor()
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.documentElement.scrollHeight<=innerHeight),true)
  assert.equal(await p.evaluate(()=>Array.from(document.querySelectorAll('video')).some(v=>!!v.srcObject)),false)
  await p.reload()
  await click('Enable camera & mic')
  await p.getByLabel('Mute',{exact:true}).waitFor()
  await p.getByRole('button',{name:'Find a match'}).waitFor()
  await click('Log out')
  await p.getByRole('button',{name:'Guest',exact:true}).waitFor()
  assert.equal(await p.evaluate(()=>sessionStorage.getItem('veyro:guest')),null)
  console.log('Guest, age check, preview, logout passed',width)
 }
 assert.deepEqual(errors,[])
}finally{await b.close()}
