-- VYRO core. Private tables; browser access is limited to authenticated RPC.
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
  offer jsonb, answer jsonb,
  check(a<>b)
);
create index match_a on vyro_private.matches(a,created_at desc);
create index match_b on vyro_private.matches(b,created_at desc);
create index queue_order on vyro_private.queue(touched_at,entered_at);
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
-- One auditable authenticated dispatcher. All identifiers are derived from auth.uid().
create function vyro_private.api(action text, payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); p vyro_private.profiles%rowtype; m vyro_private.matches%rowtype;
 q vyro_private.queue%rowtype; peer uuid; is_premium boolean; is_admin boolean;
 k text; v text; cnt integer; target uuid; mid uuid; result jsonb; current_time_stamp timestamptz:=clock_timestamp();
begin
 if u is null then raise exception 'Please sign in first'; end if;
 select * into p from vyro_private.profiles where user_id=u;
 select exists(select 1 from vyro_private.entitlements where user_id=u and active_until>now()) into is_premium;
 select exists(select 1 from vyro_private.admins where user_id=u) into is_admin;
 if action='profile' then
   return jsonb_build_object('profile',case when p.user_id is null then null else to_jsonb(p) end,'premium',is_premium,'admin',is_admin);
 elsif action='save_profile' then
   if coalesce((payload->>'adult')::boolean,false) is not true then raise exception 'You must confirm you are 18 or older'; end if;
   if p.suspended then raise exception 'Account suspended'; end if;
   if payload->>'country'<>'OTHER' and vyro_private.region(payload->>'country')='Other' then raise exception 'Invalid country'; end if;
   insert into vyro_private.profiles(user_id,display_name,country,language,interests,age_confirmed_at)
   values(u,trim(payload->>'display_name'),payload->>'country',coalesce(nullif(trim(payload->>'language'),''),'English'),coalesce(trim(payload->>'interests'),''),now())
   on conflict(user_id) do update set display_name=excluded.display_name,country=excluded.country,language=excluded.language,interests=excluded.interests,updated_at=now();
   return jsonb_build_object('ok',true);
 elsif action='appeal' then
   if not coalesce(p.suspended,false) then raise exception 'Only suspended accounts may appeal'; end if;
   if exists(select 1 from vyro_private.appeals where user_id=u and reviewed_at is null) then raise exception 'An appeal is already pending'; end if;
   insert into vyro_private.appeals(user_id,details) values(u,trim(payload->>'details'));return jsonb_build_object('ok',true);
 elsif action in ('admin_list','admin_review','admin_appeal') then
   if not is_admin then raise exception 'Moderators only'; end if;
   if action='admin_list' then
     return jsonb_build_object('reports',coalesce((select jsonb_agg(to_jsonb(r)) from (select * from vyro_private.reports order by created_at desc limit 100) r),'[]'::jsonb),'appeals',coalesce((select jsonb_agg(to_jsonb(a)) from (select * from vyro_private.appeals order by created_at desc limit 100) a),'[]'::jsonb));
   elsif action='admin_appeal' then
     if payload->>'decision' not in ('upheld','reinstated') then raise exception 'Invalid decision'; end if;
     update vyro_private.appeals set reviewed_at=now(),reviewer=u,decision=payload->>'decision' where id=(payload->>'id')::uuid and reviewed_at is null returning user_id into target;
     if target is null then raise exception 'Appeal not found'; end if;
     if payload->>'decision'='reinstated' then update vyro_private.profiles set suspended=false where user_id=target; end if;
     return jsonb_build_object('ok',true);
   else
     if payload->>'status' not in ('resolved','suspended') then raise exception 'Invalid decision'; end if;
     update vyro_private.reports set status=payload->>'status',reviewed_at=now(),reviewer=u where id=(payload->>'id')::uuid and status='open' returning subject into target;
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
   perform pg_advisory_xact_lock(832719);
   delete from vyro_private.queue where user_id=u;
   update vyro_private.matches set offer=null,answer=null,ended_at=now(),ended_by=u where ended_at is null and (a=u or b=u);
   return jsonb_build_object('ok',true);
 end if;
 if action in ('report','block') then
   mid:=(payload->>'match_id')::uuid;
   select * into m from vyro_private.matches where id=mid and (a=u or b=u) and created_at>now()-interval '24 hours';
   if m.id is null then raise exception 'Conversation not found'; end if;
   peer:=case when m.a=u then m.b else m.a end;
   if action='report' then
     insert into vyro_private.reports(reporter,subject,match_id,reason,details)
     values(u,peer,m.id,payload->>'reason',coalesce(payload->>'details','')) on conflict(reporter,match_id) do nothing;
   end if;
   insert into vyro_private.blocks(blocker,blocked) values(u,peer) on conflict do nothing;
   update vyro_private.matches set offer=null,answer=null,ended_at=now(),ended_by=u where id=m.id and ended_at is null;
   delete from vyro_private.queue where user_id=u;
   return jsonb_build_object('ok',true);
 end if;
 if p.suspended then raise exception 'Account suspended'; end if;
 if p.age_verified_at is null then raise exception 'Adult verification is required before live matching. Contact VYRO support for beta access.'; end if;
 if action not in ('queue','poll','send','signal','relay') then raise exception 'Unknown action'; end if;
 -- Rate limit by minute per identity. Limits are conservative for ICE candidates.
 insert into vyro_private.rate_limits(user_id,action,bucket) values(u,action,date_trunc('minute',now()))
 on conflict on constraint rate_limits_pkey do update set count=vyro_private.rate_limits.count+1 returning count into cnt;
 if cnt>(case action when 'send' then 40 when 'poll' then 100 else 15 end) then raise exception 'Too many requests; wait a minute'; end if;
 if action in ('relay','signal') then
   mid:=(payload->>'match_id')::uuid;
   select * into m from vyro_private.matches where id=mid and ended_at is null and (a=u or b=u)
     and least(a_seen,b_seen)>now()-interval '25 seconds' for update;
   if m.id is null then raise exception 'Conversation ended'; end if;
   if action='signal' then
     if (payload->'description'->>'type') is distinct from (case when m.a=u then 'offer' else 'answer' end)
       or coalesce(length(payload->'description'->>'sdp'),0)<1 or octet_length((payload->'description')::text)>65536
       then raise exception 'Invalid signal'; end if;
     if m.a=u and m.offer is null then update vyro_private.matches set offer=payload->'description' where id=mid;
     elsif m.b=u and m.answer is null and m.offer is not null then update vyro_private.matches set answer=payload->'description' where id=mid;
     else raise exception 'Unexpected signal'; end if;
   end if;
   return jsonb_build_object('ok',true);
 end if;
 if action='send' then
   mid:=(payload->>'match_id')::uuid;
   select * into m from vyro_private.matches where id=mid and ended_at is null and (a=u or b=u);
   if m.id is null then raise exception 'Conversation ended'; end if;
   insert into vyro_private.messages(match_id,sender,body) values(mid,u,trim(payload->>'body'));
   return jsonb_build_object('ok',true);
 end if;
 -- MVP serializes queue pairing to prevent duplicate matches in concurrent joins.
 perform pg_advisory_xact_lock(832719);
 delete from vyro_private.queue where touched_at<now()-interval '20 seconds';
 update vyro_private.matches set offer=null,answer=null,ended_at=now() where ended_at is null and (a_seen<now()-interval '25 seconds' or b_seen<now()-interval '25 seconds');
 delete from vyro_private.messages where created_at<now()-interval '15 minutes';
 delete from vyro_private.rate_limits where bucket<now()-interval '10 minutes';
 if action='queue' then
   if coalesce(payload->>'gender','Hidden') not in ('Boy','Girl','Hidden') then raise exception 'Invalid gender'; end if;
   if payload ? 'country' and vyro_private.region(payload->>'country')='Other' then raise exception 'Invalid country'; end if;
   update vyro_private.profiles set gender=coalesce(payload->>'gender','Hidden'),country=coalesce(payload->>'country',country),updated_at=now() where user_id=u returning * into p;
   k:=coalesce(payload->>'pref_kind','worldwide');v:=coalesce(payload->>'pref_value','');
   if k not in ('worldwide','country','region') or char_length(v)>40 then raise exception 'Invalid preference'; end if;
   if k<>'worldwide' and not is_premium then raise exception 'Premium required for location preferences'; end if;
   update vyro_private.matches set offer=null,answer=null,ended_at=now(),ended_by=u where ended_at is null and (a=u or b=u);
   insert into vyro_private.queue(user_id,pref_kind,pref_value) values(u,k,v)
   on conflict(user_id) do update set pref_kind=excluded.pref_kind,pref_value=excluded.pref_value,touched_at=now(),entered_at=now();
 end if;
 select * into m from vyro_private.matches where ended_at is null and (a=u or b=u) order by created_at desc limit 1;
 if m.id is null then
   select * into q from vyro_private.queue where user_id=u;
   if q.user_id is not null then
     if q.pref_kind<>'worldwide' and not is_premium then delete from vyro_private.queue where user_id=u;raise exception 'Premium membership expired'; end if;
     update vyro_private.queue set touched_at=now() where user_id=u;
     select qu.user_id into peer from vyro_private.queue qu join vyro_private.profiles pr on pr.user_id=qu.user_id
     where qu.user_id<>u and not pr.suspended and pr.age_verified_at is not null
     and (qu.pref_kind='worldwide' or exists(select 1 from vyro_private.entitlements e where e.user_id=qu.user_id and e.active_until>now()))
     and vyro_private.compatible(q.pref_kind,q.pref_value,pr.country) and vyro_private.compatible(qu.pref_kind,qu.pref_value,p.country)
     and not exists(select 1 from vyro_private.blocks bl where (bl.blocker=u and bl.blocked=qu.user_id) or (bl.blocker=qu.user_id and bl.blocked=u))
     and not exists(select 1 from vyro_private.matches mm where mm.created_at>now()-interval '5 minutes' and ((mm.a=u and mm.b=qu.user_id) or (mm.b=u and mm.a=qu.user_id)))
     order by qu.entered_at limit 1;
     if peer is not null then
       insert into vyro_private.matches(a,b) values(u,peer) returning * into m;
       delete from vyro_private.queue where user_id in(u,peer);
     else return jsonb_build_object('state','searching','waiting',true); end if;
   else return jsonb_build_object('state','ended');end if;
 end if;
 update vyro_private.matches set a_seen=case when a=u then now() else a_seen end,b_seen=case when b=u then now() else b_seen end where id=m.id;
 peer:=case when m.a=u then m.b else m.a end;
 select jsonb_build_object('display_name',pr.display_name,'country',pr.country,'language',pr.language,'gender',pr.gender) into result from vyro_private.profiles pr where user_id=peer;
 return jsonb_build_object('state','matched','match_id',m.id,'initiator',m.a=u,'peer',result,
 'signal',case when m.a=u then m.answer else m.offer end,
 'messages',coalesce((select jsonb_agg(to_jsonb(s) order by s.id) from (select id,body from vyro_private.messages where match_id=m.id and sender<>u and id>coalesce((payload->>'after')::bigint,0) order by id limit 100) s),'[]'::jsonb));
end;
$$;
revoke all on all functions in schema vyro_private from public, anon, authenticated;
grant usage on schema vyro_private to authenticated;
grant execute on function vyro_private.api(text,jsonb) to authenticated;
create function public.vyro(action text,payload jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $$select vyro_private.api(action,payload)$$;
revoke all on function public.vyro(text,jsonb) from public, anon;
grant execute on function public.vyro(text,jsonb) to authenticated;
