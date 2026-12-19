create extension if not exists pg_net with schema extensions;
create function vyro_private.wake_cup_worker() returns void language plpgsql security invoker set search_path=pg_catalog,vyro_private as $$
declare ticket uuid;
begin
 delete from cup_tickets where expires<now();
 if exists(select 1 from cup_jobs where state in ('signed','queued')) or exists(
 select 1 from paid_lobbies b left join cups c on c.id=b.id where b.cancelled is null and b.cluster is not null
 and ((b.locked_at is null and b.deadline<=now()) or (c.finished is not null and c.champion is null)))
 then
  insert into cup_tickets default values returning id into ticket;
  perform net.http_post(url:='https://dochiswjetfphusmcork.supabase.co/functions/v1/cup-settlement',
   body:=jsonb_build_object('op','worker','id',ticket),timeout_milliseconds:=12000);
 end if;
end $$;
revoke all on function vyro_private.wake_cup_worker() from public,anon,authenticated;
select cron.schedule('veyro-cup-outbox','10 seconds','select vyro_private.wake_cup_worker()');