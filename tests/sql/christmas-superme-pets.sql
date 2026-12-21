\set ON_ERROR_STOP on
-- Disposable database only. Reuse the real Christmas schema and simulate only
-- the existing platform role directory and signed-in user.
\ir christmas-letters-and-pet.sql
alter table public.profiles add column platform_role text default 'user';
create table private.superme_platform_admins(user_id uuid primary key);
create function public.is_superme_platform_admin(p_user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from private.superme_platform_admins s
    join public.profiles p on p.user_id=s.user_id
    where s.user_id=p_user_id and p.platform_role='platform_admin')
$$;
update public.profiles set platform_role='platform_admin';
insert into private.superme_platform_admins values
  ('00000000-0000-0000-0000-000000000003'),('00000000-0000-0000-0000-000000000002');
\ir ../../supabase/migrations/20261221230000_superme_pet_access.sql

begin;
-- User 3 has no medals. User 1 is an ordinary admin with a real award.
set test.uid='00000000-0000-0000-0000-000000000003';
set role authenticated;
do $$declare key text; stamp bigint:=floor(extract(epoch from now()))::bigint + 450;
begin
  if (public.my_medal_wall() @> '{"medals":[],"includedPets":["globe-2026"]}'::jsonb) is not true
     or public.my_medal_wall()->'medals'<>'[]'::jsonb or public.my_pet_code('globe-2026') is not null then
    raise exception 'Superme access must not create an award or a code';
  end if;
  if public.choose_companion('globe-2026')->>'selection' is distinct from 'globe-2026' then
    raise exception 'Companion unavailable'; end if;
  begin perform public.choose_companion('unknown'); raise exception 'Unknown pet'; exception when insufficient_privilege then null;end;
  begin perform private.em_pet_collection(auth.uid()); raise exception 'Private helper'; exception when insufficient_privilege then null;end;
  key:=stamp::text||'.'||repeat('b',64);
  perform set_config('test.device',key,true);
  if public.approve_em_pet(encode(sha256(convert_to(key,'UTF8')),'hex'),stamp) is not true then
    raise exception 'Device approval'; end if;
end$$;

set role anon;
do $$begin
  if public.sync_em_pet(current_setting('test.device')) is distinct from
    '{"status":"connected","charms":["globe-2026"]}'::jsonb then raise exception 'Anonymous device scope'; end if;
  begin perform public.my_medal_wall();raise exception 'Guest wall';exception when insufficient_privilege then null;end;
end$$;
set role authenticated;
set test.uid='00000000-0000-0000-0000-000000000002';
do $$begin
  if public.my_medal_wall() is not null then raise exception 'Anonymous account';end if;
end$$;
reset role;
update public.profiles set platform_role='user' where user_id='00000000-0000-0000-0000-000000000003';
set test.uid='00000000-0000-0000-0000-000000000003';
set role authenticated;
do $$begin
  if public.my_medal_wall()->>'selection' is distinct from 'latest'
    or public.my_medal_wall()->'includedPets' is distinct from '[]'::jsonb
    or public.sync_em_pet(current_setting('test.device'))->'charms' is distinct from '[]'::jsonb then
    raise exception 'Demotion left an entitlement'; end if;
  begin perform public.choose_companion('globe-2026'); raise exception 'Unowned';exception when insufficient_privilege then null;end;
end$$;
reset role;
delete from private.superme_platform_admins where user_id='00000000-0000-0000-0000-000000000003';
update public.profiles set platform_role='platform_admin';
set role authenticated;
do $$begin
  if public.my_medal_wall()->'includedPets' is distinct from '[]'::jsonb then raise exception 'Regular admin';end if;
end$$;
reset role;
insert into private.superme_platform_admins values ('00000000-0000-0000-0000-000000000001');
set test.uid='00000000-0000-0000-0000-000000000001';
set role authenticated;
do $$begin
  if public.sync_em_pet(current_setting('test.device'))->'charms' is distinct from '[]'::jsonb then
    raise exception 'A different signed-in administrator affected the device'; end if;
  if public.my_medal_wall()->'includedPets' is distinct from '[]'::jsonb
    or public.my_pet_code('globe-2026') is null then raise exception 'Earned item must take precedence'; end if;
end$$;
reset role;
insert into private.superme_platform_admins values ('00000000-0000-0000-0000-000000000003');
update auth.users set banned_until=now()+interval '5 minutes' where id='00000000-0000-0000-0000-000000000003';
set test.uid='00000000-0000-0000-0000-000000000003';
set role authenticated;
do $$begin
  if public.my_medal_wall() is not null or
    public.sync_em_pet(current_setting('test.device'))->>'status' is distinct from 'disconnected' then
    raise exception 'Inactive account remained authorized'; end if;
end$$;
reset role;
rollback;
