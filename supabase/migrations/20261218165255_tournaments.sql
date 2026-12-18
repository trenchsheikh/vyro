-- Lobby rows double as immutable results once finished. Monetary pools are
-- operator-funded only. Practice chips cannot be bought, redeemed or sent.
create table vyro_private.cups(
 id uuid primary key default gen_random_uuid(),
 kind text not null check(kind in ('chess','four','three','pairs')),
 capacity int not null check(capacity between 2 and 32 and capacity%2=0),
 practice boolean not null default false,
 cents int not null default 0 check(cents>=0 and (not practice or cents=0)),
 stage int not null default 0, champion uuid, finished timestamptz,
 created timestamptz default now()
);
create table vyro_private.players(
 cup uuid references vyro_private.cups on delete cascade, person uuid,
 seen timestamptz not null default now(), withdrawn boolean default false,
 primary key(cup,person)
);
create index players_person on vyro_private.players(person);
create table vyro_private.bouts(
 id uuid primary key default gen_random_uuid(),cup uuid references vyro_private.cups on delete cascade,
 stage int, pos int, a uuid,b uuid, room uuid, seed uuid not null default gen_random_uuid(),
 ready_a boolean default false,ready_b boolean default false,
 created timestamptz default now(), started timestamptz, moved timestamptz,
 spent_a numeric default 0,spent_b numeric default 0,seat int default 0,
 moves jsonb default '[]', visible jsonb default '{}', winner uuid,reason text,
 unique(cup,stage,pos)
);
create table vyro_private.claims(
 cup uuid primary key references vyro_private.cups, person uuid not null,
 wallet text not null, submitted timestamptz default now(),
 status text default 'pending review' check(status in ('pending review','approved','rejected','paid'))
);
create table vyro_private.chips(person uuid primary key,balance int default 100 check(balance>=0));
alter table vyro_private.cups enable row level security;
alter table vyro_private.players enable row level security;
alter table vyro_private.bouts enable row level security;
alter table vyro_private.claims enable row level security;
alter table vyro_private.chips enable row level security;
revoke all on vyro_private.cups,vyro_private.players,vyro_private.bouts,vyro_private.claims,vyro_private.chips from public,anon,authenticated;
insert into vyro_private.cups(kind,capacity,practice)
 select k,n,p from unnest(array['chess','four','pairs','three']) k cross join (values(4,false),(10,false),(10,true)) as choices(n,p);

