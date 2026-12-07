-- Disposable PostgreSQL only. The included baseline runs the existing Lobby
-- regressions before adding the Supabase Auth/League table fixture.
\ir test-season1-country-preferences.sql
create role service_role nologin;
create table auth.users(id uuid primary key,email text,is_anonymous boolean default false);
alter table public.profiles add column platform_role text not null default 'user',
  add column role text not null default 'student';
create table public.profile_platform_roles(user_id uuid not null,role text not null,assigned_by uuid,primary key(user_id,role));
create table public.moderation_actions(actor_user_id uuid,target_type text,target_reference text,action text,outcome text);
insert into public.profiles(user_id,display_name) values
  ('ffc87a95-f535-4781-9c2d-c2fac962ea9e','Fixture Supreme'),
  ('1396ed21-aef3-4827-a2b9-dd25d4be21a7','Fixture Inactive Supreme');
update public.profiles set platform_role='platform_admin' where user_id=pg_temp.player(30);
update public.profiles set account_status='suspended' where user_id='1396ed21-aef3-4827-a2b9-dd25d4be21a7';
insert into auth.users(id,email) select user_id, 'fixture-'||right(user_id::text,8)||'@example.invalid' from public.profiles;
\ir ../supabase/migrations/20260917000000_superme_platform_admins.sql
\ir ../supabase/migrations/20261129000000_season1_country_registration.sql
\ir ../supabase/migrations/20261202020000_season1_world_entry_control.sql
\ir ../supabase/migrations/20261204050000_season1_world_launch_decision.sql
\ir ../supabase/migrations/20261207090000_season1_world_administration.sql

insert into public.profiles(user_id,display_name) select pg_temp.player(n),'Console player '||n from generate_series(300,310)n;
insert into auth.users(id,email) select pg_temp.player(n), 'console'||n||'@example.invalid' from generate_series(300,310)n;
select id as season from public.world_preseason_seasons where code='season-1' \gset
select pg_temp.assert_true(not has_function_privilege('anon','public.get_season1_world_administration()','execute'),'anon cannot call directory');
select pg_temp.assert_true(not has_schema_privilege('authenticated','private','usage'),'private preparation tables are inaccessible');
select pg_temp.assert_true(not has_function_privilege('authenticated','private.season1_world_change(uuid,jsonb,text,uuid,text)','execute'),'single change function is private');

create function pg_temp.apply(r jsonb,n integer)
returns jsonb language plpgsql as $$
declare preview jsonb; output jsonb;
begin
  preview:=public.apply_season1_world_administration(r,pg_temp.player(n));
  if preview->>'ok'<>'true' then return preview; end if;
  output:=public.apply_season1_world_administration(r,pg_temp.player(n),preview->>'expected',false);
  return output;
end;
$$;
create function pg_temp.user_action(action text,n integer,value text)
returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('action',action,'user',pg_temp.player(n),'value',value));
$$;

set role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.player(300)::text,false);
select pg_temp.assert_true(public.get_season1_world_administration_role() is null,'player gets no management role');
select pg_temp.expect_error('select public.get_season1_world_administration()','World administration access is required');
select pg_temp.expect_error('select public.search_season1_world_administration_accounts(''console'')','World administration access is required');
select pg_temp.expect_error('select public.get_season1_world_administration_audit()','World administration access is required');
select pg_temp.expect_error('select public.apply_season1_world_administration(''[]'',pg_temp.player(1))','World administration access is required');
select set_config('request.jwt.claim.sub','1396ed21-aef3-4827-a2b9-dd25d4be21a7',false);
select pg_temp.assert_true(public.get_season1_world_administration_role() is null,'inactive Supreme is denied');
select set_config('request.jwt.claim.sub','ffc87a95-f535-4781-9c2d-c2fac962ea9e',false);

select pg_temp.assert_true(pg_temp.apply(pg_temp.user_action('permission.set',300,'observer'),7001)->>'ok'='true','grant observer');
select pg_temp.assert_true(pg_temp.apply(pg_temp.user_action('permission.set',301,'administrator'),7002)->>'ok'='true','grant scoped administrator');
select pg_temp.assert_true((select count(*) from jsonb_array_elements(public.get_season1_world_administration()->'permissions')
  where value->>'role'='supreme')=2,'Supreme can review both designations independently from active status');
