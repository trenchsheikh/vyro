-- Local PGlite has no scheduler. Production preflight checks recent executions.
do $$
begin
  if exists(select 1 from pg_available_extensions where name='pg_cron') then
    create extension if not exists pg_cron;
  end if;
end $$;
