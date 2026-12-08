/** Fixed migration program for the existing trusted database registrar. */
import { createHash } from "node:crypto";
import {
  loadSeason1SimulationExecutionSource,
  season1ReceiptProposal,
  selectSeason1InstallProgram,
} from "./world-v2-season1-490-install-review.mjs";

const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const sha = /^[a-f0-9]{64}$/u;
const role = /^[a-z][a-z0-9_]{0,62}$/u;
const sql = (value) => `'${value.replaceAll("'", "''")}'`;
const receiptRoutine = "world_v2.read_season1_simulation_receipt(text)";

// This is metadata only. It exposes neither the seed nor any simulation rows.
const season1SourceCatalogSql = `select encode(sha256(convert_to(jsonb_build_array(
  (select coalesce(jsonb_agg(jsonb_build_array(c.relname,pg_get_userbyid(c.relowner),c.relacl,c.relrowsecurity,c.relforcerowsecurity) order by c.relname),'[]')
    from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='world_v2' and c.relname in
    ('runtime_read_seat','runtime_opening_admission','runtime_admission_publication_permit','runtime_admission_publication_revocation',
     'season1_simulation_permit','opening_seed_simulation_source')),
  (select coalesce(jsonb_agg(jsonb_build_array(p.proname,pg_get_userbyid(p.proowner),case when p.proname in
      ('import_season1_simulation_source','read_season1_simulation_source','read_season1_simulation_permit')
      then null else p.proacl end,pg_get_functiondef(p.oid)) order by p.proname,pg_get_function_identity_arguments(p.oid)),'[]')
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='world_v2' and
    (p.proname in ('import_season1_simulation_source','read_season1_simulation_source','read_season1_simulation_permit',
     'guard_runtime_opening_admission_publication','require_season1_simulation_for_admission','season1_simulation_permit_for_caller',
     'season1_simulation_target_sha256','season1_simulation_caller_allowed') or p.proname like '%runtime_admission%')),
  (select coalesce(jsonb_agg(jsonb_build_array(c.relname,p.polname,p.polcmd,(select jsonb_agg(
      case when member=0 then 'PUBLIC' else pg_get_userbyid(member) end order by
      case when member=0 then 'PUBLIC' else pg_get_userbyid(member) end)
      from unnest(p.polroles) as roles(member)),pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid)) order by c.relname,p.polname),'[]')
    from pg_policy p join pg_class c on c.oid=p.polrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='world_v2' and
    c.relname in ('opening_seed','runtime_read_seat','runtime_opening_admission','season1_simulation_permit','opening_seed_simulation_source')),
  (select coalesce(jsonb_agg(jsonb_build_array(c.relname,t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by c.relname,t.tgname),'[]')
    from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where not t.tgisinternal and n.nspname='world_v2'
    and c.relname in ('runtime_read_seat','runtime_opening_admission','runtime_admission_publication_permit','runtime_admission_publication_revocation','opening_seed_simulation_source')),
  (select coalesce(jsonb_agg(jsonb_build_array(r.rolname,r.rolcanlogin,r.rolsuper,r.rolbypassrls,r.rolcreaterole,r.rolcreatedb,r.rolreplication,
     (select count(*) from pg_auth_members m where m.roleid=r.oid or m.member=r.oid)) order by r.rolname),'[]')
    from pg_roles r where r.rolname in ('world_v2_admission_owner','world_v2_admission_release'))
)::text,'UTF8')),'hex')`;

// Keep the signed legacy catalog hash when the overlay is absent. Once any
// part is present, the timestamp definition and routine are attested together.
export const season1CatalogSql = `select case when receipt_column is null and receipt_reader is null
  then (${season1SourceCatalogSql})
  else encode(sha256(convert_to(jsonb_build_array(
    (${season1SourceCatalogSql}), receipt_column, receipt_reader
  )::text,'UTF8')),'hex') end from (
  select
    (select jsonb_build_array(a.atttypid::regtype::text,a.attnotnull,pg_get_expr(d.adbin,d.adrelid))
      from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
      where a.attrelid=to_regclass('world_v2.opening_seed_simulation_source')
        and a.attname='written_at' and not a.attisdropped) as receipt_column,
    (select jsonb_build_array(pg_get_userbyid(p.proowner),pg_get_functiondef(p.oid),exists(
       select from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
       where a.grantee=0 and a.privilege_type='EXECUTE'))
     from pg_proc p where p.oid=to_regprocedure('world_v2.read_season1_simulation_receipt(text)')) as receipt_reader
) inspected`;

