\set ON_ERROR_STOP on
create role anon;
create role authenticated;
create schema private;
create schema extensions;
create extension pgcrypto with schema extensions;
create table private.credential_audit_logs(actor uuid, action text, details jsonb);
create function private.require_credential_admin() returns uuid language plpgsql as $$ begin
  if current_setting('test.superme',true) is distinct from 'yes' then raise exception 'forbidden' using errcode='42501'; end if;
  return '00000000-0000-0000-0000-000000000001'::uuid;
end $$;
\ir ../../supabase/migrations/20261202010000_memorial_tributes.sql
set role anon;
do $$ declare r jsonb; begin
  if (public.get_memorial_tribute_count()->>'count')::int <> 0 then raise exception 'Expected zero'; end if;
  r := public.light_memorial_candle('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  if not (r->>'recorded')::boolean or (r->>'count')::int <> 1 then raise exception 'First tribute failed'; end if;
  r := public.light_memorial_candle('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  if (r->>'count')::int <> 1 then raise exception 'Duplicate counted'; end if;
  begin perform public.set_memorial_tribute_accepting(false); raise exception 'Anonymous write allowed'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set role authenticated;
do $$ begin
  begin perform public.set_memorial_tribute_accepting(false); raise exception 'Nonadmin write allowed'; exception when insufficient_privilege then null; end;
end $$;
set test.superme = 'yes';
select public.set_memorial_tribute_accepting(false);
reset role;
set role anon;
do $$ declare r jsonb; begin
  r:=public.light_memorial_candle('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
  if r->>'reason' <> 'closed' then raise exception 'Closed setting ignored'; end if;
  r:=public.light_memorial_candle('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  if not (r->>'recorded')::boolean or (r->>'count')::int <> 1 then raise exception 'Existing token not idempotent'; end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from private.credential_audit_logs where action='memorial_tribute_accepting_changed') <> 1 then raise exception 'Audit missing'; end if;
end $$;
