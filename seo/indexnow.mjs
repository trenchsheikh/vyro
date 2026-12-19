import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {setTimeout as sleep} from 'node:timers/promises'
import {output,routes} from './journal.mjs'
const key='0e1cc24ba394434fa44523f080fa6feb'
const host='veyrochat.com'
const base='https://'+host
const get=async path=>{
 const res=await fetch(base+path,{redirect:'error',signal:AbortSignal.timeout(12000)})
 if(!res.ok)throw Error(path+' HTTP '+res.status)
 return res.text()
}
// Wait for the production alias, never send preview URLs or unbuilt routes.
if(process.env.GITHUB_EVENT_NAME==='push'){
 for(let i=0;i<30;i++){
  const revision=await get('/search-build.txt').catch(()=>null)
  if(revision?.trim()===process.env.GITHUB_SHA)break
  if(i===29)throw Error('This build is not live. Run manually once production is ready.')
  await sleep(8000)
 }
}
if((await get('/'+key+'.txt')).trim()!==key)throw Error('IndexNow key mismatch')
if((await get('/sitemap.xml')).trim()!==output['sitemap.xml'].trim())throw Error('Production sitemap mismatch')
const file='.url-digests'
const previous=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{}
const current={}
const urls=[]
for(const path of ['/',...routes,'/privacypolicy','/termsofservice']){
 const html=await get(path)
 if(!html.includes('rel="canonical" href="'+base+path+'"')||!html.includes('<h1>')||html.includes('noindex'))throw Error('Unexpected page '+path)
 current[path]=createHash('sha256').update(html.replace(/<script[^>]+src=[^>]*><\/script>|<link[^>]+\/assets\/[^>]+>/g,'')).digest('hex')
 if(current[path]!==previous[path])urls.push(base+path)
}
if(urls.length){
 const response=await fetch('https://api.indexnow.org/indexnow',{method:'POST',headers:{'Content-Type':'application/json; charset=utf-8'},body:JSON.stringify({host,key,urlList:urls}),signal:AbortSignal.timeout(20000)})
 console.log('IndexNow HTTP '+response.status+' for '+urls.length+' URLs')
 if(![200,202].includes(response.status))throw Error('IndexNow submission failed')
}else console.log('No page changes')
writeFileSync(file,JSON.stringify(current))
