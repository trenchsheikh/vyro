-- Only a current match can cause a visit. One row per visitor, no name snapshots.
create table vyro_private.visits(
 recipient uuid not null references vyro_private.profiles on delete cascade,
 viewer uuid not null references vyro_private.profiles on delete cascade,
 viewed_at timestamptz not null default now(),
 seen boolean not null default false,
 primary key(recipient,viewer),check(recipient<>viewer)
);
create index visits_by_viewer on vyro_private.visits(viewer);
create index visits_recent on vyro_private.visits(recipient,viewed_at desc);
create table vyro_private.badges(
 recipient uuid not null references vyro_private.profiles on delete cascade,
 threshold integer not null check(threshold in (1,5,25)),
 earned_at timestamptz not null default now(),
 seen boolean not null default false,
 primary key(recipient,threshold)
);
alter table vyro_private.visits enable row level security;
alter table vyro_private.badges enable row level security;
revoke all on vyro_private.visits,vyro_private.badges from public,anon,authenticated;

create function vyro_private.visit(room uuid) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); target uuid; hits integer;
begin
 if u is null then raise exception 'Please sign in'; end if;
 select case when a=u then b else a end into target from vyro_private.matches
 where id=room and u in(a,b) and ended_at is null and least(a_seen,b_seen)>now()-interval '25 seconds' for share;
 if target is null or not vyro_private.live_eligible(u) or not vyro_private.live_eligible(target)
 or not exists(select 1 from vyro_private.live_control where singleton and enabled)
 or exists(select 1 from vyro_private.blocks where (blocker,blocked) in ((u,target),(target,u)))
 then raise exception 'Profile unavailable'; end if;
 insert into vyro_private.rate_limits(user_id,action,bucket) values(u,'social_visit',date_trunc('minute',now()))
 on conflict on constraint rate_limits_pkey do update set count=vyro_private.rate_limits.count+1 returning count into hits;
 if hits>30 then raise exception 'Try again later'; end if;
 insert into vyro_private.visits(recipient,viewer) values(target,u)
 on conflict(recipient,viewer) do update set viewed_at=now(),seen=false
 where vyro_private.visits.viewed_at<=now()-interval '24 hours';
 if found then
   delete from vyro_private.visits where recipient=target and viewer in
    (select viewer from vyro_private.visits where recipient=target order by viewed_at desc offset 50);
   insert into vyro_private.badges(recipient,threshold)
   select target,n from unnest(array[1,5,25]) n
   where n<=(select count(*) from vyro_private.visits where recipient=target)
   on conflict do nothing;
 end if;
 return (select coalesce(jsonb_agg(threshold order by threshold),'[]') from vyro_private.badges where recipient=target);
end;
$$;

create function vyro_private.activity(mark_read boolean) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); events jsonb; hits integer;
begin
 if u is null then raise exception 'Please sign in'; end if;
 if not exists(select 1 from vyro_private.profiles where user_id=u and not suspended) then return '[]'; end if;
 insert into vyro_private.rate_limits(user_id,action,bucket) values(u,'social_activity',date_trunc('minute',now()))
 on conflict on constraint rate_limits_pkey do update set count=vyro_private.rate_limits.count+1 returning count into hits;
 if hits>40 then raise exception 'Try again later'; end if;
 select coalesce(jsonb_agg(e order by e.stamp desc,e.badge nulls last),'[]') into events from (
   select v.viewed_at stamp,v.seen,p.display_name visitor,null::integer badge
   from vyro_private.visits v join vyro_private.profiles p on p.user_id=v.viewer
   where v.recipient=u and not p.suspended and not exists
    (select 1 from vyro_private.blocks where (blocker,blocked) in ((u,v.viewer),(v.viewer,u)))
   union all
   select earned_at,seen,null,threshold from vyro_private.badges where recipient=u
 ) e;
 if mark_read then
   update vyro_private.visits set seen=true where recipient=u and not seen and viewed_at<=now();
   update vyro_private.badges set seen=true where recipient=u and not seen and earned_at<=now();
 end if;
 return events;
end;
$$;

create function public.veyro_visit(room uuid) returns jsonb language sql security invoker set search_path=''
 as $$select vyro_private.visit(room)$$;
create function public.veyro_activity(mark_read boolean default false) returns jsonb language sql security invoker set search_path=''
 as $$select vyro_private.activity(mark_read)$$;
revoke all on function public.veyro_visit(uuid),public.veyro_activity(boolean),vyro_private.visit(uuid),vyro_private.activity(boolean) from public,anon;
grant execute on function public.veyro_visit(uuid),public.veyro_activity(boolean),vyro_private.visit(uuid),vyro_private.activity(boolean) to authenticated;
