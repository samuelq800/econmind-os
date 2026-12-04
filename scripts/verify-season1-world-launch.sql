with catalog as (
  select
    to_regprocedure('public.is_platform_admin(uuid)') is not null
      and exists (
        select 1 from pg_attribute
        where attrelid = to_regclass('public.profiles')
          and attname = 'account_status' and not attisdropped
      ) as predecessors,
    to_regclass('public.season1_world_launch_check') as check_table,
    to_regclass('public.season1_world_launch_decision') as decision_table,
    to_regprocedure('public.stamp_season1_world_launch_check()') as stamp_fn,
    to_regprocedure('public.require_season1_world_launch_admin()') as guard_fn,
    to_regprocedure('public.get_season1_world_launch_status()') as status_fn,
    to_regprocedure('public.record_season1_world_launch_decision(text,text,text,timestamptz)') as decision_fn,
    to_regprocedure('public.publish_season1_world_launch_check(text,text,text,boolean,boolean,boolean)') as publish_fn
), ledger as (
  select
    count(*) = 0 as absent,
    count(*) = 1 and bool_and(name = 'season1_world_launch_decision') as installed
  from supabase_migrations.schema_migrations where version = '20261204050000'
)
select case
  when not predecessors then 'predecessor-missing'
  when absent and check_table is null and decision_table is null
    and stamp_fn is null and guard_fn is null and status_fn is null
    and decision_fn is null and publish_fn is null then 'pending'
  when installed and stamp_fn is not null and guard_fn is not null
    and (select count(*) = 2 from pg_class
      where oid in (check_table, decision_table) and relrowsecurity)
    and (select count(*) = 3 from pg_proc
      where oid in (status_fn, decision_fn, publish_fn) and prosecdef)
    and not exists (
      select 1
      from unnest(array[check_table::oid, decision_table::oid]) as t(relation)
      cross join (values ('anon'), ('authenticated'), ('service_role')) as r(role_name)
      where has_table_privilege(r.role_name, t.relation, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
    )
    and exists (select 1 from pg_trigger where tgrelid = check_table
      and tgfoid = stamp_fn and not tgisinternal and tgenabled = 'O')
    and has_function_privilege('authenticated', status_fn::oid, 'execute')
    and has_function_privilege('authenticated', decision_fn::oid, 'execute')
    and not has_function_privilege('authenticated', publish_fn::oid, 'execute')
    and has_function_privilege('service_role', publish_fn::oid, 'execute')
    and not has_function_privilege('anon', status_fn::oid, 'execute')
    and not has_function_privilege('anon', decision_fn::oid, 'execute')
    and not has_function_privilege('anon', publish_fn::oid, 'execute')
    then 'installed'
  else 'drift'
end as state
from catalog cross join ledger
