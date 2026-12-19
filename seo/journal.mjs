import { posts } from './content.mjs'
import { questions } from './questions.mjs'

const base = 'https://veyrochat.com'
const brand = { '@type':'Organization', '@id':base+'/#organization',name:'Veyro',alternateName:'Veyro Chat',description:'One-to-one video chat and games for adults at veyrochat.com',email:'support@veyrochat.com', url:base+'/', logo:base+'/veyro-512.png', sameAs:['https://x.com/veyrochat'] }
const profile = { '@type':'WebSite', '@id':base+'/#website',name:'Veyro',alternateName:['Veyro Chat','veyrochat.com'], url:base+'/', publisher:{'@id':brand['@id']} }
const day='2026-12-19'
const pathOf = post => '/blog/'+post.slug
const esc = text => text.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;')
const schema = obj => '<script type="application/ld+json">'+JSON.stringify({'@context':'https://schema.org',...obj}).replaceAll('<','\\u003c')+'</script>'
const meta=(path,title,desc,type='website')=>`
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${base+path}">
<meta name="robots" content="index,follow,max-image-preview:large">
<meta property="og:site_name" content="Veyro">
<meta property="og:type" content="${type}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${base+path}">
<meta property="og:image" content="${base}/world.webp">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@veyrochat">`
const header='<header><a class="logo" href="/"><img width="34" height="34" src="/veyro.webp" alt="">Veyro</a><a href="/blog">Blog</a><a class="cta" href="/#chat">Start video chat ↗</a></header>'
const footer='<footer><a href="/">Veyro</a><a href="/about">About Veyro</a><a href="/blog">Blog</a><a href="/privacypolicy">Privacy Policy</a><a href="/termsofservice">Terms of Service</a><span>18+ only</span></footer>'
const page=(head,body)=>`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
${head}<link rel="icon" href="/veyro-48.png"><link rel="stylesheet" href="/journal.css"></head>
<body>${header}<main>${body}</main>${footer}</body></html>`
const card=(p,i)=>`<a class="card c${i}" href="${pathOf(p)}"><div class="art" aria-hidden="true"><i></i><b></b><span>${['','◎','Aa','♞','◉','“','↔','≋','✳','文'][i]}</span></div>
<div class="copy"><small>${p.tag}</small><h3>${p.title}</h3><p>${p.desc}</p><strong>Read guide ↗</strong></div></a>`
const blog=()=>page(meta('/blog','Video Chat Guides & Comparisons | Veyro Blog','Compare video chat sites, learn how guest matching works and find games and conversation starters for your next call.')+
 schema({'@type':'Blog',url:base+'/blog',name:'Veyro Blog',publisher:brand,blogPost:posts.map(p=>({'@type':'BlogPosting',headline:p.title,url:base+pathOf(p)}))}),
 `<section class="intro"><small>Veyro Blog</small><h1>Better first hellos<span>.</span></h1><p>Video chat comparisons, practical guides and a few ways to break the ice.</p></section>
 <section aria-label="Featured guide">${card(posts[0],0).replaceAll('h3>','h2>')}</section>
 <section><h2>More to explore</h2><div class="grid">${[8,6,7,1,2,9,3,4,5,...posts.map((_,i)=>i).slice(10)].map(i=>card(posts[i],i)).join('')}</div></section>`)