select pg_temp.assert_true((select jsonb_array_length(public.search_season1_world_administration_accounts('console302@example.invalid')))=1,'administrator finds exact account');
select set_config('request.jwt.claim.sub',pg_temp.player(300)::text,false);
select pg_temp.assert_true(public.get_season1_world_administration_role()='observer','scoped observer can read');
select pg_temp.assert_true(not exists(select 1 from jsonb_array_elements(public.get_season1_world_administration()->'participants') p
  where p->>'email' is not null),'observer projection does not disclose email addresses');
select pg_temp.expect_error('select public.apply_season1_world_administration(''[]'',pg_temp.player(1))','World administration access is required');

select set_config('request.jwt.claim.sub',pg_temp.player(301)::text,false);
select pg_temp.assert_true(public.get_season1_world_administration_role()='administrator','scoped administrator can operate');
select pg_temp.assert_true(pg_temp.apply(pg_temp.user_action('permission.set',300,'administrator'),7003)->>'error'='SUPREME_REQUIRED','scoped operator cannot grant roles');
select pg_temp.expect_error('select public.get_season1_world_launch_status()','platform administrator');
select pg_temp.assert_true(pg_temp.apply(pg_temp.user_action('participant.set',302,'registered'),7004)->>'ok'='true','register participant');
select pg_temp.assert_true(pg_temp.apply(jsonb_build_array(jsonb_build_object('action','team.create','name','Council Alpha','user',pg_temp.player(302))),7005)->>'ok'='true','create canonical Lobby team');
select value->>'id' as alpha from jsonb_array_elements(public.get_season1_world_administration()->'teams') where value->>'name'='Council Alpha' \gset
select pg_temp.assert_true(pg_temp.apply(jsonb_build_array(jsonb_build_object('action','team.move','user',pg_temp.player(303),'target',:'alpha'),
  jsonb_build_object('action','team.move','user',pg_temp.player(304),'target',:'alpha')),7006)->>'ok'='true','add both members as one batch');
