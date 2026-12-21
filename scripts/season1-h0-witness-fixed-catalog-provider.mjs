/** Inert private provider for the #181 service. No auth, signer or public route. */
const [identity, target, prerequisites, baseline] = [
  "select r.oid::text oid, session_user::text login, current_user::text effective, current_database() db,\ncurrent_setting('transaction_read_only')='on' and current_setting('transaction_isolation')='repeatable read'\nand current_setting('role')='none' and current_setting('row_security')='on'\nand current_setting('search_path')='pg_catalog, pg_temp'\nand r.rolcanlogin and not (r.rolsuper or r.rolbypassrls or r.rolcreatedb or r.rolcreaterole or r.rolreplication or r.rolinherit)\nand not exists(select from pg_auth_members m where r.oid in (m.roleid,m.member))\nand not has_database_privilege(r.oid,current_database(),'CREATE')\nand not has_schema_privilege(r.oid,'world_v2','CREATE')\nand has_function_privilege(r.oid,'pg_catalog.pg_control_system()','EXECUTE')\nand not has_function_privilege(r.oid,'pg_catalog.pg_control_system()','EXECUTE WITH GRANT OPTION') as valid\nfrom pg_roles r where r.rolname=session_user",
  "select encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),\n      (select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex')\n    as target from pg_control_system()\n    where not pg_is_in_recovery() and inet_server_addr() is not null",
  "select not (registrar.oid is null\n     or not has_function_privilege(registrar.oid, 'pg_catalog.pg_control_system()', 'EXECUTE')\n     or has_function_privilege(registrar.oid, 'pg_catalog.pg_control_system()', 'EXECUTE WITH GRANT OPTION')\n     or not has_schema_privilege(registrar.oid,'world_v2','CREATE')\n     or not has_schema_privilege(registrar.oid,'world_v2','USAGE WITH GRANT OPTION')\n     or pg_relation_size('world_v2.opening_seed'::regclass) is distinct from 0::bigint\n     or not exists (select from pg_class where oid=to_regclass('world_v2.opening_seed')\n       and relkind='r' and relrowsecurity and relforcerowsecurity and pg_has_role(registrar.oid, relowner, 'USAGE'))\n     or not exists (select from pg_class where oid=to_regclass('world_v2.schema_release')\n       and relkind='r' and not (relrowsecurity or relforcerowsecurity))\n     or not exists (select from pg_class where oid=to_regclass('world_v2.world_head')\n       and relkind='r' and not (relrowsecurity or relforcerowsecurity))\n     or exists (select from pg_roles where rolname in\n       ('world_v2_season1_h0_observer','world_v2_season1_h0_writer','world_v2_season1_h0_reader',\n        'world_v2_h0_observer_owner','world_v2_h0_observer_bootstrap'))\n     or to_regprocedure('world_v2.observe_season1_h0_enrollment()') is not null\n     or to_regprocedure('world_v2.h0_observer_target_and_ticket()') is not null\n     or to_regclass('world_v2.season1_h0_ticket') is not null\n     or to_regrole('world_v2_season1_h0_owner') is not null\n     or to_regclass('world_v2.runtime_opening_admission') is not null\n     or to_regclass('world_v2.opening_seed_simulation_source') is not null\n     or to_regclass('world_v2.world_command_execution_registration') is not null\n     or to_regclass('world_v2.isolated_clock_head') is not null\n     or exists (select from (values\n          ('schema_release','migration_id'),('schema_release','artifact_sha256'),\n          ('schema_release','source_repo_commit'),('schema_release','release_order'),\n          ('world_head','world_id'),('opening_seed','world_id'),('command_submission','world_id'),\n          ('authoritative_event','world_id'),('world_writer_lease','world_id')) as required(relation,column_name)\n        where not has_column_privilege(registrar.oid,\n          'world_v2.'||required.relation, required.column_name, 'SELECT WITH GRANT OPTION'))) valid from pg_roles registrar where rolname='postgres' and rolcanlogin and rolcreaterole and not rolsuper and rolbypassrls",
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
export function createFixedCatalogProvider(options) {
  return buildProvider(options);
}

// Review only. The pin comes from independent enrollment, never from dispatch.
// This result cannot be substituted for a signed legacy witness.
export function createExistingCatalogPreflight(options) {
  const pin = options?.enrollment?.before;
  if (typeof pin !== "string" || !/^[a-f0-9]{64}$/u.test(pin)) throw fail();
  return buildProvider(options, pin);
}

function buildProvider({connection,enrollment,now=Date.now}={}, pin) {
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
        if (pin) {
          if (only(await tx.query(existingPrerequisites)).valid !== true ||
              only(await tx.query(profile)).digest !== pin ||
              only(await tx.query(attachConflicts)).conflicts !== null) throw fail();
        } else if (only(await tx.query(prerequisites)).valid!==true) throw fail();
        const seen=only(await tx.query(baseline));
        if (seen.count!==23 || seen.ledger!==ledger || seen.empty!==true ||
            now()<time || now()-time>=60000) throw fail();
        if (pin) return Object.freeze({state:"EXISTING_CATALOG_PREFLIGHT_ONLY",
          before:pin, ledger, targetSha256, observedAt:new Date(time).toISOString()});
        return Object.freeze({state:"CATALOG_PREREQUISITES_ABSENT",ledger,targetSha256,
          observedAt:new Date(time).toISOString()});
      });
    } catch { throw fail(); }
  };
}

