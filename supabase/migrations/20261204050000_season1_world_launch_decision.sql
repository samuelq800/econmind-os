-- Season 1 launch decision, not a clock/seat control or a production permit.
begin;

create table public.season1_world_launch_check (
  season_code text primary key check (season_code = 'season-1'),
  world_id text not null check (world_id ~ '^[A-Z][A-Z0-9_-]{0,99}$'),
  candidate_sha256 text not null check (candidate_sha256 ~ '^[a-f0-9]{64}$' and candidate_sha256 !~ '^0+$'),
  evidence_sha256 text not null check (evidence_sha256 ~ '^[a-f0-9]{64}$' and evidence_sha256 !~ '^0+$'),
  database_connected boolean not null,
  opening_verified boolean not null,
  runtime_authorized boolean not null,
  checked_at timestamptz not null default clock_timestamp()
);

create table public.season1_world_launch_decision (
  season_code text not null check (season_code = 'season-1'),
  world_id text not null,
  candidate_sha256 text not null,
  evidence_sha256 text not null,
  checked_at timestamptz not null,
  operator_id uuid not null,
  decided_at timestamptz not null default clock_timestamp(),
  primary key (season_code, world_id, candidate_sha256, evidence_sha256, checked_at)
);

alter table public.season1_world_launch_check enable row level security;
alter table public.season1_world_launch_decision enable row level security;
revoke all on public.season1_world_launch_check, public.season1_world_launch_decision
  from public, anon, authenticated, service_role;

-- Only an existing server-side service credential may attest a check.
-- Keep timestamps server-owned, including on upsert.
create function public.stamp_season1_world_launch_check()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.checked_at := clock_timestamp();
  return new;
end;
$$;
revoke all on function public.stamp_season1_world_launch_check() from public, anon, authenticated;
create trigger season1_world_launch_check_stamp
  before insert or update on public.season1_world_launch_check
  for each row execute function public.stamp_season1_world_launch_check();
create function public.publish_season1_world_launch_check(
  p_world_id text, p_candidate_sha256 text, p_evidence_sha256 text,
  p_database_connected boolean, p_opening_verified boolean, p_runtime_authorized boolean
) returns void language sql security definer set search_path = '' as $$
  insert into public.season1_world_launch_check
    (season_code, world_id, candidate_sha256, evidence_sha256, database_connected,
     opening_verified, runtime_authorized)
  values ('season-1', p_world_id, p_candidate_sha256, p_evidence_sha256,
    p_database_connected, p_opening_verified, p_runtime_authorized)
  on conflict (season_code) do update set
    world_id = excluded.world_id, candidate_sha256 = excluded.candidate_sha256,
    evidence_sha256 = excluded.evidence_sha256, database_connected = excluded.database_connected,
    opening_verified = excluded.opening_verified, runtime_authorized = excluded.runtime_authorized;
$$;
revoke all on function public.publish_season1_world_launch_check(text, text, text, boolean, boolean, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.publish_season1_world_launch_check(text, text, text, boolean, boolean, boolean)
  to service_role;

create function public.require_season1_world_launch_admin()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.is_platform_admin(auth.uid()) is distinct from true or not exists (
    select 1 from public.profiles where user_id = auth.uid() and account_status = 'active'
  ) then
    raise exception 'An active platform administrator is required' using errcode = '42501';
  end if;
end;
$$;

create function public.get_season1_world_launch_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c public.season1_world_launch_check%rowtype;
        d public.season1_world_launch_decision%rowtype;
begin
  perform public.require_season1_world_launch_admin();
  select * into c from public.season1_world_launch_check where season_code = 'season-1';
  if not found then return jsonb_build_object('state', 'missing'); end if;
  select * into d from public.season1_world_launch_decision
    where season_code = c.season_code and world_id = c.world_id and candidate_sha256 = c.candidate_sha256
      and evidence_sha256 = c.evidence_sha256 and checked_at = c.checked_at;
  return jsonb_build_object(
    'state', case when c.checked_at <= statement_timestamp() - interval '10 minutes' then 'stale'
                  when not (c.database_connected and c.opening_verified and c.runtime_authorized) then 'blocked'
                  when d.decided_at is not null then 'recorded'
                  else 'ready' end,
    'worldId', c.world_id, 'candidateSha256', c.candidate_sha256,
    'evidenceSha256', c.evidence_sha256, 'checkedAt', c.checked_at,
    'databaseConnected', c.database_connected, 'openingVerified', c.opening_verified,
    'runtimeAuthorized', c.runtime_authorized, 'decidedAt', d.decided_at
  );
end;
$$;

create function public.record_season1_world_launch_decision(
  p_world_id text, p_candidate_sha256 text, p_evidence_sha256 text, p_checked_at timestamptz
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.season1_world_launch_check%rowtype;
begin
  perform public.require_season1_world_launch_admin();
  select * into c from public.season1_world_launch_check where season_code = 'season-1' for update;
  if not found or c.world_id is distinct from p_world_id or c.candidate_sha256 is distinct from p_candidate_sha256
    or c.evidence_sha256 is distinct from p_evidence_sha256 or c.checked_at is distinct from p_checked_at
    or c.checked_at <= clock_timestamp() - interval '10 minutes'
    or not (c.database_connected and c.opening_verified and c.runtime_authorized)
  then
    raise exception 'Current verified launch evidence is required' using errcode = '55000';
  end if;
  insert into public.season1_world_launch_decision
    (season_code, world_id, candidate_sha256, evidence_sha256, checked_at, operator_id)
    values (c.season_code, c.world_id, c.candidate_sha256, c.evidence_sha256, c.checked_at, auth.uid())
    on conflict do nothing;
  return public.get_season1_world_launch_status();
end;
$$;

revoke all on function public.require_season1_world_launch_admin(),
  public.get_season1_world_launch_status(),
  public.record_season1_world_launch_decision(text, text, text, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function public.get_season1_world_launch_status(),
  public.record_season1_world_launch_decision(text, text, text, timestamptz) to authenticated;

commit;