select set_config('request.jwt.claim.sub',pg_temp.player(302)::text,false);
select pg_temp.assert_true(public.get_world_preseason_my_team()#>>'{team,id}'=:'alpha','participant reads same team through My Team');
select public.world_preseason_set_team_lock(:'alpha',true);
select public.set_world_preseason_country_preference(:'alpha','69',null);

select set_config('request.jwt.claim.sub','ffc87a95-f535-4781-9c2d-c2fac962ea9e',false);
select pg_temp.assert_true(pg_temp.apply(jsonb_build_array(jsonb_build_object('action','country.assign','team',:'alpha','country','70','reference','Local owner confirmation')),7007)->>'error'='CONFIRMED_PREFERENCE_REQUIRED','unreviewed draw is rejected');
select pg_temp.assert_true(pg_temp.apply(jsonb_build_array(jsonb_build_object('action','country.assign','team',:'alpha','country','69','reference','Local owner confirmation')),7008)->>'ok'='true','confirm qualifying selection');
select set_config('request.jwt.claim.sub',pg_temp.player(302)::text,false);
select pg_temp.assert_true(public.get_world_preseason_my_country()->>'countryCode'='69','allocation is visible to lobby member');
select set_config('request.jwt.claim.sub',pg_temp.player(301)::text,false);
select pg_temp.assert_true(pg_temp.apply(jsonb_build_array(jsonb_build_object('action','seat.assign','country','69','office','FINANCE','user',pg_temp.player(306))),7009)->>'error'='NOMINEE_MUST_BE_ELIGIBLE_TEAM_MEMBER','alien nominee rejected');

select jsonb_build_array(jsonb_build_object('action','seat.assign','country','69','office','FINANCE','user',pg_temp.player(303))) as first_seat \gset
select public.apply_season1_world_administration(:'first_seat',pg_temp.player(7010))->>'expected' as first_hash \gset
select pg_temp.assert_true(jsonb_array_length(public.get_season1_world_administration()->'seats')=0,'preview creates no nomination');
select pg_temp.assert_true(public.apply_season1_world_administration(:'first_seat',pg_temp.player(7010),:'first_hash',false)->>'ok'='true','store the nomination');
select pg_temp.assert_true(public.apply_season1_world_administration(:'first_seat',pg_temp.player(7010),:'first_hash',false)->>'replayed'='true','retry returns committed outcome');
select pg_temp.assert_true(pg_temp.apply(jsonb_build_array(jsonb_build_object('action','seat.assign','country','69','office','FINANCE','user',pg_temp.player(304))),7011)->>'error'='REVOKE_NOMINATION_FIRST','occupied seat cannot be silently replaced');
select pg_temp.assert_true(pg_temp.apply(jsonb_build_array(jsonb_build_object('action','seat.transfer','country','69','office','FINANCE','value','TRADE')),7012)->>'ok'='true','move nomination to an empty office');
select pg_temp.assert_true(pg_temp.apply(pg_temp.user_action('participant.set',303,'suspended'),7013)->>'ok'='true','suspend season eligibility');
select pg_temp.assert_true(not (public.get_season1_world_administration()#>>'{seats,0,valid}')::boolean,'suspension invalidates nomination for handoff');
select pg_temp.assert_true(jsonb_array_length(public.get_season1_world_administration()->'seats')=1,'OS nomination stays visible for review');
select set_config('request.jwt.claim.sub',pg_temp.player(303)::text,false);
select pg_temp.assert_true(public.get_season1_world_entry_control()->>'isSeasonEligible'='false','personal World entry reflects suspension without pausing account');
select set_config('request.jwt.claim.sub',pg_temp.player(301)::text,false);

-- Simulate a stale preview by committing another valid action between preview and confirm.
select public.apply_season1_world_administration(pg_temp.user_action('participant.set',305,'registered'),pg_temp.player(7014))->>'expected' as stale \gset
select pg_temp.assert_true(pg_temp.apply(pg_temp.user_action('tester.set',304,'true'),7015)->>'ok'='true','tester remains separate');
select pg_temp.assert_true(public.apply_season1_world_administration(pg_temp.user_action('participant.set',305,'registered'),pg_temp.player(7014),:'stale',false)->>'error'='PREVIEW_STALE','stale preview is rejected');
select pg_temp.assert_true(public.apply_season1_world_administration(pg_temp.user_action('participant.set',306,'registered')||
  jsonb_build_array(jsonb_build_object('action','seat.assign','country','69','office','FINANCE','user',pg_temp.player(306))),
  pg_temp.player(7016))->>'row'='2','batch reports exact bad row');
select pg_temp.assert_true(not exists(select 1 from jsonb_array_elements(public.get_season1_world_administration()->'participants') p
  where p->>'id'=pg_temp.player(306)::text),'batch error rolls back prior changes');

-- Existing captain removal remains usable on a locked team and removes its OS nomination.
select set_config('request.jwt.claim.sub',pg_temp.player(302)::text,false);
select public.world_preseason_remove_member(:'alpha',pg_temp.player(303));
select set_config('request.jwt.claim.sub',pg_temp.player(301)::text,false);
select pg_temp.assert_true(jsonb_array_length(public.get_season1_world_administration()->'seats')=0,'departure removes nomination');
select pg_temp.assert_true(jsonb_array_length(public.get_season1_world_administration_audit(null,'','seat.roster_departure'))=1,'departure is audited');

select set_config('request.jwt.claim.sub','ffc87a95-f535-4781-9c2d-c2fac962ea9e',false);
select pg_temp.assert_true(pg_temp.apply(pg_temp.user_action('permission.set',300,'none'),7017)->>'ok'='true','revoke scoped role');
select set_config('request.jwt.claim.sub',pg_temp.player(300)::text,false);
select pg_temp.expect_error('select public.get_season1_world_administration()','World administration access is required');
reset role;
select 'PASS: protected roles, real Lobby readback, owner confirmation, nomination, pause, batch preview and retry, stale write, audit' as result;