create function vyro_private.cup_tick(cid uuid) returns void
language plpgsql set search_path=pg_catalog,vyro_private,pg_temp as $$
declare c cups; g bouts; m matches; seeds uuid[]; x uuid; y uuid; w uuid; why text; mid uuid; size int:=2; idx int; alive_a boolean;alive_b boolean; elapsed numeric;
begin
 select * into c from cups where id=cid and finished is null for update;
 if not found then return;end if;
 if c.stage=0 then
   with gone as (delete from players where cup=cid and seen<now()-interval '22 seconds' returning person)
    update chips set balance=balance+10 where c.practice and person in(select person from gone);
   select array_agg(person order by random()) into seeds from players where cup=cid;
   if coalesce(cardinality(seeds),0)<>c.capacity then return; end if;
   insert into cups(kind,capacity,practice) values(c.kind,c.capacity,c.practice);
   while size<c.capacity loop size:=size*2;end loop;
   -- Spread unpaired seeds across slots, never a bye vs a bye.
   for idx in 1..size-c.capacity loop
     seeds:=seeds[1:idx*2-1]||array[null::uuid]||seeds[idx*2:];
   end loop;
 else
   for g in select * from bouts where cup=cid and stage=c.stage and reason is null order by pos for update loop
     select * into m from matches where id=g.room;
     alive_a:=exists(select 1 from players where person=g.a and cup=cid and not withdrawn and seen>=now()-interval '22 seconds' and live_eligible(person));
     alive_b:=exists(select 1 from players where person=g.b and cup=cid and not withdrawn and seen>=now()-interval '22 seconds' and live_eligible(person));
     why:=null;w:=null;
     if not alive_a or not alive_b or m.ended_at is not null or m.id is null or least(m.a_seen,m.b_seen)<now()-interval '25 seconds' then
       why:='Forfeit';
       if alive_a and (not alive_b or m.ended_by=g.b or m.b_seen<now()-interval '25 seconds') then w:=g.a;
       elsif alive_b and (not alive_a or m.ended_by=g.a or m.a_seen<now()-interval '25 seconds') then w:=g.b;end if;
     elsif g.started is null and now()>g.created+interval '45 seconds' then
       why:='No show';w:=case when g.ready_a then g.a when g.ready_b then g.b end;
     elsif g.started+interval '180 seconds'<=now() then
       why:='Time';
       elapsed:=extract(epoch from g.started+interval '180 seconds'-g.moved);
       w:=case when g.spent_a+case when g.seat=0 then elapsed else 0 end <= g.spent_b+case when g.seat=1 then elapsed else 0 end then g.a else g.b end;
     end if;
     if why is not null then
       update bouts set reason=why,winner=w where id=g.id;
       update matches set ended_at=now(),offer=null,answer=null where id=g.room and ended_at is null;
     end if;
   end loop;
   if exists(select 1 from bouts where cup=cid and stage=c.stage and reason is null) then return;end if;
   select array_agg(winner order by pos) into seeds from bouts where cup=cid and stage=c.stage;
 end if;
 loop
   if cardinality(seeds)=1 then
     update cups set finished=now(),champion=seeds[1] where id=cid;
     if c.practice then update chips set balance=balance+c.capacity*5 where person=seeds[1];end if;
     return;
   end if;
   c.stage:=c.stage+1;
   update cups set stage=c.stage where id=cid;
   for idx in 1..cardinality(seeds)/2 loop
     x:=seeds[2*idx-1];y:=seeds[2*idx];mid:=null;why:=null;w:=null;
     if x is not null and not exists(select 1 from players where cup=cid and person=x and not withdrawn and seen>now()-interval '22 seconds' and live_eligible(x)) then x:=null;end if;
     if y is not null and not exists(select 1 from players where cup=cid and person=y and not withdrawn and seen>now()-interval '22 seconds' and live_eligible(y)) then y:=null;end if;
     if exists(select 1 from queue where user_id=x and touched_at>now()-interval '20 seconds') or exists(select 1 from matches where x in(a,b) and ended_at is null and least(a_seen,b_seen)>now()-interval '25 seconds') then x:=null;end if;
     if exists(select 1 from queue where user_id=y and touched_at>now()-interval '20 seconds') or exists(select 1 from matches where y in(a,b) and ended_at is null and least(a_seen,b_seen)>now()-interval '25 seconds') then y:=null;end if;
     if x is null or y is null then why:='Bye';w:=coalesce(x,y);
     elsif exists(select 1 from blocks where (blocker=x and blocked=y) or (blocker=y and blocked=x))
       or not exists(select 1 from live_control where enabled) then why:='Unavailable';
     else
       insert into matches(a,b,a_session,b_session) values(x,y,gen_random_uuid(),gen_random_uuid()) returning id into mid;
     end if;
     insert into bouts(cup,stage,pos,a,b,room,winner,reason) values(cid,c.stage,idx,x,y,mid,w,why);
   end loop;
   if exists(select 1 from bouts where cup=cid and stage=c.stage and reason is null) then return;end if;
   select array_agg(winner order by pos) into seeds from bouts where cup=cid and stage=c.stage;
 end loop;
end $$;
revoke all on function vyro_private.cup_tick(uuid) from public,anon,authenticated;

create function vyro_private.wallet_valid(address text) returns boolean
language plpgsql immutable set search_path='' as $$
declare n numeric:=0; i int; bytes int:=0; digit int;
begin
 if address is null or length(address) not between 32 and 44 then return false;end if;
 for i in 1..length(address) loop
  digit:=strpos('123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz',substr(address,i,1))-1;
  if digit<0 then return false;end if;
  n:=58*n+digit;
 end loop;
 if n=0 then return false;end if;
 while n>0 loop bytes:=bytes+1;n:=div(n,256);end loop;
 return bytes+length(address)-length(ltrim(address,'1'))=32;
end $$;