function article(p){
 const url=base+pathOf(p)
 const crumbs=['Veyro','Blog',p.short].map((name,i)=>({'@type':'ListItem',position:i+1,name,item:[base+'/',base+'/blog',url][i]}))
 return page(meta(pathOf(p),p.short+' | Veyro',p.desc,'article')+
 schema({'@type':'BlogPosting',url,mainEntityOfPage:url,headline:p.title,description:p.desc,datePublished:day,dateModified:day,author:brand,publisher:brand,image:base+'/world.webp'})+
 schema({'@type':'BreadcrumbList',itemListElement:crumbs}),
 `<article><nav><a href="/">Veyro</a> / <a href="/blog">Blog</a> / ${p.tag}</nav>
 <h1>${p.title}</h1><p class="lead">${p.lead}</p>
 <div class="by">By Veyro &nbsp; · &nbsp; <time datetime="${day}">19 December 2026</time></div>
 ${p.sections.map(([title,...paras])=>'<h2>'+title+'</h2>'+paras.map(t=>t.startsWith('<')?t:'<p>'+t+'</p>').join('')).join('')}
 ${p.sources?`<aside>Compared on 19 December 2026 using ${p.sources.map(([name,url])=>'<a href="'+url+'">'+name+'</a>').join(' and ')}. Veyro is independent of the other services mentioned.</aside>`:''}
 <section class="end"><h2>Ready to say hello?</h2><p>One-to-one video chat for adults aged 18 and over.</p><a class="cta" href="/#chat">Start video chat ↗</a></section></article>
 <section><h2>Keep reading</h2><div class="grid">${p.related.map(i=>card(posts[i],i)).join('')}</div></section>`)
}
const about=()=>page(meta('/about','About Veyro | Video Chat, Games and Support','What is Veyro? Learn how video chat at veyrochat.com works, how guest accounts differ from Google sign-in and how to contact Veyro support.')+schema({'@type':'AboutPage',url:base+'/about',name:'About Veyro',mainEntity:brand}),
 `<article><nav><a href="/">Veyro</a> / About</nav><h1>About Veyro</h1>
 <p class="lead">Veyro is a free, one-to-one video chat website for adults. At <a href="/">veyrochat.com</a> you can meet someone from another part of the world, talk face to face and play a game together in the same browser tab.</p>
 <h2>What makes Veyro different?</h2><p>Starting a conversation with someone you’ve never met can be awkward. That’s why Veyro puts games inside the call. Open Games and invite your match to Chess, Memory Pairs, Four in a Row or Tic-Tac-Toe. Either person can decline. You can also use the message panel during a call.</p>
 <h2>How do I join?</h2><p>Open <a href="/">Veyro</a> in a browser and choose Guest to start with a nickname and age. You need a camera and microphone for video chat. To keep a profile across devices, choose Sign in and Continue with Google. Live matching for a registered account may require additional approval.</p>
 <h2>Is Veyro for adults only?</h2><p>Yes. You must be 18 or older. Some participants declare their own age, so a profile is no guarantee of identity. If someone appears underage, end the call and choose Report, then Underage user. Use Block separately if you want to avoid that account.</p>
 <h2>Where can I find official Veyro support?</h2><p>For help with veyrochat.com, email <a href="mailto:support@veyrochat.com">support@veyrochat.com</a>. For a technical issue, include the device, browser and step where it happened. Never include a password, login code or private images. Our social account is <a href="https://x.com/veyrochat">@veyrochat</a>.</p>
 <p>Read the <a href="/privacypolicy">Privacy Policy</a> and <a href="/termsofservice">Terms of Service</a> for details on accounts and safety.</p>
 <section class="end"><h2>First time here?</h2><p>Find a way to start a conversation that feels comfortable.</p><a class="cta" href="/blog/meet-new-people-online">Explore the guide ↗</a></section></article>`)
const pages={'/about':about(),'/blog':blog(),...Object.fromEntries(posts.map(p=>[pathOf(p),article(p)]))}
export const routes=Object.keys(pages)
export const output={...Object.fromEntries(Object.entries(pages).map(([path,html])=>[path.slice(1)+'.html',html])),
 'robots.txt':'User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: '+base+'/sitemap.xml\n',
 'sitemap.xml':'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+['/',...routes,'/privacypolicy','/termsofservice'].map(path=>'<url><loc>'+base+path+'</loc></url>').join('\n')+'\n</urlset>'}
export function journal(){
 return {name:'veyro-journal',
  configureServer(server){server.middlewares.use((req,res,next)=>{
   const path=req.url.split('?')[0]
   const body=pages[path]||output[path.slice(1)]
   if(!body||typeof body!=='string')return next()
   res.setHeader('Content-Type',(path.endsWith('.xml')?'application/xml':path.endsWith('.txt')?'text/plain':'text/html')+'; charset=utf-8')
   res.end(body)
  })},
  generateBundle(){if(process.env.VERCEL_GIT_COMMIT_SHA)this.emitFile({type:'asset',fileName:'search-build.txt',source:process.env.VERCEL_GIT_COMMIT_SHA});for(const [fileName,source] of Object.entries(output))this.emitFile({type:'asset',fileName,source})},
  transformIndexHtml:{order:'pre',handler(html){
   const head=meta('/','Veyro | Free Random Video Chat with Strangers','Veyro is a free one-to-one video chat site for adults worldwide. Join as a guest, send messages and play chess or quick games in your browser. For ages 18+.')+schema({'@graph':[profile,brand,{'@type':'WebApplication',name:'Veyro',alternateName:'Veyro Chat',publisher:{'@id':brand['@id']},url:base+'/',applicationCategory:'CommunicationApplication',operatingSystem:'Web browser',offers:{'@type':'Offer',price:'0',priceCurrency:'GBP'},audience:{'@type':'PeopleAudience',requiredMinAge:18}}]})
   const fallback=`<div class="app"><main><section class="scene"><div class="atlas"><div class="network"><img src="/world.webp" width="1774" height="887" fetchpriority="high" alt="World landmarks connected by chat signals"></div></div><div class="intro"><h1>Meet people<br><em>worldwide.</em></h1><p>Veyro is free one-to-one video chat for adults. Meet a stranger, talk or play a game together.</p><noscript>Enable JavaScript to start a call. Adults only.</noscript></div></section><section class="answers"><h2>Video chat questions</h2>${questions.map(([q,a])=>'<details><summary>'+q+'</summary><p>'+a+'</p></details>').join('')}<div class="guide-links"><a href="/blog/meet-new-people-online">Meet new people online</a><a href="/blog/random-video-chat-sites">Compare chat sites</a><a href="/blog/twostrangers-alternative">TwoStrangers vs Veyro</a></div></section></main><footer><a href="/about">About Veyro</a><a href="/blog">Blog</a><a href="/privacypolicy">Privacy Policy</a><a href="/termsofservice">Terms of Service</a></footer></div>`
   return html.replace('<!--seo-->',head).replace('<div id="root"></div>','<div id="root">'+fallback+'</div>')
  }}
 }
}