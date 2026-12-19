import { PGlite } from '@electric-sql/pglite'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const pg=new PGlite()
await pg.exec(`
create schema vyro_private;set search_path=vyro_private,public;
create role anon;create role authenticated;create role service_role;
create table public.veyro_wallet_links(user_id uuid,address text,verified_at timestamptz);
create table cups(id uuid primary key,kind text,capacity integer,cents int,stage integer default 0,finished timestamptz,champion uuid,practice boolean default false);
create table players(cup uuid,person uuid,withdrawn boolean default false,seen timestamptz default now());
create table matches(id uuid default gen_random_uuid(),a uuid,b uuid,a_seen timestamptz,b_seen timestamptz,ended_at timestamptz,a_session uuid,b_session uuid);
create table bouts(cup uuid,stage int,pos int,a uuid,b uuid,room uuid,winner uuid,reason text);
create table claims(cup uuid);create table chips(person uuid,balance int);
create table blocks(blocker uuid,blocked uuid);create table queue(user_id uuid,touched_at timestamptz);
create table admins(user_id uuid);create table profiles(user_id uuid,suspended bool default false);
create table live_control(enabled bool);insert into live_control values(true);
create function live_eligible(uuid) returns boolean language sql as 'select true';
`)
for(const path of ['base.sql','settlement.sql'])await pg.exec(readFileSync(new URL(path,import.meta.url),'utf8'))
const uid=()=>crypto.randomUUID()
const call=async(op,who,arg={})=>(await pg.query("select public.cup_cash($1,$2,'devnet','esc',$3) v",[op,who,JSON.stringify(arg)])).rows[0].v
let seq=0
async function deposit(capacity,asset){
 const actor=uid(),id=uid(),tx='Z'.repeat(78)+String.fromCharCode(65+Math.floor(seq/8))+String.fromCharCode(65+seq++%8),wallet=tx.slice(-2)+'A'.repeat(36)
 await pg.query('insert into public.veyro_wallet_links values($1,$2,now())',[actor,wallet])
 await call('quote',actor,{id,wallet,asset,kind:'chess',size:capacity,units:asset==='USDC'?10000000:60000001,height:200,message:'m'})
 await call('signed',actor,{id,tx,height:200,wire:'w'})
 assert.equal(await call('final',null,{id,tx,state:'final'}),true)
 assert.equal(await call('final',null,{id,tx,state:'final'}),false)
 return {id,actor}
}
const admin=uid()
await pg.query('insert into admins values($1)',[admin]);await pg.query('insert into profiles(user_id) values($1)',[admin])
for(const n of [6,10,12]){
 const asset=n===10?'USDC':'SOL'
 const initial=await deposit(n,asset)
 await call('cancel',initial.actor,{id:initial.id})
 await call('cancel',initial.actor,{id:initial.id})
 const work=await call('work',null);assert.equal(work.length,1)
 assert.equal(work[0].flow,'refund')
 const refund={id:work[0].id,tx:'refund'+n,height:300,wire:'test'}
 await call('signed',null,refund);await call('final',null,{...refund,state:'final'})
 assert.equal((await call('status',initial.actor)).find(x=>x.flow==='entry').status,'refunded')
 let last
 for(let i=0;i<n;i++)last=await deposit(n,asset)
 assert.equal(await call('cancel',last.actor,{id:last.id}),'locked')
 const [entry]=await call('status',last.actor)
 assert.equal(entry.seats,n);assert.ok(entry.locked_at)
 assert.ok((await pg.query('select count(*) n from bouts where cup=$1',[entry.lobby])).rows[0].n>0)
 await pg.query('update cups set champion=$1,finished=now() where id=$2',[last.actor,entry.lobby])
 assert.equal((await call('review',admin)).cups.length,1)
 await call('approve',admin,{id:entry.lobby,treasury:'treasury'})
 const [prize]=await call('work',null);assert.equal(prize.flow,'prize')
 assert.equal(prize.units,n*(asset==='USDC'?10000000:60000001)/2)
 for(const flow of ['prize','vault']){
 const job=flow==='prize'?prize:(await call('work',null))[0]
 assert.equal(job.flow,flow)
 const signed=await call('signed',null,{id:job.id,tx:flow+n,height:300,wire:'test'})
 await call('final',null,{id:job.id,tx:signed.tx,state:'final'})
 }
 console.log(n,'passed')
}
const stale=await deposit(6,'USDC');await pg.exec("update paid_lobbies set deadline=now()-interval '1 minute' where locked_at is null")
await call('tick',null);assert.equal((await call('work',null))[0].flow,'refund')
await pg.close()