create or replace function vyro_private.require_invitation() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 -- Auth owns these attributes. Never trust a provider from user_metadata.
 if new.is_anonymous is true then
   if (new.raw_user_meta_data->'adult') is distinct from 'true'::jsonb
      or coalesce(length(trim(new.raw_user_meta_data->>'display_name')),0) not between 2 and 40 then
     raise exception 'Guest name and adult declaration required';
   end if;
   return new;
 end if;
 if new.raw_app_meta_data->>'provider' in ('google','x') then return new; end if;
 delete from vyro_private.beta_invites
 where email_digest=sha256(convert_to(lower(trim(new.email)), 'UTF8')) and expires_at>now();
 if not found then raise exception 'Registration unavailable'; end if;
 return new;
end;
$$;

-- The declaration is distinct from age_verified_at. No grants are created here.
create function vyro_private.create_guest_profile() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into vyro_private.profiles(user_id,display_name,country,age_confirmed_at)
 values(new.id,trim(new.raw_user_meta_data->>'display_name'),'OTHER',now());
 return new;
end;
$$;
revoke all on function vyro_private.create_guest_profile() from public,anon,authenticated;
create trigger veyro_guest_profile after insert on auth.users
 for each row when (new.is_anonymous is true) execute function vyro_private.create_guest_profile();

-- Guest approval requires the same independent adult review, tied to the guest UUID.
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


create trigger veyro_recheck_guest after update of is_anonymous on auth.users
 for each row when (old.is_anonymous is distinct from new.is_anonymous)
 execute function vyro_private.revoke_changed_identity();
