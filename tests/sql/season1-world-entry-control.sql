\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create table auth.users (id uuid primary key, email text not null, is_anonymous boolean not null default false);
insert into auth.users values
  ('00000000-0000-4000-8000-000000000001', 'organizer@example.invalid', false),
  ('00000000-0000-4000-8000-000000000002', 'player@example.invalid', false),
  ('00000000-0000-4000-8000-000000000003', 'suspended@example.invalid', false);
create table public.profiles (user_id uuid primary key, account_status text not null, is_admin boolean not null default false);
insert into public.profiles values
  ('00000000-0000-4000-8000-000000000001', 'active', true),
  ('00000000-0000-4000-8000-000000000002', 'active', false),
  ('00000000-0000-4000-8000-000000000003', 'suspended', true);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('test.user_id', true), '')::uuid
$$;
create function public.is_platform_admin(p_user_id uuid) returns boolean language sql stable as $$
  select exists(select from public.profiles where user_id = p_user_id and is_admin)
$$;
\ir ../../supabase/migrations/20261202020000_season1_world_entry_control.sql

set role anon;
do $$ begin
  begin
    perform public.get_season1_world_entry_control();
    raise exception 'Anonymous status read was allowed';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

set role authenticated;
set test.user_id = '00000000-0000-4000-8000-000000000002';
do $$ begin
  if public.get_season1_world_entry_control()->>'state' <> 'preparing' then
    raise exception 'A fresh World must be preparing';
  end if;
  begin
    perform public.find_season1_world_tester('player@example.invalid');
    raise exception 'Ordinary account could search the tester list';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.set_season1_world_tester('00000000-0000-4000-8000-000000000002', true);
    raise exception 'Ordinary account could grant pilot access';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.set_season1_world_entry_control('open', 0);
    raise exception 'Ordinary account mutated the control';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.season1_world_entry_control set state = 'open';
    raise exception 'Direct mutation was allowed';
  exception when insufficient_privilege then null;
  end;
end $$;

set test.user_id = '00000000-0000-4000-8000-000000000003';
do $$ begin
  begin
    perform public.set_season1_world_entry_control('open', 0);
    raise exception 'Inactive platform administrator mutated the control';
  exception when insufficient_privilege then null;
  end;
end $$;

set test.user_id = '00000000-0000-4000-8000-000000000001';
do $$ declare v_value jsonb;
begin
  v_value := public.find_season1_world_tester('PLAYER@example.invalid');
  if v_value->>'userId' is distinct from '00000000-0000-4000-8000-000000000002'
    or v_value->>'isTester' is distinct from 'false'
  then raise exception 'Exact email lookup did not find the active tester'; end if;
  if public.find_season1_world_tester('suspended@example.invalid') is not null
    or public.find_season1_world_tester('play@example.invalid') is not null
  then raise exception 'Inexact or inactive match was returned'; end if;
  perform public.set_season1_world_tester((v_value->>'userId')::uuid, true);
  v_value := public.set_season1_world_entry_control('open', 0);
  if (v_value->>'state', (v_value->>'revision')::integer) is distinct from ('open', 1) then
    raise exception 'Expected first opening at revision 1';
  end if;
  begin
    perform public.set_season1_world_entry_control('paused', 0);
    raise exception 'A stale update was allowed';
  exception when serialization_failure then null;
  end;
  v_value := public.set_season1_world_entry_control('paused', 1);
  if (v_value->>'state', (v_value->>'revision')::integer) is distinct from ('paused', 2) then
    raise exception 'Expected pause at revision 2';
  end if;
  if (public.set_season1_world_entry_control('paused', 2)->>'revision')::integer <> 2 then
    raise exception 'Repeated pause unexpectedly created a revision';
  end if;
end $$;

set test.user_id = '00000000-0000-4000-8000-000000000002';
do $$ begin
  if public.get_season1_world_entry_control()->>'state' is distinct from 'paused' then
    raise exception 'Player did not observe the confirmed pause';
  end if;
  if public.get_season1_world_entry_control()->>'isTester' is distinct from 'true' then
    raise exception 'The exact account did not receive pilot access';
  end if;
end $$;
set test.user_id = '00000000-0000-4000-8000-000000000001';
select public.set_season1_world_tester('00000000-0000-4000-8000-000000000002', false);
set test.user_id = '00000000-0000-4000-8000-000000000002';
do $$ begin
  if public.get_season1_world_entry_control()->>'isTester' is distinct from 'false' then
    raise exception 'Removing the tester did not revoke pilot access';
  end if;
end $$;
reset role;
set role service_role;
insert into public.season1_world_testers (user_id)
values ('00000000-0000-4000-8000-000000000002') on conflict (user_id) do nothing;
do $$ begin
  if not exists (select user_id from public.season1_world_testers
      where user_id = '00000000-0000-4000-8000-000000000002')
  then raise exception 'Scoped installer did not record enrollment'; end if;
  begin
    delete from public.season1_world_testers;
    raise exception 'Scoped installer could delete from the roster';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select 'SEASON1_WORLD_ENTRY_CONTROL_PASS';
rollback;