create function public.tournament(op text default 'list', cid uuid default null, arg text default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,vyro_private,pg_temp as $$
declare u uuid:=auth.uid(); c cups; active uuid; g bouts; answer jsonb; rows_count int;
begin
 if op='list' then
   return jsonb_build_object('rooms',(select jsonb_agg(jsonb_build_object('id',id,'kind',kind,'size',capacity,'practice',practice,'cents',cents,
    'count',(select count(*) from players where cup=id and seen>=now()-interval '22 seconds')) order by capacity,kind)
    from cups where stage=0),
    'leaders',coalesce((select jsonb_agg(x) from (select p.display_name as name,count(*) wins,max(t.finished) latest
      from cups t join profiles p on p.user_id=t.champion where not p.suspended group by p.user_id order by wins desc,latest desc limit 20)x),'[]'),
    'balance',coalesce((select balance from chips where person=u),100),
    'mine',(select jsonb_agg(jsonb_build_object('id',t.id,'kind',t.kind,'won',t.champion=u,'finished',t.finished,'cents',t.cents) order by t.created desc)
      from cups t join players p on p.cup=t.id where p.person=u and
       ((t.finished is null and not p.withdrawn and p.seen>=now()-interval '22 seconds' and (t.stage=0 or exists(select 1 from bouts z where z.cup=t.id and z.stage=t.stage and (z.winner=u or (u in(z.a,z.b) and z.reason is null))))) or
        (t.champion=u and not t.practice and not exists(select 1 from claims where cup=t.id)))));
 end if;
 if u is null or cid is null or op not in ('join','leave','watch','ready','claim') then raise exception 'Sign in to continue';end if;
 if octet_length(arg)>100 then raise exception 'Invalid request';end if;
 insert into rate_limits(user_id,action,bucket) values(u,'cup',date_trunc('minute',now()))
 on conflict on constraint rate_limits_pkey do update set count=rate_limits.count+1 returning count into rows_count;
 if rows_count>180 then raise exception 'Slow down and try again';end if;
 if op='join' then perform pg_advisory_xact_lock_shared(832720);perform pg_advisory_xact_lock(832719);end if;
 select * into c from cups where id=cid for update;
 if not found then raise exception 'Tournament unavailable';end if;
 if op='join' then
   if not live_eligible(u) or not exists(select 1 from live_control where enabled) then raise exception 'Complete your adult profile and check live access';end if;
   if c.stage<>0 then raise exception 'Lobby filled. Choose a new lobby.';end if;
   select t.id into active from cups t join players pp on t.id=pp.cup where pp.person=u and not pp.withdrawn and t.finished is null and t.id<>cid
     and (t.stage=0 and pp.seen>=now()-interval '22 seconds' or t.stage>0 and exists(
     select 1 from bouts b where b.cup=t.id and b.stage=t.stage and u in (b.a,b.b) and (b.reason is null or b.winner=u))) limit 1;
   if active is not null then raise exception 'Leave your current tournament first';end if;
   if exists(select 1 from matches where ended_at is null and u in (a,b) and least(a_seen,b_seen)>now()-interval '25 seconds')
      or exists(select 1 from queue where user_id=u and touched_at>now()-interval '20 seconds') then raise exception 'End your current call first';end if;
   if exists(select 1 from players pp join blocks bl on (bl.blocker=u and bl.blocked=pp.person) or (bl.blocked=u and bl.blocker=pp.person)
     where pp.cup=cid and pp.seen>now()-interval '22 seconds') then raise exception 'Choose another lobby';end if;
   perform cup_tick(cid);
   insert into players(cup,person) values(cid,u) on conflict do nothing;
   if found and c.practice then
     insert into chips(person) values(u) on conflict do nothing;
     update chips set balance=balance-10 where person=u and balance>=10;
     if not found then raise exception 'Not enough play credits';end if;
   end if;
 end if;
 if not exists(select 1 from players where cup=cid and person=u) then raise exception 'Not a participant';end if;
 if op='leave' and c.stage=0 then
   delete from players where cup=cid and person=u;
   if c.practice then update chips set balance=balance+10 where person=u;end if;
   return '{}';
 elsif op='leave' then update players set withdrawn=true where cup=cid and person=u;
 elsif op='claim' then
   if c.champion is distinct from u or c.practice or not wallet_valid(arg) then raise exception 'Check your Solana address and eligibility';end if;
   insert into claims(cup,person,wallet) values(cid,u,arg);
 else
   update players set seen=now() where cup=cid and person=u and not withdrawn and (c.stage=0 or seen>=now()-interval '22 seconds');
 end if;
 if op='ready' then
   update bouts b set ready_a=ready_a or a=u,ready_b=ready_b or b.b=u
    where b.cup=cid and b.id=arg::uuid and u in (a,b.b) and reason is null and started is null
    and b.created>now()-interval '45 seconds' and exists(select 1 from matches m where m.id=b.room and m.offer is not null and m.answer is not null and m.ended_at is null);
   update bouts set started=now(),moved=now() where cup=cid and started is null and ready_a and ready_b and reason is null;
 end if;
 perform cup_tick(cid);
 select * into c from cups where id=cid;
 select * into g from bouts where cup=cid and stage=c.stage and u in(a,b) and reason is null;
 answer:=jsonb_build_object('id',cid,'kind',c.kind,'practice',c.practice,'size',c.capacity,'stage',c.stage,'cents',c.cents,'now',now(),
   'finished',c.finished,'won',coalesce(c.champion=u,false),'claim',(select status from claims where cup=cid and person=u),
   'champion',(select display_name from profiles where user_id=c.champion),
   'out',c.stage>0 and not exists(select 1 from bouts where cup=cid and stage=c.stage and (winner=u or (u in(a,b) and reason is null))),
   'count',(select count(*) from players where cup=cid),
   'rounds',coalesce((select jsonb_agg(jsonb_build_object('round',stage,'index',pos,'a',pa.display_name,'b',pb.display_name,
     'mine',u in(a,b),'winner',case when winner=a then 0 when winner=b then 1 end,'reason',reason,
     'deadline',coalesce(started+interval '180 seconds',created+interval '45 seconds'),'playing',started is not null)
     order by stage,pos) from bouts left join profiles pa on pa.user_id=a left join profiles pb on pb.user_id=b where cup=cid),'[]'),
   'game',(select jsonb_build_object('id',g.id,'seat',case when g.a=u then 0 else 1 end,'session',case when g.a=u then a_session else b_session end,
     'started',g.started,'moves',g.moves,'visible',g.visible) from matches where id=g.room));
 return answer;
end $$;
revoke all on function public.tournament(text,uuid,text) from public;
grant execute on function public.tournament(text,uuid,text) to anon,authenticated;

-- The trusted move validator reads hidden state then commits a single
-- revision. Browser roles have no permission to call this procedure.
create function public.cup_move(bid uuid, actor uuid, revision int, patch jsonb default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,vyro_private,pg_temp as $$
declare g bouts; c cups; dt numeric; win uuid; why text; sa numeric;sb numeric;
begin
 select * into c from cups where id=(select cup from bouts where id=bid) for update;
 select * into g from bouts where id=bid for update;
 if not found or g.started is null or g.reason is not null or actor is distinct from (case when g.seat=0 then g.a else g.b end)
   or revision is distinct from jsonb_array_length(g.moves) or revision>=512 or now()>=g.started+interval '180 seconds'
   or not live_eligible(actor) or not exists(select 1 from matches where id=g.room and ended_at is null)
   or not exists(select 1 from live_control where enabled) then raise exception 'Move expired'; end if;
 if patch is null then return jsonb_build_object('kind',c.kind,'seed',g.seed,'moves',g.moves);end if;
 dt:=greatest(0,extract(epoch from now()-g.moved));
 sa:=g.spent_a+case when g.seat=0 then dt else 0 end;
 sb:=g.spent_b+case when g.seat=1 then dt else 0 end;
 if patch->>'result' in ('0','1') then win:=case when patch->>'result'='0' then g.a else g.b end;why:='Won';
 elsif patch->>'result'='draw' or revision=511 then win:=case when sa<=sb then g.a else g.b end;why:='Time tiebreak';end if;
 update bouts set moves=moves||jsonb_build_array(patch->'move'),visible=visible||coalesce(patch->'visible','{}'),
   seat=(patch->>'turn')::int,moved=now(),spent_a=sa,spent_b=sb,winner=win,reason=why where id=bid;
 if win is not null then
   update matches set ended_at=now(),offer=null,answer=null where id=g.room;
   perform cup_tick(c.id);
 end if;
 return jsonb_build_object('ok',true);
end $$;
revoke all on function public.cup_move(uuid,uuid,int,jsonb) from public,anon,authenticated;
do $$ begin
 if exists(select 1 from pg_roles where rolname='service_role') then
   grant execute on function public.cup_move(uuid,uuid,int,jsonb) to service_role;
 end if;
end $$;

create function vyro_private.cup_cleanup() returns void language plpgsql set search_path=pg_catalog,vyro_private,pg_temp as $$
declare t uuid;
begin
 for t in select id from cups where finished is null and exists(select 1 from players where cup=id) order by id for update skip locked loop
   perform cup_tick(t);
 end loop;
end $$;
revoke all on function vyro_private.cup_cleanup() from public,anon,authenticated;
do $$ begin
 if exists(select 1 from pg_extension where extname='pg_cron') then
   perform cron.schedule('veyro-cup-cleanup','* * * * *','select vyro_private.cup_cleanup()');
 end if;
end $$;

-- Only an operator can record settled creator funding. A receipt cannot be
-- credited twice. Freeze the dollar amount when play starts.
create table vyro_private.cup_funding(
 receipt text primary key check(length(receipt) between 1 and 120),
 cup uuid not null references vyro_private.cups,
 cents int not null check(cents>0), recorded timestamptz default now()
);
alter table vyro_private.cup_funding enable row level security;
revoke all on vyro_private.cup_funding from public,anon,authenticated;
create function vyro_private.fund_cup(cid uuid, amount_cents int, receipt_id text)
returns void language plpgsql set search_path=pg_catalog,vyro_private,pg_temp as $$
begin
 update cups set cents=cents+amount_cents where id=cid and stage=0 and not practice;
 if not found then raise exception 'Free lobby is not open';end if;
 insert into cup_funding(receipt,cup,cents) values(receipt_id,cid,amount_cents);
end $$;
revoke all on function vyro_private.fund_cup(uuid,int,text) from public,anon,authenticated;
