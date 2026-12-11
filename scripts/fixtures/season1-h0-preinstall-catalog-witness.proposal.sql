-- OWNER REVIEW CANDIDATE ONLY. NOT a migration; do not apply automatically.
-- The confidential LOGIN credential and OID are registered separately.
-- Run any later approved enrollment through a protected, reviewed release;
-- this proposal is not the observer installer or evidence of live enrollment.
begin;
-- Do not change the host's system-wide function ACL to make enrollment pass.
do $readonly_boundary$
begin
  if exists (
    select from pg_catalog.pg_proc p,
      lateral pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner))) a
    where p.oid=pg_catalog.to_regprocedure('pg_catalog.pg_control_system()')
      and a.grantee=0 and a.privilege_type='EXECUTE'
  ) then raise exception 'SEASON1_H0_WITNESS_PUBLIC_CONTROL_EXECUTE'; end if;
end
$readonly_boundary$;

create role world_v2_stage0_catalog_witness login noinherit nosuperuser
  nobypassrls nocreaterole nocreatedb noreplication password null;
create schema season1_h0_witness authorization postgres;
revoke all on schema season1_h0_witness from public;

create function season1_h0_witness.probe_catalog() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $probe$
declare
  target text;
  preinstall_ledger text;
  release_count bigint;
  registrar oid;
begin
  if current_user <> 'postgres' or session_user <> 'world_v2_stage0_catalog_witness'
     or current_setting('role') <> 'none' or current_database() <> 'postgres'
     or current_setting('transaction_read_only') <> 'on'
     or current_setting('transaction_isolation') <> 'repeatable read'
     or current_setting('row_security') <> 'on'
  then raise exception 'SEASON1_H0_WITNESS_CATALOG_UNVERIFIED'; end if;
  select oid into registrar from pg_roles where rolname='postgres'
    and rolcanlogin and rolcreaterole and not rolsuper and rolbypassrls;
  if registrar is null
     or not has_function_privilege(registrar, 'pg_catalog.pg_control_system()', 'EXECUTE')
     or has_function_privilege(registrar, 'pg_catalog.pg_control_system()', 'EXECUTE WITH GRANT OPTION')
     or not has_schema_privilege(registrar,'world_v2','CREATE')
     or not has_schema_privilege(registrar,'world_v2','USAGE WITH GRANT OPTION')
     or not exists (select from pg_class where oid=to_regclass('world_v2.opening_seed')
       and relkind='r' and relrowsecurity and relforcerowsecurity and pg_has_role(registrar, relowner, 'USAGE'))
     or not exists (select from pg_class where oid=to_regclass('world_v2.schema_release')
       and relkind='r' and not (relrowsecurity or relforcerowsecurity))
     or not exists (select from pg_class where oid=to_regclass('world_v2.world_head')
       and relkind='r' and not (relrowsecurity or relforcerowsecurity))
     or exists (select from pg_roles where rolname in
       ('world_v2_season1_h0_observer','world_v2_season1_h0_writer','world_v2_season1_h0_reader',
        'world_v2_h0_observer_owner','world_v2_h0_observer_bootstrap'))
     or to_regprocedure('world_v2.observe_season1_h0_enrollment()') is not null
     or to_regprocedure('world_v2.h0_observer_target_and_ticket()') is not null
     or to_regclass('world_v2.season1_h0_ticket') is not null
     or to_regrole('world_v2_season1_h0_owner') is not null
     or to_regclass('world_v2.runtime_opening_admission') is not null
     or to_regclass('world_v2.opening_seed_simulation_source') is not null
     or to_regclass('world_v2.world_command_execution_registration') is not null
     or to_regclass('world_v2.isolated_clock_head') is not null
     or exists (select from (values
          ('schema_release','migration_id'),('schema_release','artifact_sha256'),
          ('schema_release','source_repo_commit'),('schema_release','release_order'),
          ('world_head','world_id'),('opening_seed','world_id'),('command_submission','world_id'),
          ('authoritative_event','world_id'),('world_writer_lease','world_id')) as required(relation,column_name)
        where not has_column_privilege(registrar,
          'world_v2.'||required.relation, required.column_name, 'SELECT WITH GRANT OPTION'))
  then raise exception 'SEASON1_H0_WITNESS_CATALOG_UNVERIFIED'; end if;
  select encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),
      (select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex')
    into target from pg_control_system()
    where not pg_is_in_recovery() and inet_server_addr() is not null;
  select count(*), encode(sha256(convert_to(replace(jsonb_agg(jsonb_build_array(
    migration_id,artifact_sha256,source_repo_commit,release_order) order by release_order)::text,' ',''),'UTF8')),'hex')
    into release_count, preinstall_ledger from world_v2.schema_release;
  if target is null or release_count <> 23
     or preinstall_ledger is distinct from '530cc4522fe42567d2308f7b514c62c40baf2c076b5171b68d0073cc0af9ed43'
     or exists(select from world_v2.world_head)
  then raise exception 'SEASON1_H0_WITNESS_CATALOG_UNVERIFIED'; end if;
  return jsonb_build_object('state','CATALOG_PREREQUISITES_ABSENT','ledger',preinstall_ledger,
    'targetSha256',target);
end
$probe$;
alter function season1_h0_witness.probe_catalog() owner to postgres;
revoke all on function season1_h0_witness.probe_catalog() from public;
grant usage on schema season1_h0_witness to world_v2_stage0_catalog_witness;
grant execute on function season1_h0_witness.probe_catalog() to world_v2_stage0_catalog_witness;
commit;
