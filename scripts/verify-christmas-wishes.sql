with objects as (
  select to_regclass('private.christmas_tv') as tv,
    to_regclass('private.christmas_wishes') as wishes,
    to_regclass('private.christmas_hearts') as hearts,
    exists(select 1 from cron.job where jobname='econmind-christmas-2026-expiry' and active) as scheduled
), routines as (
  select to_regprocedure(signature) as oid, public_read
  from (values
    ('public.get_christmas_modes()',true),
    ('public.get_christmas_wishes()',true),
    ('public.get_my_christmas_wish()',false),
    ('public.send_christmas_wish(text)',false),
    ('public.heart_christmas_wish(uuid)',false),
    ('public.set_christmas_mode(boolean)',false),
    ('public.pending_christmas_wishes()',false),
    ('public.review_christmas_wish(uuid,boolean)',false)
  ) as expected(signature,public_read)
), ledger as (
  select * from supabase_migrations.schema_migrations where version='20261219000000'
)
select case
  when to_regprocedure('public.get_memorial_mode()') is null
    or to_regprocedure('private.require_credential_admin()') is null
    or to_regclass('private.credential_audit_logs') is null
    or to_regclass('public.profiles') is null
    or to_regprocedure('cron.schedule(text,text,text)') is null
    then 'predecessor-missing'
  when tv is null and wishes is null and hearts is null and not scheduled
    and not exists(select from ledger)
    and not exists(select from routines where oid is not null) then 'pending'
  when tv is not null and wishes is not null and hearts is not null
    and (scheduled or now() >= timestamptz '2026-12-27 00:00+08')
    and exists(select from ledger where name='christmas_tv')
    and not exists(select from routines where oid is null
        or has_function_privilege('anon',oid,'execute') is distinct from public_read
        or not has_function_privilege('authenticated',oid,'execute'))
    and not exists(select from (values (tv),(wishes),(hearts)) as tables(id)
       where has_table_privilege('anon',id,'select,insert,update,delete')
          or has_table_privilege('authenticated',id,'select,insert,update,delete'))
    then 'installed'
  else 'drift' end as state
from objects
