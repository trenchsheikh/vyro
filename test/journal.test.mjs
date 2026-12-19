import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {journal,output,routes} from '../seo/journal.mjs'
const root='https://veyrochat.com'
const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8')
const home=journal().transformIndexHtml.handler(read('index.html'))
const valid=['/',...routes,'/privacypolicy','/termsofservice']
const config=JSON.parse(read('vercel.json'))
test('all editorial URLs resolve, are linked and listed once',()=>{
 const locations=Array.from(output['sitemap.xml'].matchAll(/<loc>(.*?)<\/loc>/g),m=>m[1])
 assert.deepEqual(locations,valid.map(p=>root+p))
 assert.ok(output['robots.txt'].includes(root+'/sitemap.xml'))
 const titles=new Set()
 for(const path of ['/',...routes]){
  const page=path==='/'?home:output[config.rewrites.find(r=>r.source===path).destination.slice(1)]
  assert.ok(page.includes('rel="canonical" href="'+root+path+'"'))
  assert.equal(page.match(/<h1>/g)?.length,1)
  titles.add(page.match(/<title>(.+?)<\/title>/)[1])
  assert.ok(page.includes('name="description"'))
  const ld=Array.from(page.matchAll(/<script type="application\/ld\+json">(.+?)<\/script>/g),m=>JSON.parse(m[1]))
  assert.ok(ld.length)
  if(path.startsWith('/blog/')){
   assert.ok(output['blog.html'].includes('href="'+path+'"'))
   assert.equal(ld[0].url,root+path)
   assert.ok(page.includes('href="/#chat"'))
  }
  for(const [,href] of page.matchAll(/<a [^>]*href="(\/[^"]*)"/g)) assert.ok(valid.includes(href.split('#')[0]),href)
 }
 assert.equal(titles.size,routes.length+1)
})