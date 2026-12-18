import {PGlite} from '@electric-sql/pglite'
import {readdir,readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
const db=new PGlite()
const accounts=Array.from({length:10},(_,i)=>({id:randomUUID(),name:'Player '+i,country:'US',guest:true}))
async function rpc(id,action,payload={}){
  return db.transaction(async tx=>{
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[id])
    await tx.exec('set local role authenticated')
    const {rows}=await tx.query('select public.vyro($1,$2::jsonb) as result',[action,JSON.stringify(payload)])
    return rows[0].result
  })
}

async function seed(){
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create table auth.users(id uuid primary key, is_anonymous boolean default false,raw_user_meta_data jsonb,raw_app_meta_data jsonb, email text not null default 'qa@example.test',email_confirmed_at timestamptz default now());
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    grant usage on schema auth to authenticated;
    grant execute on function auth.uid() to authenticated;
  `)
  const migrations=(await readdir('supabase/migrations')).filter(f=>f.endsWith('.sql')).sort()
  for(const f of migrations)await db.exec(await readFile('supabase/migrations/'+f,'utf8'))
  for(const {id,name,country,guest} of accounts){
    if(guest){
      await db.query('insert into auth.users(id,is_anonymous,raw_user_meta_data,email_confirmed_at,email) values($1,true,$2,null,$3)',[id,JSON.stringify({display_name:name,adult:true}),''])
      assert.equal((await rpc(id,'profile')).profile.age_verified_at,null)
    }else{
    await db.query('select vyro_private.invite_tester($1,true)',[id+'@example.test'])
    await db.query('insert into auth.users(id,email) values($1,$2)',[id,id+'@example.test'])
    }
    await rpc(id,'save_profile',{display_name:name,country,adult:true})
    if(!guest)await db.query("select vyro_private.set_beta_access($1,true,'fixture-01')",[id])
  }
  await db.exec("select vyro_private.set_matching(true,'fixture-01')")
}

await seed()
const user=accounts[0].id
async function act(u,op,id=null,arg=null){
 return db.transaction(async tx=>{
   await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[u])
   await tx.exec('set local role authenticated')
   return (await tx.query('select public.tournament($1,$2,$3) as t',[op,id,arg])).rows[0].t
 })
}
const list=await act(user,'list')
assert.equal(list.rooms.length,12)
const credit=list.rooms.find(x=>x.practice).id
await act(user,'join',credit)
assert.equal((await act(user,'list')).balance,90)
await act(user,'leave',credit)
assert.equal((await act(user,'list')).balance,100)
const cid=list.rooms.find(x=>x.kind==='chess'&&!x.practice&&x.size===10).id
const fund=()=>db.query("select vyro_private.fund_cup($1,250,'fixture')",[cid])
await fund()
await assert.rejects(fund())
assert.equal((await act(user,'list')).rooms.find(r=>r.id===cid).cents,250)
for(const [i,{id}] of accounts.entries())assert.equal((await act(id,'join',cid)).count,i+1)
let view=await act(user,'watch',cid)
assert.equal(view.rounds.filter(g=>g.reason==='Bye').length,6)
let count=0
while(!view.finished){
 const g=(await db.query('select * from vyro_private.bouts where reason is null limit 1')).rows[0]
 const a=await act(g.a,'watch',cid)
 assert.equal((await rpc(g.a,'poll',{session_id:a.game.session})).match_id,g.room)
 await db.query("update vyro_private.matches set offer='{}',answer='{}' where id=$1",[g.room])
 assert.equal((await act(g.a,'ready',cid,g.id)).game.started,null)
 assert.ok((await act(g.b,'ready',cid,g.id)).game.started)
 const move=(who,rev,patch)=>db.query('select public.cup_move($1,$2,$3,$4)',[g.id,who,rev,patch])
 await assert.rejects(move(g.b,0,null))
 await move(g.a,0,{move:'e2e4',turn:1,result:null})
 await assert.rejects(move(g.a,0,null))
 if(count===0)await db.query("update vyro_private.bouts set started=now()-interval '181 seconds',moved=now()-interval '180 seconds' where id=$1",[g.id])
 else await move(g.b,1,{move:'e7e5',turn:0,result:1})
 count++
 view=await act(user,'watch',cid)
}
assert.equal(count,9)
const champion=(await db.query('select champion from vyro_private.cups where id=$1',[cid])).rows[0].champion
assert.equal((await act(champion,'watch',cid)).won,true)
const wallet='So11111111111111111111111111111111111111112'
await assert.rejects(act(accounts.find(x=>x.id!==champion).id,'claim',cid,wallet))
await assert.rejects(act(champion,'claim',cid,'xxx'))
assert.equal((await act(champion,'claim',cid,wallet)).claim,'pending review')
assert.equal((await act(user,'list')).leaders[0].wins,1)
console.log('10 seats, 6 byes, 9 matches, champion, claims and leaderboard passed')
const next=(await act(user,'list')).rooms.find(x=>!x.practice&&x.size===4).id
for(const {id} of accounts.slice(0,4))await act(id,'join',next)
await db.exec("update vyro_private.bouts set created=now()-interval '46 seconds' where reason is null")
assert.ok((await act(user,'watch',next)).finished)
await db.close()
