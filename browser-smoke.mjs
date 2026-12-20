import {chromium} from 'playwright-core';import sparticuz from '@sparticuz/chromium';import assert from 'node:assert/strict';
const b=await chromium.launch({executablePath:await sparticuz.executablePath(),headless:true,args:[...sparticuz.args,'--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
try{
 const page=await b.newPage({viewport:{width:1440,height:900},reducedMotion:"reduce"});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const url=process.env.TEST_URL||'http://127.0.0.1:5173';
 await page.goto(url);await page.getByRole('heading',{name:/Meet people.*worldwide/i}).waitFor();await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(250);await page.screenshot({path:'/tmp/veyro-desktop.png',fullPage:true});
 const greeting=page.getByRole('button',{name:'Show another greeting'});
 await greeting.click();assert.match(await greeting.innerText(),/Hola/);
 await page.getByRole('button',{name:'Another question'}).click();
 assert.match(await page.locator('blockquote').innerText(),/song/);
 page.setDefaultTimeout(5000);
 await page.getByRole('button',{name:'Start video chat'}).first().click();
 await page.getByRole('button',{name:'Location',exact:true}).click();await page.getByText('Stay Worldwide').click();
 await page.getByRole('button',{name:'Boy'}).click();
 for(const [width,height] of [[1440,900],[320,568],[844,390],[390,844]]){
  await page.setViewportSize({width,height});
  await page.screenshot({path:'/tmp/vy'+width+'.png'});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollHeight===innerHeight&&document.querySelector('.fields small').getBoundingClientRect().bottom<=innerHeight));
 }
 await page.getByText('Enable camera & mic').click();
 const popup=page.waitForEvent('popup');
 await page.getByText('Preview in two tabs').click();
 const second=await popup;second.setDefaultTimeout(5000);
 await second.getByText('Girl',{exact:true}).click();await second.getByText('Enable camera & mic').click();await second.getByText('Join preview').click();
 for(const tab of [page,second])await tab.locator('.call-intro .plate-copy small').filter({hasText:'Worldwide'}).waitFor();
 for(const tab of [page,second]){await tab.bringToFront();await tab.waitForFunction(()=>{const v=document.querySelector('video');return v.videoWidth>0&&v.srcObject?.getAudioTracks().length===1},null,{timeout:14000,polling:100})}
 await page.getByLabel('Mute',{exact:true}).click();await page.getByLabel('Unmute').click();await page.getByLabel('Pause camera').click();await page.getByLabel('Resume camera').click();
 for(const [from,to,body] of [[page,second,'Hi there'],[second,page,'Welcome to Tokyo']]){
 if(await from.getByLabel('Open chat').isVisible())await from.getByLabel('Open chat').click()
 await from.getByRole('textbox').fill(body);await from.getByRole('button',{name:'Send'}).click();await to.getByText(body,{exact:false}).waitFor();
 }
 await page.screenshot({path:'/tmp/talk.png'});await page.evaluate(()=>window.testTracks=document.querySelector('.mirror video').srcObject.getTracks());
 await second.getByRole('button',{name:'End',exact:true}).click();await page.getByText('The other tab left the chat.').waitFor();
 assert.ok(await page.evaluate(()=>window.testTracks.every(t=>t.readyState==='ended')));await page.goto(url+'/#home');await page.getByText('Start video chat').first().waitFor();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
 assert.deepEqual(errors,[]);console.log('Passed mobile, desktop and two-way chat');
}finally{await b.close()}