export const season1BrokerIdentitySql = `select case when count(*)=2 and bool_and(p.prosecdef)
  then encode(sha256(convert_to(string_agg(
    pg_get_userbyid(p.proowner)||chr(10)||pg_get_functiondef(p.oid),chr(10) order by p.proname
  ),'UTF8')),'hex') end as digest
  from pg_proc p where p.oid in (
    to_regprocedure('world_v2.install_season1_simulation_schema(text,text)'),
    to_regprocedure('world_v2.audit_season1_simulation_schema()'))`;

const targetSql = `select encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),
    (select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex')
  from pg_control_system() where not pg_is_in_recovery() and inet_server_addr() is not null`;
const ledger = `select coalesce(jsonb_agg(jsonb_build_array(migration_id,artifact_sha256,source_repo_commit,release_order) order by release_order),'[]') from world_v2.schema_release`;

/** Returns the fixed migration program and its single registered reader grant.
 * The registrar provisions it after the target-specific ticket is approved. */
export async function renderSeason1InstallBroker({
  sourceRoot,
  revision,
  binding,
}) {
  const source = await loadSeason1SimulationExecutionSource(
    sourceRoot,
    revision,
  );
  const { candidate, baseline, candidateSha256 } = source;
  const bodies = selectSeason1InstallProgram(
    source,
    binding.receiptUpgradeFrom,
  );
  if (
    binding.candidateSha256 !== candidateSha256 ||
    ![
      binding.targetSha256,
      binding.manifestSha256,
      binding.catalogSha256,
      binding.postInstallCatalogSha256,
    ].every((v) => sha.test(v ?? "")) ||
    ![binding.installer, binding.reader].every(
      (v) =>
        role.test(v ?? "") &&
        ![
          "postgres",
          "supabase_admin",
          "supabase_auth_admin",
          "service_role",
          "anon",
          "authenticated",
          "public",
          "world_v2_admission_owner",
          "world_v2_admission_release",
        ].includes(v),
    ) ||
    binding.installer === binding.reader ||
    !Number.isFinite(Date.parse(binding.expiresAt)) ||
    new Date(binding.expiresAt).toISOString() !== binding.expiresAt
  )
    throw Error("SEASON1_BROKER_BINDING_INVALID");
  const before = baseline.migrations.map((m) => [
    m.migration_id,
    m.sha256,
    m.artifact_source_commit,
    m.release_order,
  ]);
  const alreadyInstalled = candidate.steps.length - bodies.length;
  before.push(
    ...candidate.steps
      .slice(0, alreadyInstalled)
      .map((m, i) => [
        m.id,
        m.sourceSha256,
        binding.receiptUpgradeFrom,
        baseline.migrations.length + i + 1,
      ]),
  );
  const appended = candidate.steps
    .slice(alreadyInstalled)
    .map((m, i) => [m.id, m.sourceSha256, revision, before.length + i + 1]);
  const sourceSql = bodies.map((body) => `  execute ${sql(body)};`).join("\n");
  const receiptIncluded = candidate.steps.some(
    ({ id }) => id === season1ReceiptProposal,
  );
  const receiptGrant = receiptIncluded
    ? `  grant execute on function ${receiptRoutine} to "${binding.reader}";`
    : "";
  const reader = sql(binding.reader);
  const registeredReader = `exists(select from pg_roles r where r.rolname=${reader} and r.rolcanlogin
    and not (r.rolsuper or r.rolbypassrls or r.rolcreaterole or r.rolcreatedb or r.rolreplication)
    and has_schema_privilege(r.oid,'world_v2','USAGE') and not has_schema_privilege(r.oid,'world_v2','CREATE')
    and not has_function_privilege(r.oid,'world_v2.install_season1_simulation_schema(text,text)','EXECUTE')
    and not exists(select from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='world_v2' and p.proname='import_season1_simulation_source'
      and has_function_privilege(r.oid,p.oid,'EXECUTE'))
    and not exists(select from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='world_v2' and c.relkind in ('r','p','v','m','f')
      and (has_table_privilege(r.oid,c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER')
        or has_any_column_privilege(r.oid,c.oid,'INSERT,UPDATE')))
    and not exists(select from pg_auth_members m where m.member=r.oid))`;
  const receiptAcl = receiptIncluded
    ? `exists(select from pg_proc p cross join pg_roles r
      where p.oid=to_regprocedure('${receiptRoutine}') and r.rolname=${reader}
      and p.prosecdef and pg_get_userbyid(p.proowner)='world_v2_admission_owner'
      and (select count(*) filter(where a.grantee=r.oid)=1
        and bool_and(a.privilege_type='EXECUTE' and a.grantor=p.proowner
          and (a.grantee=p.proowner or (a.grantee=r.oid and not a.is_grantable)))
        from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a))`
    : "true";
  const world = sql(candidate.worldId);
  const identity = (
    name,
  ) => `session_user = ${sql(name)} and current_setting('role') = 'none' and exists(
    select from pg_roles r where r.rolname=session_user and r.rolcanlogin
    and not (r.rolsuper or r.rolbypassrls or r.rolcreaterole or r.rolcreatedb or r.rolreplication))`;
  const h0 = `exists(select from world_v2.world_head where world_id=${world} and world_version=0 and event_sequence=0)
    and exists(select from world_v2.opening_seed where world_id=${world} and seed_id=${sql(candidate.seedId)}
      and seed_fingerprint=${sql(candidate.seedFingerprint)}
      and 'sha256:'||encode(sha256(convert_to(E'SHA-256\\n'||canonical_payload,'UTF8')),'hex')=seed_fingerprint)
    and not exists(select from world_v2.authoritative_event where world_id=${world})
    and not exists(select from world_v2.command_submission where world_id=${world})`;
  const verifyClosed = `not exists(select from world_v2.runtime_opening_admission where world_id=${world})
    and not exists(select from world_v2.runtime_read_seat where world_id=${world})`;
  const done = sql(JSON.stringify([...before, ...appended]));
  const initial = sql(JSON.stringify(before));
  const afterHash = sql(binding.postInstallCatalogSha256);
  const expiry = sql(binding.expiresAt);
  const target = sql(binding.targetSha256);
  const deadline = `clock_timestamp() >= ${expiry}::timestamptz`;
  const program = `create function world_v2.install_season1_simulation_schema(p_manifest text,p_target text) returns text
language plpgsql security definer set search_path=pg_catalog as $season1_install$
declare prior jsonb;
begin
  if not (${identity(binding.installer)}) or ${deadline}
    or has_schema_privilege(session_user,'world_v2','CREATE')
    or exists(select from pg_auth_members m join pg_roles r on r.oid=m.member where r.rolname=session_user)
    or p_manifest is distinct from ${sql(binding.manifestSha256)} or p_target is distinct from ${target}
    or (${targetSql}) is distinct from ${target} then raise exception 'SEASON1_INSTALL_BINDING_DENIED'; end if;
  perform pg_advisory_xact_lock(629011,490);
  lock table world_v2.schema_release in share row exclusive mode;
  perform 1 from world_v2.world_head where world_id=${world} for update;
  if not (${h0}) or ${deadline} then raise exception 'SEASON1_INSTALL_H0_REQUIRED'; end if;
  if not (${registeredReader}) then raise exception 'SEASON1_RECEIPT_READER_BINDING_DENIED'; end if;
  prior := (${ledger});
  if prior = ${done}::jsonb then
    if (${season1CatalogSql}) is distinct from ${afterHash} or not (${verifyClosed}) or not (${receiptAcl})
      then raise exception 'SEASON1_INSTALLED_CATALOG_CONFLICT'; end if;
    return 'ALREADY_INSTALLED';
  end if;
  if prior is distinct from ${initial}::jsonb or (${season1CatalogSql}) is distinct from ${sql(binding.catalogSha256)}
    then raise exception 'SEASON1_INSTALL_CATALOG_CONFLICT'; end if;
${sourceSql}
${receiptGrant}
  if (${season1CatalogSql}) is distinct from ${afterHash} or not (${verifyClosed}) or not (${receiptAcl}) or ${deadline}
    then raise exception 'SEASON1_POST_INSTALL_CATALOG_CONFLICT'; end if;
  insert into world_v2.schema_release(migration_id,artifact_sha256,source_repo_commit,release_order) values
    ${appended.map(([id, sha, commit, order]) => `(${sql(id)},${sql(sha)},${sql(commit)},${order})`).join(",\n    ")};
  return 'INSTALLED';
end $season1_install$;

create function world_v2.audit_season1_simulation_schema() returns text
language plpgsql security definer set search_path=pg_catalog as $season1_audit$
declare prior jsonb; observed text;
begin
  if not (${identity(binding.reader)}) or current_setting('transaction_read_only') <> 'on'
    or not (${registeredReader})
    or (${targetSql}) is distinct from ${target} or not (${h0})
    then raise exception 'SEASON1_INSTALL_INDEPENDENT_READBACK_DENIED'; end if;
  prior := (${ledger});
  observed := (${season1CatalogSql});
  if prior = ${initial}::jsonb and observed = ${sql(binding.catalogSha256)} then return observed; end if;
  if prior = ${done}::jsonb and observed = ${afterHash} and (${verifyClosed}) and (${receiptAcl}) then return observed; end if;
  raise exception 'SEASON1_INSTALL_INDEPENDENT_READBACK_DENIED';
end $season1_audit$;
revoke all on function world_v2.install_season1_simulation_schema(text,text),world_v2.audit_season1_simulation_schema() from public;
`;
  return {
    program,
    candidateSha256,
    transactionSha256: hash(bodies.join("\n")),
  };
}
