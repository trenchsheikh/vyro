import { posts } from './content.mjs'
import { questions } from './questions.mjs'

const base = 'https://veyrochat.com'
const brand = { '@type':'Organization', name:'Veyro', url:base+'/', logo:base+'/veyro-512.png', sameAs:['https://x.com/veyrochat'] }
const profile = { '@type':'WebSite', name:'Veyro', url:base+'/', publisher:brand }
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
const footer='<footer><a href="/">Veyro</a><a href="/blog">Blog</a><a href="/privacypolicy">Privacy Policy</a><a href="/termsofservice">Terms of Service</a><span>18+ only</span></footer>'
const page=(head,body)=>`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
${head}<link rel="icon" href="/veyro-48.png"><link rel="stylesheet" href="/journal.css"></head>
<body>${header}<main>${body}</main>${footer}</body></html>`
const card=(p,i)=>`<a class="card c${i}" href="${pathOf(p)}"><div class="art" aria-hidden="true"><i></i><b></b><span>${['','◎','Aa','♞','◉','“'][i]}</span></div>
<div class="copy"><small>${p.tag}</small><h3>${p.title}</h3><p>${p.desc}</p><strong>Read guide ↗</strong></div></a>`
const blog=()=>page(meta('/blog','Video Chat Guides & Comparisons | Veyro Blog','Compare video chat sites, learn how guest matching works and find games and conversation starters for your next call.')+
 schema({'@type':'Blog',url:base+'/blog',name:'Veyro Blog',publisher:brand,blogPost:posts.map(p=>({'@type':'BlogPosting',headline:p.title,url:base+pathOf(p)}))}),
 `<section class="intro"><small>Veyro Blog</small><h1>Better first hellos<span>.</span></h1><p>Video chat comparisons, practical guides and a few ways to break the ice.</p></section>
 <section aria-label="Featured guide">${card(posts[0],0).replaceAll('h3>','h2>')}</section>
 <section><h2>More to explore</h2><div class="grid">${posts.slice(1).map((p,i)=>card(p,i+1)).join('')}</div></section>`)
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
const pages={'/blog':blog(),...Object.fromEntries(posts.map(p=>[pathOf(p),article(p)]))}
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
  generateBundle(){for(const [fileName,source] of Object.entries(output))this.emitFile({type:'asset',fileName,source})},
  transformIndexHtml:{order:'pre',handler(html){
   const head=meta('/','Free Random Video Chat with Strangers | Veyro','Meet adults worldwide in free one-to-one video chat. Join as a guest, send messages and play chess or quick games in your browser. For ages 18+.')+schema({'@graph':[profile,brand,{'@type':'WebApplication',name:'Veyro',url:base+'/',applicationCategory:'CommunicationApplication',operatingSystem:'Web browser',offers:{'@type':'Offer',price:'0',priceCurrency:'GBP'},audience:{'@type':'PeopleAudience',requiredMinAge:18}}]})
   const fallback=`<div class="app"><main><section class="scene"><div class="atlas"><div class="network"><img src="/world.webp" width="1774" height="887" fetchpriority="high" alt="World landmarks connected by chat signals"></div></div><div class="intro"><h1>Meet people<br><em>worldwide.</em></h1><p>Free one-to-one video chat with strangers. Join as a guest or play a game together.</p><noscript>Enable JavaScript to start a call. Adults only.</noscript></div></section><section class="answers"><h2>Video chat questions</h2>${questions.map(([q,a])=>'<details><summary>'+q+'</summary><p>'+a+'</p></details>').join('')}</section></main><footer><a href="/blog">Blog</a><a href="/privacypolicy">Privacy Policy</a><a href="/termsofservice">Terms of Service</a></footer></div>`
   return html.replace('<!--seo-->',head).replace('<div id="root"></div>','<div id="root">'+fallback+'</div>')
  }}
 }
}