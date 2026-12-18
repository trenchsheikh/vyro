-- Search bands are self-declared and private to a single queue entry.
-- Neither is included in match, profile, or notification responses.
alter table vyro_private.queue
  add column age_band text check (age_band in ('18-24','25-34','35-44','45-54','55+')),
  add column pref_age text check (pref_age in ('18-24','25-34','35-44','45-54','55+'));

-- Preserve the privacy choice of existing users and accept older clients.
alter table vyro_private.profiles
  drop constraint profiles_gender_check,
  add constraint profiles_gender_check check (gender in ('Boy','Girl','Hidden','Other'));

-- Modify only the existing queue and report branches. Abort on unexpected
-- function drift instead of overwriting any operator or safety changes.
do $migration$
declare
  definition text := pg_get_functiondef('vyro_private.api_core(text,jsonb)'::regprocedure);
  patch record;
begin
  for patch in select * from (values
    ($s$k text; v text; cnt integer;$s$,
     $s$k text; v text; cnt integer; self_band text; desired_band text;$s$),
    ($s$not in ('Boy','Girl','Hidden')$s$,
     $s$not in ('Boy','Girl','Hidden','Other')$s$),
    ($s$if k='region' and not is_premium then raise exception 'Premium required for location preferences'; end if;$s$,
     $s$self_band:=nullif(payload->>'age_band','');
   desired_band:=nullif(payload->>'pref_age','');
   if self_band not in ('18-24','25-34','35-44','45-54','55+')
     or desired_band not in ('18-24','25-34','35-44','45-54','55+')
   then raise exception 'Invalid age range'; end if;
   if (k<>'worldwide' or desired_band is not null) and not is_premium
   then raise exception 'Premium required for location or age preferences'; end if;$s$),
    ($s$qu.pref_kind in ('worldwide','country') or exists$s$,
     $s$(qu.pref_kind='worldwide' and qu.pref_age is null) or exists$s$),
    ($s$and vyro_private.compatible(k,v,pr.country)$s$,
     $s$and (desired_band is null or qu.age_band=desired_band)
     and (qu.pref_age is null or qu.pref_age=self_band)
     and vyro_private.compatible(k,v,pr.country)$s$),
    ($s$queue(user_id,session_id,pref_kind,pref_value) values(u,sid,k,v)$s$,
     $s$queue(user_id,session_id,pref_kind,pref_value,age_band,pref_age)
         values(u,sid,k,v,self_band,desired_band)$s$),
    ($s$q.pref_kind='region' and not is_premium$s$,
     $s$(q.pref_kind<>'worldwide' or q.pref_age is not null) and not is_premium$s$),
    ($s$on conflict(reporter,match_id) do nothing;$s$,
     $s$on conflict(reporter,match_id) do nothing;
     return jsonb_build_object('ok',true);$s$)
  ) as edits(before_text,after_text)
  loop
    if cardinality(string_to_array(definition,patch.before_text))<>2 then
      raise exception 'Unexpected match function definition at %', patch.before_text;
    end if;
    definition:=replace(definition,patch.before_text,patch.after_text);
  end loop;
  execute definition;
end;
$migration$;
