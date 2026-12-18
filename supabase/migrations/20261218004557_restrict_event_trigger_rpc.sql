-- The Supabase event trigger runs inside Postgres and is never a client RPC.
do $$
begin
  if exists(select 1 from pg_proc where oid=to_regprocedure('public.rls_auto_enable()') and prorettype='event_trigger'::regtype) then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;
