-- A guest declaration is never stored as verified age. Only a successful
-- anonymous signup may set this flag. Profile edits cannot grant it.
alter table vyro_private.profiles add column guest_declared boolean not null default false;
update vyro_private.profiles p set guest_declared=true
from auth.users u where u.id=p.user_id and u.is_anonymous is true
 and (u.raw_user_meta_data->'adult')='true'::jsonb
 and not exists(select 1 from vyro_private.safety_audit a where a.subject=p.user_id and a.event='beta_revoked');

create function vyro_private.live_eligible(person uuid) returns boolean
language sql stable security invoker set search_path='' as $$
 select exists (
   select 1 from vyro_private.profiles p
   join auth.users u on u.id=p.user_id
   left join vyro_private.beta_access b on b.user_id=p.user_id
   where p.user_id=person and not p.suspended and p.age_confirmed_at is not null
    and ((p.guest_declared and u.is_anonymous is true)
      or (p.age_verified_at=b.approved_at and p.age_verified_at is not null))
 );
$$;
revoke all on function vyro_private.live_eligible(uuid) from public,anon,authenticated;
create or replace function vyro_private.create_guest_profile() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into vyro_private.profiles(user_id,display_name,country,age_confirmed_at,guest_declared)
 values(new.id,trim(new.raw_user_meta_data->>'display_name'),'OTHER',now(),true);
 return new;
end;
$$;
create or replace function vyro_private.set_beta_access(tester uuid, approved boolean, review_ref text)
returns void language plpgsql security invoker set search_path='' as $$
declare
  verified_at timestamptz:=clock_timestamp();
begin
  if approved is null or review_ref is null then raise exception 'Decision and review reference required'; end if;
  if approved then
    perform 1 from auth.users where id=tester and (is_anonymous is true or (email_confirmed_at is not null and nullif(email,'') is not null)) for share;
    if not found then raise exception 'Confirmed email required'; end if;
  end if;
  perform pg_advisory_xact_lock(832720);
  perform pg_advisory_xact_lock(832719);
  update vyro_private.profiles
    set guest_declared=false,age_verified_at=case when approved then verified_at end, updated_at=verified_at
    where user_id=tester and (not approved or not suspended);
  if not found then raise exception 'Profile missing or ineligible'; end if;
  if approved then
    insert into vyro_private.beta_access(user_id,approved_at) values(tester,verified_at)
      on conflict(user_id) do update set approved_at=excluded.approved_at;
  else
    delete from vyro_private.beta_access where user_id=tester;
    delete from vyro_private.queue where user_id=tester;
    update vyro_private.matches set ended_at=clock_timestamp(), offer=null, answer=null
      where ended_at is null and (a=tester or b=tester);
  end if;
  insert into vyro_private.safety_audit(event,subject,reference)
    values(case when approved then 'beta_approved' else 'beta_revoked' end,tester,review_ref);
end;
$$;
create or replace function vyro_private.revoke_changed_identity() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  delete from vyro_private.admins where user_id=new.id;
  if found then
    insert into vyro_private.safety_audit(event,subject) values('moderator_identity_changed',new.id);
  end if;
  if exists(select 1 from vyro_private.beta_access where user_id=new.id)
     or exists(select 1 from vyro_private.profiles where user_id=new.id and guest_declared)
        and new.is_anonymous is not true then
    perform vyro_private.set_beta_access(new.id,false,'identity-change');
  end if;
  return new;
end;
$$;
create or replace function vyro_private.api(action text,payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid uuid:=auth.uid();
  result jsonb;
begin
  if uid is null then raise exception 'Please sign in first'; end if;
  if action is null then raise exception 'Action required'; end if;
  if action in ('admin_list','admin_review','admin_appeal') and
    (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'aal') is distinct from 'aal2' then
    raise exception 'Moderator MFA required';
  end if;
  if action='profile' then
    result:=vyro_private.api_core(action,payload);
    return result || jsonb_build_object('live_eligible',vyro_private.live_eligible(uid),'matching_enabled',
      exists(select 1 from vyro_private.live_control where singleton and enabled));
  end if;
  -- Explicitly preserve safety, appeal, account and exit routes in a shutdown.
  if action not in ('leave','save_profile','block','report','appeal','admin_list','admin_review','admin_appeal') then
    perform pg_advisory_xact_lock_shared(832720);
    if not exists(select 1 from vyro_private.live_control where singleton and enabled) then
      raise exception 'Live matching is paused';
    end if;
    if not vyro_private.live_eligible(uid) then
      raise exception 'Guest declaration or verified adult beta access required';
    end if;
  end if;
  return vyro_private.api_core(action,payload);
end;
$$;
create or replace function vyro_private.api_core(action text, payload jsonb default '{}'::jsonb)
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
 if not vyro_private.live_eligible(u) then raise exception 'Live access unavailable'; end if;
 if action in ('relay','signal','send') then
   mid:=(payload->>'match_id')::uuid;
   select * into m from vyro_private.matches where id=mid and ended_at is null and (a=u or b=u)
     and least(a_seen,b_seen)>now()-interval '25 seconds' for update;
   if m.id is null or not exists(select 1 from vyro_private.profiles where user_id=case when m.a=u then m.b else m.a end and vyro_private.live_eligible(user_id))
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
   if coalesce(payload->>'country',p.country)<>'OTHER' and vyro_private.region(coalesce(payload->>'country',p.country))='Other' then raise exception 'Invalid country'; end if;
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
     where qu.user_id<>u and vyro_private.live_eligible(pr.user_id)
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
 from vyro_private.profiles pr where user_id=peer and vyro_private.live_eligible(pr.user_id);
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