// Only these two absence checks are superseded by the complete six-table profile.
const existingPrerequisites = `select not (registrar.oid is null
     or not has_function_privilege(registrar.oid, 'pg_catalog.pg_control_system()', 'EXECUTE')
     or has_function_privilege(registrar.oid, 'pg_catalog.pg_control_system()', 'EXECUTE WITH GRANT OPTION')
     or not has_schema_privilege(registrar.oid,'world_v2','CREATE')
     or not has_schema_privilege(registrar.oid,'world_v2','USAGE WITH GRANT OPTION')
     or pg_relation_size('world_v2.opening_seed'::regclass) is distinct from 0::bigint
     or not exists (select from pg_class where oid=to_regclass('world_v2.opening_seed')
       and relkind='r' and relrowsecurity and relforcerowsecurity and pg_has_role(registrar.oid, relowner, 'USAGE'))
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
     or to_regclass('world_v2.opening_seed_simulation_source') is not null
     or to_regclass('world_v2.isolated_clock_head') is not null
     or exists (select from (values
          ('schema_release','migration_id'),('schema_release','artifact_sha256'),
          ('schema_release','source_repo_commit'),('schema_release','release_order'),
          ('world_head','world_id'),('opening_seed','world_id'),('command_submission','world_id'),
          ('authoritative_event','world_id'),('world_writer_lease','world_id')) as required(relation,column_name)
        where not has_column_privilege(registrar.oid,
          'world_v2.'||required.relation, required.column_name, 'SELECT WITH GRANT OPTION'))) valid from pg_roles registrar where rolname='postgres' and rolcanlogin and rolcreaterole and not rolsuper and rolbypassrls`;

