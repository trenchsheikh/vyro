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
function recent(storage,key,ttl){
 try{
  const state=JSON.parse(window[storage].getItem(key))
  const age=Date.now()-state?.time
  if(age>=0&&age<ttl)return state
 }catch{}
}

export function pendingMail(){
 return recent('localStorage','veyro:mail',3600000)
}
export function clearMail(){
 try{localStorage.removeItem('veyro:mail')}catch{}
}

export async function finishOAuth(client){
 const params=new URLSearchParams(location.search)
 const fragment=new URLSearchParams(location.hash.slice(1))
 const failed=params.has('error')||fragment.has('error')||params.has('error_code')||fragment.has('error_code')
 if(!params.has('code')&&!failed&&!fragment.has('access_token'))return
 const code=params.get('code'),flowId=params.get('sb_flow_id')
 history.replaceState(null,'',location.pathname)
 const oauth=recent('sessionStorage',pending,600000)
 try{sessionStorage.removeItem(pending)}catch{}
 const mail=pendingMail()
 if(failed)return 'expired'
 if(!code)return 'resume'
 // The SDK verifies the browser's PKCE verifier. App storage only determines navigation.
 const {data,error}=await client.auth.exchangeCodeForSession(code,flowId?{flowId}:undefined)
 if(error||!data?.session)return 'resume'
 if(!oauth)clearMail()
 location.hash=oauth?.page==='chat'?'chat':'profile'
 if(data.redirectType==='recovery'||(!oauth&&mail?.mode==='forgot')||(!oauth&&mail?.mode==='link'&&mail.userId===data.session.user.id))return 'reset'
}
