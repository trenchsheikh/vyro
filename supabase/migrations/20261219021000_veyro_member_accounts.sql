create or replace function vyro_private.require_invitation()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.is_anonymous is true then
   if (new.raw_user_meta_data->'adult') is distinct from 'true'::jsonb
      or coalesce(length(trim(new.raw_user_meta_data->>'display_name')),0) not between 2 and 40 then
     raise exception 'Guest name and adult declaration required';
   end if;
   return new;
 end if;
 if new.raw_app_meta_data->>'provider' in ('google','x','email') then return new; end if;
 raise exception 'Registration unavailable';
end $$;

create table vyro_private.pictures(
 person uuid primary key references auth.users on delete cascade,
 photo text not null check(octet_length(photo)<=131072 and left(photo,27)='data:image/jpeg;base64,/9j/' and substring(photo from 24) !~ '[^A-Za-z0-9+/=]')
);
alter table vyro_private.pictures enable row level security;
revoke all on vyro_private.pictures from public, anon, authenticated;
create function public.veyro_account(op text, value text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); target uuid; badges jsonb; hits int;
begin
 if u is null or not exists(select from auth.users where id=u) then raise exception 'Sign in again'; end if;
 if op='visit' then
   badges:=vyro_private.visit(value::uuid);
   select case when a=u then b else a end into target from vyro_private.matches where id=value::uuid and u in(a,b);
   return jsonb_build_object('badges',badges,'photo',(select photo from vyro_private.pictures where person=target));
 end if;
 if op='photo' then return (select to_jsonb(photo) from vyro_private.pictures where person=u); end if;
 if op='set_photo' then
   if exists(select from vyro_private.profiles where user_id=u and suspended) then raise exception 'Account suspended'; end if;
   insert into vyro_private.rate_limits(user_id,action,bucket) values(u,'photo',date_trunc('minute',now()))
    on conflict on constraint rate_limits_pkey do update set count=vyro_private.rate_limits.count+1 returning count into hits;
   if hits>8 then raise exception 'Wait a minute before changing your photo again'; end if;
   if value is null then delete from vyro_private.pictures where person=u;
   else insert into vyro_private.pictures values(u,value) on conflict(person) do update set photo=excluded.photo;
   end if;
   return 'true';
 end if;
 if op='delete' and value='DELETE' then
   if not exists(select from auth.sessions where id=(auth.jwt()->>'session_id')::uuid and user_id=u and created_at>now()-interval '10 minutes')
    then raise exception 'Please sign out and sign in again before deleting your account.'; end if;
   if exists(select from auth.mfa_factors where user_id=u and status='verified') and (auth.jwt()->>'aal') is distinct from 'aal2' then raise exception 'Verify your authenticator first.'; end if;
   perform pg_advisory_xact_lock(832719);
   if exists(select from vyro_private.admins where user_id=u)
    or exists(select from vyro_private.reports where subject=u or reporter=u)
    or exists(select from vyro_private.profiles where user_id=u and suspended)
    or exists(select from vyro_private.players where person=u)
    or exists(select from vyro_private.claims where person=u)
    then raise exception 'This account requires manual review before deletion.'; end if;
   delete from auth.users where id=u and is_anonymous is false;
   if not found then raise exception 'Account unavailable'; end if;
   return 'true';
 end if;
 raise exception 'Unknown action';
end $$;
revoke all on function public.veyro_account(text,text) from public, anon;
grant execute on function public.veyro_account(text,text) to authenticated;
notify pgrst,'reload schema';
