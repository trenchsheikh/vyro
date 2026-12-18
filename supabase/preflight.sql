-- Run privately as database operator after all migrations and one cleanup cycle.
-- Expect true in every row before first admission. Returns no accounts or secrets.
select 'paused' as check_name, exists(select 1 from vyro_private.live_control where singleton and not enabled) as ok
union all select 'no anonymous RPC', not has_function_privilege('anon','public.vyro(text,jsonb)','execute')
union all select 'no core bypass', not has_function_privilege('authenticated','vyro_private.api_core(text,jsonb)','execute')
union all select 'authenticated RPC', has_function_privilege('authenticated','public.vyro(text,jsonb)','execute')
union all select 'operator controls', not has_function_privilege('authenticated','vyro_private.set_matching(boolean,text)','execute')
 and not has_function_privilege('authenticated','vyro_private.set_beta_access(uuid,boolean,text)','execute')
union all select 'operator invites', exists(select from pg_trigger where tgrelid='auth.users'::regclass and tgname='veyro_invitation' and tgenabled='O') and not has_function_privilege('authenticated','vyro_private.invite_tester(text,boolean)','execute')
union all select 'private RLS', not exists(select 1 from pg_class where relnamespace='vyro_private'::regnamespace and relkind='r'
 and (not relrowsecurity or has_table_privilege('authenticated',oid,'SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('anon',oid,'SELECT,INSERT,UPDATE,DELETE')))
union all select 'private wakeups', to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null
 and exists(select 1 from pg_policies where schemaname='realtime' and tablename='messages' and policyname='veyro_own_wakeup')
union all select 'recent cleanup', exists(select 1 from cron.job j join cron.job_run_details d using(jobid)
 where j.jobname='veyro-safety-cleanup' and j.active and d.status='succeeded' and d.end_time>now()-interval '3 minutes');
