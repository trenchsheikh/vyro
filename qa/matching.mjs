import {apply,replay} from '../src/rules.js'
const cupTest=process.argv.includes('--cup')
import {spawn} from 'node:child_process'
// Offline app integration. Never points at a deployed site or a hosted database.
// Run from the repo root with node qa/matching.mjs. See qa/README.md for scope.
import assert from 'node:assert/strict'
import {mkdtemp, readFile, readdir, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {build, preview} from 'vite'
import {PGlite} from '@electric-sql/pglite'
import {chromium} from 'playwright-core'
import bin from '@sparticuz/chromium'

import {createRequire} from 'node:module'
import {randomUUID,randomInt} from 'node:crypto'
const native=process.argv.includes('--relay')
const port=randomInt(20000,30000)
const password=randomUUID()
// Optional loopback coturn for long-lived SCTP + media tests.
let turn
const relayServer=!native?null:process.env.COTURN?{
  start(){
    turn=spawn(process.env.COTURN,['-n','--listening-ip=127.0.0.1','--relay-ip=127.0.0.1',
      '--listening-port='+port,'--realm=localhost','--lt-cred-mech','--user=veyro:'+password,
      '--allow-loopback-peers','--no-cli','--no-tls','--no-dtls','--no-tcp','--no-tcp-relay',
      '--relay-threads=1','--pidfile=','--log-file=stdout'],{stdio:'ignore'})
  },
  stop(){turn?.kill()}
}:new (createRequire(import.meta.url)('node-turn'))({
  listeningIps:['127.0.0.1'],relayIps:['127.0.0.1'],listeningPort:port,
  authMech:'long-term',credentials:{veyro:password},debugLevel:'OFF'
})
const origin='http://127.0.0.1:5195'
const accounts=['Hana','Jules','Sam'].map((name,i)=>({
  guest:i<2,id:'00000000-0000-4000-8000-00000000000'+(i+1),name,
  country:['JP','US','DE'][i],token:'local-fixture-'+i
}))
const db=new PGlite()
const calls=[]
const errors=[]
const outDir=await mkdtemp(join(tmpdir(),'veyro-browser-'))
let server,browser

async function rpc(id,action,payload={}){
  return db.transaction(async tx=>{
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[id])
    await tx.exec('set local role authenticated')
    const {rows}=await tx.query('select public.vyro($1,$2::jsonb) as result',[action,JSON.stringify(payload)])
    return rows[0].result
  })
}

