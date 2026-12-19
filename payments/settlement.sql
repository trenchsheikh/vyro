alter table vyro_private.paid_lobbies add column cluster text,add column currency text,add column custody text,add column deadline timestamptz,add column cancelled timestamptz,add column approver uuid;
create table vyro_private.cup_jobs(
 id uuid primary key default gen_random_uuid(),cluster text not null check(cluster in ('devnet','mainnet-beta')),custody text not null,person uuid not null,wallet text not null,
 flow text not null check(flow in ('entry','refund','prize','vault')),asset text not null check(asset in ('SOL','USDC')),units bigint not null check(units>0),
 kind text not null check(kind in ('chess','four','pairs','three')),capacity integer not null check(capacity in (6,10,12)),
 lobby uuid references vyro_private.paid_lobbies,state text not null check(state in ('quote','queued','signed','final','failed','review','expired')),
 message text,wire text,tx text unique,height bigint,valid_until timestamptz,
 source_tx text references vyro_private.paid_receipts(tx),created timestamptz not null default now(),checked timestamptz, unique(flow,source_tx)
);
create unique index unique_prize on vyro_private.cup_jobs(lobby,flow) where flow in ('prize','vault');
create unique index unique_charge on vyro_private.cup_jobs(cluster,person) where flow='entry' and state in ('quote','signed','review');
create index cup_jobs_work on vyro_private.cup_jobs(cluster,state,checked);
create index cup_jobs_user on vyro_private.cup_jobs(person,created desc);
create table vyro_private.cup_tickets(id uuid primary key default gen_random_uuid(), expires timestamptz default now()+interval '55 seconds');
revoke all on vyro_private.cup_jobs,vyro_private.cup_tickets from public,anon,authenticated;
alter table vyro_private.cup_jobs enable row level security;
alter table vyro_private.cup_tickets enable row level security;
CREATE OR REPLACE FUNCTION vyro_private.start_paid_bracket(cid uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'vyro_private', 'pg_temp'
AS $function$
declare c cups; g bouts; m matches; seeds uuid[]; x uuid; y uuid; w uuid; why text; mid uuid; size int:=2; idx int; alive_a boolean;alive_b boolean; elapsed numeric;
begin
 select * into c from cups where id=cid and finished is null for update;
 if not found then return;end if;
 if c.stage=0 then
   select array_agg(person order by person) into seeds from players where cup=cid;
   if coalesce(cardinality(seeds),0)<>c.capacity then return; end if;

   while size<c.capacity loop size:=size*2;end loop;
   -- Spread unpaired seeds across slots, never a bye vs a bye.
   for idx in 1..size-c.capacity loop
     seeds:=seeds[1:idx*2-1]||array[null::uuid]||seeds[idx*2:];
   end loop;
 else raise exception 'Already started';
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
end $function$
;
revoke all on function vyro_private.start_paid_bracket(uuid) from public,anon,authenticated;
create function vyro_private.exclude_paid_claims() returns trigger language plpgsql set search_path=pg_catalog,vyro_private as $$
begin
 if exists(select 1 from paid_lobbies where id=new.cup) then raise exception 'Prize settles to the entry wallet';end if;
 return new;
end $$;
create trigger paid_claims before insert on vyro_private.claims for each row execute function vyro_private.exclude_paid_claims();

create table vyro_private.cup_access(person uuid not null,cluster text not null check(cluster in ('devnet','mainnet-beta')),expires timestamptz not null, primary key(person,cluster));
alter table vyro_private.cup_access enable row level security;
revoke all on vyro_private.cup_access from anon,authenticated,public;

create function public.cup_cash(op text,actor uuid,net text,esc text,arg jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,vyro_private,pg_temp as $$
declare j cup_jobs; l paid_lobbies; r paid_receipts; win uuid; dest text; total bigint; answer jsonb; target uuid:=(arg->>'id')::uuid;
begin
 if op='ticket' then delete from cup_tickets where id=target and expires>now();return to_jsonb(found);end if;
 if net not in ('devnet','mainnet-beta') or esc is null then raise exception 'Configuration required';end if;
 if op in ('quote','signed','final','cancel','tick','approve') then perform pg_advisory_xact_lock(872401);end if;
 if op='access' then
  return to_jsonb(exists(select 1 from cup_access where person=actor and cluster=net and expires>now()));
 elsif op='account' then
   select address into strict dest from public.veyro_wallet_links where user_id=actor and verified_at is not null;
   if dest=esc or not live_eligible(actor) or not exists(select 1 from live_control where enabled) then raise exception 'Not eligible';end if;
   return to_jsonb(dest);
 elsif op='quote' then
   update cup_jobs set state='expired' where person=actor and state='quote' and valid_until<now();
   if not exists(select 1 from public.veyro_wallet_links where user_id=actor and address=arg->>'wallet' and verified_at is not null)
    or not live_eligible(actor) or not exists(select 1 from live_control where enabled)
    or exists(select 1 from paid_receipts p left join cups c on c.id=p.lobby where (p.person=actor or p.payer=arg->>'wallet') and p.status='entered' and c.finished is null)
    or exists(select 1 from players p join cups c on p.cup=c.id where p.person=actor and not p.withdrawn and c.finished is null and p.seen>now()-interval '22 seconds')
    or exists(select 1 from matches where actor in (a,b) and ended_at is null and least(a_seen,b_seen)>now()-interval '25 seconds')
    or exists(select 1 from queue where user_id=actor and touched_at>now()-interval '20 seconds')
    then raise exception 'Already playing or ineligible';end if;
   insert into cup_jobs(id,person,cluster,custody,wallet,flow,asset,units,kind,capacity,state,message,height,valid_until)
   values(target,actor,net,esc,arg->>'wallet','entry',arg->>'asset',(arg->>'units')::bigint,arg->>'kind',(arg->>'size')::int,'quote',arg->>'message',(arg->>'height')::bigint,now()+interval '45 seconds');
   return 'true';
 elsif op='get' then
   select * into strict j from cup_jobs where person=actor and id=target and cluster=net and custody=esc and state='quote' and valid_until>now();
   return to_jsonb(j);
 elsif op='discard' then
   update cup_jobs set state='expired' where person=actor and id=target and state='quote';
   return 'true';
 elsif op='signed' then
   update cup_jobs set tx=arg->>'tx',wire=arg->>'wire',height=(arg->>'height')::bigint,state='signed',checked=null
   where id=target and cluster=net and custody=esc and
    ((state='quote' and person=actor and flow='entry' and valid_until>clock_timestamp() and
      exists(select 1 from public.veyro_wallet_links w where w.user_id=actor and w.address=cup_jobs.wallet))
     or (actor is null and state='queued' and flow<>'entry')) returning * into j;
   if not found then return null;end if;
   return to_jsonb(j);
 elsif op='cancel' then
   select * into strict j from cup_jobs where id=target and person=actor and flow='entry' and state='final' and cluster=net and custody=esc;
   if cancel_paid_seat(j.lobby,actor,j.tx)='locked' then return '"locked"';end if;
 elsif op='final' then
   select * into strict j from cup_jobs where id=target and custody=esc and cluster=net and tx=arg->>'tx' for update;
   if j.state<>'signed' then return 'false';end if;
   if arg->>'state' in ('failed','review') then
     update cup_jobs set state=arg->>'state' where id=target;
     return 'false';
   end if;
   if arg->>'state' is distinct from 'final' then raise exception 'Unknown outcome';end if;
   update cup_jobs set state='final',wire=null where id=target;
   if j.flow='entry' then
     perform pg_advisory_xact_lock_shared(832720);perform pg_advisory_xact_lock(832719);
     select * into l from paid_lobbies b where b.cluster=net and b.custody=esc and b.currency=j.asset and b.kind=j.kind and b.capacity=j.capacity
      and b.locked_at is null and b.cancelled is null and b.deadline>now()
      and not exists(select 1 from paid_receipts p join blocks bl on (bl.blocker=p.person and bl.blocked=j.person) or (bl.blocker=j.person and bl.blocked=p.person)
       where p.lobby=b.id and p.status='entered') order by deadline limit 1 for update;
     if not found then
       insert into paid_lobbies(cluster,custody,currency,kind,capacity,deadline) values(net,esc,j.asset,j.kind,j.capacity,now()+interval '10 minutes') returning * into l;
     end if;
     update cup_jobs set lobby=l.id where id=j.id;
     if not live_eligible(j.person) or not exists(select 1 from live_control where enabled)
      or exists(select 1 from paid_receipts p left join cups c on c.id=p.lobby where (p.person=j.person or p.payer=j.wallet) and p.status='entered' and c.finished is null)
     then
      insert into paid_receipts(tx,lobby,person,payer,asset,units,status) values(j.tx,l.id,j.person,j.wallet,j.asset,j.units,'refund_pending');
     else
      perform record_paid_seat(l.id,j.person,j.tx,j.wallet,j.asset,j.units);
      if exists(select 1 from paid_lobbies where id=l.id and locked_at is not null) then
       insert into cups(id,kind,capacity,cents) values(l.id,l.kind,l.capacity,l.capacity*500);
       insert into players(cup,person) select l.id,person from paid_receipts where lobby=l.id and status='entered';
       perform start_paid_bracket(l.id);
      end if;
     end if;
   elsif j.flow='refund' then
     update paid_receipts set status='refunded',refund_tx=j.tx where tx=j.source_tx and status='refund_pending';
   end if;

 elsif op='tick' then
   update paid_lobbies set cancelled=now() where deadline<=now() and cluster=net and custody=esc and locked_at is null and cancelled is null;
   update paid_lobbies b set cancelled=now() from cups c where b.id=c.id and c.finished is not null and c.champion is null and b.cancelled is null and b.cluster=net and b.custody=esc;
   update paid_receipts p set status='refund_pending' from paid_lobbies b where p.lobby=b.id and b.cancelled is not null and b.cluster=net and b.custody=esc and p.status='entered';
 elsif op='status' then
   select jsonb_agg(to_jsonb(info) order by info.created desc) into answer from (
    select x.id,x.created,x.flow,x.asset,x.units,x.state,x.kind,x.capacity,x.tx,x.lobby,p.status,b.locked_at,b.deadline,c.finished,c.champion=actor as won,
     (select count(*) from paid_receipts seats where seats.lobby=x.lobby and seats.status='entered') as seats
     from cup_jobs x left join paid_lobbies b on x.lobby=b.id left join paid_receipts p on p.tx=x.tx left join cups c on c.id=x.lobby
     where x.person=actor and x.cluster=net and x.custody=esc and x.flow<>'vault' and x.state not in ('quote','expired') order by x.created desc limit 20
   )info;
   return coalesce(answer,'[]');
 elsif op in ('approve','review') then
   if not exists(select 1 from admins a join profiles p on p.user_id=a.user_id where a.user_id=actor and not p.suspended) then raise exception 'Admin only';end if;
   if op='review' then
     return jsonb_build_object('cups',coalesce((select jsonb_agg(to_jsonb(info)) from (
      select b.id,b.kind,b.capacity,b.currency,c.finished,sum(p.units) as units from paid_lobbies b join cups c on c.id=b.id
      join paid_receipts p on p.lobby=b.id and p.status='entered'
      where b.cluster=net and b.custody=esc and c.finished is not null and c.champion is not null and b.approver is null
      and not exists(select 1 from paid_receipts me where me.lobby=b.id and me.person=actor)
      group by b.id,c.finished order by c.finished limit 100)info),'[]'),
      'issues',coalesce((select jsonb_agg(to_jsonb(issue)) from (select id,tx,state,flow,created from cup_jobs where cluster=net and custody=esc and (state='review' or (flow<>'entry' and state='failed') or (state in ('signed','queued') and created<now()-interval '5 minutes')) order by created limit 100)issue),'[]'));
   end if;
   select * into strict l from paid_lobbies where id=target and cluster=net and custody=esc and locked_at is not null and cancelled is null and approver is null for update;
   select champion into strict win from cups where id=target and finished is not null and champion is not null;
   if exists(select 1 from paid_receipts where lobby=target and person=actor) or not live_eligible(win) then raise exception 'Review required';end if;
   select * into strict r from paid_receipts where person=win and lobby=target and status='entered';
   select sum(units) into strict total from paid_receipts where lobby=target and status='entered' having count(*)=l.capacity;
   insert into cup_jobs(cluster,custody,person,wallet,flow,asset,units,kind,capacity,lobby,state) values
   (net,esc,win,r.payer,'prize',l.currency,(total+1)/2,l.kind,l.capacity,l.id,'queued'),
   (net,esc,win,arg->>'treasury','vault',l.currency,total/2,l.kind,l.capacity,l.id,'queued');
   update paid_lobbies set approver=actor where id=target;
 elsif op='work' then
   with todo as (select x.id from cup_jobs x where x.cluster=net and x.custody=esc and x.state in ('signed','queued')
    and (x.checked is null or x.checked<now()-interval '4 seconds')
    and (x.flow<>'vault' or exists(select 1 from cup_jobs y where y.lobby=x.lobby and y.flow='prize' and y.state='final'))
    order by x.checked nulls first,x.created limit 12 for update skip locked),
    jobs as (update cup_jobs x set checked=now() from todo where x.id=todo.id returning x.*)
    select coalesce(jsonb_agg(to_jsonb(jobs)),'[]') into answer from jobs;
   return answer;
 else raise exception 'Unknown operation';end if;
 insert into cup_jobs(cluster,custody,person,wallet,flow,asset,units,kind,capacity,lobby,state,source_tx)
 select net,esc,p.person,p.payer,'refund',p.asset,p.units,b.kind,b.capacity,b.id,'queued',p.tx
 from paid_receipts p join paid_lobbies b on p.lobby=b.id where p.status='refund_pending' and b.cluster=net and b.custody=esc
 on conflict(flow,source_tx) do nothing;
 return 'true';
end $$;
revoke all on function public.cup_cash(text,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.cup_cash(text,uuid,text,text,jsonb) to service_role;
