const $=s=>document.querySelector(s),fmt=n=>Number(n||0).toLocaleString('en-GB')
let days=1,data,version=0
function node(type,parent,txt,cls){
 const el=document.createElement(type)
 if(txt!=null)el.textContent=txt
 if(cls)el.className=cls
 parent.append(el);return el
}
async function api(body){
 const r=await fetch('/api/analytics',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'})
 if(!r.ok)throw r.status
 if(r.status!==204)return r.json()
}
function clear(){
 version++;data=null
 $('main').hidden=true;$('#gate').hidden=false
 for(const key of ['stats','detail','live','graph','readout','coverage'])$('#'+key).replaceChildren()
}
function lines(parent,rows){
 for(const [title,val] of rows){
   const row=node('div',parent,null,'line')
   node('span',row,title);node('b',row,typeof val==='string'?val:fmt(val))
 }
}
function chart(){
 if(!data)return
 const i=$('#metric').selectedIndex+1
 const box=$('#graph');box.replaceChildren()
 const grid=node('div',box,null,'chart'),max=Math.max(1,...data.series.map(r=>r[i]))
 const label=t=>new Date(t).toLocaleString('en-GB',{timeZone:'UTC',day:'numeric',month:'short',...(data.series.length===24?{hour:'2-digit',minute:'2-digit'}:{})})
 const read=txt=>$('#readout').textContent=txt
 for(const r of data.series){
   const unavailable=Date.parse(r[0])+(data.series.length===24?3600000:86400000)<=Date.parse(data.start)
   const b=node('button',grid,null,unavailable?'bar empty':'bar')
   b.style.height=(100*r[i]/max)+'%'
   b.title=label(r[0])+' UTC · '+(unavailable?'Before tracking':fmt(r[i])+' '+$('#metric').value.toLowerCase())
   b.setAttribute('aria-label',b.title)
   b.onfocus=b.onmouseenter=b.onclick=()=>read(b.title)
 }
 const a=node('div',box,null,'row')
 node('small',a,label(data.series[0][0]));node('small',a,label(data.series.at(-1)[0]))
 read('Latest interval · '+fmt(data.series.at(-1)[i])+' '+$('#metric').value.toLowerCase())
}
function render(d){
 const t=d.totals||{},n=k=>Number(t[k]||0),live=d.pages||{}
 const kinds={chess:'Chess',four:'Four in a Row',three:'Tic-Tac-Toe',pairs:'Memory Pairs'}
 const games=Object.entries(kinds).map(([k,v])=>[v,n('game_'+k)+n('cupgame_'+k)])
 const list=(obj,prefix='')=>Object.entries(obj).filter(([k])=>k.startsWith(prefix)).map(([k,v])=>[k.slice(prefix.length).replace(/^./,x=>x.toUpperCase()),v]).sort((a,b)=>b[1]-a[1])
 const stats=$('#stats');stats.replaceChildren()
 for(const [title,value,note] of [['Online now',d.live,'Peak of '+fmt(t.peak)+' in range'],['Registered users',d.registered,fmt(d.newUsers)+' new in range'],['Messages sent',t.messages,fmt(t.reaction)+' reaction clicks'],['Games started',games.reduce((v,r)=>v+r[1],0),fmt(t.cup_finish)+' cups finished']]){
  const card=node('article',stats,null,'card')
  node('div',card,title);node('strong',card,fmt(value));node('small',card,note)
 }
 const el=$('#live');el.replaceChildren()
 lines(el,[['In queue',d.queue],['Active pairings',d.calls],['Tournament seats waiting',d.waiting],['Rounds in play',d.playing],...list(live).map(([k,v])=>[k+' online',v])])
 const detail=$('#detail');detail.replaceChildren()
 function panel(title,rows){
  const el=node('article',detail);node('h2',el,title)
  if(rows.length)lines(el,rows);else node('p',el,'No activity recorded yet.')
 }
 panel('Audience',[['Active accounts today',d.today],['Guest accounts',d.guests],['Linked wallets',d.wallets],['Page views',t.page],['Mobile views',t.mobile],['Desktop views',t.desktop]])
 panel('Matching & calls',[['Searches',t.searches],['Matches created',t.matches],['Connected video calls',t.video],['Skips',t.skip],['Searches cancelled',t.search_cancel],['Average pairing',t.ended?Math.round(t.duration/t.ended)+'s':'—']])
 panel('Games',[...games,['Invites sent',t.invite],['Chat games completed',t.game_finish]])
 panel('Tournaments',[['Entry attempts',t.free_join],['Seats joined',t.players],['Cups started',t.cup_start],['Cups finished',t.cup_finish],['Forfeits & no-shows',t.forfeits],['Wager tab opens',t.wager]])
 panel('Safety & reliability',[['Reports filed',t.reports],['Blocks',t.blocks],['Appeals',t.appeals],['Camera or mic errors',t.media_error],['Connection errors',t.network_error]])
 panel('Interaction',[['Chat opens',t.chat_open],['Profiles visited',t.visits],['Mic toggles',t.mic_toggle],['Camera toggles',t.camera_toggle],['Wallet connection attempts',t.connect_wallet],['Premium clicks',t.premium_click]])
 panel('Views by page',list(t,'view_'))
 $('#coverage').textContent='Event counts since '+new Date(d.start).toLocaleString('en-GB',{timeZone:'UTC'})+' UTC. Earlier intervals are shaded. Account totals include existing accounts.'
 $('#fresh').className='';$('#fresh').textContent='Live · Updated '+new Date(d.at).toLocaleTimeString('en-GB')+' · Refreshes every 15s'
 chart()
}
async function update(){
 const id=++version
 try{
  const d=await api({op:'report',range:days})
  if(id!==version)return
  data=d;render(d);$('#gate').hidden=true;$('main').hidden=false
 }catch(e){
  if(id!==version)return
  if(e===401){clear();return}
  $('#fresh').className='bad';$('#fresh').textContent='Refresh failed · Showing last successful results'
  $('#error').textContent='Reporting is temporarily unavailable. Please retry.'
 }
}
$('#login').onsubmit=async e=>{
 e.preventDefault()
 const form=e.target,b=form.querySelector('button');b.disabled=true;$('#error').textContent=''
 try{await api({op:'login',...Object.fromEntries(new FormData(form))});form.reset();await update()}
 catch(err){$('#error').textContent=err===429?'Too many attempts. Try again in 10 minutes.':err===401?'Incorrect username or password.':'Please try again shortly.'}
 finally{b.disabled=false}
}
$('#logout').onclick=async()=>{clear();try{await api({op:'logout'})}catch{$('#error').textContent='Could not end session. Clear site data before leaving this device.'}}
for(const b of document.querySelectorAll('[data-days]'))b.onclick=()=>{
 days=Number(b.dataset.days)
 for(const el of document.querySelectorAll('[data-days]'))el.setAttribute('aria-pressed',String(el===b))
 update()
}
$('#metric').onchange=chart
$('#export').onclick=()=>{
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([['UTC,Views,Connections,Messages,Peak online,Games',...data.series.map(r=>r.join(','))].join('\n')],{type:'text/csv'}))
 link.download='veyro-activity.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
setInterval(()=>{if(!document.hidden&&data)update()},15000)
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&data)update()})
update()