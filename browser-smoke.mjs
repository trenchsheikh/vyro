import {chromium} from 'playwright-core';import sparticuz from '@sparticuz/chromium';import assert from 'node:assert/strict';
const b=await chromium.launch({executablePath:await sparticuz.executablePath(),headless:true,args:sparticuz.args});
try{
 const page=await b.newPage({viewport:{width:1440,height:900},reducedMotion:"reduce"});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const url=process.env.TEST_URL||'http://127.0.0.1:5173';
 await page.goto(url);await page.getByRole('heading',{name:/Meet people.*worldwide/i}).waitFor();await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(250);await page.screenshot({path:'/tmp/vyro-desktop.png',fullPage:true});
 const greeting=page.getByRole('button',{name:'Show another greeting'});
 await greeting.click();assert.match(await greeting.innerText(),/Hola/);
 await page.getByRole('button',{name:'Another question'}).click();
 assert.match(await page.locator('blockquote').innerText(),/song/);
 page.setDefaultTimeout(5000);
 await page.getByRole('button',{name:'Start chatting'}).first().click();
 await page.getByLabel('Your country').selectOption('GB');
 await page.getByRole('button',{name:'Boy'}).click();
 for(const [width,height] of [[1440,900],[320,568],[844,390],[390,844]]){
  await page.setViewportSize({width,height});
  await page.screenshot({path:'/tmp/vy'+width+'.png'});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollHeight===innerHeight&&document.querySelector('.fields small').getBoundingClientRect().bottom<=innerHeight));
 }
 const popup=page.waitForEvent('popup');
 await page.getByText('Preview in two tabs').click();
 const second=await popup;second.setDefaultTimeout(5000);
 await second.getByLabel('Your country').selectOption('JP');await second.getByText('Girl',{exact:true}).click();await second.getByText('Join preview').click();
 await page.getByText('Japan · Girl').waitFor();await second.getByText('United Kingdom · Boy').waitFor();
 for(const [from,to,body] of [[page,second,'Hi there'],[second,page,'Welcome to Tokyo']]){
 await from.getByRole('textbox').fill(body);await from.getByRole('button',{name:'Send'}).click();await to.getByText(body).waitFor();
 }
 await page.screenshot({path:'/tmp/talk.png'});
 await second.getByText('End',{exact:true}).click();await page.getByText('The other tab left the chat.').waitFor();
 await page.goto(url+'/#home');await page.getByText('Start chatting').first().waitFor();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
 assert.deepEqual(errors,[]);console.log('Passed mobile, desktop and two-way chat');
}finally{await b.close()}
