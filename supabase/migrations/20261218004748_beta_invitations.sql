-- Closed beta. Independent of the client and Auth signup toggle.
create table vyro_private.beta_invites(
  email_digest bytea primary key,
  expires_at timestamptz not null
);
alter table vyro_private.beta_invites enable row level security;
revoke all on vyro_private.beta_invites from public,anon,authenticated;

create function vyro_private.invite_tester(address text, allow_entry boolean)
returns void language plpgsql security invoker set search_path='' as $$
declare
 digest bytea:=sha256(convert_to(lower(trim(address)), 'UTF8'));
begin
 if address is null or position('@' in address)<2 or allow_entry is null then
   raise exception 'Valid address and decision required';
 end if;
 delete from vyro_private.beta_invites where email_digest=digest or expires_at<=now();
 if allow_entry then
   insert into vyro_private.beta_invites values(digest,now()+interval '48 hours');
 end if;
end;
$$;

create function vyro_private.require_invitation() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 delete from vyro_private.beta_invites
 where email_digest=sha256(convert_to(lower(trim(new.email)), 'UTF8')) and expires_at>now();
 if not found then raise exception 'Registration unavailable'; end if;
 return new;
end;
$$;
revoke all on function vyro_private.invite_tester(text,boolean), vyro_private.require_invitation()
 from public,anon,authenticated;
create trigger veyro_invitation before insert on auth.users
 for each row execute function vyro_private.require_invitation();
