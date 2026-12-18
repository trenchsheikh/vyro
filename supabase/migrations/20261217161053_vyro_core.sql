-- Veyro core. Private tables; browser access is limited to authenticated RPC.
create schema if not exists vyro_private;
revoke all on schema vyro_private from public, anon, authenticated;
create table vyro_private.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 40),
  country text not null check (country ~ '^[A-Z]{2}$' or country='OTHER'),
  gender text check(gender in ('Boy','Girl','Hidden')),
  language text not null default 'English' check (char_length(language) between 1 and 50),
  interests text not null default '' check (char_length(interests)<=160),
  age_confirmed_at timestamptz not null,
  age_verified_at timestamptz,
  suspended boolean not null default false,
  updated_at timestamptz not null default now()
);
create table vyro_private.admins (user_id uuid primary key references auth.users(id) on delete cascade);
create table vyro_private.entitlements (
  user_id uuid primary key references auth.users(id) on delete cascade,
  active_until timestamptz not null,
  provider text not null, external_id text unique
);
create table vyro_private.queue (
  user_id uuid primary key references vyro_private.profiles(user_id) on delete cascade,
  session_id uuid not null,
  pref_kind text not null check (pref_kind in ('worldwide','country','region')),
  pref_value text not null,
  entered_at timestamptz not null default now(),
  touched_at timestamptz not null default now()
);
create table vyro_private.matches (
  id uuid primary key default gen_random_uuid(),
  a uuid not null references vyro_private.profiles(user_id) on delete cascade,
  b uuid not null references vyro_private.profiles(user_id) on delete cascade,
  created_at timestamptz not null default now(),
  a_seen timestamptz not null default now(),
  b_seen timestamptz not null default now(),
  ended_at timestamptz,
  ended_by uuid,
  a_session uuid not null, b_session uuid not null,
  a_grants smallint not null default 0, b_grants smallint not null default 0,
  offer jsonb, answer jsonb,
  check(a<>b)
);
create index match_a on vyro_private.matches(a,created_at desc);
create index match_b on vyro_private.matches(b,created_at desc);
create index active_a on vyro_private.matches(a) where ended_at is null;
create index active_b on vyro_private.matches(b) where ended_at is null;
create index queue_order on vyro_private.queue(entered_at,user_id);
create index queue_expiry on vyro_private.queue(touched_at);
-- Tombstones prevent a cancelled, delayed or retried queue request from evicting a newer session.
create table vyro_private.searches (
  user_id uuid not null references vyro_private.profiles(user_id) on delete cascade,
  session_id uuid not null, created_at timestamptz not null default now(),
  primary key(user_id,session_id)
);
alter table vyro_private.searches enable row level security;
create index searches_expiry on vyro_private.searches(created_at);
create table vyro_private.messages (
  id bigint generated always as identity primary key,
  match_id uuid not null references vyro_private.matches(id) on delete cascade,
  sender uuid not null references vyro_private.profiles(user_id) on delete cascade,

  body text not null check(char_length(trim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index messages_match on vyro_private.messages(match_id,id);
create table vyro_private.blocks (
  blocker uuid not null references vyro_private.profiles(user_id) on delete cascade,
  blocked uuid not null references vyro_private.profiles(user_id) on delete cascade,
  created_at timestamptz not null default now(), primary key(blocker,blocked),check(blocker<>blocked)
);
create table vyro_private.reports (
  id uuid primary key default gen_random_uuid(),
  reporter uuid not null references vyro_private.profiles(user_id) on delete cascade,
  subject uuid not null references vyro_private.profiles(user_id) on delete cascade,
  match_id uuid not null references vyro_private.matches(id) on delete cascade,
  reason text not null check(reason in ('Harassment','Nudity or sexual content','Underage user','Spam or scam','Other')),
  details text not null default '' check (char_length(details)<=1000),
  status text not null default 'open' check(status in ('open','resolved','suspended')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz, reviewer uuid,
  unique(reporter,match_id)
);
create table vyro_private.appeals (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 details text not null check(char_length(details) between 5 and 1000),
 created_at timestamptz not null default now(),
 reviewed_at timestamptz, reviewer uuid, decision text check(decision in ('upheld','reinstated'))
);
create table vyro_private.rate_limits (
 user_id uuid not null references auth.users(id) on delete cascade,
 action text not null, bucket timestamptz not null, count integer not null default 1,
 primary key(user_id,action,bucket)
);
create unique index pending_appeal on vyro_private.appeals(user_id) where reviewed_at is null;
create index messages_expiry on vyro_private.messages(created_at);
create index limits_expiry on vyro_private.rate_limits(bucket);
-- No direct privileges, including through the Data API. Defense in depth.
alter table vyro_private.profiles enable row level security;
alter table vyro_private.admins enable row level security;
alter table vyro_private.entitlements enable row level security;
alter table vyro_private.queue enable row level security;
alter table vyro_private.matches enable row level security;
alter table vyro_private.messages enable row level security;
alter table vyro_private.blocks enable row level security;
alter table vyro_private.reports enable row level security;
alter table vyro_private.appeals enable row level security;
alter table vyro_private.rate_limits enable row level security;
revoke all on all tables in schema vyro_private from public, anon, authenticated;
create function vyro_private.region(code text) returns text language sql immutable set search_path='' as $$
 select case
 when code in ('AF','BD','BT','BN','KH','CN','HK','IN','ID','IR','JP','KZ','KG','LA','MO','MY','MV','MN','MM','NP','KP','PK','PH','SG','KR','LK','TW','TJ','TH','TL','TM','UZ','VN') then 'Asia'
 when code in ('AX','AL','AD','AT','BY','BE','BA','BG','HR','CY','CZ','DK','EE','FO','FI','FR','DE','GI','GR','GG','HU','IS','IE','IM','IT','JE','XK','LV','LI','LT','LU','MT','MD','MC','ME','NL','MK','NO','PL','PT','RO','RU','SM','RS','SK','SI','ES','SJ','SE','CH','UA','GB','VA') then 'Europe'
 when code in ('DZ','AO','BJ','BW','IO','BF','BI','CM','CV','CF','TD','KM','DJ','CD','EG','GQ','ER','SZ','ET','GA','GM','GH','GN','GW','CI','KE','LS','LR','LY','MG','MW','ML','MR','MU','YT','MA','MZ','NA','NE','NG','CG','RE','RW','SH','ST','SN','SC','SL','SO','ZA','SS','SD','TZ','TG','TN','UG','EH','ZM','ZW') then 'Africa'
 when code in ('AS','AU','CX','CC','CK','FJ','PF','GU','KI','MH','FM','NR','NC','NZ','NU','NF','MP','PW','PG','PN','WS','SB','TK','TO','TV','VU','WF') then 'Oceania'
 when code in ('AI','AG','AW','BS','BB','BZ','BM','VG','CA','BQ','KY','CR','CU','CW','DM','DO','SV','GL','GD','GP','GT','HT','HN','JM','MQ','MX','MS','NI','PA','PR','BL','KN','LC','MF','PM','VC','SX','TT','TC','US','UM','VI') then 'North America'
 when code in ('AQ','BV','TF','HM','GS') then 'Antarctic'
 when code in ('AR','BO','BR','CL','CO','EC','FK','GF','GY','PY','PE','SR','UY','VE') then 'South America'
 when code in ('AM','AZ','BH','GE','IQ','IL','JO','KW','LB','OM','PS','QA','SA','SY','TR','AE','YE') then 'Middle East'
 else 'Other' end
$$;
create function vyro_private.compatible(k text,v text,c text) returns boolean language sql immutable set search_path='' as $$
 select k='worldwide' or (k='country' and v=c) or (k='region' and v=vyro_private.region(c))
$$;
-- Private broadcasts are hints only. No account, SDP or message contents are sent.
-- The recipient must poll the authenticated RPC with the current search UUID.
do $$
begin
 if to_regclass('realtime.messages') is not null and to_regprocedure('realtime.topic()') is not null then
   execute $policy$create policy veyro_own_wakeup on realtime.messages for select to authenticated
    using (extension='broadcast' and (select realtime.topic()) = 'veyro:' || (select auth.uid())::text)$policy$;
 end if;
end;
$$;
create function vyro_private.wake(recipient uuid) returns void language plpgsql set search_path='' as $$
begin
 if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
   perform realtime.send('{}'::jsonb,'wake','veyro:'||recipient::text,true);
 end if;
exception when others then
 -- An unavailable Realtime extension must never block a leave or a moderation decision.
 raise warning 'Realtime wakeup failed (%)',sqlstate;
end;
$$;
create function vyro_private.on_match_end() returns trigger language plpgsql set search_path='' as $$
begin
 new.offer:=null;
 new.answer:=null;
 perform vyro_private.wake(new.a);
 perform vyro_private.wake(new.b);
 return new;
end;
$$;
create trigger clear_match before update of ended_at on vyro_private.matches
 for each row when (old.ended_at is null and new.ended_at is not null)
 execute function vyro_private.on_match_end();

create function vyro_private.cleanup() returns void language plpgsql set search_path='' as $$
begin
 delete from vyro_private.queue where touched_at<now()-interval '20 seconds';
 update vyro_private.matches set ended_at=now() where ended_at is null and least(a_seen,b_seen)<now()-interval '25 seconds';
 delete from vyro_private.messages where created_at<now()-interval '15 minutes';
 delete from vyro_private.searches where created_at<now()-interval '1 day';
 delete from vyro_private.rate_limits where bucket<now()-interval '10 minutes'
   and (action<>'relay_daily' or bucket<date_trunc('day',now(),'UTC'));
end;
$$;
-- One auditable authenticated dispatcher. All identifiers are derived from auth.uid().
create function vyro_private.api(action text, payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); p vyro_private.profiles%rowtype; m vyro_private.matches%rowtype;
 q vyro_private.queue%rowtype; peer uuid; is_premium boolean; is_admin boolean;
 k text; v text; cnt integer; target uuid; mid uuid; result jsonb; sid uuid; peer_sid uuid;
begin
 if u is null then raise exception 'Please sign in first'; end if;
 if action is null or action not in ('profile','save_profile','appeal','admin_list','admin_review','admin_appeal','queue','poll','leave','report','block','relay','signal','send') then
    raise exception 'Unknown action';
 end if;
 if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>(case when action='signal' then 66560 else 8192 end) then
    raise exception 'Invalid request';
 end if;
 -- Serialize membership changes, not per-match polling, signals or messages.
 if action in ('save_profile','appeal','admin_review','admin_appeal','queue','leave','report','block') then
   perform pg_advisory_xact_lock(832719);
 end if;
 select * into p from vyro_private.profiles where user_id=u;
 insert into vyro_private.rate_limits(user_id,action,bucket) values(u,action,date_trunc('minute',now()))
 on conflict on constraint rate_limits_pkey do update set count=vyro_private.rate_limits.count+1 returning count into cnt;
 if cnt>(case action when 'send' then 40 when 'poll' then 110 when 'leave' then 120
    when 'report' then 60 when 'block' then 60 when 'admin_list' then 120
    when 'admin_review' then 60 when 'admin_appeal' then 60 when 'profile' then 60 else 15 end)
 then raise exception 'Too many requests, wait a minute'; end if;

 select exists(select 1 from vyro_private.entitlements where user_id=u and active_until>now()) into is_premium;
 select exists(select 1 from vyro_private.admins where user_id=u and not coalesce(p.suspended,false)) into is_admin;
 if action='profile' then
   return jsonb_build_object('profile',case when p.user_id is null then null else to_jsonb(p) end,'premium',is_premium,'admin',is_admin);
 elsif action='save_profile' then
   if coalesce((payload->>'adult')::boolean,false) is not true then raise exception 'You must confirm you are 18 or older'; end if;
   if p.suspended then raise exception 'Account suspended'; end if;
   if exists(select 1 from vyro_private.queue where user_id=u and touched_at>=now()-interval '20 seconds')
      or exists(select 1 from vyro_private.matches where ended_at is null and (a=u or b=u) and least(a_seen,b_seen)>=now()-interval '25 seconds')
   then raise exception 'Leave the current search or call before editing your profile'; end if;
   if payload->>'country'<>'OTHER' and vyro_private.region(payload->>'country')='Other' then raise exception 'Invalid country'; end if;
   insert into vyro_private.profiles(user_id,display_name,country,language,interests,age_confirmed_at)
   values(u,trim(payload->>'display_name'),payload->>'country',coalesce(nullif(trim(payload->>'language'),''),'English'),coalesce(trim(payload->>'interests'),''),now())
   on conflict(user_id) do update set display_name=excluded.display_name,country=excluded.country,language=excluded.language,interests=excluded.interests,updated_at=now();
   return jsonb_build_object('ok',true);
 elsif action='appeal' then
   if not coalesce(p.suspended,false) then raise exception 'Only suspended accounts may appeal'; end if;
   if exists(select 1 from vyro_private.appeals where user_id=u and reviewed_at is null) then raise exception 'An appeal is already pending'; end if;
   insert into vyro_private.appeals(user_id,details,created_at) values(u,trim(payload->>'details'),clock_timestamp());return jsonb_build_object('ok',true);
 elsif action in ('admin_list','admin_review','admin_appeal') then
   if not is_admin then raise exception 'Moderators only'; end if;
   if action='admin_list' then
     return jsonb_build_object('reports',coalesce((select jsonb_agg(to_jsonb(r)) from (select * from vyro_private.reports where reporter<>u and subject<>u order by (status='open') desc,created_at desc limit 100) r),'[]'::jsonb),'appeals',coalesce((select jsonb_agg(to_jsonb(a)) from (select * from vyro_private.appeals where user_id<>u order by (reviewed_at is null) desc,created_at desc limit 100) a),'[]'::jsonb));
   elsif action='admin_appeal' then
     if coalesce(payload->>'decision','') not in ('upheld','reinstated') then raise exception 'Invalid decision'; end if;
     update vyro_private.appeals set reviewed_at=now(),reviewer=u,decision=payload->>'decision' where id=(payload->>'id')::uuid and reviewed_at is null and user_id<>u returning user_id into target;
     if target is null then raise exception 'Appeal not found'; end if;
     if payload->>'decision'='reinstated' then
       if exists(select 1 from vyro_private.reports r join vyro_private.appeals ap on ap.user_id=r.subject
         where ap.id=(payload->>'id')::uuid and r.status='suspended' and r.reviewed_at>ap.created_at)
       then raise exception 'A newer suspension exists. Uphold this appeal and review a fresh one.'; end if;
       update vyro_private.profiles set suspended=false where user_id=target;
     end if;
     return jsonb_build_object('ok',true);
   else
     if coalesce(payload->>'status','') not in ('resolved','suspended') then raise exception 'Invalid decision'; end if;
     update vyro_private.reports set status=payload->>'status',reviewed_at=clock_timestamp(),reviewer=u where id=(payload->>'id')::uuid and status='open' and reporter<>u and subject<>u returning subject into target;
     if target is null then raise exception 'Open report not found'; end if;
     if payload->>'status'='suspended' then
       update vyro_private.profiles set suspended=true where user_id=target;
       delete from vyro_private.queue where user_id=target;
       update vyro_private.matches set offer=null,answer=null,ended_at=now(),ended_by=u where ended_at is null and (a=target or b=target);
     end if;return jsonb_build_object('ok',true);
   end if;
 end if;
 if p.user_id is null then raise exception 'Complete your profile first'; end if;
 if action='leave' then
   sid:=(payload->>'session_id')::uuid;
   if sid is null then raise exception 'Session required'; end if;
   insert into vyro_private.searches(user_id,session_id) values(u,sid) on conflict do nothing;
   delete from vyro_private.queue where user_id=u and session_id=sid;
   update vyro_private.matches set ended_at=now(),ended_by=u where ended_at is null
    and ((a=u and a_session=sid) or (b=u and b_session=sid));
   return jsonb_build_object('ok',true);
 end if;
 if action in ('report','block') then
   mid:=(payload->>'match_id')::uuid;
   select * into m from vyro_private.matches where id=mid and (a=u or b=u) and (ended_at is null or ended_at>now()-interval '24 hours');
   if m.id is null then raise exception 'Conversation not found'; end if;
   peer:=case when m.a=u then m.b else m.a end;
   if action='report' then
     insert into vyro_private.reports(reporter,subject,match_id,reason,details)
     values(u,peer,m.id,payload->>'reason',coalesce(payload->>'details','')) on conflict(reporter,match_id) do nothing;
   end if;
   insert into vyro_private.blocks(blocker,blocked) values(u,peer) on conflict do nothing;
   update vyro_private.matches set ended_at=now(),ended_by=u where ended_at is null
    and ((a=u and b=peer) or (a=peer and b=u));
   return jsonb_build_object('ok',true);
 end if;
 if p.suspended then raise exception 'Account suspended'; end if;
 if p.age_verified_at is null then raise exception 'Adult verification is required before live matching. Contact Veyro support for beta access.'; end if;
 if action in ('relay','signal','send') then
   mid:=(payload->>'match_id')::uuid;
   select * into m from vyro_private.matches where id=mid and ended_at is null and (a=u or b=u)
     and least(a_seen,b_seen)>now()-interval '25 seconds' for update;
   if m.id is null or not exists(select 1 from vyro_private.profiles where user_id=case when m.a=u then m.b else m.a end and not suspended and age_verified_at is not null)
   then raise exception 'Conversation ended'; end if;
   if action='relay' then
     if (case when m.a=u then m.a_grants else m.b_grants end)>=2 then raise exception 'Credential limit reached'; end if;
     insert into vyro_private.rate_limits(user_id,action,bucket) values(u,'relay_daily',date_trunc('day',now(),'UTC'))
     on conflict on constraint rate_limits_pkey do update set count=vyro_private.rate_limits.count+1 returning count into cnt;
     if cnt>200 then raise exception 'Credential limit reached'; end if;
     update vyro_private.matches set a_grants=a_grants+(a=u)::int,b_grants=b_grants+(b=u)::int where id=mid;
   elsif action='signal' then
     if (payload->'description'->>'type') is distinct from (case when m.a=u then 'offer' else 'answer' end)
       or jsonb_typeof(payload->'description'->'sdp') is distinct from 'string'
       or coalesce(length(payload->'description'->>'sdp'),0)<1 or octet_length((payload->'description')::text)>65536
       then raise exception 'Invalid signal'; end if;
     result:=jsonb_build_object('type',payload->'description'->>'type','sdp',payload->'description'->>'sdp');
     if m.a=u and m.offer is null then update vyro_private.matches set offer=result where id=mid;
     elsif m.b=u and m.answer is null and m.offer is not null then update vyro_private.matches set answer=result where id=mid;
     else raise exception 'Unexpected signal'; end if;
   else
     if jsonb_typeof(payload->'body') is distinct from 'string' or payload->>'body' !~ '[^[:space:]]' then
       raise exception 'Invalid message'; end if;
     insert into vyro_private.messages(match_id,sender,body) values(mid,u,trim(payload->>'body'));
   end if;
   if action<>'relay' then perform vyro_private.wake(case when m.a=u then m.b else m.a end); end if;
   return jsonb_build_object('ok',true);
 end if;
 sid:=(payload->>'session_id')::uuid;
 if sid is null then raise exception 'Session required'; end if;
 if action='queue' then
   if coalesce(payload->>'gender','Hidden') not in ('Boy','Girl','Hidden') then raise exception 'Invalid gender'; end if;
   if vyro_private.region(coalesce(payload->>'country',p.country))='Other' then raise exception 'Invalid country'; end if;
   k:=coalesce(payload->>'pref_kind','worldwide');v:=coalesce(payload->>'pref_value','');
   if k not in ('worldwide','country','region') or char_length(v)>40
    or (k='country' and vyro_private.region(v)='Other')
    or (k='region' and v not in ('Asia','Europe','Africa','Oceania','North America','Antarctic','South America','Middle East'))
    then raise exception 'Invalid preference'; end if;
   if k<>'worldwide' and not is_premium then raise exception 'Premium required for location preferences'; end if;
   insert into vyro_private.searches(user_id,session_id) values(u,sid) on conflict do nothing;
   if found then
     update vyro_private.profiles set gender=coalesce(payload->>'gender','Hidden'),country=coalesce(payload->>'country',country),updated_at=now() where user_id=u returning * into p;
     update vyro_private.matches set ended_at=now(),ended_by=u where ended_at is null and (a=u or b=u);
     delete from vyro_private.queue where user_id=u;
     select qu.user_id,qu.session_id into peer,peer_sid from vyro_private.queue qu join vyro_private.profiles pr on pr.user_id=qu.user_id
     where qu.user_id<>u and not pr.suspended and pr.age_verified_at is not null
     and qu.touched_at>=now()-interval '20 seconds'
     and (qu.pref_kind='worldwide' or exists(select 1 from vyro_private.entitlements e where e.user_id=qu.user_id and e.active_until>now()))
     and vyro_private.compatible(k,v,pr.country) and vyro_private.compatible(qu.pref_kind,qu.pref_value,p.country)
     and not exists(select 1 from vyro_private.blocks bl where (bl.blocker=u and bl.blocked=qu.user_id) or (bl.blocker=qu.user_id and bl.blocked=u))
     and not exists(select 1 from vyro_private.matches mm where mm.ended_at>now()-interval '5 minutes' and ((mm.a=u and mm.b=qu.user_id) or (mm.b=u and mm.a=qu.user_id)))
     order by qu.entered_at,qu.user_id limit 1 for update of qu;
     if peer is not null then
       insert into vyro_private.matches(a,b,a_session,b_session) values(u,peer,sid,peer_sid);
       delete from vyro_private.queue where user_id=peer;
       perform vyro_private.wake(peer);
     else
       insert into vyro_private.queue(user_id,session_id,pref_kind,pref_value) values(u,sid,k,v);
     end if;
   end if;
 end if;
 -- Poll heartbeats take at most the caller's queue row or current match lock.
 -- Updating the queue first avoids a missed match during a concurrent pairing.
 update vyro_private.queue set touched_at=greatest(touched_at,now())
   where user_id=u and session_id=sid and touched_at>=now()-interval '20 seconds' returning * into q;
 if found then
   if q.pref_kind<>'worldwide' and not is_premium then
     delete from vyro_private.queue where user_id=u and session_id=sid;
     return jsonb_build_object('state','ended');
   end if;
   return jsonb_build_object('state','searching','waiting',true);
 end if;
 select * into m from vyro_private.matches where ended_at is null
   and ((a=u and a_session=sid) or (b=u and b_session=sid)) for update;
 if m.id is null then return jsonb_build_object('state','ended'); end if;
 peer:=case when m.a=u then m.b else m.a end;
 select jsonb_build_object('display_name',pr.display_name,'country',pr.country,'language',pr.language,'gender',pr.gender) into result
 from vyro_private.profiles pr where user_id=peer and not pr.suspended and pr.age_verified_at is not null;
 if result is null or least(m.a_seen,m.b_seen)<=now()-interval '25 seconds' then
   update vyro_private.matches set ended_at=now() where id=m.id;
   return jsonb_build_object('state','ended');
 end if;
 update vyro_private.matches set a_seen=case when a=u then greatest(a_seen,now()) else a_seen end,
  b_seen=case when b=u then greatest(b_seen,now()) else b_seen end where id=m.id;
 return jsonb_build_object('state','matched','match_id',m.id,'initiator',m.a=u,'peer',result,
 'signal',case when m.a=u then m.answer else m.offer end,
 'messages',coalesce((select jsonb_agg(to_jsonb(s) order by s.id) from (select id,body from vyro_private.messages where match_id=m.id and sender<>u and created_at>=now()-interval '15 minutes' and id>coalesce((payload->>'after')::bigint,0) order by id limit 100) s),'[]'::jsonb));
end;
$$;
revoke all on all functions in schema vyro_private from public, anon, authenticated;
grant usage on schema vyro_private to authenticated;
grant execute on function vyro_private.api(text,jsonb) to authenticated;
create function public.vyro(action text,payload jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $$select vyro_private.api(action,payload)$$;
revoke all on function public.vyro(text,jsonb) from public, anon;
grant execute on function public.vyro(text,jsonb) to authenticated;