// World 752f4cf46ed5edcb9cf4ecfb74fdd2a79fd5023b database/proposals/season1-existing-h0/
const profile = "-- Source-only. One catalog observation in a transaction with search_path = pg_catalog, pg_temp.\n-- Fingerprint all six relations and their protected dependency surface.\nwith recursive reachable(id) as (\n select oid from pg_roles where rolname in ('world_v2_admission_owner','world_v2_admission_release',\n 'world_v2_finance_budget_source_reader','world_v2_social_source_reader',\n 'world_v2_finance_budget_source_owner','world_v2_social_source_owner','world_v2_postwar_projection_owner')\n union select m.member from pg_auth_members m join reachable r on r.id=m.roleid\n), guarded as (\n select c.* from pg_class c where c.relnamespace='world_v2'::regnamespace and c.relname in\n ('runtime_opening_admission','runtime_read_seat','runtime_admission_publication_permit',\n  'runtime_admission_publication_revocation','world_command_execution_registration','world_command_execution_revocation')\n), snapshot as (\n select c.relname, jsonb_build_array(\n   c.oid,c.relfilenode,c.relname,pg_get_userbyid(c.relowner),c.relkind,c.relpersistence,c.relispartition,c.relrowsecurity,\n   c.relforcerowsecurity,c.relacl::text,c.reloptions,c.relreplident,c.relhasrules,c.reloftype,\n   (select amname from pg_am where oid=c.relam),\n   (select jsonb_agg(jsonb_build_array(a.attnum,a.attname,format_type(a.atttypid,a.atttypmod),\n      a.attcollation::regcollation::text,a.attnotnull,a.attidentity,a.attgenerated,a.attisdropped,\n      a.attacl::text,pg_get_expr(d.adbin,d.adrelid)) order by a.attnum)\n    from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum\n    where a.attrelid=c.oid and a.attnum>0),\n   (select jsonb_agg(jsonb_build_array(conname,convalidated,pg_get_constraintdef(oid)) order by conname collate \"C\")\n    from pg_constraint where conrelid=c.oid),\n   (select jsonb_agg(jsonb_build_array(pg_get_indexdef(indexrelid),indisvalid,indisready,indislive)\n      order by pg_get_indexdef(indexrelid) collate \"C\") from pg_index where indrelid=c.oid),\n   (select jsonb_agg(jsonb_build_array(tgname,tgenabled,pg_get_triggerdef(oid)) order by tgname collate \"C\")\n    from pg_trigger where tgrelid=c.oid and not tgisinternal),\n   (select jsonb_agg(jsonb_build_array(policyname,permissive,cmd,roles,qual,with_check)\n     order by policyname collate \"C\") from pg_policies where schemaname='world_v2' and tablename=c.relname)\n ) as definition from guarded c\n), evidence as (\n select jsonb_build_array(\n   current_setting('server_version_num'),\n   (select jsonb_agg(jsonb_build_array(m.roleid,m.member,m.grantor,m.admin_option,m.set_option,m.inherit_option,\n       r.rolsuper,r.rolbypassrls,r.rolcreaterole,r.rolcanlogin,r.rolinherit,r.rolcreatedb,r.rolreplication)\n       order by m.roleid,m.member,m.grantor)\n    from pg_auth_members m join pg_roles r on r.oid=m.member where m.roleid in (select id from reachable)),\n   (select jsonb_agg(definition order by relname) from snapshot),\n   (select jsonb_agg(jsonb_build_array(p.proname,pg_get_userbyid(p.proowner),p.proacl::text,\n     pg_get_functiondef(p.oid)) order by p.proname,pg_get_function_identity_arguments(p.oid))\n    from pg_proc p where p.pronamespace='world_v2'::regnamespace\n     and (p.proname ~ '(admission|execution_registration|world_command_execution|runtime_read_seat)'\n          or p.oid in (select tgfoid from pg_trigger where tgrelid in (select oid from guarded) and not tgisinternal))),\n   (select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,\n      rolreplication,rolbypassrls,rolconfig,\n      (select jsonb_agg(jsonb_build_array(pg_get_userbyid(m.roleid),pg_get_userbyid(m.member),\n        pg_get_userbyid(m.grantor),m.admin_option,m.inherit_option,m.set_option) order by m.roleid,m.member,m.grantor)\n       from pg_auth_members m where r.oid in (m.member,m.roleid))) order by rolname)\n    from pg_roles r where rolname in ('world_v2_admission_owner','world_v2_admission_release',\n      'world_v2_finance_budget_source_reader','world_v2_social_source_reader',\n       'world_v2_finance_budget_source_owner','world_v2_social_source_owner','world_v2_postwar_projection_owner'))\n ) as body\n)\nselect case when current_setting('server_version_num')::int between 170000 and 179999\n and (select count(*)=23 and encode(sha256(convert_to(replace(jsonb_agg(jsonb_build_array(\n migration_id,artifact_sha256,source_repo_commit,release_order) order by release_order)::text,' ',''),'UTF8')),'hex')\n ='530cc4522fe42567d2308f7b514c62c40baf2c076b5171b68d0073cc0af9ed43' from world_v2.schema_release)\n and (select count(*) from guarded)=6\n and not exists(select from guarded g where g.relkind<>'r' or g.relpersistence<>'p' or g.relispartition or g.relhassubclass or g.relhasrules or g.relam<>(select oid from pg_am where amname='heap')\n    or pg_relation_size(g.oid) is distinct from 0::bigint)\n and not exists(select from pg_constraint where conrelid in (select oid from guarded) and not convalidated)\n and not exists(select from pg_index where indrelid in (select oid from guarded) and not (indisvalid and indisready and indislive))\n and not exists(select from pg_inherits where inhparent in (select oid from guarded) or inhrelid in (select oid from guarded))\n and not exists(select from pg_trigger where tgrelid in (select oid from guarded) and tgisinternal and tgenabled<>'O')\n and not exists(select from pg_class where relnamespace='world_v2'::regnamespace and\n    (relname ~ '^(runtime_|world_command_execution_)' or relname in ('isolated_clock_input','isolated_clock_head')) and relkind not in ('i','I') and oid not in (select oid from guarded))\n and (select count(*)=4 and bool_and(relkind='r' and relpersistence='p' and not relhassubclass and not relispartition)\n   from pg_class where relnamespace='world_v2'::regnamespace and\n   relname in ('world_writer_lease','command_submission','authoritative_event','current_commit_authorization'))\n and not exists(select from pg_class where relnamespace='world_v2'::regnamespace and\n    relname in ('world_writer_lease','command_submission','authoritative_event','current_commit_authorization')\n    and pg_relation_size(oid) is distinct from 0::bigint)\n then encode(sha256(convert_to(body::text,'UTF8')),'hex') end as digest from evidence\n";
const attachConflicts = "-- Read-only before the first write. Report only names from the pinned forward\n-- program and its OS receipt splice. Children of new tables need no global test.\nselect string_agg(conflict, ', ' order by conflict collate \"C\") as conflicts\nfrom (\n  select 'relation/type ' || n as conflict from (values\n    ('world_v2.season1_simulation_permit'),\n    ('world_v2.opening_seed_simulation_source'),\n    ('world_v2.season1_490_forward_installation')\n  ) as relations(n) where to_regclass(n) is not null or to_regtype(n) is not null\n  union all\n  select 'role ' || n from (values\n    ('world_v2_season1_490_bootstrap'),\n    ('world_v2_season1_490_owner'),\n    ('world_v2_season1_490_release')\n  ) as roles(n) where to_regrole(n) is not null\n  union all\n  select 'routine ' || n from (values\n    ('world_v2.season1_simulation_target_sha256()'),\n    ('world_v2.season1_simulation_caller_allowed(text)'),\n    ('world_v2.season1_simulation_permit_for_caller(text)'),\n    ('world_v2.read_season1_simulation_permit(text)'),\n    ('world_v2.import_season1_simulation_source(text,text,text)'),\n    ('world_v2.read_season1_simulation_source(text)'),\n    ('world_v2.require_season1_simulation_for_admission()'),\n    ('world_v2.read_season1_simulation_receipt(text)'),\n    ('world_v2.read_season1_490_forward_installation()')\n  ) as routines(n) where to_regprocedure(n) is not null\n  union all\n  select 'policy world_v2.opening_seed.season1_490_fixed_seed_read'\n    from pg_policy where polrelid=to_regclass('world_v2.opening_seed')\n    and polname='season1_490_fixed_seed_read'\n  union all\n  select 'trigger world_v2.runtime_opening_admission.runtime_admission_requires_season1_simulation'\n    from pg_trigger where tgrelid=to_regclass('world_v2.runtime_opening_admission')\n    and tgname='runtime_admission_requires_season1_simulation'\n) as occupied\n";
