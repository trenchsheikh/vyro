import {Keypair,PublicKey,Transaction,TransactionInstruction,SystemProgram,Connection} from 'npm:@solana/web3.js@1.98.4'
import {createAssociatedTokenAccountIdempotentInstruction,createTransferCheckedInstruction,getAssociatedTokenAddressSync} from 'npm:@solana/spl-token@0.4.14'
import bs58 from 'npm:bs58@6.0.0'
import {Buffer} from 'node:buffer'

const networks={
 'mainnet-beta':['5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d','EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'],
 devnet:['EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG','4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU']
}
const memo=new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr')
export async function network(net,url,secret){
 if(!Object.hasOwn(networks,net)||!url.startsWith('https://'))throw Error('configuration')
 const conn=new Connection(url,{commitment:'finalized',disableRetryOnRateLimit:true})
 if(await conn.getGenesisHash()!==networks[net][0])throw Error('cluster')
 return {conn,signer:Keypair.fromSecretKey(bs58.decode(secret)),net}
}
export function build(net,block,esc,wallet,asset,units,id,flow){
 if(!Number.isSafeInteger(units)||units<=0||!['SOL','USDC'].includes(asset))throw Error('units')
 const entry=flow==='entry', key=new PublicKey(wallet)
 if(key.equals(esc)||!PublicKey.isOnCurve(key.toBytes()))throw Error('wallet')
 const from=entry?key:esc,to=entry?esc:key
 const t=new Transaction({feePayer:from,recentBlockhash:block.blockhash})
 if(asset==='SOL')t.add(SystemProgram.transfer({fromPubkey:from,toPubkey:to,lamports:units}))
 else{
  const mint=new PublicKey(networks[net][1])
  const dest=getAssociatedTokenAddressSync(mint,to)
  if(!entry)t.add(createAssociatedTokenAccountIdempotentInstruction(esc,dest,to,mint))
  t.add(createTransferCheckedInstruction(getAssociatedTokenAddressSync(mint,from),mint,dest,from,BigInt(units),6))
 }
 // The service signature binds this exact intent, so the player cannot broadcast an untracked charge.
 t.add(new TransactionInstruction({programId:memo,keys:[{pubkey:esc,isSigner:true,isWritable:false}],data:Buffer.from('Veyro '+net+' '+flow+' '+id)}))
 return t
}
export async function price(asset){
 if(asset==='USDC')return 10000000
 if(asset!=='SOL')throw Error('currency')
 const response=await fetch('https://api.coinbase.com/v2/prices/SOL-USD/spot',{signal:AbortSignal.timeout(4500),cache:'no-store'})
 if(!response.ok)throw Error('quote')
 const {data}=await response.json()
 if(data.base!=='SOL'||data.currency!=='USD'||!/^\d+(\.\d{1,12})?$/.test(data.amount))throw Error('quote')
 const [w,f='']=data.amount.split('.'),p=BigInt(w+f)
 if(p<=0n)throw Error('price')
 return Number((10000000000n*10n**BigInt(f.length)+p-1n)/p)
}
export async function quote(context,actor,body,db){
 const {conn,signer,net}=context
 const {kind,size,asset}=body
 if(!['chess','four','three','pairs'].includes(kind)||![6,10,12].includes(size))throw Error('game')
 const wallet=await db('account',actor),id=crypto.randomUUID()
 if(wallet!==body.wallet)throw Error('wallet')
 const units=await price(asset)
 const block=await conn.getLatestBlockhash('finalized')
 const tx=build(net,block,signer.publicKey,wallet,asset,units,id,'entry')
 const fee=(await conn.getFeeForMessage(tx.compileMessage())).value
 if(fee==null)throw Error('fees')
 const balance=await conn.getBalance(new PublicKey(wallet))
 if(balance<fee+(asset==='SOL'?units:0))throw Error('insufficient')
 if(asset==='USDC'){
  const ata=owner=>getAssociatedTokenAddressSync(new PublicKey(networks[net][1]),owner)
  if(!await conn.getAccountInfo(ata(signer.publicKey)))throw Error('configuration')
  const account=ata(new PublicKey(wallet))
  if(!await conn.getAccountInfo(account)||BigInt((await conn.getTokenAccountBalance(account)).value.amount)<BigInt(units))throw Error('insufficient')
 }
 await db('quote',actor,{id,wallet,units,asset,kind,size,message:tx.serializeMessage().toString('base64'),height:block.lastValidBlockHeight})
 return {id,net,units,fee,wire:tx.serialize({requireAllSignatures:false}).toString('base64')}
}
export function authorize(signer,intent,wire){
 if(typeof wire!=='string'||wire.length>1800)throw Error('signature')
 const tx=Transaction.from(Buffer.from(wire,'base64'))
 if(tx.serializeMessage().toString('base64')!==intent.message||!tx.feePayer.equals(new PublicKey(intent.wallet))||!tx.signature||!tx.verifySignatures(false))throw Error('signature')
 tx.partialSign(signer)
 return {id:intent.id,tx:bs58.encode(tx.signature),height:intent.height,wire:tx.serialize().toString('base64')}
}
export async function submit(ctx,user,input,db){
 const row=await db('get',user,{id:input.id})
 const signed=authorize(ctx.signer,row,input.wire)
 if(!await db('signed',user,signed))throw Error('expired')
 return {id:signed.id,tx:signed.tx}
}
export async function runJob(ctx,job,db){
 const {conn,signer,net}=ctx
 if(job.cluster!==net||job.custody!==signer.publicKey.toBase58())throw Error('cluster')
 if(job.state==='queued'){
  if(!['prize','refund','vault'].includes(job.flow))throw Error('flow')
  const block=await conn.getLatestBlockhash('finalized')
  const tx=build(net,block,signer.publicKey,job.wallet,job.asset,job.units,job.id,job.flow)
  tx.sign(signer)
  job=await db('signed',null,{id:job.id,tx:bs58.encode(tx.signature),height:block.lastValidBlockHeight,wire:tx.serialize().toString('base64')})
  if(!job)return
 }
 if(job.state!=='signed')return
 const finish=state=>db('final',null,{id:job.id,tx:job.tx,state})
 const state=(await conn.getSignatureStatuses([job.tx],{searchTransactionHistory:true})).value[0]
 if(state?.confirmationStatus==='finalized')return finish(state.err?'failed':'final')
 if(state)return
 if(await conn.getBlockHeight('finalized')>job.height+32)return finish('review')
 // Retrying uses the identical persisted signature. An ambiguous expired transfer needs reconciliation.
 await conn.sendRawTransaction(Buffer.from(job.wire,'base64'),{skipPreflight:false,maxRetries:2,preflightCommitment:'confirmed'})
}
