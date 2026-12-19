// Read-only mainnet estimate. Never use this result as proof of payment or ownership.
const mint='EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
function validKey(key){
 if(typeof key!=='string'||key.length<32||key.length>44)return false
 let value=0n
 for(const c of key){
   const i=alphabet.indexOf(c)
   if(i<0)return false
   value=value*58n+BigInt(i)
 }
 return key.match(/^1*/)[0].length+(value?Math.ceil(value.toString(16).length/2):0)===32
}
async function rpc(method,params){
 const res=await fetch(process.env.SOLANA_MAINNET_RPC_URL||'https://api.mainnet-beta.solana.com',{
   method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(5000),
   body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})
 })
 if(!res.ok)throw Error()
 const data=await res.json()
 if(data.error||data.result?.value==null)throw Error()
 return data.result.value
}
async function threshold(){
 const res=await fetch('https://api.coinbase.com/v2/prices/SOL-USD/spot',{signal:AbortSignal.timeout(4500),cache:'no-store'})
 if(!res.ok)throw Error()
 const {data}=await res.json()
 if(data?.currency!=='USD'||data.base!=='SOL'||!/^\d{1,9}(\.\d{1,16})?$/.test(data.amount))throw Error()
 const [whole,fraction='']=data.amount.split('.')
 const price=BigInt(whole+fraction)
 if(!price)throw Error()
 return (10000000000n*10n**BigInt(fraction.length)+price-1n)/price
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store')
 if(req.method!=='POST')return res.status(405).end()
 if(!/^application\/json\b/i.test(req.headers['content-type']||''))return res.status(415).end()
 const {address,asset}=req.body||{}
 if(!validKey(address)||!['SOL','USDC'].includes(asset))return res.status(400).json({error:'invalid'})
 try{
   const config={commitment:'confirmed'}
   if(asset==='SOL'){
     const [balance,required]=await Promise.all([rpc('getBalance',[address,config]),threshold()])
     if(!Number.isInteger(balance)||balance<0)throw Error()
     return res.json({enough:BigInt(balance)>=required,required:Number(required)/1e9})
   }
   const accounts=await rpc('getTokenAccountsByOwner',[address,{mint},{...config,encoding:'jsonParsed'}])
   let available=0n
   for(const row of accounts){
     const info=row.account?.data?.parsed?.info
     if(info?.owner!==address||info.mint!==mint||info.tokenAmount?.decimals!==6)throw Error()
     if(info.state==='initialized')available+=BigInt(info.tokenAmount.amount)
   }
   return res.json({enough:available>=10000000n,required:10})
 }catch{return res.status(503).json({error:'unavailable'})}
}