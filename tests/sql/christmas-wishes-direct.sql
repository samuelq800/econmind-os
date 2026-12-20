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

-- Mirror the pre-existing RLS hardening before testing the upgrade.
alter table private.christmas_tv enable row level security;
alter table private.christmas_wishes enable row level security;
alter table private.christmas_hearts enable row level security;
-- A restrictive sentinel confirms that the new migration preserves policies.
create policy fixture_christmas_wishes on private.christmas_wishes
  as restrictive for all to authenticated using (false) with check (false);

-- Before upgrading, simulate two historical non-public submissions.
insert into auth.users values ('00000000-0000-0000-0000-000000000004',false),
 ('00000000-0000-0000-0000-000000000005',false);
insert into private.christmas_wishes(author,content,approved) values
 ('00000000-0000-0000-0000-000000000004','historical pending',null),
 ('00000000-0000-0000-0000-000000000005','historical rejected',false);
create function public.has_econmind_beta_access() returns boolean language sql stable as
 $$select current_setting('test.beta',true)='yes'$$;
\ir ../../supabase/migrations/20261220083600_christmas_wishes_direct.sql
do $rls$begin
 if (select count(*) from pg_class
      where oid in ('private.christmas_tv'::regclass,'private.christmas_wishes'::regclass,'private.christmas_hearts'::regclass)
        and relrowsecurity and not relforcerowsecurity)<>3
    or not exists (select from pg_policy where polrelid='private.christmas_wishes'::regclass
      and polname='fixture_christmas_wishes' and not polpermissive
      and pg_get_expr(polqual,polrelid)='false' and pg_get_expr(polwithcheck,polrelid)='false')
 then raise exception 'Christmas RLS changed'; end if;
end $rls$;
set test.superme='no';
set test.beta='no';
set test.uid='00000000-0000-0000-0000-000000000001';
set role anon;
do $$begin
 begin perform public.get_christmas_wishes(); raise exception 'anon read'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set role authenticated;
do $$begin
 begin perform public.publish_christmas_wish('no'); raise exception 'non-beta posted'; exception when insufficient_privilege then null; end;
end $$;
set test.beta='yes';
do $$declare receipt jsonb;begin
 if exists(select from public.get_christmas_wishes()) then raise exception 'old unpublished wishes became visible';end if;
 begin perform public.publish_christmas_wish(' ');raise exception 'empty';exception when invalid_parameter_value then null;end;
 receipt:=public.publish_christmas_wish(' Hello 🌲 ');
 if receipt->>'id' is null or not receipt @> '{"content":"Hello 🌲","approved":true}' or
    receipt is distinct from public.publish_christmas_wish('Hello 🌲') then raise exception 'direct receipt';end if;
 begin perform public.publish_christmas_wish('Other');raise exception 'two posts';exception when unique_violation then null;end;
 if not exists(select from public.get_christmas_wishes() where id=(receipt->>'id')::uuid) then raise exception 'new post not published';end if;
 begin perform public.delete_christmas_wish((receipt->>'id')::uuid);raise exception 'member deleted';exception when insufficient_privilege then null;end;
 begin perform public.admin_list_christmas_wishes();raise exception 'member listed';exception when insufficient_privilege then null;end;
 perform public.heart_christmas_wish((receipt->>'id')::uuid);
end $$;
set test.beta='no';
do $$begin
 if exists(select from public.get_christmas_wishes()) then raise exception 'non-beta read';end if;
end $$;
set test.uid='00000000-0000-0000-0000-000000000003';
set test.superme='yes';
do $$declare item uuid;begin
 select id into strict item from public.admin_list_christmas_wishes();
 perform public.delete_christmas_wish(item);
 if exists(select from public.admin_list_christmas_wishes()) then raise exception 'delete failed';end if;
end $$;
reset role;
do $$begin
 if exists(select from private.christmas_wishes where content='Hello 🌲') or exists(select from private.christmas_hearts)
 or (select count(*) from private.credential_audit_logs where action='christmas_wish_deleted')<>1 then raise exception 'erasure / cascade / audit'; end if;
 if to_regprocedure('public.send_christmas_wish(text)') is not null or to_regprocedure('public.review_christmas_wish(uuid,boolean)') is not null or to_regprocedure('public.pending_christmas_wishes()') is not null then raise exception 'old review functions';end if;
 if (select count(*) from private.christmas_wishes where content like 'historical %' and approved is not true)<>2 then raise exception 'historical state changed';end if;
end $$;
