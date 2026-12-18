import test from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { readFile, readdir } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'

test('operator approval, moderator MFA, revocation, shutdown and retention', async (t) => {
  const db = new PGlite()
  t.after(() => db.close())
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key, is_anonymous boolean default false,raw_user_meta_data jsonb,raw_app_meta_data jsonb, email text, email_confirmed_at timestamptz default now());
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    grant usage on schema auth to authenticated;
    grant execute on function auth.uid() to authenticated;
  `)
  for (const file of (await readdir('supabase/migrations')).filter(f => f.endsWith('.sql')).sort()) {
    await db.exec(await readFile('supabase/migrations/' + file, 'utf8'))
  }
  const sql = async (q, params = []) => (await db.query(q, params)).rows
  const asUser = async (id, q, params, aal = 'aal1') => {
    await sql("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)", [id,JSON.stringify({sub:id,aal})])
    await db.exec('set role authenticated')
    try { return await sql(q,params) }
    finally { await db.exec('reset role') }
  }
  const rpc = async (id, action, payload = {}, aal) =>
    (await asUser(id, 'select public.vyro($1,$2::jsonb) as data', [action,JSON.stringify({session_id:id,...payload})], aal))[0].data
  const [a,b,mod,c] = Array.from({length:4}, () => randomUUID())
  const access = (id, approved) => sql("select vyro_private.set_beta_access($1,$2,'review-01')",[id,approved])
  const open = flag => sql("select vyro_private.set_matching($1,'control-01')",[flag])
  const guest=randomUUID()
  await assert.rejects(sql('insert into auth.users(id,is_anonymous) values($1,true)',[guest]),/Guest name/)
  await sql('insert into auth.users(id,is_anonymous,raw_user_meta_data,email_confirmed_at) values($1,true,$2,null)',[guest,JSON.stringify({display_name:'Sam',adult:true,admin:true})])
  const info=await rpc(guest,'profile')
  assert.equal(info.profile.display_name,'Sam')
  assert.equal(info.profile.age_verified_at,null)
  assert.equal(info.admin,false)
  await open(true)
  assert.equal(info.live_eligible,true)
  assert.equal((await rpc(guest,'queue',{country:'OTHER'})).state,'searching')
  await rpc(guest,'leave')
  await assert.rejects(rpc(guest,'relay'),/Conversation ended/)
  await sql('update vyro_private.profiles set suspended=true where user_id=$1',[guest])
  await assert.rejects(rpc(guest,'queue'),/beta access/)
  await sql('update vyro_private.profiles set suspended=false where user_id=$1',[guest])
  await access(guest,true)
  await sql('update auth.users set is_anonymous=false where id=$1',[guest])
  await assert.rejects(rpc(guest,'relay'),/beta access/)
  await open(false)
  for(const provider of ['google','x']){
    const id=randomUUID()
    const meta=JSON.stringify({provider})
    await assert.rejects(sql('insert into auth.users(id,raw_user_meta_data) values($1,$2)',[id,meta]),/Registration unavailable/)
    await sql('insert into auth.users(id,raw_app_meta_data) values($1,$2)',[id,meta])
    assert.equal((await rpc(id,'profile')).admin,false)
  }
  for (const id of [a,b,mod,c]) {
    await assert.rejects(sql('insert into auth.users(id,email) values ($1,$2)',[id,id+'@example.test']),/Registration unavailable/)
    await sql('select vyro_private.invite_tester($1,true)',[id+'@EXAMPLE.test'])
    await sql('insert into auth.users(id,email) values ($1,$2)',[id,id+'@example.test'])
    await rpc(id,'save_profile',{display_name:'Tester',adult:true,country:'DE'})
  }
  await assert.rejects(sql('insert into auth.users(id,email) values ($1,$2)',[randomUUID(),a+'@example.test']),/Registration unavailable/)
  await assert.rejects(asUser(a,"select vyro_private.invite_tester('guest@example.test',true)"),/permission denied/)
  await sql('insert into vyro_private.admins(user_id) values ($1)',[mod])
  assert.equal((await rpc(mod,'profile')).admin,true)
  assert.equal((await rpc(a,'profile')).matching_enabled,false)
  await assert.rejects(rpc(mod,'admin_list'),/MFA/)
  await assert.rejects(rpc(mod,'admin_review',{},null),/MFA/)
  await assert.rejects(rpc(mod,'admin_appeal'),/MFA/)
  for (const attempt of [
    "select vyro_private.api_core('queue')",
    "select vyro_private.set_matching(true,'change-01')",
    "select vyro_private.set_beta_access(auth.uid(),true,'review-01')",
    "select vyro_private.safety_cleanup()",
    "select * from vyro_private.safety_audit",
    "update vyro_private.live_control set enabled=true",
    "insert into vyro_private.beta_access values(auth.uid(),now())"
  ]) await assert.rejects(asUser(mod,attempt,[],'aal2'),/permission denied/)
  await assert.rejects(rpc(a,'queue'),/paused/)
  await sql('update auth.users set email_confirmed_at=null where id=$1',[c])
  await assert.rejects(access(c,true),/Confirmed email required/)
  await access(a,true)
  await access(b,true)
  await assert.rejects(rpc(a,'queue'),/paused/)
  await open(true)
  await sql('update vyro_private.profiles set age_verified_at=now() where user_id=$1',[c])
  await assert.rejects(rpc(c,'queue'),/beta access/)
  // The entitlement is checked at join, during selection and at heartbeat.
  const join = (id, options={}) => rpc(id,'queue',{session_id:randomUUID(),...options})
  const country = {pref_kind:'country',pref_value:'DE'}
  await assert.rejects(join(a,country),/Premium/)
  await assert.rejects(join(a,{pref_age:'25-34'}),/Premium/)
  await assert.rejects(join(a,{age_band:'22'}),/Invalid age range/)
  await sql("insert into vyro_private.entitlements(user_id,active_until,provider) values($1,now()+interval '1 day','test')",[a])
  await assert.rejects(join(a,{pref_age:'17'}),/Invalid age range/)
  const stale=randomUUID()
  await join(a,{session_id:stale,pref_age:'25-34'})
  await sql("update vyro_private.entitlements set active_until=now()-interval '1 day' where user_id=$1",[a])
  assert.equal((await join(b,{age_band:'25-34'})).state,'searching')
  assert.equal((await rpc(a,'poll',{session_id:stale})).state,'ended')
  await sql("update vyro_private.entitlements set active_until=now()+interval '1 day' where user_id=$1",[a])
  const filter={...country,pref_age:'35-44',gender:'Other'}
  assert.equal((await join(a,filter)).state,'searching')
  assert.equal((await join(b)).state,'searching')
  assert.equal((await join(b,{age_band:'25-34'})).state,'searching')
  assert.equal((await join(b,{age_band:'35-44',country:'GB'})).state,'searching')
  const paired = await join(b,{age_band:'35-44',country:'DE'})
  assert.equal(paired.state,'matched')
  assert.equal(paired.peer.gender,'Other')
  assert.equal('pref_age' in paired.peer,false)
  assert.equal('age_band' in paired.peer,false)
  assert.deepEqual(await sql('select * from vyro_private.queue'),[])
  await sql('delete from vyro_private.entitlements where user_id=$1',[a])
  await rpc(a,'queue')
  const first = await rpc(b,'queue')
  assert.equal(first.state,'matched')
  await access(a,false)
  await assert.rejects(rpc(a,'relay',{match_id:first.match_id}),/beta access/)
  assert.equal((await rpc(b,'poll')).state,'ended')
  await sql('update auth.users set email=$1 where id=$2',['changed@example.test',b])
  assert.equal((await rpc(b,'profile')).profile.age_verified_at,null)
  await assert.rejects(rpc(b,'queue'),/beta access/)
  await access(b,true)
  await sql('update auth.users set email_confirmed_at=now() where id=$1',[c])
  await access(c,true)
  await rpc(b,'queue',{session_id:randomUUID()})
  const second = await rpc(c,'queue')
  assert.equal(second.state,'matched')
  await rpc(c,'send',{match_id:second.match_id,body:'hello'})
  // Reports only create moderation records. Explicit blocks terminate
  // the current call and prevent matching in either direction.
  const complaint={match_id:second.match_id,reason:'Harassment'}
  await rpc(b,'report',complaint)
  await rpc(b,'report',complaint)
  assert.equal((await rpc(c,'poll')).state,'matched')
  assert.equal((await sql('select * from vyro_private.reports')).length,1)
  assert.deepEqual(await sql('select * from vyro_private.blocks'),[])
  await rpc(b,'block',{match_id:second.match_id})
  assert.equal((await rpc(c,'poll')).state,'ended')
  assert.equal((await join(b)).state,'searching')
  assert.equal((await join(c)).state,'searching')
  assert.equal((await join(b)).state,'searching')
  await access(a,true)
  await rpc(a,'queue',{session_id:randomUUID()})
  await open(false)
  assert.equal((await sql('select count(*)::int n from vyro_private.queue'))[0].n,0)
  assert.equal((await sql('select count(*)::int n from vyro_private.matches where ended_at is null'))[0].n,0)
  for (const action of ['queue','poll','relay','send','signal']) {
    await assert.rejects(rpc(c,action,{match_id:second.match_id}),/paused/)
  }
  await rpc(b,'report',{match_id:second.match_id,reason:'Harassment'})
  const report = (await rpc(mod,'admin_list',{},'aal2')).reports[0]
  await rpc(mod,'admin_review',{id:report.id,status:'suspended'},'aal2')
  await rpc(c,'appeal',{details:'Please review the case.'})
  const appeal = (await rpc(mod,'admin_list',{},'aal2')).appeals[0]
  await rpc(mod,'admin_appeal',{id:appeal.id,decision:'upheld'},'aal2')
  await assert.rejects(access(c,true),/ineligible/)
  await sql('update auth.users set email_confirmed_at=null where id=$1',[mod])
  await assert.rejects(rpc(mod,'admin_list',{},'aal2'),/Moderators/)
  await db.exec(`
    update vyro_private.messages set created_at=now()-interval '20 minutes';
    update vyro_private.matches set ended_at=now()-interval '3 days';
    select vyro_private.safety_cleanup();
  `)
  assert.deepEqual(await sql('select id from vyro_private.matches'),[{id:second.match_id}])
  assert.deepEqual(await sql('select id from vyro_private.messages'),[])
  await db.exec(`
    update vyro_private.reports set reviewed_at=now()-interval '91 days';
    update vyro_private.appeals set reviewed_at=now()-interval '91 days';
    select vyro_private.safety_cleanup();
  `)
  assert.deepEqual(await sql('select id from vyro_private.matches'),[])
  assert.deepEqual(await sql('select id from vyro_private.appeals'),[])
  assert.deepEqual(await sql('select event from vyro_private.safety_audit where reviewer=$1 order by id',[mod]),
    [{event:'report_suspended'},{event:'appeal_upheld'}])
})
