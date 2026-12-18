import test from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { readFile, readdir } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'

test('profile notifications are scoped to active matches, deduplicated, badge-aware and block-aware', async (t) => {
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
  const [a,b,c]=[randomUUID(),randomUUID(),randomUUID()]
  for(const [id,name] of [[a,'Hana'],[b,'Jules'],[c,'Sam']]){
    await db.query('insert into auth.users(id,is_anonymous,raw_user_meta_data,email_confirmed_at) values($1,true,$2,null)',[id, JSON.stringify({display_name:name,adult:true})])
  }
  await db.exec("select vyro_private.set_matching(true,'fixture-01')")
  const room=randomUUID()
  await db.query("insert into vyro_private.matches(id,a,b,a_session,b_session) values ($1,$2,$3,gen_random_uuid(),gen_random_uuid())",[room,a,b])
  const social=(id,fn,arg)=>db.transaction(async tx=>{
   await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[id])
   await tx.exec('set local role authenticated')
   return (await tx.query('select public.veyro_'+fn+'($1) as result',[arg])).rows[0].result
  })
  await assert.rejects(social(c,'visit',room),/unavailable/)
  assert.deepEqual(await social(a,'visit',room),[1])
  assert.deepEqual(await social(a,'visit',room),[1])
  const events=await social(b,'activity',true)
  assert.equal(events.length,2)
  assert.ok(events.some(e=>e.visitor==='Hana'&&!e.seen))
  assert.ok((await social(b,'activity',false)).every(e=>e.seen))
  assert.deepEqual(await social(c,'activity',false),[])
  await db.query('insert into vyro_private.blocks(blocker,blocked) values($1,$2)',[b,a])
  assert.equal((await social(b,'activity',false)).length,1)
  await assert.rejects(social(a,'visit',room),/unavailable/)
  await db.query('delete from vyro_private.blocks')
  await db.query('update vyro_private.matches set ended_at=now() where id=$1',[room])
  await assert.rejects(social(a,'visit',room),/unavailable/)
  await assert.rejects(db.transaction(async tx=>{
    await tx.exec('set local role authenticated')
    await tx.exec('select * from vyro_private.visits')
  }),/permission denied/)
  await assert.rejects(db.transaction(async tx=>{
    await tx.exec('set local role anon')
    await tx.exec('select public.veyro_activity()')
  }),/permission denied/)
})
