-- Keep age declarations separate from independently verified ages.
create or replace function vyro_private.live_eligible(person uuid)
returns boolean language sql stable set search_path='' as $$
 select exists (
  select 1 from vyro_private.profiles p join auth.users u on u.id=p.user_id
  where p.user_id=person and not p.suspended and p.age_confirmed_at is not null
   and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
   and (u.is_anonymous is false or (u.is_anonymous is true and p.guest_declared))
 );
$$;

do $migration$
declare
 definition text:=pg_get_functiondef('vyro_private.api(text,jsonb)'::regprocedure);
begin
 execute replace(definition,'Guest declaration or verified adult beta access required','Please check your profile before joining live chat');
end
$migration$;