import test from 'node:test';import assert from 'node:assert/strict';import {PGlite} from '@electric-sql/pglite';import {readFile,readdir} from 'node:fs/promises';
const ids=['00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000004'];
test('migration: auth, verification, entitlement, pairing, text chat, reporting and moderation',async()=>{
const db=new PGlite(); await db.exec("create role anon; create role authenticated; create schema auth; create table auth.users (id uuid primary key); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;");
// Simulate the Supabase extension. The separate safety suite exercises the
// no-extension fallback on the exact same migrations.
await db.exec(`
 create schema realtime;
 create table realtime.messages(extension text, body jsonb, event text, topic text, private boolean);
 alter table realtime.messages enable row level security;
 create function realtime.topic() returns text language sql stable as $$
   select current_setting('test.topic',true)
 $$;
 create function realtime.send(jsonb,text,text,boolean) returns void language sql as $$
   insert into realtime.messages values('broadcast',$1,$2,$3,$4)
 $$;
 grant usage on schema realtime to authenticated;
 grant select on realtime.messages to authenticated;
`);
const migration=(await readdir('supabase/migrations')).find(x=>x.endsWith('_vyro_core.sql'));
await db.exec(await readFile('supabase/migrations/'+migration,'utf8'));
for(const id of ids)await db.query('insert into auth.users values($1)',[id]);
async function call(id,action,payload={}){if(['poll','queue','leave'].includes(action))payload={session_id:id,...payload};await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role authenticated');try{return (await db.query('select public.vyro($1,$2::jsonb) as data',[action,JSON.stringify(payload)])).rows[0].data;}finally{await db.exec('reset role');}}
for(let i=0;i<ids.length;i++)await call(ids[i],'save_profile',{display_name:'Tester '+i,country:i===1?'US':'GB',language:'English',adult:true});
await assert.rejects(call(ids[0],null),/Unknown/);
await assert.rejects(call(ids[0],'queue'),/verification/);
await db.query('update vyro_private.profiles set age_verified_at=now() where user_id in ($1,$2,$3)',ids.slice(0,3));
await assert.rejects(call(ids[0],'queue',{pref_kind:'country',pref_value:'US'}),/Premium/);
await db.query("insert into vyro_private.entitlements(user_id,active_until,provider) values($1,now()+interval '1 day','test')",[ids[0]]);
await assert.rejects(call(ids[0],'queue',{session_id:null}),/Session required/);
await assert.equal((await call(ids[0],'queue',{pref_kind:'country',pref_value:'US'})).state,'searching');
await assert.equal((await call(ids[2],'queue')).state,'searching');
const match=await call(ids[1],'queue',{country:'US',gender:'Girl'});
assert.deepEqual((await db.query('select body,event,topic,private from realtime.messages')).rows,
 [{body:{},event:'wake',topic:'veyro:'+ids[0],private:true}]);
await db.query("select set_config('test.topic',$1,false)",['veyro:'+ids[0]]);
await db.exec('set role authenticated');
assert.equal((await db.query('select * from realtime.messages')).rows.length,0);
await db.exec('reset role');
assert.equal(match.state,'matched');assert.equal(match.peer.country,'GB');
const first=await call(ids[0],'poll');assert.equal(first.peer.gender,'Girl');assert.equal(first.match_id,match.match_id);
const offerer=first.initiator?ids[0]:ids[1],answerer=first.initiator?ids[1]:ids[0];
// A stale tab cannot claim or cancel another tab's match.
const obsolete={session_id:ids[3]};
assert.equal((await call(ids[0],'poll',obsolete)).state,'ended');
await call(ids[0],'leave',obsolete);
assert.equal((await call(ids[0],'queue',obsolete)).state,'ended');
assert.equal((await call(ids[0],'queue')).match_id,match.match_id);
assert.equal((await call(ids[1],'poll')).match_id,match.match_id);
await assert.rejects(call(ids[1],'save_profile',{adult:true}),/Leave/);
const signal={match_id:match.match_id,description:{type:'offer',sdp:'v=0'}};
await assert.rejects(call(ids[2],'relay',signal),/ended/);
await assert.rejects(call(ids[2],'signal',signal),/ended/);
await assert.rejects(call(answerer,'signal',signal),/Invalid/);
await assert.rejects(call(offerer,'signal',{...signal,description:{type:'offer',sdp:42}}),/Invalid/);
await call(offerer,'signal',signal);
await assert.rejects(call(offerer,'signal',signal),/Unexpected/);
await call(offerer,'relay',signal);
await call(offerer,'relay',signal);
await assert.rejects(call(offerer,'relay',signal),/limit/);
await call(answerer,'relay',signal);
await assert.rejects(call(offerer,'send',{match_id:match.match_id,body:'  '}),/Invalid/);
assert.deepEqual((await call(answerer,'poll')).signal,signal.description);
await call(answerer,'signal',{...signal,description:{type:'answer',sdp:'v=0'}});
assert.equal((await call(offerer,'poll')).signal.type,'answer');
await call(ids[1],'send',{match_id:match.match_id,body:'hello'});
assert.equal((await call(ids[0],'poll')).messages[0].body,'hello');
await assert.rejects(call(ids[2],'send',{match_id:match.match_id,body:'blocked'}),/ended/);
await call(ids[0],'report',{match_id:match.match_id,reason:'Harassment'});
assert.equal((await call(ids[1],'poll')).state,'ended');
await assert.rejects(call(offerer,'relay',signal),/ended/);
assert.deepEqual((await db.query('select offer,answer from vyro_private.matches')).rows,[{offer:null,answer:null}]);
await assert.rejects(call(ids[1],'admin_list'),/Moderators/);
await db.query('insert into vyro_private.admins values($1)',[ids[3]]);
const reports=(await call(ids[3],'admin_list')).reports;assert.equal(reports.length,1);
await db.query('insert into vyro_private.admins values($1)',[ids[0]]);
await assert.rejects(call(ids[0],'admin_review',{id:reports[0].id,status:'resolved'}),/not found/);
await assert.rejects(call(ids[3],'admin_review',{id:reports[0].id,status:null}),/Invalid/);
await call(ids[3],'admin_review',{id:reports[0].id,status:'suspended'});
await assert.rejects(call(ids[1],'queue'),/suspended/);
await call(ids[1],'appeal',{details:'Please review my account.'});
await assert.rejects(call(ids[1],'appeal',{details:'Repeat appeal.'}),/pending/);
await db.query('insert into vyro_private.admins values($1)',[ids[1]]);
await assert.rejects(call(ids[1],'admin_list'),/Moderators/);
const appeals=(await call(ids[3],'admin_list')).appeals;
await assert.rejects(call(ids[3],'admin_appeal',{id:appeals[0].id}),/Invalid/);
await db.query("update vyro_private.reports set reviewed_at=now()+interval '1 minute' where id=$1",[reports[0].id]);
await assert.rejects(call(ids[3],'admin_appeal',{id:appeals[0].id,decision:'reinstated'}),/newer suspension/);
await db.query("update vyro_private.reports set reviewed_at=now()-interval '1 minute' where id=$1",[reports[0].id]);
await call(ids[3],'admin_appeal',{id:appeals[0].id,decision:'reinstated'});
assert.equal((await call(ids[1],'profile')).profile.suspended,false);
await db.exec('set role authenticated');await assert.rejects(db.query('select * from vyro_private.reports'),/permission denied/);await db.exec('reset role');
// A late report must not cancel an unrelated search.
await call(ids[2],'leave');
const replacement={session_id:ids[1]};
assert.equal((await call(ids[0],'queue',replacement)).state,'searching');
await call(ids[0],'report',{match_id:match.match_id,reason:'Harassment'});
assert.equal((await call(ids[0],'poll',replacement)).state,'searching');
await db.exec("update vyro_private.matches set ended_at=now()-interval '10 minutes'");
assert.equal((await call(ids[1],'queue',{session_id:ids[0]})).state,'searching');
const active=await call(ids[2],'queue',{session_id:ids[3]});
assert.equal(active.state,'matched');
await db.exec("update vyro_private.matches set b_seen=now()-interval '30 seconds' where ended_at is null");
await assert.rejects(call(ids[2],'send',{match_id:active.match_id,body:'late'}),/ended/);
assert.equal((await call(ids[2],'poll',{session_id:ids[3]})).state,'ended');
await db.exec("update vyro_private.messages set created_at=now()-interval '16 minutes';update vyro_private.queue set touched_at=now()-interval '30 seconds';select vyro_private.cleanup()");
assert.equal((await db.query('select * from vyro_private.messages')).rows.length,0);
assert.equal((await db.query('select * from vyro_private.queue')).rows.length,0);
assert.equal((await db.query("select count from vyro_private.rate_limits where action='relay_daily' and user_id=$1",[offerer])).rows[0].count,2);
await db.exec('set role authenticated');
await assert.rejects(db.exec('select vyro_private.cleanup()'),/permission denied/);
await db.exec('reset role');
await db.close();
});
