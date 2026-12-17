import {chromium} from 'playwright-core';import sparticuz from '@sparticuz/chromium';import assert from 'node:assert/strict';
const b=await chromium.launch({executablePath:await sparticuz.executablePath(),headless:true,args:[...sparticuz.args,'--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']});
try{
 const page=await b.newPage({viewport:{width:1440,height:900},permissions:['camera','microphone']});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const url=process.env.TEST_URL||'http://127.0.0.1:5173';
 await page.goto(url);await page.getByRole('heading',{name:/Meet people.*worldwide/i}).waitFor();await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(250);await page.screenshot({path:'/tmp/vyro-desktop.png',fullPage:true});
 const greeting=page.getByRole('button',{name:'Show another greeting'});
 await greeting.click();assert.match(await greeting.innerText(),/Hola/);
 await page.getByRole('button',{name:'Another question'}).click();
 assert.match(await page.locator('blockquote').innerText(),/song/);
 await page.getByRole('button',{name:'Start video chat'}).first().click();
 await page.getByRole('checkbox').check();
 await page.getByRole('button',{name:'Preview my camera'}).click();await page.waitForSelector('video');
 assert.equal(await page.locator('video').evaluate(v=>!!v.srcObject),true);
 await page.getByRole('button',{name:'Toggle microphone'}).click();assert.equal(await page.locator('video').evaluate(v=>v.srcObject.getAudioTracks()[0].enabled),false);
 await page.getByRole('button',{name:'Toggle camera'}).click();assert.equal(await page.locator('video').evaluate(v=>v.srcObject.getVideoTracks()[0].enabled),false);
 await page.getByRole('button',{name:'End',exact:true}).click();assert.equal(await page.locator('video').count(),0);
 await page.getByRole('button',{name:'Premium',exact:true}).first().click();await page.getByRole('heading',{name:'Make every connection count.'}).waitFor();
 const mobile=await b.newPage({viewport:{width:390,height:844}});mobile.on('pageerror',e=>errors.push(e.message));await mobile.goto(url+'/#home');await mobile.getByRole('heading',{name:/Meet people.*worldwide/i}).waitFor();await mobile.evaluate(()=>document.fonts.ready);await mobile.waitForTimeout(250);await mobile.screenshot({path:'/tmp/vyro-mobile.png',fullPage:true});
 assert.equal(await mobile.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await mobile.goto(url+'/#chat');await mobile.getByRole('heading',{name:'Video chat',exact:true}).waitFor();await mobile.waitForTimeout(250);await mobile.screenshot({path:'/tmp/vyro-chat.png',fullPage:true});
 assert.equal(await mobile.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.deepEqual(errors,[]);console.log('Browser smoke test passed: responsive layout, camera preview, microphone/camera toggle, End, route navigation.');
}finally{await b.close();}
