-- Unregistered, source-only candidate. The existing production release chain
-- must bind the approved direct PostgreSQL target and separate audit login.
begin;

do $deployment_guard$
begin
  if current_database() <> 'postgres' or pg_catalog.pg_is_in_recovery()
    or not exists (
      select 1 from pg_catalog.pg_roles r
      where r.rolname = 'world_v2_season1_audit_login'
        and r.rolcanlogin and not r.rolinherit
        and not (r.rolsuper or r.rolbypassrls or r.rolcreaterole or r.rolcreatedb or r.rolreplication)
        and not exists (
          select 1 from pg_catalog.pg_auth_members m where r.oid in (m.member, m.roleid)
        )
    ) then
    raise exception 'SEASON1_READBACK_REQUIRES_PRIMARY_AND_PREAPPROVED_AUDIT_LOGIN' using errcode = '42501';
  end if;
end
$deployment_guard$;

create role world_v2_season1_audit_owner nologin noinherit nosuperuser nobypassrls
  nocreatedb nocreaterole noreplication;

create schema world_v2_season1_audit;
revoke all on schema world_v2_season1_audit from public;
grant usage, create on schema world_v2_season1_audit to world_v2_season1_audit_owner;
grant usage on schema world_v2_season1_audit to world_v2_season1_audit_login;
grant usage on schema world_v2 to world_v2_season1_audit_owner;

grant select (world_id, world_version, event_sequence) on world_v2.world_head
  to world_v2_season1_audit_owner;
grant select (world_id, seed_id, seed_fingerprint, opening_world_version) on world_v2.opening_seed
  to world_v2_season1_audit_owner;
grant select (world_id) on world_v2.world_command_execution_registration, world_v2.world_writer_lease
  to world_v2_season1_audit_owner;
grant select (world_id, active) on world_v2.current_commit_authorization
  to world_v2_season1_audit_owner;

do $policies$
declare
  relation text;
begin
  foreach relation in array array['opening_seed', 'world_command_execution_registration']
  loop
    if not exists (
      select 1 from pg_catalog.pg_class c
      where c.oid = pg_catalog.to_regclass('world_v2.' || relation)
        and c.relkind = 'r' and c.relrowsecurity and c.relforcerowsecurity
    ) then
      raise exception 'SEASON1_READBACK_REQUIRES_EXISTING_FORCE_RLS' using errcode = '42501';
    end if;
    execute format('create policy season1_selected_seed_audit on world_v2.%I
      for select to world_v2_season1_audit_owner using (world_id = %L::text)',
      relation, 'WORLD_POSTWAR_GCU_OPENING_20261029_V1');
  end loop;
end
$policies$;

create function world_v2_season1_audit.read_seed_snapshot(
  p_project_ref text, p_world_id text, p_seed_id text, p_seed_fingerprint text
) returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $readback$
declare
  fixed_world constant text := 'WORLD_POSTWAR_GCU_OPENING_20261029_V1';
  fixed_seed constant text := 'SEED_POSTWAR_GCU_OPENING_20261029_V1';
  fixed_fingerprint constant text := 'sha256:cd6cd0825fd8b15c13dab28f030e2df24b804d5675e132ff77715a20ec67056a';
  reader_oid oid;
  owner_oid oid;
  result jsonb;
  unknown_result constant jsonb := '{"status":"UNKNOWN"}'::jsonb;
