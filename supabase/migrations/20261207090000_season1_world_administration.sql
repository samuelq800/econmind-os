-- Season 1 organizational authority only. Existing country ownership, lobby
-- tables and the launch release chain remain the respective authorities.
begin;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

alter table public.season1_country_allocations
  add column administration_locked boolean not null default true;

create table private.season1_world_admin_grants (
  season_id uuid not null references public.world_preseason_seasons(id),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  role text not null check (role in ('administrator','observer')),
  primary key (season_id,user_id)
);
create table private.season1_world_participation (
  season_id uuid not null references public.world_preseason_seasons(id),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  status text not null check (status in ('registered','suspended','withdrawn')),
  primary key (season_id,user_id)
);
create table private.season1_world_office_nominations (
  season_id uuid not null,
  country_code text not null,
  office_id text not null check (office_id in ('CAPTAIN','CENTRAL_BANK','FINANCE','INDUSTRY','SOCIAL','TRADE')),
  team_id uuid not null,
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  primary key (season_id,country_code,office_id),
  foreign key (season_id,country_code) references public.season1_country_allocations(season_id,country_code),
  foreign key (season_id,team_id) references public.season1_country_allocations(season_id,team_id)
);
create index on private.season1_world_office_nominations(season_id,user_id);
create table private.season1_world_admin_audit (
  id bigint generated always as identity primary key,
  season_id uuid not null references public.world_preseason_seasons(id),
  actor_id uuid,
  actor_name text,
  created_at timestamptz not null default clock_timestamp(),
  action text not null,
  subject text not null,
  user_id uuid,
  team_id uuid,
  country_code text,
  before_state jsonb,
  after_state jsonb,
  result text not null default 'applied' check (result in ('applied','rejected')),
  failure_reason text,
  batch_id uuid
);
create index on private.season1_world_admin_audit(season_id,id desc);
create table private.season1_world_admin_batches (
  season_id uuid not null references public.world_preseason_seasons(id),
  id uuid not null,
  actor_id uuid not null,
  fingerprint text not null,
  response jsonb not null,
  primary key (season_id,id)
);
alter table private.season1_world_admin_grants enable row level security;
alter table private.season1_world_participation enable row level security;
alter table private.season1_world_office_nominations enable row level security;
alter table private.season1_world_admin_audit enable row level security;
alter table private.season1_world_admin_batches enable row level security;
revoke all on private.season1_world_admin_grants,private.season1_world_participation,
  private.season1_world_office_nominations,private.season1_world_admin_audit,private.season1_world_admin_batches
  from public,anon,authenticated,service_role;

create function private.season1_world_admin_role()
returns text language sql stable security definer set search_path='' as $$
  select case
    when public.is_superme_platform_admin(p.user_id) then 'supreme'
    when public.is_platform_admin(p.user_id) then 'administrator'
    else g.role end
  from public.profiles p join auth.users u on u.id=p.user_id
  left join public.world_preseason_seasons s on s.code='season-1'
  left join private.season1_world_admin_grants g on g.user_id=p.user_id and g.season_id=s.id
  where p.user_id=auth.uid() and p.account_status='active' and not coalesce(u.is_anonymous,false);
$$;

create function public.get_season1_world_administration_role()
returns text language sql stable security definer set search_path='' as $$
  select private.season1_world_admin_role();
$$;

create function private.require_season1_world_administration(p_write boolean default false)
returns text language plpgsql stable security definer set search_path='' as $$
declare v_role text := private.season1_world_admin_role();
begin
  if v_role is null or (p_write and v_role='observer') then
    raise exception 'World administration access is required' using errcode='42501';
  end if;
  return v_role;
end;
$$;

create function private.season1_world_player_is_eligible(p_season uuid,p_user uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from auth.users u join public.profiles p on p.user_id=u.id
    left join private.season1_world_participation e on e.season_id=p_season and e.user_id=u.id
    where u.id=p_user and p.account_status='active' and not coalesce(u.is_anonymous,false)
      and coalesce(e.status,'registered')='registered');
$$;

-- Expose the season restriction on the existing OS entry gate without
-- changing tester semantics. World still authorizes all actual commands.
create or replace function public.get_season1_world_entry_control()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_result jsonb;
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles where user_id = auth.uid() and account_status = 'active'
  ) then
    raise exception 'An active account is required' using errcode = '42501';
  end if;
  select jsonb_build_object('state',c.state,'revision',c.revision,'changedAt',c.changed_at,
    'isTester',exists(select 1 from public.season1_world_testers where user_id=auth.uid()),
    'isSeasonEligible',private.season1_world_player_is_eligible(s.id,auth.uid()))
    into strict v_result
    from public.season1_world_entry_control c join public.world_preseason_seasons s on s.code=c.season_code
    where c.season_code='season-1';
  return v_result;
end;
$$;

