/** Inert private provider for the #181 service. No auth, signer or public route. */
const [identity, target, prerequisites, baseline] = [
  "select r.oid::text oid, session_user::text login, current_user::text effective, current_database() db,\ncurrent_setting('transaction_read_only')='on' and current_setting('transaction_isolation')='repeatable read'\nand current_setting('role')='none' and current_setting('row_security')='on'\nand current_setting('search_path')='pg_catalog, pg_temp'\nand r.rolcanlogin and not (r.rolsuper or r.rolbypassrls or r.rolcreatedb or r.rolcreaterole or r.rolreplication or r.rolinherit)\nand not exists(select from pg_auth_members m where r.oid in (m.roleid,m.member))\nand not has_database_privilege(r.oid,current_database(),'CREATE')\nand not has_schema_privilege(r.oid,'world_v2','CREATE')\nand has_function_privilege(r.oid,'pg_catalog.pg_control_system()','EXECUTE')\nand not has_function_privilege(r.oid,'pg_catalog.pg_control_system()','EXECUTE WITH GRANT OPTION') as valid\nfrom pg_roles r where r.rolname=session_user",
  "select encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),\n      (select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex')\n    as target from pg_control_system()\n    where not pg_is_in_recovery() and inet_server_addr() is not null",
  "select not (registrar.oid is null\n     or not has_function_privilege(registrar.oid, 'pg_catalog.pg_control_system()', 'EXECUTE')\n     or has_function_privilege(registrar.oid, 'pg_catalog.pg_control_system()', 'EXECUTE WITH GRANT OPTION')\n     or not has_schema_privilege(registrar.oid,'world_v2','CREATE')\n     or not has_schema_privilege(registrar.oid,'world_v2','USAGE WITH GRANT OPTION')\n     or not exists (select from pg_class where oid=to_regclass('world_v2.opening_seed')\n       and relkind='r' and relrowsecurity and relforcerowsecurity and pg_has_role(registrar.oid, relowner, 'USAGE'))\n     or not exists (select from pg_class where oid=to_regclass('world_v2.schema_release')\n       and relkind='r' and not (relrowsecurity or relforcerowsecurity))\n     or not exists (select from pg_class where oid=to_regclass('world_v2.world_head')\n       and relkind='r' and not (relrowsecurity or relforcerowsecurity))\n     or exists (select from pg_roles where rolname in\n       ('world_v2_season1_h0_observer','world_v2_season1_h0_writer','world_v2_season1_h0_reader',\n        'world_v2_h0_observer_owner','world_v2_h0_observer_bootstrap'))\n     or to_regprocedure('world_v2.observe_season1_h0_enrollment()') is not null\n     or to_regprocedure('world_v2.h0_observer_target_and_ticket()') is not null\n     or to_regclass('world_v2.season1_h0_ticket') is not null\n     or to_regrole('world_v2_season1_h0_owner') is not null\n     or to_regclass('world_v2.runtime_opening_admission') is not null\n     or to_regclass('world_v2.opening_seed_simulation_source') is not null\n     or to_regclass('world_v2.world_command_execution_registration') is not null\n     or to_regclass('world_v2.isolated_clock_head') is not null\n     or exists (select from (values\n          ('schema_release','migration_id'),('schema_release','artifact_sha256'),\n          ('schema_release','source_repo_commit'),('schema_release','release_order'),\n          ('world_head','world_id'),('opening_seed','world_id'),('command_submission','world_id'),\n          ('authoritative_event','world_id'),('world_writer_lease','world_id')) as required(relation,column_name)\n        where not has_column_privilege(registrar.oid,\n          'world_v2.'||required.relation, required.column_name, 'SELECT WITH GRANT OPTION'))) valid from pg_roles registrar where rolname='postgres' and rolcanlogin and rolcreaterole and not rolsuper and rolbypassrls",
  "with baseline as (select count(*)::int as count, encode(sha256(convert_to(replace(jsonb_agg(jsonb_build_array(\n    migration_id,artifact_sha256,source_repo_commit,release_order) order by release_order)::text,' ',''),'UTF8')),'hex')\n    as ledger from world_v2.schema_release) select baseline.*, not exists(select from world_v2.world_head) as empty from baseline"
];
const ledger = "530cc4522fe42567d2308f7b514c62c40baf2c076b5171b68d0073cc0af9ed43";
const login = "world_v2_stage0_catalog_witness";
const fail = () => new Error("SEASON1_H0_FIXED_CATALOG_UNVERIFIED");
const only = (value) => {
  if (value?.rows?.length !== 1 || !value.rows[0]) throw fail();
  return value.rows[0];
};
// The service privately owns connection. verifySession checks the actual TLS
// socket for the fixed enrollment, throws on failure and must return undefined.
// This service identity may inherit PUBLIC control EXECUTE. The existing direct
// login refusal is unrelated and unchanged. Never expose this database login.
export function createFixedCatalogProvider({connection,enrollment,now=Date.now}={}) {
  const {oid,targetSha256} = enrollment ?? {};
  if (!Number.isInteger(oid) || oid<=0 || oid>4294967295 ||
      typeof targetSha256!=="string" || !/^[a-f0-9]{64}$/u.test(targetSha256) ||
      typeof connection?.database?.transaction!=="function" ||
      typeof connection?.verifySession!=="function" || typeof now!=="function") throw fail();
  return async function readFixedCatalog(...args) {
    if (args.length) throw fail();
    try {
      return await connection.database.transaction(async tx => {
        if (await connection.verifySession(tx)!==undefined) throw fail();
        await tx.query("set transaction isolation level repeatable read read only");
        await tx.query("set local search_path = pg_catalog, pg_temp");
        await tx.query("set local statement_timeout = '5s'");
        await tx.query("set local lock_timeout = '2s'");
        const time=now();
        const row=only(await tx.query(identity));
        if (row.oid!==String(oid) || row.login!==login || row.effective!==login ||
            row.db!=="postgres" || row.valid!==true) throw fail();
        if (only(await tx.query(target)).target!==targetSha256) throw fail();
        if (only(await tx.query(prerequisites)).valid!==true) throw fail();
        const seen=only(await tx.query(baseline));
        if (seen.count!==23 || seen.ledger!==ledger || seen.empty!==true ||
            now()<time || now()-time>=60000) throw fail();
        return Object.freeze({state:"CATALOG_PREREQUISITES_ABSENT",ledger,targetSha256,
          observedAt:new Date(time).toISOString()});
      });
    } catch { throw fail(); }
  };
}
