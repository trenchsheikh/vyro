// Local component checks with simulated Supabase and Turnstile responses.
import {createServer} from 'vite'
import {chromium} from 'playwright-core'
import bin from '@sparticuz/chromium'
import assert from 'node:assert/strict'
Object.assign(process.env,{VITE_SUPABASE_URL:'http://127.0.0.1:5555',VITE_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test',VITE_TURNSTILE_SITE_KEY:'test'})
const server=await createServer({server:{host:'127.0.0.1',port:0},plugins:[{
 name:'entry-fixture',enforce:'pre',
 load(id){
  if(id.endsWith('/src/main.jsx'))return `
   import React from 'react'
   import {createRoot} from 'react-dom/client'
   import Onboarding from './Onboarding'
   import {AccountDialog} from './Account'
   import './styles.css'
   import './profile.css'
   import './theme.css'
   const root=createRoot(document.querySelector('#root'))
   window.show=mode=>root.render(mode?<AccountDialog key={mode} mode={mode} Logo={()=>null}/>:<Onboarding user={{}} profile={{}} complete={(_,photo)=>window.saved=photo}/>)
   window.show()
  `
 }
}]})
let browser
try{
 await server.listen()
 browser=await chromium.launch({executablePath:await bin.executablePath(),args:bin.args})
 const page=await browser.newPage({viewport:{width:320,height:640}})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.setDefaultTimeout(6000)
 const button=name=>page.getByRole('button',{name,exact:true})
 let payload
 await page.route('http://127.0.0.1:5555/**',route=>{
  if(route.request().method()==='POST')payload=route.request().postDataJSON()
  return route.fulfill({json:{profile:{onboarded_at:'today'}},headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}})
 })
 await page.route('https://challenges.cloudflare.com/**',route=>route.abort())
 await page.goto(server.resolvedUrls.local[0])
 await page.getByLabel('Username').fill('rizzy1c')
 assert(await button('Continue').isDisabled())
 await page.getByRole('checkbox').check()
 await button('Continue').click()
 assert(await button('Finish setup').isDisabled())
 for(const name of ['AI','Music','Travel'])await button(name).click()
 await button('Finish setup').click()
 await page.waitForFunction(()=>window.saved)
 assert.match(payload.picture,/^data:image\/jpeg;base64,/)
 assert.equal(payload.adult,true)
 assert.equal(payload.choices.length,3)
 await page.reload()
 await page.getByLabel('Username').fill('Taylor')
 await page.getByRole('checkbox').check()
 await page.locator('input[type=file]').setInputFiles('public/apple-touch-icon.png')
 await button('Use photo').click()
 const photo=await page.locator('.member-photo img').getAttribute('src')
 await button('Continue').click()
 for(const name of ['AI','Music','Travel'])await button(name).click()
 await button('Finish setup').click()
 await page.waitForFunction(()=>window.saved)
 assert.equal(payload.picture,photo)
 await page.evaluate(()=>window.show('guest'))
 await page.getByLabel('Display name').fill('Taylor')
 await button('Retry verification').waitFor()
 assert(await button('Continue as guest').isDisabled())
 await page.evaluate(()=>{
  window.turnstile={render(el,opts){
   window.opts=opts
   el.style.minWidth=opts.size==='compact'?'150px':'300px'
   opts.callback('test')
   return 'id'
  },remove(){}}
 })
 await button('Retry verification').click()
 await page.waitForFunction(()=>window.opts)
 assert.equal(await page.evaluate(()=>window.opts.size),'compact')
 assert.equal(await page.getByLabel('Display name').inputValue(),'Taylor')
 assert(await button('Continue as guest').isEnabled())
 await page.evaluate(()=>window.opts['expired-callback']())
 assert(await button('Continue as guest').isDisabled())
 await page.evaluate(()=>window.opts.callback('fresh'))
 assert(await button('Continue as guest').isEnabled())
 await page.setViewportSize({width:1280,height:800})
 await page.evaluate(()=>window.show('email'))
 await button('Sign in').waitFor()
 await page.waitForFunction(()=>window.opts.size==='flexible')
 await page.evaluate(()=>window.opts['timeout-callback']())
 assert(await button('Sign in').isDisabled())
 await button('Retry verification').click()
 assert(await button('Sign in').isEnabled())
 assert.deepEqual(errors,[])
 console.log('PASS initials, photo crop, guest and email verification recovery')
}finally{
 await browser?.close()
 await server.close()
}