-- The server owns the roster projection. Restrict every read to Season 1.
-- This deliberately omits invitation codes, messages and raw auth documents.
create function private.season1_world_admin_snapshot(p_season uuid,p_include_email boolean)
returns jsonb language sql stable security definer set search_path='' as $$
  with roster as (
    select m.user_id from public.world_preseason_team_members m where m.season_id=p_season
    union select f.user_id from public.world_preseason_free_agents f where f.season_id=p_season
    union select t.user_id from public.season1_world_testers t
    union select e.user_id from private.season1_world_participation e where e.season_id=p_season
    union select a.applicant_user_id from public.world_preseason_team_applications a where a.season_id=p_season and a.status='pending'
  ), people as (
    select p.user_id as id,p.display_name as name,case when p_include_email then u.email end as email,
      sc.name as school,p.account_status as "accountStatus", m.team_id as "teamId",
      m.member_role as "teamRole",coalesce(m.is_ready,false) as ready,
      coalesce(e.status,case when m.id is not null or f.user_id is not null then 'registered' else 'prospective' end) as status,
      private.season1_world_player_is_eligible(p_season,p.user_id) as eligible,
      exists(select 1 from public.season1_world_testers t where t.user_id=p.user_id) as tester,
      a.country_code as country,
      coalesce((select jsonb_agg(o.office_id order by o.office_id) from private.season1_world_office_nominations o
        where o.season_id=p_season and o.user_id=p.user_id),'[]'::jsonb) as offices
    from roster r join public.profiles p on p.user_id=r.user_id join auth.users u on u.id=p.user_id
    left join public.schools sc on sc.id=p.school_id
    left join public.world_preseason_team_members m on m.season_id=p_season and m.user_id=p.user_id
    left join public.world_preseason_free_agents f on f.season_id=p_season and f.user_id=p.user_id
    left join private.season1_world_participation e on e.season_id=p_season and e.user_id=p.user_id
    left join public.season1_country_allocations a on a.season_id=p_season and a.team_id=m.team_id
    where not coalesce(u.is_anonymous,false)
  ), teams as (
    select t.id,t.name,t.description,t.recruitment_focus as focus,t.capacity,t.status,t.recruiting,
      t.recruitment_locked as locked,t.recruitment_mode as recruitment,t.team_style as style,
      t.preferred_language as language,t.captain_user_id as "captainId",s.name as school,
      t.created_at as "createdAt",a.country_code as country,p.country_code as preference,
      (select count(*) from public.world_preseason_team_members m where m.season_id=p_season and m.team_id=t.id) as "memberCount",
      (select count(*) from public.world_preseason_team_members m where m.season_id=p_season and m.team_id=t.id and m.is_ready) as "readyCount",
      (select count(*) from public.world_preseason_team_applications q where q.season_id=p_season and q.team_id=t.id and q.status='pending') as "pendingCount"
    from public.world_preseason_teams t left join public.schools s on s.id=t.school_id
    left join public.season1_country_allocations a on a.season_id=p_season and a.team_id=t.id
    left join public.world_preseason_country_preferences p on p.season_id=p_season and p.team_id=t.id and p.released_at is null
    where t.season_id=p_season
  ), permissions as (
    select p.user_id as id,p.display_name as name,p.account_status as "accountStatus",
      case when public.is_superme_platform_admin(p.user_id) then 'supreme'
        when public.is_platform_admin(p.user_id) then 'administrator' else g.role end as role,
      public.is_platform_admin(p.user_id) as "platformAuthority"
    from public.profiles p left join private.season1_world_admin_grants g
      on g.season_id=p_season and g.user_id=p.user_id
    where (public.is_platform_admin(p.user_id) or g.user_id is not null)
      and (not public.is_platform_admin(p.user_id) or p.user_id=auth.uid() or public.is_superme_platform_admin(auth.uid()))
  )
  select jsonb_build_object(
    'season',(select jsonb_build_object('id',s.id,'name',s.display_name,'phase',s.status,'lobbyOpensAt',s.lobby_opens_at,
      'registrationOpen',s.registration_open,'maximumTeamSize',(s.config->>'maximumTeamSize')::integer,
      'minimumTeamSize',(s.config->>'minimumTeamSize')::integer,'simulationLocked',s.simulation_locked,
      'registrationStartsAt',s.config->'registrationStartsAt','registrationEndsAt',s.config->'registrationEndsAt',
      'countryStartsAt',s.config->'countryStartsAt','countryEndsAt',s.config->'countryEndsAt')
      from public.world_preseason_seasons s where s.id=p_season),
    'entry',(select jsonb_build_object('state',state,'revision',revision,'changedAt',changed_at)
      from public.season1_world_entry_control where season_code='season-1'),
    'runtime',(select jsonb_build_object('worldId',world_id,'checkedAt',checked_at,'databaseConnected',database_connected,
      'openingVerified',opening_verified,'runtimeAuthorized',runtime_authorized)
      from public.season1_world_launch_check where season_code='season-1'),
    'participants',coalesce((select jsonb_agg(to_jsonb(p) order by p.id) from people p),'[]'::jsonb),
    'teams',coalesce((select jsonb_agg(to_jsonb(t) order by t.id) from teams t),'[]'::jsonb),
    'applications',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'teamId',q.team_id,
      'userId',q.applicant_user_id,'status',q.status,'createdAt',q.created_at) order by q.created_at,q.id)
      from public.world_preseason_team_applications q where q.season_id=p_season and q.status='pending'),'[]'::jsonb),
    'countries',coalesce((select jsonb_agg(jsonb_build_object('code',a.country_code,'teamId',a.team_id,
      'locked',a.administration_locked,'method',a.assignment_method,'confirmedAt',a.confirmed_at) order by a.country_code)
      from public.season1_country_allocations a where a.season_id=p_season),'[]'::jsonb),
    'seats',coalesce((select jsonb_agg(jsonb_build_object('code',o.country_code,'office',o.office_id,
      'teamId',o.team_id,'userId',o.user_id,
      'valid',private.season1_world_player_is_eligible(p_season,o.user_id) and exists (
        select 1 from public.world_preseason_team_members m where m.season_id=p_season and m.team_id=o.team_id and m.user_id=o.user_id
      ) and exists(select 1 from public.world_preseason_teams t where t.id=o.team_id and t.status not in ('dissolved','frozen')))
      order by o.country_code,o.office_id) from private.season1_world_office_nominations o where o.season_id=p_season),'[]'::jsonb),
    'permissions',coalesce((select jsonb_agg(to_jsonb(p) order by p.id) from permissions p),'[]'::jsonb)
  );
$$;

create function public.get_season1_world_administration()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_role text:=private.require_season1_world_administration(); v_season uuid; v_data jsonb;
begin
  select id into strict v_season from public.world_preseason_seasons where code='season-1';
  v_data:=private.season1_world_admin_snapshot(v_season,v_role<>'observer');
  return v_data||jsonb_build_object('role',v_role,'readAt',statement_timestamp());
end;
$$;

create function public.search_season1_world_administration_accounts(p_query text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare q text:=lower(btrim(coalesce(p_query,'')));
begin
  perform private.require_season1_world_administration(true);
  if length(q) not between 3 and 254 then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(row order by row.name,row.id) from (
    select p.user_id as id,p.display_name as name,u.email,s.name as school
    from public.profiles p join auth.users u on u.id=p.user_id
    left join public.schools s on s.id=p.school_id
    where not coalesce(u.is_anonymous,false) and
      (strpos(lower(coalesce(p.display_name,'')),q)>0 or lower(u.email)=q or p.user_id::text=q)
    order by p.display_name,p.user_id limit 20
  ) row),'[]'::jsonb);
end;
$$;

