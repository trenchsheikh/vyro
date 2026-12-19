alter table vyro_private.matches add column skipped_at timestamptz;
create index recent_skips on vyro_private.matches(skipped_at desc,a,b) where skipped_at is not null;
CREATE OR REPLACE FUNCTION vyro_private.api_core(action text, payload jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 u uuid:=auth.uid(); p vyro_private.profiles%rowtype; m vyro_private.matches%rowtype;
 q vyro_private.queue%rowtype; peer uuid; is_premium boolean; is_admin boolean;
 k text; v text; cnt integer; self_band text; desired_band text; target uuid; mid uuid; result jsonb; sid uuid; peer_sid uuid;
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
 if cnt>(case action when 'send' then 40 when 'queue' then 24 when 'signal' then 24 when 'relay' then 24 when 'poll' then 110 when 'leave' then 120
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
   if payload->>'skip'='true' then
     select * into m from vyro_private.matches where ((a=u and a_session=sid) or (b=u and b_session=sid))
       and (ended_at is null or skipped_at>now()-interval '30 seconds') order by created_at desc limit 1 for update;
     if not found or exists(select 1 from vyro_private.bouts where room=m.id) then return jsonb_build_object('skipped',false);end if;
     if m.skipped_at is not null then return jsonb_build_object('skipped',true);end if;
     if m.created_at>clock_timestamp()-interval '3 seconds' then return jsonb_build_object('skipped',false,'early',true);end if;
     update vyro_private.matches set ended_at=clock_timestamp(),ended_by=u,skipped_at=clock_timestamp() where id=m.id;
     perform vyro_private.wake(case when m.a=u then m.b else m.a end);
     return jsonb_build_object('skipped',true);
   end if;
   insert into vyro_private.searches(user_id,session_id) values(u,sid) on conflict do nothing;
   delete from vyro_private.queue where user_id=u and session_id=sid;
   update vyro_private.matches set ended_at=now(),ended_by=u where ended_at is null
    and ((a=u and a_session=sid) or (b=u and b_session=sid));
   return jsonb_build_object('ok',true);
 end if;
 if action in ('report','block') then
   mid:=(payload->>'match_id')::uuid;
   select * into m from vyro_private.matches where id=mid and (a=u or b=u) and (ended_at is null or ended_at>now()-interval '24 hours' or (action='report' and ended_at>now()-interval '7 days' and exists(select 1 from vyro_private.messages ev where ev.match_id=mid and ev.safety_until>now())));
   if m.id is null then raise exception 'Conversation not found'; end if;
   peer:=case when m.a=u then m.b else m.a end;
   if action='report' then
     insert into vyro_private.reports(reporter,subject,match_id,reason,details)
     values(u,peer,m.id,payload->>'reason',coalesce(payload->>'details','')) on conflict(reporter,match_id) do nothing;
     return jsonb_build_object('ok',true);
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
     insert into vyro_private.messages(match_id,sender,body,safety_until) values(mid,u,trim(payload->>'body'),case when payload->>'safety_notice'='7d-v1' then now()+interval '7 days' end);
   end if;
   if action<>'relay' then perform vyro_private.wake(case when m.a=u then m.b else m.a end); end if;
   return jsonb_build_object('ok',true);
 end if;
 sid:=(payload->>'session_id')::uuid;
 if sid is null then raise exception 'Session required'; end if;
 if action='queue' then
   if coalesce(payload->>'gender','Hidden') not in ('Boy','Girl','Hidden','Other') then raise exception 'Invalid gender'; end if;
   if coalesce(payload->>'country',p.country)<>'OTHER' and vyro_private.region(coalesce(payload->>'country',p.country))='Other' then raise exception 'Invalid country'; end if;
   k:=coalesce(payload->>'pref_kind','worldwide');v:=coalesce(payload->>'pref_value','');
   if k not in ('worldwide','country','region') or char_length(v)>40
    or (k='country' and vyro_private.region(v)='Other')
    or (k='region' and v not in ('Asia','Europe','Africa','Oceania','North America','Antarctic','South America','Middle East'))
    then raise exception 'Invalid preference'; end if;
   self_band:=nullif(payload->>'age_band','');
   desired_band:=nullif(payload->>'pref_age','');
   if self_band not in ('18-24','25-34','35-44','45-54','55+')
     or desired_band not in ('18-24','25-34','35-44','45-54','55+')
   then raise exception 'Invalid age range'; end if;
   if (k<>'worldwide' or desired_band is not null) and not is_premium
   then raise exception 'Premium required for location or age preferences'; end if;
   insert into vyro_private.searches(user_id,session_id) values(u,sid) on conflict do nothing;
   if found then
     update vyro_private.profiles set gender=coalesce(payload->>'gender','Hidden'),country=coalesce(payload->>'country',country),updated_at=now() where user_id=u returning * into p;
     update vyro_private.matches set ended_at=now(),ended_by=u where ended_at is null and (a=u or b=u);
     delete from vyro_private.queue where user_id=u;
     select qu.user_id,qu.session_id into peer,peer_sid from vyro_private.queue qu join vyro_private.profiles pr on pr.user_id=qu.user_id
     where qu.user_id<>u and vyro_private.live_eligible(pr.user_id)
     and qu.touched_at>=now()-interval '20 seconds'
     and ((qu.pref_kind='worldwide' and qu.pref_age is null) or exists(select 1 from vyro_private.entitlements e where e.user_id=qu.user_id and e.active_until>now()))
     and (desired_band is null or qu.age_band=desired_band)
     and (qu.pref_age is null or qu.pref_age=self_band)
     and vyro_private.compatible(k,v,pr.country) and vyro_private.compatible(qu.pref_kind,qu.pref_value,p.country)
     and not exists(select 1 from vyro_private.blocks bl where (bl.blocker=u and bl.blocked=qu.user_id) or (bl.blocker=qu.user_id and bl.blocked=u))
     
     and not exists(select 1 from vyro_private.matches prev
       where prev.skipped_at>now()-interval '15 seconds'
       and ((prev.a=u and prev.b=qu.user_id) or (prev.b=u and prev.a=qu.user_id)))
     order by qu.entered_at,qu.user_id limit 1 for update of qu;
     if peer is not null then
       insert into vyro_private.matches(a,b,a_session,b_session) values(u,peer,sid,peer_sid);
       delete from vyro_private.queue where user_id=peer;
       perform vyro_private.wake(peer);
     else
       insert into vyro_private.queue(user_id,session_id,pref_kind,pref_value,age_band,pref_age)
         values(u,sid,k,v,self_band,desired_band);
     end if;
   end if;
 end if;
 -- Poll heartbeats take at most the caller's queue row or current match lock.
 -- Updating the queue first avoids a missed match during a concurrent pairing.
 update vyro_private.queue set touched_at=greatest(touched_at,now())
   where user_id=u and session_id=sid and touched_at>=now()-interval '20 seconds' returning * into q;
 if found then
   if (q.pref_kind<>'worldwide' or q.pref_age is not null) and not is_premium then
     delete from vyro_private.queue where user_id=u and session_id=sid;
     return jsonb_build_object('state','ended');
   end if;
   return jsonb_build_object('state','searching','waiting',true);
 end if;
 select * into m from vyro_private.matches where ended_at is null
   and ((a=u and a_session=sid) or (b=u and b_session=sid)) for update;
 if m.id is null then
   return jsonb_build_object('state','ended','skipped',exists(
    select 1 from vyro_private.matches recent where recent.skipped_at>now()-interval '30 seconds'
    and ((recent.a=u and recent.a_session=sid) or (recent.b=u and recent.b_session=sid))
    and not exists(select 1 from vyro_private.queue current_q where current_q.user_id=u and current_q.session_id<>sid)
    and not exists(select 1 from vyro_private.matches newer where u in(newer.a,newer.b) and newer.created_at>recent.created_at)
   ));
 end if;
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
$function$
;