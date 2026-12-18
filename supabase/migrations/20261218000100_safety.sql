-- The live beta starts closed. Only the DB operator can admit reviewed adults,
-- withdraw access or pause the service. A moderator cannot approve a tester.
create table vyro_private.live_control (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false
);
insert into vyro_private.live_control default values;

create table vyro_private.beta_access (
  user_id uuid primary key references vyro_private.profiles(user_id) on delete cascade,
  approved_at timestamptz not null
);

-- Decision metadata only. No DOB, documents, report details, messages or SDP.
-- IDs are pseudonymous and deliberately have no cascading references.
create table vyro_private.safety_audit (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default clock_timestamp(),
  db_principal name not null default session_user,
  reviewer uuid,
  event text not null,
  subject uuid,
  record_id uuid,
  reference text check (reference ~ '^[A-Za-z0-9_-]{6,80}$')
);
create index safety_audit_time on vyro_private.safety_audit(occurred_at);
create index report_match_retention on vyro_private.reports(match_id);
create index match_retention on vyro_private.matches(ended_at) where ended_at is not null;
alter table vyro_private.live_control enable row level security;
alter table vyro_private.beta_access enable row level security;
alter table vyro_private.safety_audit enable row level security;
revoke all on vyro_private.live_control, vyro_private.beta_access, vyro_private.safety_audit
  from public, anon, authenticated;

create function vyro_private.audit_review() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if tg_table_name='reports' then
    insert into vyro_private.safety_audit(reviewer,event,subject,record_id)
      values(new.reviewer,'report_'||new.status,new.subject,new.id);
  else
    insert into vyro_private.safety_audit(reviewer,event,subject,record_id)
      values(new.reviewer,'appeal_'||new.decision,new.user_id,new.id);
  end if;
  return new;
end;
$$;
create trigger log_report_review after update of reviewed_at on vyro_private.reports
  for each row when (new.reviewed_at is not null and old.reviewed_at is null)
  execute function vyro_private.audit_review();
create trigger log_appeal_review after update of reviewed_at on vyro_private.appeals
  for each row when (new.reviewed_at is not null and old.reviewed_at is null)
  execute function vyro_private.audit_review();

-- Locks are taken in the order safety control, queue, row. Live RPCs hold
-- only a shared safety lock, to let independent conversations run concurrently.
create function vyro_private.set_matching(allow_live boolean, change_ref text)
returns void language plpgsql security invoker set search_path='' as $$
begin
  if allow_live is null or change_ref is null then raise exception 'Decision and change reference required'; end if;
  perform pg_advisory_xact_lock(832720);
  perform pg_advisory_xact_lock(832719);
  update vyro_private.live_control set enabled=allow_live where singleton;
  if not found then raise exception 'Missing live control'; end if;
  if not allow_live then
    delete from vyro_private.queue;
    update vyro_private.matches set ended_at=clock_timestamp(), offer=null, answer=null where ended_at is null;
  end if;
  insert into vyro_private.safety_audit(event,reference)
    values(case when allow_live then 'matching_enabled' else 'matching_paused' end,change_ref);
end;
$$;

create function vyro_private.set_beta_access(tester uuid, approved boolean, review_ref text)
returns void language plpgsql security invoker set search_path='' as $$
declare
  verified_at timestamptz:=clock_timestamp();
begin
  if approved is null or review_ref is null then raise exception 'Decision and review reference required'; end if;
  if approved then
    perform 1 from auth.users where id=tester and email_confirmed_at is not null and nullif(email,'') is not null for share;
    if not found then raise exception 'Confirmed email required'; end if;
  end if;
  perform pg_advisory_xact_lock(832720);
  perform pg_advisory_xact_lock(832719);
  update vyro_private.profiles
    set age_verified_at=case when approved then verified_at end, updated_at=verified_at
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

-- A change to the verified address requires a fresh operator review.
create function vyro_private.revoke_changed_identity() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  delete from vyro_private.admins where user_id=new.id;
  if found then
    insert into vyro_private.safety_audit(event,subject) values('moderator_identity_changed',new.id);
  end if;
  if exists(select 1 from vyro_private.beta_access where user_id=new.id) then
    perform vyro_private.set_beta_access(new.id,false,'identity-change');
  end if;
  return new;
end;
$$;
create trigger veyro_recheck_identity after update of email,email_confirmed_at on auth.users
  for each row when (old.email is distinct from new.email or new.email_confirmed_at is null)
  execute function vyro_private.revoke_changed_identity();
select vyro_private.set_matching(false,'migration-initial-pause');

-- Revoke direct use of the original dispatcher. Do not leave an alternate
-- SQL route that skips the beta gate, even when a role has schema usage.
alter function vyro_private.api(text,jsonb) rename to api_core;
revoke all on function vyro_private.api_core(text,jsonb) from public, anon, authenticated;
create function vyro_private.api(action text,payload jsonb default '{}'::jsonb)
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
    return result || jsonb_build_object('matching_enabled',
      exists(select 1 from vyro_private.live_control where singleton and enabled));
  end if;
  -- Explicitly preserve safety, appeal, account and exit routes in a shutdown.
  if action not in ('leave','save_profile','block','report','appeal','admin_list','admin_review','admin_appeal') then
    perform pg_advisory_xact_lock_shared(832720);
    if not exists(select 1 from vyro_private.live_control where singleton and enabled) then
      raise exception 'Live matching is paused';
    end if;
    if not exists(
      select 1 from vyro_private.profiles p join vyro_private.beta_access b
        on p.user_id=b.user_id and p.age_verified_at=b.approved_at
      where p.user_id=uid and not p.suspended
    ) then
      raise exception 'Verified adult beta access required';
    end if;
  end if;
  return vyro_private.api_core(action,payload);
end;
$$;

create or replace function public.vyro(action text,payload jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select vyro_private.api(action,payload)
$$;

-- Remove expired ephemeral state even when the queue is idle. Keep unresolved
-- safety cases and their match associations until an operator reviews them.
create function vyro_private.safety_cleanup()
returns void language plpgsql security invoker set search_path='' as $$
begin
  perform vyro_private.cleanup();
  delete from vyro_private.reports where reviewed_at < now()-interval '90 days' and status<>'open';
  delete from vyro_private.appeals where reviewed_at < now()-interval '90 days';
  delete from vyro_private.matches m where ended_at < now()-interval '48 hours'
    and not exists(select 1 from vyro_private.reports r where r.match_id=m.id);
  delete from vyro_private.safety_audit where occurred_at < now()-interval '180 days';
end;
$$;

revoke all on function vyro_private.audit_review(),
  vyro_private.revoke_changed_identity(),
  vyro_private.set_matching(boolean,text),
  vyro_private.set_beta_access(uuid,boolean,text),
  vyro_private.safety_cleanup(),
  vyro_private.api(text,jsonb)
  from public, anon, authenticated;
grant execute on function vyro_private.api(text,jsonb) to authenticated;

do $$
begin
  if exists(select 1 from pg_extension where extname='pg_cron') then
    perform cron.schedule('veyro-safety-cleanup','* * * * *','select vyro_private.safety_cleanup()');
  else
    raise notice 'Schedule vyro_private.safety_cleanup() every minute as the database operator before opening matching';
  end if;
end;
$$;