begin
  if session_user <> 'world_v2_season1_audit_login'
    or current_user <> 'world_v2_season1_audit_owner'
    or current_setting('role') <> 'none'
    or current_database() <> 'postgres'
    or pg_catalog.pg_is_in_recovery()
    or current_setting('transaction_read_only') <> 'on'
    or current_setting('transaction_isolation') <> 'repeatable read'
    or current_setting('row_security') <> 'on'
    or p_project_ref is distinct from 'vimksjrhaxdpnkvgsavz'
    or p_world_id is distinct from fixed_world
    or p_seed_id is distinct from fixed_seed
    or p_seed_fingerprint is distinct from fixed_fingerprint
  then
    return unknown_result;
  end if;

  select oid into reader_oid from pg_catalog.pg_roles
    where rolname = session_user and rolcanlogin and not rolinherit
      and not (rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication);
  select oid into owner_oid from pg_catalog.pg_roles
    where rolname = current_user and not rolcanlogin and not rolinherit
      and not (rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication);
  if reader_oid is null or owner_oid is null
    or pg_catalog.has_schema_privilege(reader_oid, 'world_v2', 'CREATE')
    or pg_catalog.has_schema_privilege(owner_oid, 'world_v2', 'CREATE')
    or pg_catalog.has_schema_privilege(reader_oid, 'world_v2_season1_audit', 'CREATE')
    or pg_catalog.has_schema_privilege(owner_oid, 'world_v2_season1_audit', 'CREATE')
    or pg_catalog.has_database_privilege(reader_oid, current_database(), 'CREATE')
    or pg_catalog.has_database_privilege(owner_oid, current_database(), 'CREATE')
    or pg_catalog.has_column_privilege(owner_oid, 'world_v2.opening_seed', 'canonical_payload', 'SELECT')
    or exists (
      select 1 from pg_catalog.pg_auth_members m
      where m.member in (reader_oid, owner_oid) or m.roleid in (reader_oid, owner_oid)
    )
    or exists (
      select 1 from pg_catalog.pg_class c
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'world_v2' and c.relkind in ('r', 'p', 'v', 'm', 'f')
        and (c.relowner in (reader_oid, owner_oid)
          or pg_catalog.has_table_privilege(reader_oid, c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER')
          or pg_catalog.has_any_column_privilege(reader_oid, c.oid, 'SELECT,INSERT,UPDATE')
          or pg_catalog.has_table_privilege(owner_oid, c.oid, 'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER')
          or pg_catalog.has_any_column_privilege(owner_oid, c.oid, 'INSERT,UPDATE'))
    )
  then
    return unknown_result;
  end if;

  -- A zero is authoritative only if every observed relation exists and the
  -- definer's exact SELECT policy covers the full selected-World predicate.
  if exists (
    select 1 from (values ('world_head', false), ('opening_seed', true),
      ('world_command_execution_registration', true), ('world_writer_lease', false),
      ('current_commit_authorization', false)) as expected(relation, protected)
    left join pg_catalog.pg_class c on c.oid = pg_catalog.to_regclass('world_v2.' || expected.relation)
    where c.oid is null or c.relkind <> 'r'
      or c.relrowsecurity is distinct from expected.protected
      or c.relforcerowsecurity is distinct from expected.protected
      or (expected.protected and (
        not pg_catalog.row_security_active(c.oid)
        or not exists (
          select 1 from pg_catalog.pg_policy p
          where p.polrelid = c.oid and p.polname = 'season1_selected_seed_audit'
            and p.polcmd = 'r' and p.polpermissive and p.polroles = array[owner_oid]
            and p.polwithcheck is null
            and pg_catalog.pg_get_expr(p.polqual, c.oid) = format('(world_id = %L::text)', fixed_world)
        )
        or exists (
          select 1 from pg_catalog.pg_policy p where p.polrelid = c.oid
            and not p.polpermissive and p.polcmd in ('r', '*')
            and (owner_oid = any(p.polroles) or 0::oid = any(p.polroles))
        )
      ))
  ) then
    return unknown_result;
  end if;

  select jsonb_build_object(
    'status', 'OBSERVED',
    'head', coalesce((
      select case when h.world_version = 0 and h.event_sequence = 0 then 'H0' else 'ADVANCED' end
      from world_v2.world_head h where h.world_id = fixed_world
    ), 'ABSENT'),
    'seed', coalesce((
      select case when s.seed_id = fixed_seed and s.seed_fingerprint = fixed_fingerprint
        and s.opening_world_version = 0 then 'EXACT' else 'CONFLICT' end
      from world_v2.opening_seed s where s.world_id = fixed_world
    ), 'ABSENT'),
    'seedFingerprint', (
      select s.seed_fingerprint from world_v2.opening_seed s
      where s.world_id = fixed_world and s.seed_id = fixed_seed
        and s.seed_fingerprint = fixed_fingerprint and s.opening_world_version = 0
    ),
    -- Current-subject policies for admission and seats require identity columns.
    -- Keep that authority behind its existing source instead of granting them.
    'admission', 'UNKNOWN',
    'databaseControls', jsonb_build_object(
      'activePlayerAuthorityPresent', exists(select 1 from world_v2.current_commit_authorization a
        where a.world_id = fixed_world and a.active),
      'executionRegistrationPresent', exists(select 1 from world_v2.world_command_execution_registration r
        where r.world_id = fixed_world),
      'writerLeasePresent', exists(select 1 from world_v2.world_writer_lease l where l.world_id = fixed_world)
    ),
    'runtimeSwitches', 'UNKNOWN',
    'writeAuthorized', false
  ) into result;
  return result;
exception when insufficient_privilege or undefined_table or undefined_column or cardinality_violation then
  return unknown_result;
end
$readback$;

revoke all on function world_v2_season1_audit.read_seed_snapshot(text, text, text, text) from public;
alter function world_v2_season1_audit.read_seed_snapshot(text, text, text, text)
  owner to world_v2_season1_audit_owner;
revoke create on schema world_v2_season1_audit from world_v2_season1_audit_owner;
grant execute on function world_v2_season1_audit.read_seed_snapshot(text, text, text, text)
  to world_v2_season1_audit_login;

commit;
