-- Read-only handoff of the current Season 1 panel decision to the registered runtime.
-- Neither this function nor its result is an opening permit or a clock operation.
begin;

create function public.read_season1_world_launch_decision_for_runtime(
  p_world_id text,
  p_candidate_sha256 text,
  p_evidence_sha256 text,
  p_checked_at timestamptz,
  p_expected_operator_id uuid
) returns jsonb
language sql stable strict security definer set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'seasonCode', c.season_code,
    'worldId', c.world_id,
    'candidateSha256', c.candidate_sha256,
    'evidenceSha256', c.evidence_sha256,
    'checkedAt', c.checked_at,
    'decidedAt', d.decided_at,
    'expiresAt', c.checked_at + interval '10 minutes'
  )
  from public.season1_world_launch_check c
  join public.season1_world_launch_decision d
    using (season_code, world_id, candidate_sha256, evidence_sha256, checked_at)
  where c.season_code = 'season-1'
    and c.world_id = p_world_id
    and c.candidate_sha256 = p_candidate_sha256
    and c.evidence_sha256 = p_evidence_sha256
    and c.checked_at = p_checked_at
    and c.database_connected
    and c.opening_verified
    and c.runtime_authorized
    and c.checked_at <= pg_catalog.statement_timestamp()
    and c.checked_at > pg_catalog.statement_timestamp() - interval '10 minutes'
    and d.decided_at >= c.checked_at
    and d.decided_at <= pg_catalog.statement_timestamp()
    and d.operator_id = p_expected_operator_id
    and public.is_platform_admin(d.operator_id) is true
    and exists (
      select 1 from public.profiles p
      where p.user_id = d.operator_id and p.account_status = 'active'
    );
$$;

revoke all on function
  public.read_season1_world_launch_decision_for_runtime(text, text, text, timestamptz, uuid)
  from public, anon, authenticated, service_role;
grant execute on function
  public.read_season1_world_launch_decision_for_runtime(text, text, text, timestamptz, uuid)
  to service_role;

comment on function public.read_season1_world_launch_decision_for_runtime(text, text, text, timestamptz, uuid)
  is 'Read-only Season 1 handoff. The caller must pin the expected operator from trusted deployment configuration, never from the browser. Null means HOLD. Recheck admission, registration, lease and exact decision before any separate clock operation.';

commit;
