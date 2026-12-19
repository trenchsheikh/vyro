import {PGlite} from '@electric-sql/pglite'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {search} from '../src/roomSession.js'
const pg=new PGlite()
await pg.exec(`create schema auth;create schema vyro_private;set search_path=vyro_private,public;
create function auth.uid() returns uuid language sql as $$select current_setting('test.player')::uuid$$;
create table profiles(user_id uuid primary key,gender text,country text default 'OTHER',display_name text,language text,suspended boolean default false,updated_at timestamptz);
create table queue(user_id uuid primary key,session_id uuid,pref_kind text,pref_value text,age_band text,pref_age text,entered_at timestamptz default now(),touched_at timestamptz default now());
create table matches(id uuid primary key default gen_random_uuid(),a uuid,b uuid,a_session uuid,b_session uuid,created_at timestamptz default now(),ended_at timestamptz,ended_by uuid,a_seen timestamptz default now(),b_seen timestamptz default now(),offer jsonb,answer jsonb);
create table searches(user_id uuid,session_id uuid,primary key(user_id,session_id));
create table rate_limits(user_id uuid,action text,bucket timestamptz,count int default 1,primary key(user_id,action,bucket));
create table entitlements(user_id uuid,active_until timestamptz);
create table admins(user_id uuid);create table blocks(blocker uuid,blocked uuid);create table bouts(room uuid);
create table messages(id bigint,sender uuid,body text,match_id uuid,created_at timestamptz);
create function vyro_private.live_eligible(uuid) returns boolean language sql as $$select true$$;
create function vyro_private.compatible(text,text,text) returns boolean language sql as $$select true$$;
create function vyro_private.region(text) returns text language sql as $$select 'Asia'::text$$;
create function vyro_private.wake(uuid) returns void language sql as $$select$$;`)
await pg.exec(readFileSync(new URL('./skip.sql',import.meta.url),'utf8'))
const wait=ms=>new Promise(r=>setTimeout(r,ms))
async function until(check){
 for(let n=0;n<250;n++){if(check())return;await wait(20)}
 throw Error('Timeout')
}
const errors=[]
function player(){
 const id=crypto.randomUUID()
 const x={rounds:0,api:async(op,payload)=>{
  const values=await pg.transaction(async tx=>{
   await tx.query("select set_config('test.player',$1,true)",[id])
   return (await tx.query('select vyro_private.api_core($1,$2) val',[op,JSON.stringify(payload)])).rows[0].val
  })
  if(op==='queue')x.queued=true
  return values
 }}
 x.stop=()=>{x.s.closed=true;x.s.detach()}
 x.start=()=>{
  x.rounds++;x.queued=false
  const s=x.s={after:0,realtime:false}
  search(s,x.api,{country:'OTHER',gender:'Other'},d=>{s.id=d.match_id},m=>{x.stop();errors.push(m)},()=>{x.stop();x.start()})
 }
 return {...{id},x}
}
const people=[player(),player(),player()]
for(const {id} of people)await pg.query('insert into profiles(user_id) values($1)',[id])
const [a,b,c]=people.map(p=>p.x)
a.start();b.start()
await until(()=>a.s.id&&b.s.id)
assert.equal(a.s.id,b.s.id)
await a.s.requestSkip()
assert.equal(a.rounds,1)
await pg.exec("update matches set created_at=now()-interval '4 seconds'")
await a.s.requestSkip()
b.s.connectionFailed('Socket closed')
await until(()=>a.rounds===2&&b.rounds===2&&a.queued&&b.queued)
assert.equal((await pg.query('select count(*) n from queue')).rows[0].n,2)
assert.ok(!a.s.id&&!b.s.id)
c.start()
await until(()=>c.s.id&&(a.s.id||b.s.id))
const next=a.s.id?a:b,waiting=next===a?b:a
assert.equal(next.s.id,c.s.id)
waiting.stop();next.stop()
c.s.wake()
await until(()=>c.s.closed)
assert.equal(c.rounds,1)
assert.equal(waiting.rounds,2)
assert.equal((await pg.query('select count(*) n from queue')).rows[0].n,0)
assert.deepEqual(errors,['Chat ended. You can start another.'])
console.log('Early skip denied, both users requeued, RTC disconnect race handled, new peer paired, End and Cancel stopped')
await pg.close()