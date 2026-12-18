-- Remove only the recent-pair exclusion. Reuse the current function definition
-- so privileges, safety checks and the ordered compatible queue stay intact.
do $migration$
declare
  definition text := pg_get_functiondef('vyro_private.api_core(text,jsonb)'::regprocedure);
  cooldown constant text := $rule$and not exists(select 1 from vyro_private.matches mm where mm.ended_at>now()-interval '5 minutes' and ((mm.a=u and mm.b=qu.user_id) or (mm.b=u and mm.a=qu.user_id)))$rule$;
begin
  if position(cooldown in definition)=0 or position('from vyro_private.blocks bl' in definition)=0 then
    raise exception 'Unexpected queue definition, review before migration';
  end if;
  execute replace(definition,cooldown,'');
end;
$migration$;
