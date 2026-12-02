\set ON_ERROR_STOP on
create role anon;
create role authenticated;
create schema private;
create table private.credential_audit_logs(actor uuid, action text, details jsonb);
create function private.require_credential_admin() returns uuid language plpgsql as $$
begin
  if current_setting('test.superme', true) is distinct from 'yes' then
    raise exception 'Superme platform administrator required' using errcode = '42501';
  end if;
  return '00000000-0000-0000-0000-000000000001'::uuid;
end $$;
\ir ../../supabase/migrations/20261202000000_memorial_mode.sql
set role anon;
do $$ begin
  if public.get_memorial_mode() is distinct from false then raise exception 'Default is not false'; end if;
  begin perform public.set_memorial_mode(true); raise exception 'Anonymous write was allowed';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set role authenticated;
do $$ begin
  begin perform public.set_memorial_mode(true); raise exception 'Ordinary user write was allowed';
  exception when insufficient_privilege then null; end;
end $$;
set test.superme = 'yes';
select public.set_memorial_mode(true);
reset role;
set role anon;
do $$ begin if public.get_memorial_mode() is distinct from true then raise exception 'Public state did not update'; end if; end $$;
reset role;
set role authenticated;
select public.set_memorial_mode(false);
reset role;
do $$ begin
  if (select count(*) from private.credential_audit_logs where action='memorial_mode_changed') <> 2 then
    raise exception 'Audit records missing';
  end if;
end $$;