async function seed(){
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create table auth.users(id uuid primary key, is_anonymous boolean default false,raw_user_meta_data jsonb,raw_app_meta_data jsonb, email text not null default 'qa@example.test',email_confirmed_at timestamptz default now());
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    grant usage on schema auth to authenticated;
    grant execute on function auth.uid() to authenticated;
  `)
  const migrations=(await readdir('supabase/migrations')).filter(f=>f.endsWith('.sql')).sort()
  for(const f of migrations)await db.exec(await readFile('supabase/migrations/'+f,'utf8'))
  for(const {id,name,country,guest} of accounts){
    if(guest){
      await db.query('insert into auth.users(id,is_anonymous,raw_user_meta_data,email_confirmed_at,email) values($1,true,$2,null,$3)',[id,JSON.stringify({display_name:name,adult:true}),''])
      assert.equal((await rpc(id,'profile')).profile.age_verified_at,null)
    }else{
    await db.query('select vyro_private.invite_tester($1,true)',[id+'@example.test'])
    await db.query('insert into auth.users(id,email) values($1,$2)',[id,id+'@example.test'])
    }
    await rpc(id,'save_profile',{display_name:name,country,adult:true})
    if(!guest)await db.query("select vyro_private.set_beta_access($1,true,'fixture-01')",[id])
  }
  await db.exec("select vyro_private.set_matching(true,'fixture-01')")
}

// This deterministic transport exercises the app's signalling state machine.
// It cannot transport media. Browser capture uses Chromium's fake devices.
function installFixtures(account){
  localStorage.setItem('sb-127-auth-token',JSON.stringify({
    access_token:account.token,token_type:'bearer',expires_in:3600,
    expires_at:Math.floor(Date.now()/1000)+3600,refresh_token:'fixture',
    user:{id:account.id,role:'authenticated',is_anonymous:account.guest,email:account.guest?'':account.name+'@example.invalid'}
  }))
  window.tracks=[]
  window.peers=[]
  const capture=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
  navigator.mediaDevices.getUserMedia=async constraints=>{
    if(window.denyCapture)throw new DOMException('Denied','NotAllowedError')
    const stream=await capture(account.native&&constraints.video?{...constraints,video:{width:320,height:240,frameRate:12}}:constraints)
    window.tracks.push(...stream.getTracks())
    return stream
  }
  if(account.native){
    const Native=window.RTCPeerConnection
    window.RTCPeerConnection=class extends Native{
      constructor(config){super(config);this.config=config;window.peers.push(this)}
      get tracks(){return this.getSenders().map(s=>s.track)}
    }
    return
  }
  window.RTCPeerConnection=class extends EventTarget{
    iceGatheringState='complete'
    connectionState='new'
    signalingState='stable'
    localDescription=null
    remoteDescription=null
    tracks=[]
    constructor(config){super();this.config=config;window.peers.push(this)}
    addTrack(track){this.tracks.push(track)}
    async setLocalDescription(){
      const type=this.remoteDescription?'answer':'offer'
      const sdp='v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\na=candidate:1 1 udp 1677734911 192.0.2.3 55432 typ relay raddr 0.0.0.0 rport 0\r\n'
      this.localDescription={type,sdp,toJSON:()=>({type,sdp})}
      this.signalingState=type==='offer'?'have-local-offer':'stable'
      this.complete()
    }
    async setRemoteDescription(description){
      this.remoteDescription=description
      this.signalingState=description.type==='offer'?'have-remote-offer':'stable'
      this.complete()
    }
    complete(){
      if(!this.localDescription||!this.remoteDescription)return
      this.connectionState='connected'
      this.onconnectionstatechange?.()
      this.dispatchEvent(new Event('connectionstatechange'))
    }
    close(){this.connectionState='closed';this.signalingState='closed'}
  }
}

async function participant(account,desktop){
  const page=await browser.newPage({viewport:desktop?{width:1280,height:820}:{width:390,height:844},reducedMotion:'reduce'})
  page.setDefaultTimeout(native?30000:12000)
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(installFixtures,{...account,native})
  // No Realtime server is running. Exercise polling recovery.
  await page.routeWebSocket('**/*',ws=>ws.close())
  await page.route('**/*',async route=>{
    const request=route.request()
    const url=new URL(request.url())
    if(url.origin!==origin)return route.abort()
    if(url.pathname==='/api/location')return route.fulfill({json:{country:account.country}})
    const social=url.pathname.split('/').at(-1)
    if(['veyro_activity','veyro_visit'].includes(social)){
      const body=request.postDataJSON()
      const data=await db.transaction(async tx=>{
        await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[account.id])
        await tx.exec('set local role authenticated')
        return (await tx.query('select public.'+social+'($1) as result',[body.room??body.mark_read])).rows[0].result
      })
      return route.fulfill({json:data})
    }
    if(social==='tournament'){
      const {op,cid,arg}=request.postDataJSON()
      const data=await db.transaction(async tx=>{
        await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[account.id])
        await tx.exec('set local role authenticated')
        return (await tx.query('select public.tournament($1,$2,$3) as result',[op,cid,arg])).rows[0].result
      })
      return route.fulfill({json:data})
    }
    if(social==='cup-play'){
      const {bid,revision,move}=request.postDataJSON()
      const call=async patch=>(await db.query('select public.cup_move($1,$2,$3,$4) result',[bid,account.id,revision,patch])).rows[0].result
      const {kind,seed,moves}=await call(null)
      const next=apply(replay(kind,seed,moves),move)
      return route.fulfill({json:await call({move,turn:next.turn,result:next.result})})
    }
    const relay=url.pathname==='/api/turn'
    if(!relay&&url.pathname!=='/rest/v1/rpc/vyro')return route.continue()
    try{
      assert.equal(request.headers().authorization,'Bearer '+account.token)
      const body=request.postDataJSON()
      const action=relay?'relay':body.action
      const payload=relay?body:body.payload
      const data=await rpc(account.id,action,payload)
      calls.push({name:account.name,action,match:data.match_id||payload?.match_id})
      if(relay)assert.equal(data.ok,true)
      await route.fulfill({json:relay?{iceServers:native?[{urls:['turn:127.0.0.1:'+port+'?transport=udp'],username:'veyro',credential:password}]:[{urls:['turn:turn.cloudflare.com:3478?transport=udp'],username:'fixture',credential:'fixture'}],ttl:1800}:data})
    }catch(e){
      errors.push(e.message)
      await route.fulfill({status:400,json:{message:e.message}})
    }
  })
  await page.goto(origin+'/#chat')
  await button(page,'Enable camera & mic').waitFor()
  await button(page,'Location').click()
  await button(page,'Allow country lookup').click()
  await page.getByRole('dialog').waitFor({state:'hidden'})
  return page
}
const button=(page,name)=>page.getByRole('button',{name,exact:true})
const enable=page=>button(page,'Enable camera & mic').click()
const joinQueue=page=>button(page,'Find a match').click()
async function stopped(page){
  await page.waitForFunction(()=>window.tracks.length>0&&window.tracks.every(t=>t.readyState==='ended')&&window.peers.every(p=>p.connectionState==='closed'))
}

try{
  relayServer?.start()
  await seed()
  process.env.VITE_SUPABASE_URL=origin
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY='sb_publishable_fixture'
  const config={envFile:false,build:{outDir},logLevel:'error'}
  await build(config)
  server=await preview({...config,preview:{port:5195,strictPort:true,host:'127.0.0.1'}})
  browser=await chromium.launch({executablePath:await bin.executablePath(),args:[...bin.args,'--disable-gpu','--allow-loopback-in-peer-connection','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']})
  const a=await participant(accounts[0],true)
  const b=await participant(accounts[1],false)
  assert.notEqual(a.context(),b.context())
  if(cupTest){
    await db.exec("insert into vyro_private.cups(kind,capacity) values('chess',2)")
    for(const page of [a,b]){
      await page.goto(origin+'/#tournaments')
      await page.locator('.cup-rules').waitFor()
      await page.screenshot({path:'/tmp/rules'+(page===a?'A':'B')+'.png'})
      await button(page,'OK, got it').click()
      await button(page,'Rules').click()
      await page.keyboard.press('Escape')
      await page.locator('.cup-rules').waitFor({state:'detached'})
      await page.locator('.lobby-list article').first().waitFor()
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      await page.screenshot({path:'/tmp/lobby'+(page===a?'A':'B')+'.png'})
      await button(page,'Join Chess · 2 players').click()
      if(page===a)await page.getByText(/1 \/ 2 joined/).waitFor()
    }
    for(const page of [a,b]){
      await page.locator('.chess-clock').waitFor()
      await page.screenshot({path:'/tmp/board'+(page===a?'A':'B')+'.png'})
    }
    const [white,black]=await a.getByText('Your turn').count()?[a,b]:[b,a]
    for(const [page,from,to] of [[white,'f2','f3'],[black,'e7','e5'],[white,'g2','g4'],[black,'d8','h4']]){
      await button(page,from).click()
      await button(page,to).click()
    }
    await black.getByText('You won the tournament!').waitFor()
    await white.getByText(/wins!/).waitFor()
    await black.getByLabel('Public Solana wallet address').fill('So11111111111111111111111111111111111111112')
    await button(black,'Review address').click()
    await button(black,'Confirm address').click()
    await black.getByText(/pending review/).waitFor()
    assert.deepEqual(errors,[])
    console.log('PASS: native tournament video, timed chess, checkmate, winner and claim')
  }else{
  await a.evaluate(()=>window.denyCapture=true)
  await enable(a)
  await a.getByText(/Allow camera and microphone/i).waitFor()
  assert.equal(calls.filter(c=>c.action==='queue').length,0)
  await a.evaluate(()=>window.denyCapture=false)
  await enable(a)
  await joinQueue(a)
  await button(a,'Cancel').click()
  await stopped(a)
  await button(b,'Match with').click()
  await b.getByLabel('Search countries').fill('Japan')
  await b.screenshot({path:'/tmp/country.png'})
  await button(b,'Japan').click()
  await b.locator('.premium-page').waitFor()
  await button(b,'Start video chat').click()
  await button(b,'Location').click()
  await button(b,'Allow country lookup').click()
  await button(b,'Match with').click()
  await b.getByLabel('Age shown on calls').selectOption('25')
  await button(b,'Close location').click()
  await enable(b)
  await a.emulateMedia({reducedMotion:'no-preference'})
  await joinQueue(a)
  await joinQueue(b)
  for(const page of [a,b]){
    await page.waitForFunction(()=>window.peers[0]?.connectionState==='connected')
    assert.deepEqual(await page.evaluate(()=>[peers[0].config.iceTransportPolicy,...peers[0].tracks.map(t=>t.kind).sort()]),['relay','audio','video'])
  }
  if(native){
    await a.locator('.call-intro .plate-age').waitFor()
    assert.equal(await a.locator('.call-intro .plate-age').textContent(),', 25')
    await a.screenshot({path:'/tmp/join-intro.png'})
    assert.equal(await b.locator('.call-intro .plate-age').count(),0)
    await a.locator('.join-caption').waitFor({state:'hidden'})
    for(const page of [a,b]){
      const tile=await page.locator('.screen').first().boundingBox()
      const label=await page.locator('.call-intro .peer-card').boundingBox()
      assert.ok(label.x-tile.x<24 && tile.y+tile.height-label.y-label.height<24)
    }
    await a.emulateMedia({reducedMotion:'reduce'})
  }
  if(native)for(const page of [a,b])await page.waitForFunction(async()=>{
    const stats=await peers[0].getStats(), rows=[...stats.values()]
    const pair=stats.get(rows.find(r=>r.type==='transport')?.selectedCandidatePairId)
    return stats.get(pair?.localCandidateId)?.candidateType==='relay' &&
      stats.get(pair?.remoteCandidateId)?.candidateType==='relay' &&
      rows.some(r=>r.type==='inbound-rtp'&&r.kind==='video'&&r.framesDecoded>2)&&
      rows.some(r=>r.type==='inbound-rtp'&&r.kind==='audio'&&r.packetsReceived>2)
  },null,{polling:150})
  if(native){
    // Sample the actual decoded remote video, not the local preview.
    const color=mono=>{
      const video=document.querySelector('.screens .screen video')
      const canvas=document.createElement('canvas')
      canvas.width=canvas.height=12
      const ctx=canvas.getContext('2d')
      ctx.drawImage(video,0,0,12,12)
      const data=ctx.getImageData(0,0,12,12).data
      let chroma=0,luma=0
      for(let i=0;i<data.length;i+=4){chroma+=Math.abs(data[i+1]-data[i]);luma+=data[i+1]}
      return luma>1000&&(mono?chroma<1440:chroma>4000)
    }
    await b.waitForFunction(color,false,{polling:200})
    await button(a,'Camera effects').click()
    await button(a,'Mono').click()
    await b.waitForFunction(color,true,{polling:200})
    await button(a,'Remove effects').click()
    await b.waitForFunction(color,false,{polling:200})
    await button(a,'Close effects').click()
    console.log('Remote decoded color → mono → color passed')
  }
  if(native){
    const click=(p,n)=>button(p,n).first().click()
    for(const [title,first,second] of [['Chess','e2','e4'],['Memory Pairs','Card 1','Card 2'],['Four in a Row','Column 2','Column 3'],['Tic-Tac-Toe','Square 1','Square 2']]){
      if(!await a.locator('.arcade').count())await click(a,'Games')
      await click(a,'Invite to '+title)
      if(title==='Chess'){
        await click(b,'Decline')
        await a.getByText('Invitation declined').waitFor()
        await click(a,'Invite to '+title)
      }
      await click(b,'Accept')
      for(const page of [a,b])await page.locator('.tiles').waitFor()
      if(title==='Chess'){
        for(const page of [a,b]){
          await click(page,page===a?'Open chat':'Chat history')
        }
        await a.getByLabel('Message',{exact:true}).fill('Game on!')
        await click(a,'Send')
        await b.locator('.transcript').getByText('Game on!').waitFor()
      }
      await click(a,first)
      await click(['Chess','Memory Pairs'].includes(title)?a:b,second)
      if(title==='Chess'){
        await click(b,'e7')
        await click(b,'e5')
        await a.locator('[aria-label=e5] svg.b').waitFor()
        for(const page of [a,b])await click(page,'Close chat')
      }else if(title==='Memory Pairs')await b.locator('.tiles .up').nth(1).waitFor()
      else await a.locator('.tiles .seat1').waitFor()
      await click(b,'Leave game')
      await a.getByText('Game ended').waitFor()
      console.log('Synced',title)
    }
    await click(a,'Minimise games')
  }
  for(const action of ['relay','signal']){
    const requests=calls.filter(c=>c.action===action)
    assert.equal(requests.length,2)
    assert.equal(new Set(requests.map(c=>c.match)).size,1)
    assert.ok(requests[0].match)
  }
  for(const [sender,recipient,body] of [[a,b,'Good morning'],[b,a,'Hello from New York']]){
    await button(sender,'Open chat').click()
    await sender.getByLabel('Message',{exact:true}).fill(body)
    await button(sender,'Send').click()
    if(recipient===b)await b.locator('.call-notes').getByText(body).waitFor()
    else await recipient.getByText(body,{exact:true}).waitFor()
  }
  await b.screenshot({path:'/tmp/mobile-call.png'})
  await a.screenshot({path:'/tmp/desktop-call.png'})
  const mini=b.locator('.mirror')
  const rect=await mini.boundingBox()
  await b.mouse.move(rect.x+20,rect.y+20)
  await b.mouse.down()
  await b.mouse.move(42,265,{steps:6})
  await b.mouse.up()
  assert.ok((await mini.boundingBox()).x<60)
  await button(a,'View profile of Jules').click()
  await a.getByText('Your match can see that you viewed their profile.').waitFor()
  await button(a,'Close').click()
  await button(a,'Reactions').click()
  await button(a,'React 🔥').click()
  await b.locator('.bursts span').getByText('🔥').waitFor({state:'attached'})
  await button(b,'Reactions').click()
  await button(b,'React 👋').click()
  await a.locator('.transcript').getByText('👋').waitFor()
  await button(a,'Close chat').click()
  await button(a,'Full screen').click()
  await button(a,'Exit full screen').click()
  await b.locator('.call-notes>div').first().waitFor({state:'detached',timeout:13000})
  await button(b,'Chat history').click()
  await b.locator('.transcript').getByText('Good morning').waitFor()
  await b.screenshot({path:'/tmp/history.png'})
  await button(b,'Close chat').click()
  // Next ends the first call. The other guest must choose to search again.
  await button(a,'Next').click()
  await stopped(b)
  await button(a,'Cancel').waitFor()
  await joinQueue(b)
  for(const page of [a,b]){
    await page.waitForFunction(()=>peers[1]?.connectionState==='connected')
    assert.equal(await page.evaluate(()=>peers[0].connectionState),'closed')
    assert.equal(await page.getByText('Hello from New York',{exact:true}).count(),0)
    if(native)await page.waitForFunction(async()=>{
      const stats=[...(await peers[1].getStats()).values()]
      return stats.some(r=>r.type==='inbound-rtp'&&r.kind==='video'&&r.framesDecoded>2)&&
        stats.some(r=>r.type==='inbound-rtp'&&r.kind==='audio'&&r.packetsReceived>2)
    })
  }
  const grants=calls.filter(c=>c.action==='relay')
  assert.equal(grants.length,4)
  assert.notEqual(grants[0].match,grants[2].match)
  assert.equal(grants[2].match,grants[3].match)
  // Third participant joins the queue, then Next must preserve capture and swap
  // conversations. A delayed leave from the previous session must be harmless.
  const c=await participant(accounts[2],true)
  await enable(c)
  await joinQueue(c)
  await button(c,'Cancel').waitFor()
  await button(a,'Next').click()
  await stopped(b)
  await button(b,'Report last chat').waitFor()
  await button(b,'Notifications').click()
  await b.getByText('First impression').waitFor()
  await b.getByText('Viewed your profile').waitFor()
  await button(b,'Close').click()
  await a.waitForFunction(()=>peers[2]?.connectionState==='connected')
  await c.waitForFunction(()=>peers[0]?.connectionState==='connected')
  assert.equal(await a.evaluate(()=>peers[1].connectionState),'closed')
  assert.equal(await a.evaluate(()=>tracks.length),4)
  assert.equal(await a.getByText('Hello from New York',{exact:true}).count(),0)
  await button(c,'Report').click()

  await button(c,'Harassment').click()
  await c.getByText('Report saved.',{exact:true}).waitFor()
  assert.equal((await db.query('select * from vyro_private.blocks')).rows.length,0)
  await button(c,'Block').click()
  await stopped(c)
  await button(c,'Confirm block').click()
  await Promise.all([stopped(a),stopped(c)])
  await button(a,'Find a match').waitFor()
  await c.getByText('User blocked.',{exact:true}).waitFor()
  assert.equal((await db.query("select * from vyro_private.reports where reason='Harassment'")).rows.length,1)
  assert.equal((await db.query('select * from vyro_private.blocks')).rows.length,1)
  assert.equal((await db.query('select * from vyro_private.matches where ended_at is null')).rows.length,0)
  // A block still prevents pairing after time passes.
  await db.exec("update vyro_private.matches set created_at=now()-interval '10 minutes', ended_at=now()-interval '9 minutes'")

  await Promise.all([joinQueue(a),joinQueue(c)])
  await Promise.all([a,c].map(page=>button(page,'Cancel').waitFor()))
  await Promise.all([a,c].map(page=>page.waitForResponse(response=>
    response.url().endsWith('/rest/v1/rpc/vyro')&&response.request().postDataJSON().action==='poll'
  )))
  assert.equal((await db.query('select * from vyro_private.queue')).rows.length,2)
  assert.equal((await db.query('select * from vyro_private.matches')).rows.length,3)
  await Promise.all([a.keyboard.press('Escape'),c.keyboard.press('Escape')])
  await Promise.all([stopped(a),stopped(c)])
  assert.deepEqual(errors,[])
  console.log('PASS: three isolated contexts, PGlite, denial, retry, cancel, relay-only setup, SDP, chat, immediate rematch, Next, report, blocked rematch, Escape and camera cleanup. Simulated Auth and devices.',native?'Native WebRTC and local TURN.':'Simulated transport.')
  }
}catch(e){
  console.error('Errors:',errors,'Recent actions:',calls.slice(-10))
  throw e
}finally{
  await browser?.close()
  relayServer?.stop()
  await server?.close()
  await db.close()
  await rm(outDir,{recursive:true,force:true})
}

if(native)process.exit(0) // Disposable node-turn keeps timers open after stop.
