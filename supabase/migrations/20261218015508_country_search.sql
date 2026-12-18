-- Country filters are available to everyone. Regions remain premium.
do $migration$
declare
  definition text := pg_get_functiondef('vyro_private.api_core(text,jsonb)'::regprocedure);
begin
  if position($s$if k<>'worldwide' and not is_premium$s$ in definition)=0
     or position($s$qu.pref_kind='worldwide' or exists$s$ in definition)=0
     or position($s$q.pref_kind<>'worldwide' and not is_premium$s$ in definition)=0 then
    raise exception 'Unexpected location rules';
  end if;
  definition:=replace(definition,$s$if k<>'worldwide' and not is_premium$s$,$s$if k='region' and not is_premium$s$);
  definition:=replace(definition,$s$qu.pref_kind='worldwide' or exists$s$,$s$qu.pref_kind in ('worldwide','country') or exists$s$);
  definition:=replace(definition,$s$q.pref_kind<>'worldwide' and not is_premium$s$,$s$q.pref_kind='region' and not is_premium$s$);
  execute definition;
end;
$migration$;
