export function guestName(name,age){
 const clean=name.trim().replace(/ +/g,' ')
 if(clean.length<2||clean.length>40||/[\p{Cc}\p{Cf}]/u.test(clean))throw Error('Enter a name with 2–40 characters.')
 if(!/^\d{1,3}$/.test(age)||Number(age)>120)throw Error('Enter your age in whole years.')
 if(Number(age)<18)throw Error('You must be 18 or older to use Veyro.')
 return clean
}
const pending='veyro:oauth'
export async function beginOAuth(client,provider,link=false){
 if(!['google','x'].includes(provider))throw Error('Unsupported provider')
 sessionStorage.setItem(pending,JSON.stringify({time:Date.now(),page:location.hash==='#chat'?'chat':'profile'}))
 const {error}=await client.auth[link?'linkIdentity':'signInWithOAuth']({provider,options:{redirectTo:location.origin+'/'}})
 if(error){sessionStorage.removeItem(pending);throw error}
}
export async function finishOAuth(client){
 const params=new URLSearchParams(location.search)
 const fragment=new URLSearchParams(location.hash.slice(1))
 if(!params.has('code')&&!params.has('error')&&!fragment.has('error'))return
 const raw=sessionStorage.getItem(pending)
 sessionStorage.removeItem(pending)
 history.replaceState(null,'',location.pathname)
 const mail=raw?null:JSON.parse(localStorage.getItem('veyro:mail')||'null')
 const state=JSON.parse(raw)||mail
 if(!Number.isFinite(state?.time)||Date.now()-state.time>(raw?600000:3600000)||!params.get('code')||params.has('error')||fragment.has('error'))throw Error('Sign-in expired or cancelled.')
 const {data,error}=await client.auth.exchangeCodeForSession(params.get('code'))
 if(error||!data?.session)throw Error('Sign-in failed.')
 if(!raw)localStorage.removeItem('veyro:mail')
 location.hash=state.page==='chat'?'chat':'profile'
 if(state.mode==='forgot'||state.mode==='link'||data.redirectType==='recovery')return 'reset'
}

