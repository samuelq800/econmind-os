-- Execute only through an approved read-only registrar session on the bound target.
-- This is a capabilities report, not identity, target, or successful release evidence.
begin isolation level repeatable read read only;
select
  session_user = 'postgres' and current_user = session_user
    and current_setting('role') = 'none'
    and current_database() = 'postgres'
    and inet_server_addr() is not null and not pg_is_in_recovery()
    and current_setting('transaction_read_only') = 'on' as expected_session,
  exists (select from pg_roles r where r.rolname = session_user
    and r.rolcanlogin and r.rolcreaterole and not r.rolsuper and r.rolbypassrls)
    as scoped_owner_profile,
  has_function_privilege('pg_catalog.pg_control_system()', 'EXECUTE')
    as fingerprint_execute,
  has_function_privilege('pg_catalog.pg_control_system()', 'EXECUTE WITH GRANT OPTION')
    as fingerprint_grant_option,
  coalesce(has_schema_privilege(to_regnamespace('world_v2'), 'CREATE')
    and has_schema_privilege(to_regnamespace('world_v2'), 'USAGE WITH GRANT OPTION'), false)
    as schema_create_and_usage_grant,
  coalesce((select relrowsecurity and relforcerowsecurity and pg_has_role(relowner, 'USAGE')
    from pg_class where oid = to_regclass('world_v2.opening_seed')), false)
    as opening_seed_policy_owner,
  not exists (select from (values
    ('schema_release','migration_id'), ('schema_release','artifact_sha256'),
    ('schema_release','source_repo_commit'), ('schema_release','release_order'),
    ('world_head','world_id'), ('opening_seed','world_id'), ('command_submission','world_id'),
    ('authoritative_event','world_id'), ('world_writer_lease','world_id')
  ) as needed(relation, column_name)
    where not coalesce(has_column_privilege(to_regclass('world_v2.' || needed.relation),
      needed.column_name, 'SELECT WITH GRANT OPTION'), false))
    as exact_column_grant_options,
  not exists (select from pg_roles where rolname in (
    'world_v2_season1_h0_observer', 'world_v2_season1_h0_writer',
    'world_v2_season1_h0_reader', 'world_v2_h0_observer_owner',
    'world_v2_h0_observer_bootstrap'))
    as fixed_principals_absent;
rollback;
