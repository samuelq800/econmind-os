-- Run only as a separately approved compensating change after the application was rolled back.
-- Roll back owned data with the exact original batch/plan before retiring this schema.
begin;
set local search_path to pg_catalog;
set local lock_timeout='2s';
select pg_advisory_xact_lock(hashtext('season1_country_allocation'));
-- A standalone isolated install may predate release-ledger support. When a
-- ledger exists, only the exact reviewed forward row is removable.
do $ledger$
begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    lock table supabase_migrations.schema_migrations in share row exclusive mode;
    delete from supabase_migrations.schema_migrations
      where version='20261129000000' and name='season1_country_registration'
      and cardinality(statements)=1
      and encode(sha256(convert_to(statements[1],'UTF8')),'hex')='0bc3026d16f15e5ea55020142b3e82ef5af30da6f9018fa12100a61aa146a77e';
    if exists(select 1 from supabase_migrations.schema_migrations where version='20261129000000') then
      raise exception 'COUNTRY_REGISTRATION_LEDGER_DRIFT';
    end if;
  end if;
end $ledger$;
lock table public.season1_country_allocations in access exclusive mode;
do $guard$
begin
  if exists(select 1 from public.season1_country_allocations) then
    raise exception 'COUNTRY_ALLOCATIONS_REMAIN';
  end if;
  if encode(sha256(convert_to(pg_get_functiondef('public.get_world_preseason_country_preferences()'::regprocedure),'UTF8')),'hex') <> 'ae5106037220946452ea8c6421f3b6801f85e2cea11378f106f191098eb43de9'
     or encode(sha256(convert_to(pg_get_functiondef('public.set_world_preseason_country_preference(uuid,text,text)'::regprocedure),'UTF8')),'hex') <> 'e1407ec7804869591951bc11285ab91563dfd778cff8d56a643905412878b4e0' then
    raise exception 'COUNTRY_REGISTRATION_RPC_DRIFT';
  end if;
end $guard$;

-- The reviewed predecessor bodies from migration 20261018000000. CREATE OR
-- REPLACE preserves their owners, identity and pre-existing execute ACLs.
create or replace function public.get_world_preseason_country_preferences()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_season uuid; v_team public.world_preseason_teams%rowtype; v_count integer; v_captain boolean;
begin
  perform public.world_preseason_require_participant();
  select id into v_season from public.world_preseason_seasons where code='season-1';
  if v_season is null then raise exception 'Season 1 configuration is unavailable'; end if;
  select t.* into v_team
    from public.world_preseason_teams t join public.world_preseason_team_members m on m.team_id=t.id
    where m.user_id=auth.uid() and m.season_id=v_season and t.season_id=v_season and t.status<>'dissolved';
  -- Composite record and scalar are read separately (PL/pgSQL does not allow a
  -- row variable in a multi-item INTO list).
  if v_team.id is not null then
    select count(*) into v_count from public.world_preseason_team_members where team_id=v_team.id and season_id=v_season;
    select exists(select 1 from public.world_preseason_team_members where team_id=v_team.id and user_id=auth.uid() and member_role='captain') and v_team.captain_user_id=auth.uid() into v_captain;
  end if;
  return jsonb_build_object(
    'seasonId',v_season,'serverNow',statement_timestamp(),
    'myTeam',case when v_team.id is null then null else jsonb_build_object(
      'id',v_team.id,'name',v_team.name,'memberCount',v_count,'recruitmentLocked',v_team.recruitment_locked,
      'isCaptain',v_captain,'eligible',v_captain and v_count>=3 and v_team.recruitment_locked and v_team.status not in ('frozen','dissolved','registered','active'),
      'preference',(select jsonb_build_object('code',country_code,'selectedAt',selected_at) from public.world_preseason_country_preferences where team_id=v_team.id and released_at is null)
    ) end,
    'countries',(select jsonb_agg(jsonb_build_object('code',lpad(n::text,2,'0'),
      'reserved',exists(select 1 from public.world_preseason_country_preferences p where p.season_id=v_season and p.country_code=lpad(n::text,2,'0') and p.released_at is null),
      'selectedByMyTeam',exists(select 1 from public.world_preseason_country_preferences p where p.team_id=v_team.id and p.country_code=lpad(n::text,2,'0') and p.released_at is null)
    ) order by n) from generate_series(1,70) n)
  );
end;
$$;

create or replace function public.set_world_preseason_country_preference(p_team_id uuid,p_country_code text,p_expected_country_code text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_team public.world_preseason_teams%rowtype; v_count integer; v_previous text;
begin
  perform public.world_preseason_require_participant();
  if p_country_code is null or p_country_code !~ '^(0[1-9]|[1-6][0-9]|70)$' then raise exception 'Choose a country code from 01 to 70'; end if;
  select t.* into v_team from public.world_preseason_teams t join public.world_preseason_seasons s on s.id=t.season_id
    where t.id=p_team_id and s.code='season-1' for update of t;
  if not found then raise exception 'Team not found'; end if;
  if v_team.captain_user_id<>auth.uid() or not exists(select 1 from public.world_preseason_team_members where team_id=p_team_id and user_id=auth.uid() and member_role='captain') then raise exception 'Only the current team captain can choose a country'; end if;
  if not v_team.recruitment_locked or v_team.status in ('frozen','dissolved','registered','active') then raise exception 'Lock recruitment before choosing a country'; end if;
  select count(*) into v_count from public.world_preseason_team_members where team_id=p_team_id and season_id=v_team.season_id;
  if v_count<3 then raise exception 'At least 3 team members are required'; end if;
  select country_code into v_previous from public.world_preseason_country_preferences where team_id=p_team_id and released_at is null;
  if v_previous is not distinct from p_country_code then return public.get_world_preseason_country_preferences(); end if;
  if v_previous is distinct from p_expected_country_code then raise exception 'Your team selection changed. Refresh and try again'; end if;
  begin
    insert into public.world_preseason_country_preferences(team_id,season_id,country_code,submitted_by)
    values(p_team_id,v_team.season_id,p_country_code,auth.uid())
    on conflict(team_id) do update set country_code=excluded.country_code,season_id=excluded.season_id,submitted_by=excluded.submitted_by,selected_at=now(),released_at=null,release_reason=null;
  exception when unique_violation then raise exception 'This country has already been selected by another team. Choose another country';
  end;
  -- Invalidate through existing authorized team Realtime, without publishing
  -- private preference rows or submitter identities to other participants.
  update public.world_preseason_teams set updated_at=now() where id=p_team_id;
  return public.get_world_preseason_country_preferences();
end;
$$;

drop function public.get_world_preseason_my_country() restrict;
drop function public.rollback_season1_country_allocations(text,jsonb) restrict;
drop function public.import_season1_country_allocations(jsonb,boolean) restrict;
drop function public.season1_country_team_hash(uuid) restrict;
drop function public.season1_country_membership_hash(uuid,uuid) restrict;
drop table public.season1_country_allocations restrict;
commit;