create function public.get_season1_world_administration_audit(p_before bigint default null,
  p_search text default '',p_action text default null,p_from timestamptz default null,p_to timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform private.require_season1_world_administration();
  return coalesce((select jsonb_agg(to_jsonb(a) order by a.id desc) from (
    select l.* from private.season1_world_admin_audit l
    join public.world_preseason_seasons s on s.id=l.season_id and s.code='season-1'
    left join public.profiles p on p.user_id=l.user_id
    left join public.world_preseason_teams t on t.id=l.team_id and t.season_id=l.season_id
    where (p_before is null or l.id<p_before) and (p_action is null or l.action=p_action)
      and (p_from is null or l.created_at>=p_from) and (p_to is null or l.created_at<p_to)
      and strpos(lower(concat_ws(' ',l.actor_id,l.actor_name,l.subject,l.user_id,l.team_id,l.country_code,l.batch_id,l.action,p.display_name,t.name)),lower(left(coalesce(p_search,''),200)))>0
    order by l.id desc limit 51
  ) a),'[]'::jsonb);
end;
$$;

create function private.season1_world_audit(p_season uuid,p_action text,p_subject text,p_user uuid,p_team uuid,
  p_country text,p_before jsonb,p_after jsonb,p_batch uuid,p_failure text default null)
returns void language sql security definer set search_path='' as $$
  insert into private.season1_world_admin_audit(season_id,actor_id,actor_name,action,subject,user_id,team_id,country_code,
    before_state,after_state,result,failure_reason,batch_id)
  values(p_season,auth.uid(),(select display_name from public.profiles where user_id=auth.uid()),
    p_action,p_subject,p_user,p_team,p_country,p_before,p_after,
    case when p_failure is null then 'applied' else 'rejected' end,p_failure,p_batch);
$$;

create function private.season1_world_dissolve(p_season uuid,p_team uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  update public.world_preseason_teams set status='dissolved',recruiting=false,recruitment_locked=true
    where season_id=p_season and id=p_team;
  update public.world_preseason_team_applications set status='withdrawn',reviewed_by=auth.uid(),reviewed_at=now()
    where season_id=p_season and team_id=p_team and status='pending';
  update public.world_preseason_team_invites set status='revoked',responded_at=now()
    where season_id=p_season and team_id=p_team and status='pending';
  delete from public.world_preseason_team_members where season_id=p_season and team_id=p_team;
end;
$$;

create function private.season1_world_change(p_season uuid,r jsonb,p_role text,p_batch uuid,p_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  action text:=r->>'action'; v_user uuid:=nullif(r->>'user','')::uuid;
  v_team uuid:=nullif(r->>'team','')::uuid; v_to uuid:=nullif(r->>'target','')::uuid;
  v_code text:=nullif(r->>'country',''); v_office text:=nullif(r->>'office',''); v_value text:=nullif(r->>'value','');
  v_name text:=nullif(btrim(r->>'name'),''); v_ref text:=nullif(btrim(r->>'reference'),'');
  t public.world_preseason_teams%rowtype; target public.world_preseason_teams%rowtype;
  a public.season1_country_allocations%rowtype; pref public.world_preseason_country_preferences%rowtype;
  v_prior uuid; v_count integer; v_max integer; v_previous jsonb; v_next jsonb;
  v_office_prior private.season1_world_office_nominations%rowtype; v_time timestamptz;
  v_key text; v_count_to integer; v_application uuid;
begin
  if jsonb_typeof(r) is distinct from 'object' or action is null or length(action)>40 then raise exception 'INVALID_ACTION'; end if;
  if v_team is not null then
    select * into t from public.world_preseason_teams where id=v_team and season_id=p_season;
    if not found then raise exception 'TEAM_NOT_FOUND'; end if;
  end if;
  if v_to is not null then
    select * into target from public.world_preseason_teams where id=v_to and season_id=p_season;
    if not found then raise exception 'TEAM_NOT_FOUND'; end if;
  end if;
  if v_user is not null and not exists (
    select 1 from public.profiles p join auth.users u on u.id=p.user_id
    where p.user_id=v_user and not coalesce(u.is_anonymous,false)
  ) then raise exception 'ACCOUNT_NOT_FOUND'; end if;
  if action in ('participant.set','team.create','team.captain','tester.set','permission.set','seat.assign','seat.replace') and v_user is null then
    raise exception 'ACCOUNT_REQUIRED';
  end if;
  if action in ('team.update','team.captain','team.lock','team.merge','team.dissolve','country.assign','country.remove','country.lock') and v_team is null then
    raise exception 'TEAM_REQUIRED';
  end if;

  -- The opening approval creates no nomination, and the nomination does not
  -- revoke runtime access. Once a formal handoff exists, block relation edits
  -- that would require coordinated World revocation and independent readback.
  if action like 'team.%' or action like 'country.%' or action like 'seat.%' or action='participant.set' then
    if exists (select 1 from public.season1_world_launch_decision where season_code='season-1') or
       exists (select 1 from public.season1_world_launch_check where season_code='season-1' and runtime_authorized) then
      raise exception 'RUNTIME_REVOCATION_REQUIRED';
    end if;
  end if;
  if action in ('team.update','team.lock','team.captain','team.dissolve','team.move','team.merge','team.application')
    and (t.status in ('frozen','registered','active','dissolved') or target.status in ('frozen','registered','active','dissolved')) then
    raise exception 'TEAM_FROZEN';
  end if;
  if action in ('team.dissolve','team.merge') and exists (
    select 1 from public.season1_country_allocations where season_id=p_season and team_id=v_team
  ) then raise exception 'RELEASE_COUNTRY_FIRST'; end if;

  case action
  when 'participant.set' then
    if coalesce(v_value,'') not in ('registered','suspended','withdrawn') then raise exception 'INVALID_STATUS'; end if;
    if v_value='registered' and not exists(select 1 from public.profiles where user_id=v_user and account_status='active') then
      raise exception 'ACCOUNT_NOT_ACTIVE';
    end if;
    select jsonb_build_object('status',e.status) into v_previous from private.season1_world_participation e where season_id=p_season and user_id=v_user;
    insert into private.season1_world_participation values(p_season,v_user,v_value)
      on conflict(season_id,user_id) do update set status=excluded.status;
    v_next:=jsonb_build_object('status',v_value);
  when 'team.create' then
    if v_name is null or length(v_name) not between 2 and 80 then raise exception 'INVALID_TEAM_NAME'; end if;
    if not private.season1_world_player_is_eligible(p_season,v_user) then raise exception 'PLAYER_INELIGIBLE'; end if;
    if exists(select 1 from public.world_preseason_team_members where season_id=p_season and user_id=v_user) then raise exception 'ALREADY_ON_TEAM'; end if;
    select (config->>'maximumTeamSize')::integer into strict v_max from public.world_preseason_seasons where id=p_season;
    insert into public.world_preseason_teams(season_id,name,captain_user_id,created_by,school_id,home_school_bound_at,capacity)
      select p_season,v_name,v_user,auth.uid(),p.school_id,now(),v_max from public.profiles p where p.user_id=v_user returning id into v_team;
    insert into public.world_preseason_team_members(season_id,team_id,user_id,member_role) values(p_season,v_team,v_user,'captain');
    insert into public.world_preseason_chat_channels(season_id,team_id,channel_type) values(p_season,v_team,'TEAM');
    perform public.world_preseason_refresh_team(v_team);
    v_next:=jsonb_build_object('team',v_team,'name',v_name,'captain',v_user);
  when 'team.update' then
    if v_name is null or length(v_name) not between 2 and 80
      or length(coalesce(r->>'description',''))>500 or length(coalesce(r->>'language',''))>40
      or (r ? 'recruitment' and coalesce(r->>'recruitment','') not in ('open','application_required','invite_only'))
      or (r ? 'style' and coalesce(r->>'style','') not in ('competitive','learning','balanced'))
    then raise exception 'INVALID_TEAM_FIELDS'; end if;
    v_previous:=jsonb_build_object('name',t.name,'description',t.description,'language',t.preferred_language,
      'recruitment',t.recruitment_mode,'style',t.team_style);
    update public.world_preseason_teams set name=v_name,description=coalesce(r->>'description',t.description),
      preferred_language=coalesce(nullif(btrim(r->>'language'),''),t.preferred_language),
      recruitment_mode=coalesce(r->>'recruitment',t.recruitment_mode),team_style=coalesce(r->>'style',t.team_style)
      where id=v_team returning * into t;
    perform public.world_preseason_refresh_team(v_team);
    v_next:=jsonb_build_object('name',t.name,'description',t.description,'language',t.preferred_language,
      'recruitment',t.recruitment_mode,'style',t.team_style);
  when 'team.captain' then
    if not private.season1_world_player_is_eligible(p_season,v_user) or not exists(
      select 1 from public.world_preseason_team_members where season_id=p_season and team_id=v_team and user_id=v_user
    ) then raise exception 'CAPTAIN_MUST_BE_ELIGIBLE_MEMBER'; end if;
    v_previous:=jsonb_build_object('captain',t.captain_user_id);
    update public.world_preseason_team_members set member_role=case when user_id=v_user then 'captain' else 'member' end
      where season_id=p_season and team_id=v_team and (member_role='captain' or user_id=v_user);
    update public.world_preseason_teams set captain_user_id=v_user where id=v_team;
    v_next:=jsonb_build_object('captain',v_user);
  when 'team.lock' then
    if coalesce(v_value,'') not in ('true','false') then raise exception 'INVALID_LOCK'; end if;
    v_previous:=jsonb_build_object('locked',t.recruitment_locked);
    update public.world_preseason_teams set recruitment_locked=v_value::boolean where id=v_team;
    perform public.world_preseason_refresh_team(v_team);
    v_next:=jsonb_build_object('locked',v_value::boolean);
  when 'team.move','team.application' then
    if action='team.application' then
      v_application:=nullif(r->>'application','')::uuid;
      select q.applicant_user_id,q.team_id into v_user,v_to from public.world_preseason_team_applications q
        where q.id=v_application and q.season_id=p_season and q.status='pending';
      if not found or coalesce(v_value,'') not in ('accepted','rejected') then raise exception 'APPLICATION_NOT_PENDING'; end if;
    end if;
    if v_user is null then raise exception 'ACCOUNT_REQUIRED'; end if;
    select m.team_id into v_prior from public.world_preseason_team_members m where m.season_id=p_season and m.user_id=v_user;
    if action='team.application' and v_value='rejected' then
      update public.world_preseason_team_applications set status='rejected',reviewed_by=auth.uid(),reviewed_at=now()
        where id=v_application;
      return jsonb_build_object('user',v_user,'team',v_to,'before',jsonb_build_object('application','pending'),
        'after',jsonb_build_object('application','rejected'));
    end if;
    if action='team.application' and v_prior is not null and v_prior<>v_to then raise exception 'ALREADY_ON_TEAM'; end if;
    if v_prior is not null then
      select * into t from public.world_preseason_teams where id=v_prior and season_id=p_season;
      if t.status in ('frozen','registered','active','dissolved') then raise exception 'TEAM_FROZEN'; end if;
      if v_prior is distinct from v_to and t.captain_user_id=v_user then raise exception 'SELECT_NEW_CAPTAIN_FIRST'; end if;
    end if;
    if v_to is not null and v_prior is distinct from v_to and not private.season1_world_player_is_eligible(p_season,v_user)
      then raise exception 'PLAYER_INELIGIBLE'; end if;
    if v_prior is distinct from v_to and exists(
      select 1 from private.season1_world_office_nominations where season_id=p_season and user_id=v_user
    ) then raise exception 'REVOKE_NOMINATION_FIRST'; end if;
    v_previous:=jsonb_build_object('team',v_prior,'country',(select country_code from public.season1_country_allocations where season_id=p_season and team_id=v_prior));
    if v_prior is distinct from v_to then
      delete from public.world_preseason_team_members where season_id=p_season and user_id=v_user;
      if v_to is not null then
        -- Use INSERT so the existing lobby membership and capacity guard runs.
        insert into public.world_preseason_team_members(season_id,team_id,user_id) values(p_season,v_to,v_user);
      end if;
      perform public.world_preseason_refresh_team(v_prior);
      perform public.world_preseason_refresh_team(v_to);
    end if;
    if v_to is not null then
      update public.world_preseason_team_applications set status=case when team_id=v_to then 'accepted' else 'withdrawn' end,
        reviewed_by=auth.uid(),reviewed_at=now() where season_id=p_season and applicant_user_id=v_user and status='pending';
      delete from public.world_preseason_free_agents where season_id=p_season and user_id=v_user;
    end if;
    v_team:=coalesce(v_to,v_prior);
    v_next:=jsonb_build_object('team',v_to,'country',(select country_code from public.season1_country_allocations where season_id=p_season and team_id=v_to));
  when 'team.merge','team.dissolve' then
    v_previous:=jsonb_build_object('status',t.status,'members',(select coalesce(jsonb_agg(user_id order by user_id),'[]')
      from public.world_preseason_team_members where season_id=p_season and team_id=v_team));
    if action='team.merge' then
      if v_to is null or v_to=v_team then raise exception 'INVALID_MERGE_TARGET'; end if;
      if target.recruitment_locked then raise exception 'MERGE_TARGET_LOCKED'; end if;
      select count(*) into v_count from public.world_preseason_team_members where season_id=p_season and team_id=v_team;
      select count(*) into v_count_to from public.world_preseason_team_members where season_id=p_season and team_id=v_to;
      if v_count+v_count_to>target.capacity then raise exception 'TEAM_CAPACITY_EXCEEDED'; end if;
      if exists(select 1 from public.world_preseason_team_members m where m.season_id=p_season and m.team_id=v_team
        and not private.season1_world_player_is_eligible(p_season,m.user_id)) then raise exception 'PLAYER_INELIGIBLE'; end if;
      with moved as (
        delete from public.world_preseason_team_members where season_id=p_season and team_id=v_team
        returning user_id,role_preferences
      ) insert into public.world_preseason_team_members(season_id,team_id,user_id,role_preferences)
        select p_season,v_to,user_id,role_preferences from moved;
      update public.world_preseason_team_applications q set status='withdrawn',reviewed_by=auth.uid(),reviewed_at=now()
        where q.season_id=p_season and q.status='pending' and exists(
          select 1 from public.world_preseason_team_members m where m.team_id=v_to and m.user_id=q.applicant_user_id);
      perform public.world_preseason_refresh_team(v_to);
    end if;
    perform private.season1_world_dissolve(p_season,v_team);
    v_next:=jsonb_build_object('status','dissolved','mergedInto',v_to);
  when 'country.assign','country.remove','country.lock' then
    select * into a from public.season1_country_allocations where season_id=p_season and team_id=v_team;
    v_previous:=case when a.team_id is not null then jsonb_build_object('country',a.country_code,'locked',a.administration_locked) end;
    if action='country.lock' then
      if a.team_id is null or coalesce(v_value,'') not in ('true','false') then raise exception 'INVALID_ALLOCATION_LOCK'; end if;
      if v_value='false' and p_role<>'supreme' then raise exception 'SUPREME_REQUIRED'; end if;
      update public.season1_country_allocations set administration_locked=v_value::boolean where season_id=p_season and team_id=v_team;
      v_code:=a.country_code;
      v_next:=jsonb_build_object('country',v_code,'locked',v_value::boolean);
    else
      if a.administration_locked then raise exception 'UNLOCK_ALLOCATION_FIRST'; end if;
      if exists(select 1 from private.season1_world_office_nominations where season_id=p_season and team_id=v_team)
        then raise exception 'REVOKE_NOMINATIONS_FIRST'; end if;
      if action='country.remove' then
        if a.team_id is null then raise exception 'ALLOCATION_NOT_FOUND'; end if;
        v_code:=a.country_code;
        delete from public.season1_country_allocations where season_id=p_season and team_id=v_team;
        v_next:=jsonb_build_object('country',null);
      else
        if v_code is null or v_code !~ '^(0[1-9]|[1-6][0-9]|70)$' then raise exception 'COUNTRY_UNKNOWN'; end if;
        if exists(select 1 from public.season1_country_allocations where season_id=p_season and country_code=v_code and team_id<>v_team)
          or exists(select 1 from public.world_preseason_country_preferences where season_id=p_season and country_code=v_code
            and team_id<>v_team and released_at is null) then raise exception 'COUNTRY_ALREADY_HELD'; end if;
        select * into pref from public.world_preseason_country_preferences where season_id=p_season and team_id=v_team and released_at is null;
        select count(*) into v_count from public.world_preseason_team_members where season_id=p_season and team_id=v_team;
        select (config->>'maximumTeamSize')::integer into strict v_max from public.world_preseason_seasons where id=p_season;
        if t.status in ('frozen','dissolved') or v_count=0 or v_count>v_max or t.capacity<>v_max
          or exists(select 1 from public.world_preseason_team_members m where m.season_id=p_season and m.team_id=v_team
            and not private.season1_world_player_is_eligible(p_season,m.user_id))
          or (select count(*) from public.world_preseason_team_members where season_id=p_season and team_id=v_team and member_role='captain')<>1
          or not exists(select 1 from public.world_preseason_team_members where season_id=p_season and team_id=v_team
            and user_id=t.captain_user_id and member_role='captain')
          then raise exception 'TEAM_NOT_ELIGIBLE'; end if;
        if v_ref is null or length(v_ref)>256 then raise exception 'CONFIRMATION_REFERENCE_REQUIRED'; end if;
        -- Ordinary operators can confirm the original captain selection only.
        -- A reviewed draw continues through the existing protected import.
        if pref.country_code is distinct from v_code or not t.recruitment_locked or v_count<3 then
          raise exception 'CONFIRMED_PREFERENCE_REQUIRED';
        end if;
        if p_role<>'supreme' then raise exception 'SUPREME_REQUIRED'; end if;
        insert into public.season1_country_allocations(season_id,team_id,country_code,assignment_method,confirmation_ref,
          confirmed_at,batch_id,source_snapshot_hash,source_team_hash,source_membership_hash,source_selected_at,administration_locked)
        values(p_season,v_team,v_code,'OWNER_CONFIRMED_SELECTION',v_ref,clock_timestamp(),
          'SEASON1_'||left(replace(p_batch::text,'-',''),24),p_hash,public.season1_country_team_hash(v_team),
          public.season1_country_membership_hash(v_team,p_season),pref.selected_at,false)
        on conflict(season_id,team_id) do update set country_code=excluded.country_code,assignment_method=excluded.assignment_method,
          confirmation_ref=excluded.confirmation_ref,confirmed_at=excluded.confirmed_at,batch_id=excluded.batch_id,
          source_snapshot_hash=excluded.source_snapshot_hash,source_team_hash=excluded.source_team_hash,
          source_membership_hash=excluded.source_membership_hash,source_selected_at=excluded.source_selected_at;
        v_next:=jsonb_build_object('country',v_code,'locked',false);
      end if;
    end if;
  when 'seat.assign','seat.replace','seat.transfer','seat.revoke' then
    if v_code is null or v_office is null or v_office not in ('CAPTAIN','CENTRAL_BANK','FINANCE','INDUSTRY','SOCIAL','TRADE') then raise exception 'INVALID_SEAT'; end if;
    select * into a from public.season1_country_allocations where season_id=p_season and country_code=v_code;
    if not found then raise exception 'ALLOCATE_COUNTRY_FIRST'; end if;
    v_team:=a.team_id;
    select * into v_office_prior from private.season1_world_office_nominations where season_id=p_season and country_code=v_code and office_id=v_office;
    v_previous:=case when v_office_prior.user_id is not null then jsonb_build_object('nominee',v_office_prior.user_id,'office',v_office) end;
    if action='seat.transfer' then
      if v_office_prior.user_id is null then raise exception 'NOMINATION_NOT_FOUND'; end if;
      v_key:=r->>'value';
      if v_key is null or v_key=v_office or v_key not in ('CAPTAIN','CENTRAL_BANK','FINANCE','INDUSTRY','SOCIAL','TRADE')
        then raise exception 'INVALID_SEAT'; end if;
      if exists(select 1 from private.season1_world_office_nominations where season_id=p_season and country_code=v_code and office_id=v_key)
        then raise exception 'DESTINATION_SEAT_OCCUPIED'; end if;
      v_user:=v_office_prior.user_id;
      if not private.season1_world_player_is_eligible(p_season,v_user) or not exists(
        select 1 from public.world_preseason_team_members where season_id=p_season and team_id=v_team and user_id=v_user
      ) then raise exception 'NOMINEE_MUST_BE_ELIGIBLE_TEAM_MEMBER'; end if;
      update private.season1_world_office_nominations set office_id=v_key
        where season_id=p_season and country_code=v_code and office_id=v_office;
      v_next:=jsonb_build_object('office',v_key,'nominee',v_user);
    elsif action='seat.revoke' then
      if v_office_prior.user_id is null then raise exception 'NOMINATION_NOT_FOUND'; end if;
      v_user:=v_office_prior.user_id;
      delete from private.season1_world_office_nominations where season_id=p_season and country_code=v_code and office_id=v_office;
      v_next:=jsonb_build_object('office',v_office,'nominee',null);
    else
      if not private.season1_world_player_is_eligible(p_season,v_user) or not exists(
        select 1 from public.world_preseason_team_members m join public.world_preseason_teams t0 on t0.id=m.team_id
          where m.season_id=p_season and m.user_id=v_user and m.team_id=v_team and t0.status not in ('dissolved','frozen')
      ) then raise exception 'NOMINEE_MUST_BE_ELIGIBLE_TEAM_MEMBER'; end if;
      if exists(select 1 from private.season1_world_office_nominations where season_id=p_season and user_id=v_user and country_code<>v_code)
        then raise exception 'NOMINEE_ALREADY_IN_ANOTHER_COUNTRY'; end if;
      if action='seat.replace' and v_office_prior.user_id is null then raise exception 'NOMINATION_NOT_FOUND'; end if;
      if action='seat.assign' and v_office_prior.user_id is not null and v_office_prior.user_id<>v_user then raise exception 'REVOKE_NOMINATION_FIRST'; end if;
      insert into private.season1_world_office_nominations values(p_season,v_code,v_office,v_team,v_user)
        on conflict(season_id,country_code,office_id) do update set user_id=excluded.user_id;
      v_next:=jsonb_build_object('office',v_office,'nominee',v_user);
    end if;
  when 'permission.set' then
    if p_role<>'supreme' then raise exception 'SUPREME_REQUIRED'; end if;
    if public.is_platform_admin(v_user) or exists(select 1 from private.superme_platform_admins where user_id=v_user) then raise exception 'PROTECTED_PLATFORM_ROLE'; end if;
    if coalesce(v_value,'') not in ('administrator','observer','none') then raise exception 'INVALID_ROLE'; end if;
    if v_value<>'none' and not exists(select 1 from public.profiles where user_id=v_user and account_status='active') then raise exception 'ACCOUNT_NOT_ACTIVE'; end if;
    select jsonb_build_object('role',role) into v_previous from private.season1_world_admin_grants where season_id=p_season and user_id=v_user;
    if v_value='none' then delete from private.season1_world_admin_grants where season_id=p_season and user_id=v_user;
    else insert into private.season1_world_admin_grants values(p_season,v_user,v_value)
      on conflict(season_id,user_id) do update set role=excluded.role;
    end if;
    v_next:=jsonb_build_object('role',v_value);
  when 'tester.set' then
    if coalesce(v_value,'') not in ('true','false') then raise exception 'INVALID_TESTER_SETTING'; end if;
    if p_role<>'supreme' and exists(select 1 from private.superme_platform_admins where user_id=v_user) then raise exception 'PROTECTED_PLATFORM_ROLE'; end if;
    v_previous:=jsonb_build_object('tester',exists(select 1 from public.season1_world_testers where user_id=v_user));
    if v_value::boolean then
      if not private.season1_world_player_is_eligible(p_season,v_user) then raise exception 'PLAYER_INELIGIBLE'; end if;
      insert into public.season1_world_testers(user_id,added_by) values(v_user,auth.uid()) on conflict do nothing;
    else delete from public.season1_world_testers where user_id=v_user;
    end if;
    v_next:=jsonb_build_object('tester',v_value::boolean);
  when 'entry.set' then
    if coalesce(v_value,'') not in ('open','paused') then raise exception 'INVALID_ENTRY'; end if;
    select jsonb_build_object('state',state,'revision',revision) into strict v_previous from public.season1_world_entry_control where season_code='season-1';
    update public.season1_world_entry_control set state=v_value,revision=revision+1,changed_at=clock_timestamp(),changed_by=auth.uid()
      where season_code='season-1' and state<>v_value;
    v_next:=jsonb_build_object('state',v_value);
  when 'season.set' then
    if v_name is not null and length(v_name) not between 2 and 120 then raise exception 'INVALID_SEASON_NAME'; end if;
    v_key:=r->>'field';
    if coalesce(v_key,'') not in ('lobbyOpensAt','registrationStartsAt','registrationEndsAt','countryStartsAt','countryEndsAt','name') then raise exception 'INVALID_SEASON_SETTING'; end if;
    if v_key<>'name' and v_value is not null then
      v_time:=v_value::timestamptz;
      if v_time<'2026-01-01Z'::timestamptz or v_time>now()+interval '5 years' then raise exception 'INVALID_DATE'; end if;
    end if;
    if v_key='name' then
      if v_name is null then raise exception 'INVALID_SEASON_NAME'; end if;
      select jsonb_build_object('name',display_name) into v_previous from public.world_preseason_seasons where id=p_season;
      update public.world_preseason_seasons set display_name=v_name where id=p_season;
    elsif v_key='lobbyOpensAt' then
      if v_time is null then raise exception 'INVALID_DATE'; end if;
      select jsonb_build_object(v_key,lobby_opens_at) into v_previous from public.world_preseason_seasons where id=p_season;
      update public.world_preseason_seasons set lobby_opens_at=v_time where id=p_season;
    else
      select jsonb_build_object(v_key,config->v_key) into v_previous from public.world_preseason_seasons where id=p_season;
      update public.world_preseason_seasons set config=case when v_time is null then config-v_key else jsonb_set(config,array[v_key],to_jsonb(v_time)) end
        where id=p_season;
      if exists(select 1 from public.world_preseason_seasons where id=p_season and (
        (config->>'registrationStartsAt')::timestamptz >= (config->>'registrationEndsAt')::timestamptz or
        (config->>'countryStartsAt')::timestamptz >= (config->>'countryEndsAt')::timestamptz))
        then raise exception 'INVALID_WINDOW'; end if;
    end if;
    v_next:=jsonb_build_object(v_key,coalesce(v_name,v_time::text));
  else raise exception 'INVALID_ACTION';
  end case;
  return jsonb_build_object('user',v_user,'team',v_team,'country',v_code,'before',v_previous,'after',v_next);
end;
$$;

-- Dry run exercises the same constraints and triggers, then always rolls back
-- the subtransaction. Execution is all-or-nothing; failed row index is 1-based.
create function public.apply_season1_world_administration(
  p_changes jsonb,p_batch uuid,p_expected text default null,p_preview boolean default true
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_role text:=private.require_season1_world_administration(true);
  v_season uuid; v_hash text; v_fingerprint text; v_old private.season1_world_admin_batches%rowtype;
  v_rows jsonb:='[]'; v_index integer:=0; r jsonb; delta jsonb; v_result jsonb;
  v_reason text; v_state text;
begin
  if p_batch is null or p_preview is null or jsonb_typeof(p_changes) is distinct from 'array' or
     pg_column_size(p_changes)>180000 or jsonb_array_length(p_changes) not between 1 and 100 then raise exception 'INVALID_BATCH'; end if;
  if exists(select 1 from jsonb_array_elements(p_changes) c group by c having count(*)>1) then raise exception 'DUPLICATE_BATCH_ROW'; end if;
  perform set_config('lock_timeout','2s',true);
  -- Keep lock order compatible with the existing country importer.
  perform pg_advisory_xact_lock(hashtext('season1_country_allocation'));
  lock table public.world_preseason_seasons,public.world_preseason_teams,public.world_preseason_team_members,
    public.world_preseason_country_preferences in share row exclusive mode;
  lock table public.profiles,auth.users in share mode;
  lock table public.season1_country_allocations,public.world_preseason_team_applications,
    public.world_preseason_team_invites,public.world_preseason_free_agents,public.season1_world_testers,
    public.season1_world_entry_control,public.season1_world_launch_decision,
    public.season1_world_launch_check,private.season1_world_admin_grants,private.season1_world_participation,
    private.season1_world_office_nominations in share row exclusive mode;
  v_role:=private.require_season1_world_administration(true);
  select id into strict v_season from public.world_preseason_seasons where code='season-1';
  v_fingerprint:=encode(sha256(convert_to(p_changes::text,'UTF8')),'hex');
  if not p_preview then
    select * into v_old from private.season1_world_admin_batches where season_id=v_season and id=p_batch;
    if found then
      if v_old.actor_id<>auth.uid() or v_old.fingerprint<>v_fingerprint
        then raise exception 'BATCH_ID_REUSED' using errcode='22023'; end if;
      return v_old.response||jsonb_build_object('replayed',true);
    end if;
  end if;
  v_hash:=encode(sha256(convert_to(private.season1_world_admin_snapshot(v_season,false)::text,'UTF8')),'hex');
  if not p_preview and p_expected is distinct from v_hash then
    perform private.season1_world_audit(v_season,'batch.rejected','Season 1',null,null,null,null,null,p_batch,'PREVIEW_STALE');
    return jsonb_build_object('ok',false,'error','PREVIEW_STALE','row',null);
  end if;
  begin
    perform set_config('econmind.world_admin_batch',p_batch::text,true);
    for r in select x from jsonb_array_elements(p_changes) x loop
      v_index:=v_index+1;
      delta:=private.season1_world_change(v_season,r,v_role,p_batch,v_hash);
      v_rows:=v_rows||jsonb_build_array(delta||jsonb_build_object('action',r->>'action','row',v_index));
      if not p_preview and not (
        r->>'action' in ('entry.set','tester.set') or
        (r->>'action'='season.set' and r->>'field'='lobbyOpensAt')
      ) then
        perform private.season1_world_audit(v_season,r->>'action',
          coalesce(delta->>'country',delta->>'team',delta->>'user','Season 1'),
          (delta->>'user')::uuid,(delta->>'team')::uuid,delta->>'country',delta->'before',delta->'after',p_batch);
      end if;
    end loop;
    if p_preview then raise sqlstate 'PZ001' using message='Preview rollback'; end if;
  exception
    when sqlstate 'PZ001' then
      return jsonb_build_object('ok',true,'preview',true,'expected',v_hash,'rows',v_rows);
    when others then
      get stacked diagnostics v_reason=message_text,v_state=returned_sqlstate;
      if v_state='23505' then v_reason:='DUPLICATE_RECORD';
      elsif v_state='22P02' then v_reason:='INVALID_FIELD_FORMAT';
      elsif v_state between '22000' and '22999' then v_reason:='INVALID_FIELD_VALUE';
      elsif v_reason='This team is locked and is not accepting new members' then v_reason:='TEAM_LOCKED';
      elsif v_reason='This team is full' then v_reason:='TEAM_CAPACITY_EXCEEDED';
      elsif v_reason !~ '^[A-Z_]{3,55}$' then v_reason:='CHANGE_REJECTED';
      end if;
      if not p_preview then
        perform private.season1_world_audit(v_season,left(coalesce(r->>'action','batch'),40),
          'Batch row '||v_index,null,null,null,null,null,p_batch,v_reason);
      end if;
      return jsonb_build_object('ok',false,'error',v_reason,'row',v_index);
  end;
  perform set_config('econmind.world_admin_batch','',true);
  v_result:=jsonb_build_object('ok',true,'preview',false,'rows',v_rows);
  insert into private.season1_world_admin_batches values(v_season,p_batch,auth.uid(),v_fingerprint,v_result);
  return v_result;
end;
$$;

-- Legacy Lobby removals must continue to work. A departed player loses only
-- their OS nominations here; any World authority remains under World control.
create function private.season1_world_drop_departed_nominations()
returns trigger language plpgsql security definer set search_path='' as $$
declare old_seat private.season1_world_office_nominations%rowtype;
begin
  if tg_op='UPDATE' and (old.season_id,old.team_id,old.user_id)=(new.season_id,new.team_id,new.user_id) then return new; end if;
  for old_seat in delete from private.season1_world_office_nominations
    where season_id=old.season_id and team_id=old.team_id and user_id=old.user_id returning *
  loop
    perform private.season1_world_audit(old.season_id,'seat.roster_departure',old_seat.office_id,old.user_id,old.team_id,
      old_seat.country_code,jsonb_build_object('nominee',old.user_id),jsonb_build_object('nominee',null),null);
  end loop;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
create trigger season1_world_drop_departed_nominations after delete or update of team_id,season_id,user_id
  on public.world_preseason_team_members for each row execute function private.season1_world_drop_departed_nominations();

-- Optional dates have no effect until set. Existing nominations, roster
-- departures and releasing a country reservation continue to work.
create function private.season1_world_check_window()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_config jsonb; v_start timestamptz; v_end timestamptz; v_prefix text;
begin
  select config into v_config from public.world_preseason_seasons where id=new.season_id and code='season-1';
  if not found then return new; end if;
  if tg_table_name='world_preseason_country_preferences' then
    if new.released_at is not null then return new; end if;
    v_prefix:='country';
  else v_prefix:='registration';
  end if;
  v_start:=(v_config->>(v_prefix||'StartsAt'))::timestamptz;
  v_end:=(v_config->>(v_prefix||'EndsAt'))::timestamptz;
  if private.season1_world_admin_role() in ('supreme','administrator') then return new; end if;
  if clock_timestamp()<v_start or clock_timestamp()>=v_end then raise exception 'SEASON_WINDOW_CLOSED'; end if;
  return new;
end;
$$;
create trigger season1_world_registration_window before insert on public.world_preseason_team_members
  for each row execute function private.season1_world_check_window();
create trigger season1_world_free_agent_window before insert on public.world_preseason_free_agents
  for each row execute function private.season1_world_check_window();
create trigger season1_world_country_window before insert or update on public.world_preseason_country_preferences
  for each row execute function private.season1_world_check_window();

-- Launch notes are server-generated and contain no evidence digests. Changes
-- made through older platform-admin controls are audited as well.
create function private.season1_world_audit_legacy()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_season uuid; v_action text; v_subject text; v_user uuid; v_old jsonb; v_new jsonb;
begin
  select id into v_season from public.world_preseason_seasons where code='season-1';
  if v_season is null or auth.uid() is null then
    if tg_op='DELETE' then return old; end if; return new;
  end if;
  case tg_table_name
  when 'season1_world_entry_control' then
    v_action:='entry.changed';v_subject:='Player entry';
    v_old:=jsonb_build_object('state',old.state,'revision',old.revision);
    v_new:=jsonb_build_object('state',new.state,'revision',new.revision);
  when 'season1_world_testers' then
    v_action:='tester.changed';v_subject:='Pilot access';
    v_user:=case when tg_op='DELETE' then old.user_id else new.user_id end;
    v_old:=jsonb_build_object('tester',tg_op='DELETE');v_new:=jsonb_build_object('tester',tg_op='INSERT');
  when 'world_preseason_seasons' then
    if new.id<>v_season or old.lobby_opens_at is not distinct from new.lobby_opens_at then return new; end if;
    v_action:='season.lobby_schedule';v_subject:='Team Lobby';
    v_old:=jsonb_build_object('lobbyOpensAt',old.lobby_opens_at);v_new:=jsonb_build_object('lobbyOpensAt',new.lobby_opens_at);
  when 'season1_world_launch_decision' then
    v_action:='launch.decision';v_subject:='Season 1 launch decision';
    v_new:=jsonb_build_object('worldId',new.world_id,'decidedAt',new.decided_at);
  end case;
  perform private.season1_world_audit(v_season,v_action,v_subject,v_user,null,null,v_old,v_new,
    nullif(current_setting('econmind.world_admin_batch',true),'')::uuid);
  if tg_op='DELETE' then return old; end if; return new;
end;
$$;
create trigger season1_world_audit_entry after update of state on public.season1_world_entry_control
  for each row when (old.state is distinct from new.state) execute function private.season1_world_audit_legacy();
create trigger season1_world_audit_testers after insert or delete on public.season1_world_testers
  for each row execute function private.season1_world_audit_legacy();
create trigger season1_world_audit_lobby after update of lobby_opens_at on public.world_preseason_seasons
  for each row execute function private.season1_world_audit_legacy();
create trigger season1_world_audit_launch after insert on public.season1_world_launch_decision
  for each row execute function private.season1_world_audit_legacy();

revoke all on function private.season1_world_admin_role(),private.require_season1_world_administration(boolean),
  private.season1_world_player_is_eligible(uuid,uuid),private.season1_world_admin_snapshot(uuid,boolean),
  private.season1_world_audit(uuid,text,text,uuid,uuid,text,jsonb,jsonb,uuid,text),private.season1_world_dissolve(uuid,uuid),
  private.season1_world_change(uuid,jsonb,text,uuid,text),private.season1_world_drop_departed_nominations(),
  private.season1_world_check_window(),private.season1_world_audit_legacy()
  from public,anon,authenticated,service_role;
revoke all on function public.get_season1_world_administration_role(),public.get_season1_world_administration(),
  public.search_season1_world_administration_accounts(text),
  public.get_season1_world_administration_audit(bigint,text,text,timestamptz,timestamptz),
  public.apply_season1_world_administration(jsonb,uuid,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.get_season1_world_administration_role(),public.get_season1_world_administration(),
  public.search_season1_world_administration_accounts(text),
  public.get_season1_world_administration_audit(bigint,text,text,timestamptz,timestamptz),
  public.apply_season1_world_administration(jsonb,uuid,text,boolean) to authenticated;
commit;
