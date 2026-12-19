\set ON_ERROR_STOP on
-- Fresh disposable local cluster only. Bootstrap the same administrator guard and mode.
\ir memorial-mode.sql
create schema auth;
create table auth.users(id uuid primary key,is_anonymous boolean);
create function auth.uid() returns uuid language sql as $$select current_setting('test.uid',true)::uuid$$;
create table public.profiles(user_id uuid,account_status text);
insert into auth.users values ('00000000-0000-0000-0000-000000000001',false),
 ('00000000-0000-0000-0000-000000000002',true),
 ('00000000-0000-0000-0000-000000000003',false);
insert into public.profiles select id,'active' from auth.users;
-- Capture the scheduled SQL on Windows, where pg_cron is unavailable. Execute it below.
create schema cron;
create table cron.jobs(name text,command text);
create function cron.schedule(text,text,text) returns void language sql as $$insert into cron.jobs values($1,$3)$$;
create function cron.unschedule(text) returns void language sql as $$delete from cron.jobs where name=$1$$;
\ir ../../supabase/migrations/20261219000000_christmas_tv.sql
update private.christmas_tv set starts_at=now()-interval '1 day',ends_at=now()+interval '1 day';
set test.superme='no';
set role anon;
do $$ begin
 if public.get_christmas_modes() <> '{"christmas":true,"memorial":false}'::jsonb then raise exception 'Incorrect modes';end if;
 begin perform public.get_my_christmas_wish();raise exception 'Anon read receipt';exception when insufficient_privilege then null;end;
 begin perform public.send_christmas_wish('no'); raise exception 'Anon wrote'; exception when insufficient_privilege then null;end;
 begin perform 1 from private.christmas_wishes;raise exception 'Private access';exception when insufficient_privilege then null;end;
end $$;
reset role;
set role authenticated;
set test.uid='00000000-0000-0000-0000-000000000002';
do $$begin
 begin perform public.send_christmas_wish('anonymous');raise exception 'Anonymous session posted';exception when insufficient_privilege then null;end;
end $$;
set test.uid='00000000-0000-0000-0000-000000000001';
do $$declare receipt jsonb;begin
 begin perform public.set_christmas_mode(false);raise exception 'Member changed mode';exception when insufficient_privilege then null;end;
 begin perform public.pending_christmas_wishes();raise exception 'Member saw queue';exception when insufficient_privilege then null;end;
 begin perform public.send_christmas_wish(E'\t ');raise exception 'Empty wish';exception when invalid_parameter_value then null;end;
 begin perform public.send_christmas_wish(repeat('x',121));raise exception 'Length';exception when invalid_parameter_value then null;end;
 receipt:=public.send_christmas_wish('  圣诞快乐 ');
 if receipt->>'id' is null or not receipt @> '{"content":"圣诞快乐","approved":null,"hearts":0,"liked":false}'
   or receipt is distinct from public.send_christmas_wish('圣诞快乐')
   or receipt is distinct from public.get_my_christmas_wish() then raise exception 'Missing or unstable receipt';end if;
 begin perform public.send_christmas_wish('duplicate');raise exception 'Second post';exception when unique_violation then null;end;
 if exists(select from public.get_christmas_wishes()) then raise exception 'Unreviewed content';end if;
end $$;
set test.uid='00000000-0000-0000-0000-000000000003';
do $$begin
 if public.get_my_christmas_wish() is not null then raise exception 'Cross-account receipt';end if;
end $$;
set test.uid='00000000-0000-0000-0000-000000000001';
set test.superme='yes';
do $$declare item uuid;begin
 select id into strict item from public.pending_christmas_wishes();
 begin perform public.heart_christmas_wish(item);raise exception 'Liked pending';exception when invalid_parameter_value then null;end;
 perform public.review_christmas_wish(item,true);
 if public.heart_christmas_wish(item)<>1 or public.heart_christmas_wish(item)<>1 then raise exception 'Duplicate heart';end if;
 if not exists(select from public.get_christmas_wishes() where liked and hearts=1 and content='圣诞快乐') then raise exception 'Missing wish';end if;
 if (public.get_my_christmas_wish()->>'approved') is distinct from 'true' then raise exception 'Stale receipt';end if;
 perform public.set_christmas_mode(false);
 begin perform public.get_my_christmas_wish();raise exception 'Closed receipt';exception when insufficient_privilege then null;end;
 if exists(select from public.get_christmas_wishes()) then raise exception 'Disabled feed';end if;
 perform public.set_christmas_mode(true);
 perform public.set_memorial_mode(true);
 if exists(select from public.get_christmas_wishes()) then raise exception 'Memorial conflict';end if;
 perform public.set_memorial_mode(false);
end $$;
set test.uid='00000000-0000-0000-0000-000000000003';
do $$declare item uuid;begin
 item:=(public.send_christmas_wish('private')->>'id')::uuid;
 perform public.review_christmas_wish(item,false);
 if (public.get_my_christmas_wish()->>'approved') is distinct from 'false' or exists(select from public.get_christmas_wishes() where id=item) then raise exception 'Rejected wish';end if;
end $$;
reset role;
do $$declare job text;begin
 select command into strict job from cron.jobs;
 execute job;
 if not exists(select from private.christmas_wishes) then raise exception 'Premature purge';end if;
 update private.christmas_tv set ends_at=now();
 if exists(select from public.get_christmas_wishes()) then raise exception 'Expired feed';end if;
 execute job;
 if exists(select from private.christmas_wishes) or exists(select from private.christmas_hearts) or exists(select from cron.jobs) then raise exception 'Cleanup failed';end if;
end $$;
