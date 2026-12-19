import {Keypair,Transaction} from '@solana/web3.js'
import {build,authorize,runJob} from './chain.mjs'
import assert from 'node:assert/strict'
const signer=Keypair.generate(),player=Keypair.generate(),wallet=player.publicKey.toBase58(),net='devnet'
const block={blockhash:Keypair.generate().publicKey.toBase58(),lastValidBlockHeight:500}
for(const asset of ['SOL','USDC']){
 const tx=build(net,block,signer.publicKey,wallet,asset,10000000,'intent','entry')
 const intent={wallet,message:tx.serializeMessage().toString('base64'),id:'intent',height:500}
 const wire=()=>tx.serialize({requireAllSignatures:false}).toString('base64')
 assert.throws(()=>authorize(signer,intent,wire()))
 tx.partialSign(player)
 assert.equal(tx.verifySignatures(),false)
 assert.throws(()=>authorize(signer,{...intent,message:'different'},wire()))
 const signed=authorize(signer,intent,wire())
 assert.ok(Transaction.from(Buffer.from(signed.wire,'base64')).verifySignatures())
 let outcome,bytes,existing,status=null,height=100
 const conn={
  getLatestBlockhash:async()=>block,getBlockHeight:async()=>height,
  getSignatureStatuses:async()=>({value:[status]}),
  sendRawTransaction:async wire=>{assert.ok(Transaction.from(wire).verifySignatures());if(bytes)assert.ok(bytes.equals(wire));bytes=wire}
 }
 const db=async(op,actor,arg)=>{
   if(op==='signed')return existing={...arg,cluster:net,state:'signed',custody:signer.publicKey.toBase58()}
   if(op==='final')outcome=arg.state
 }
 const ctx={conn,signer,net}
 await runJob(ctx,{id:'r',state:'queued',flow:'refund',cluster:net,custody:signer.publicKey.toBase58(),wallet,asset,units:10000000},db)
 await runJob(ctx,existing,db)
 assert.ok(bytes);assert.equal(outcome,undefined)
 height=600;await runJob(ctx,existing,db);assert.equal(outcome,'review')
 status={confirmationStatus:'finalized',err:{}};await runJob(ctx,existing,db);assert.equal(outcome,'failed')
 status.err=null;await runJob(ctx,existing,db);assert.equal(outcome,'final')
 console.log(asset,'signature checks, retry and finality passed')
}