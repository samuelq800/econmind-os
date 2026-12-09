/** Fresh installer candidate. Review CLI only. This module opens no connections. */
import { createHash, createPublicKey, verify } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { h0BrokerIdentitySql } from "./world-v2-season1-fixed-h0.mjs";
import { season1SimulationSource as frozen } from "./world-v2-season1-490-install-review.mjs";
import {
  publisherRoutines,
  readerRoutines,
  validForward490Login,
} from "./season1-490-forward-enrollment-review.mjs";

import {
  checkInitialPermitBinding,
  initialPermitProgram,
  verifyInitialPermit,
} from "./season1-490-forward-permit.mjs";

export const forward490Registration = null;
export const forward490Domain = "EconMindOS/season1-490-forward-install/v3\n";
const manifestPath = "database/proposals/season1-490-forward/manifest.json";
const programPath = "database/proposals/season1-490-forward/install.sql";
const programPin =
  "62cae5ba9c5506934737630755c9dc6bf5e378deb8f7d43a039c5f0a4a1521ff";
const manifestPin =
  "62b00f240eeff65d0be793f6a6e23d241eb22345fb90b6b9b7408861c328c36e";
const baselinePin =
  "530cc4522fe42567d2308f7b514c62c40baf2c076b5171b68d0073cc0af9ed43";
const packageRoot =
  "docs/reports/world-connection/season1-adr21-conversion/review-package";
const world = frozen.worldId;
const oldRoles = "'world_v2_admission_owner','world_v2_admission_release'";
const newRoles = "'world_v2_season1_490_owner','world_v2_season1_490_release'";
const sha = /^[a-f0-9]{64}$/u;
const commit = /^[a-f0-9]{40}$/u;
const hash = (value) => createHash("sha256").update(value).digest("hex");
const sql = (value) => "'" + value.replaceAll("'", "''") + "'";
const requireProof = (allowed, code) => {
  if (!allowed) throw new Error("SEASON1_490_FORWARD_" + code);
};

export function forward490Canonical(value) {
  if (Array.isArray(value))
    return "[" + value.map(forward490Canonical).join(",") + "]";
  if (value && typeof value === "object")
    return (
      "{" +
      Object.keys(value)
        .sort()
        .map(
          (key) => JSON.stringify(key) + ":" + forward490Canonical(value[key]),
        )
        .join(",") +
      "}"
    );
  requireProof(value !== undefined, "MANIFEST_VALUE_REQUIRED");
  return JSON.stringify(value);
}

const digestSql = (expr) =>
  `encode(sha256(convert_to((${expr})::text,'UTF8')),'hex')`;
const legacyRoles = `select ${digestSql(`coalesce(jsonb_agg(jsonb_build_array(
  r.oid::text,r.rolname,r.rolcanlogin,r.rolsuper,r.rolcreaterole,r.rolcreatedb,r.rolbypassrls,r.rolreplication,r.rolinherit,r.rolconnlimit,r.rolvaliduntil,
  (select coalesce(jsonb_agg(to_jsonb(m) - 'oid' order by m.roleid,m.member,m.grantor),'[]')
   from pg_auth_members m where m.roleid=r.oid or m.member=r.oid),
  (select coalesce(jsonb_agg(jsonb_build_array(d.dbid,d.classid,d.objid,d.objsubid,d.deptype)
    order by d.dbid,d.classid,d.objid,d.objsubid,d.deptype),'[]') from pg_shdepend d
    where d.refclassid='pg_authid'::regclass and d.refobjid=r.oid)
) order by r.rolname),'[]')`)} as digest from pg_roles r where r.rolname in (${oldRoles})`;

// Canonical name ordering and PostgreSQL deparsing are shared by preflight and
// the independent read-only client. Catalog drift cannot be masked by a receipt.
export const forward490CatalogSql = `with relations as (
  select c.* from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='world_v2'
)
select ${digestSql(`jsonb_build_array(
  (select jsonb_build_array(pg_get_userbyid(nspowner),nspacl) from pg_namespace where nspname='world_v2'),
  (select coalesce(jsonb_agg(jsonb_build_array(c.relname,c.relkind,pg_get_userbyid(c.relowner),c.relacl,c.relrowsecurity,c.relforcerowsecurity,
    (select coalesce(jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),
      a.attnotnull,a.attacl,pg_get_expr(d.adbin,d.adrelid)) order by a.attnum),'[]')
      from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
      where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
    (select coalesce(jsonb_agg(jsonb_build_array(x.conname,pg_get_constraintdef(x.oid)) order by x.conname),'[]')
      from pg_constraint x where x.conrelid=c.oid),
    (select coalesce(jsonb_agg(pg_get_indexdef(i.indexrelid) order by pg_get_indexdef(i.indexrelid)),'[]')
      from pg_index i where i.indrelid=c.oid),
    (select coalesce(jsonb_agg(jsonb_build_array(p.polname,p.polcmd,p.polpermissive,
      (select jsonb_agg(case when member=0 then 'PUBLIC' else pg_get_userbyid(member) end
        order by case when member=0 then 'PUBLIC' else pg_get_userbyid(member) end)
        from unnest(p.polroles) as roles(member)),
      pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid)) order by p.polname),'[]')
      from pg_policy p where p.polrelid=c.oid),
    (select coalesce(jsonb_agg(jsonb_build_array(t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname),'[]')
      from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal)
  ) order by c.relname),'[]') from relations c where c.relkind in ('r','p','v','m','f')),
  (select coalesce(jsonb_agg(jsonb_build_array(pg_get_userbyid(p.proowner),p.proacl,pg_get_functiondef(p.oid))
    order by p.proname,pg_get_function_identity_arguments(p.oid)),'[]')
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='world_v2' and p.prokind in ('f','p')),
  (select coalesce(jsonb_agg(jsonb_build_array(r.rolname,r.rolcanlogin,r.rolsuper,r.rolcreaterole,r.rolcreatedb,
    r.rolbypassrls,r.rolreplication,r.rolinherit,
    (select count(*) from pg_auth_members m where m.roleid=r.oid or m.member=r.oid)) order by r.rolname),'[]')
    from pg_roles r where r.rolname in (${newRoles})),
  (${legacyRoles})
)`)} as digest`;
const catalogExpression = `(select digest from (${forward490CatalogSql}) catalog)`;
const ledgerSql =
  "select coalesce(jsonb_agg(jsonb_build_array(migration_id,artifact_sha256,source_repo_commit,release_order) order by release_order),'[]') from world_v2.schema_release";
const targetSql = "world_v2.season1_h0_target_sha256()";
const idleSql = `exists(select from world_v2.world_head where world_id=${sql(world)} and world_version=0 and event_sequence=0)
  and not exists(select from world_v2.command_submission where world_id=${sql(world)})
  and not exists(select from world_v2.authoritative_event where world_id=${sql(world)})
  and not exists(select from world_v2.world_writer_lease where world_id=${sql(world)})`;

export async function loadForward490Source(root) {
  const read = async (relative, pin) => {
    const bytes = await readFile(path.join(root, relative));
    requireProof(hash(bytes) === pin, "SOURCE_BYTES_UNVERIFIED");
    return bytes.toString("utf8");
  };
  const manifest = JSON.parse(await read(manifestPath, manifestPin));
  requireProof(
    manifest.program === programPath &&
      manifest.programSha256 === programPin &&
      manifest.originalProposals.length === 4,
    "SOURCE_MANIFEST_UNVERIFIED",
  );
  const artifacts = JSON.parse(
    await read(frozen.baselinePath, frozen.baselineSha256),
  ).migrations;
  requireProof(artifacts.length === 23, "BASELINE_UNVERIFIED");
  for (const entry of [...artifacts, ...manifest.originalProposals])
    await read(entry.path, entry.sha256);
  const conversionManifest = await read(
    packageRoot + "/conversion-manifest.json",
    frozen.conversionManifestSha256,
  );
  const simulationJsonl = await read(
    packageRoot + "/season1-production-simulation.jsonl",
    frozen.dataSha256,
  );
  const body = await read(programPath, manifest.programSha256);
  return {
    body,
    manifest,
    conversionManifest,
    simulationJsonl,
    baseline: artifacts.map((entry) => [
      entry.migration_id,
      entry.sha256,
      entry.artifact_source_commit,
      entry.release_order,
    ]),
  };
}

const attestedFields = [
  "targetSha256",
  "h0ManifestSha256",
  "h0BrokerSha256",
  "catalogBeforeSha256",
  "catalogAfterSha256",
];
const utc = (value) =>
  typeof value === "string" &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString() === value;

function checkRelease({ manifest, signature, enrollment, now, historic }) {
  requireProof(
    enrollment &&
      commit.test(enrollment.worldCommit) &&
      commit.test(enrollment.osCommit) &&
      sha.test(enrollment.protectedApprovalSha256) &&
      typeof enrollment.publicKeyPem === "string",
    "NOT_REGISTERED",
  );
  requireProof(
    enrollment.publisher !== enrollment.reader &&
      [enrollment.publisher, enrollment.reader].every(validForward490Login),
    "RUNTIME_IDENTITIES_UNVERIFIED",
  );
  const expected = {
    version: "season1-490-forward-release-v3",
    purpose: "INSTALL_SEASON1_490_SCHEMA_AND_REGISTER_ONE_PERMIT",
    worldCommit: enrollment.worldCommit,
    osCommit: enrollment.osCommit,
    protectedApprovalSha256: enrollment.protectedApprovalSha256,
    worldId: world,
    seedFingerprint: frozen.seedFingerprint,
    baselineSha256: frozen.baselineSha256,
    dataSha256: frozen.dataSha256,
    conversionManifestSha256: frozen.conversionManifestSha256,
    worldManifestSha256: manifestPin,
    worldProgramSha256: programPin,
    catalogQuerySha256: hash(forward490CatalogSql),
    registrar: "postgres",
    reader: enrollment.reader,
    publisher: enrollment.publisher,
    runtimeEnrollmentSha256: runtimeAclDigest(enrollment),
    initialPermit: manifest?.initialPermit,
    issuedAt: manifest?.issuedAt,
    expiresAt: manifest?.expiresAt,
    ...Object.fromEntries(
      attestedFields.map((field) => [field, manifest?.[field]]),
    ),
  };
  requireProof(
    checkInitialPermitBinding(expected.initialPermit) &&
      attestedFields.every((field) => sha.test(expected[field] ?? "")) &&
      utc(expected.issuedAt) &&
      utc(expected.expiresAt) &&
      Date.parse(expected.issuedAt) <= now &&
      Date.parse(expected.issuedAt) < Date.parse(expected.expiresAt) &&
      (historic || now < Date.parse(expected.expiresAt)) &&
      expected.catalogBeforeSha256 !== expected.catalogAfterSha256 &&
      forward490Canonical(manifest) === forward490Canonical(expected),
    "SIGNED_BINDING_MISMATCH",
  );
  const bytes = forward490Canonical(expected);
  const sig = Buffer.from(
    typeof signature === "string" ? signature : "",
    "base64url",
  );
  const key = createPublicKey(enrollment.publicKeyPem);
  requireProof(
    key.asymmetricKeyType === "ed25519" &&
      sig.length === 64 &&
      sig.toString("base64url") === signature &&
      verify(null, Buffer.from(forward490Domain + bytes), key, sig),
    "ISSUER_UNVERIFIED",
  );
  return hash(bytes);
}

const [auditRoutine, batchReadRoutine] = readerRoutines;
const existingH0Read = "world_v2.audit_season1_h0(text,text)";
const transferBoundary =
  "-- Complete ownership transfers after ACL and RLS DDL.";
const outerReceipt = "world_v2.season1_490_forward_installation";
const exactExecute = (routine, grantee, owner = "postgres") => `exists(
    select from pg_proc p join pg_roles r on r.rolname=${sql(grantee)}
    where p.oid=to_regprocedure(${sql(routine)}) and p.prosecdef and pg_get_userbyid(p.proowner)=${sql(owner)}
      and (select count(*)=2 and count(*) filter (where a.grantee=r.oid)=1
        and bool_and(a.grantor=p.proowner and a.privilege_type='EXECUTE'
          and (a.grantee=p.proowner or (a.grantee=r.oid and not a.is_grantable)))
        from aclexplode(p.proacl) a))`;

function scopedRuntimeLogin(role, permittedDefiners) {
  const allowed = permittedDefiners.length
    ? `and p.oid not in (${permittedDefiners.map((routine) => `coalesce(to_regprocedure(${sql(routine)})::oid,0)`).join(",")})`
    : "";
  return `exists(select from pg_roles r where r.rolname=${sql(role)} and r.rolcanlogin
    and not (r.rolsuper or r.rolcreaterole or r.rolcreatedb or r.rolreplication or r.rolbypassrls)
    and not exists(select from pg_auth_members m where m.member=r.oid or m.roleid=r.oid)
    and has_schema_privilege(r.oid,'world_v2','USAGE') and not has_schema_privilege(r.oid,'world_v2','CREATE')
    and not exists(select from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='world_v2' and c.relkind in ('r','p','v','m','f')
        and (has_table_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES,MAINTAIN')
          or has_any_column_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
    and not exists(select from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='world_v2' and p.prosecdef ${allowed}
        and has_function_privilege(r.oid,p.oid,'EXECUTE')))`;
}

function runtimeGrantSql({ publisher, reader }) {
  return `grant execute on function ${publisherRoutines.join(", ")} to "${publisher}";
grant execute on function ${batchReadRoutine} to "${reader}";`;
}

const auditGrantSql = (reader) =>
  `grant execute on function ${auditRoutine} to "${reader}";`;
const runtimeAclDigest = (bindings) =>
  hash(runtimeGrantSql(bindings) + "\n" + auditGrantSql(bindings.reader));

function runtimeEnrollmentProgram(source, bindings, permitProgram = "") {
  // The v3 signature binds these exact grants and the byte-pinned World body.
  // Insert them while the managed registrar still owns the new routines.
  const parts = source.body.split(transferBoundary);
  requireProof(parts.length === 2, "OWNERSHIP_BOUNDARY_UNVERIFIED");
  return parts.join(
    runtimeGrantSql(bindings) +
      "\n" +
      permitProgram +
      "\n\n" +
      transferBoundary,
  );
}

function expectedRuntimeAcls({ publisher, reader }) {
  return [
    scopedRuntimeLogin(publisher, publisherRoutines),
    scopedRuntimeLogin(reader, [...readerRoutines, existingH0Read]),
    ...publisherRoutines.map((routine) =>
      exactExecute(routine, publisher, "world_v2_season1_490_owner"),
    ),
    exactExecute(batchReadRoutine, reader, "world_v2_season1_490_owner"),
    exactExecute(auditRoutine, reader),
  ].join(" and ");
}

function receiptProgram(bindings) {
  const { reader } = bindings;
  const allowed = expectedRuntimeAcls(bindings);
  return {
    setup: `create table ${outerReceipt} (
  singleton boolean primary key default true check (singleton),
  receipt jsonb not null
);
revoke all on ${outerReceipt} from public;
create trigger season1_490_forward_receipt_immutable before update or delete or truncate on ${outerReceipt}
  for each statement execute function world_v2.reject_authoritative_history_mutation();
create function ${auditRoutine} returns jsonb language plpgsql security definer set search_path=pg_catalog as $audit$
declare observed jsonb;
begin
  if session_user <> ${sql(reader)} or current_setting('role') <> 'none'
    or current_setting('transaction_read_only') <> 'on' or not (${allowed}) or not (${idleSql})
    then raise exception 'SEASON1_490_FORWARD_READBACK_DENIED'; end if;
  select receipt into observed from ${outerReceipt} where singleton;
  if not found or (${targetSql}) is distinct from observed->>'targetSha256'
     or ${catalogExpression} is distinct from observed->>'catalogAfterSha256'
     or ${digestSql(`(${ledgerSql})`)} is distinct from observed->>'ledgerSha256'
    then raise exception 'SEASON1_490_FORWARD_READBACK_DRIFT'; end if;
  return observed;
end $audit$;
revoke all on function ${auditRoutine} from public;
${auditGrantSql(reader)}
`,
  };
}

export function renderForward490Installation({
  manifest,
  signature,
  permit,
  enrollment = forward490Registration,
  source,
  now = Date.now(),
}) {
  const manifestSha256 = checkRelease({
    manifest,
    signature,
    enrollment,
    now,
  });
  // The loader verifies the published bytes. Re-check the caller cannot replace
  // the body or baseline between loading, signing and constructing the transaction.
  requireProof(
    hash(source.body) === manifest.worldProgramSha256 &&
      hash(forward490Canonical(source.baseline)) === baselinePin,
    "SOURCE_BYTES_UNVERIFIED",
  );
  const verifiedPermit = verifyInitialPermit({
    manifest,
    permit,
    enrollment,
    canonicalSerialize: forward490Canonical,
    now,
  });
  const { setup } = receiptProgram(manifest);
  const allowedBefore = [
    scopedRuntimeLogin(manifest.publisher, []),
    scopedRuntimeLogin(manifest.reader, [existingH0Read]),
  ].join(" and ");
  const allowedAfter = expectedRuntimeAcls(manifest);
  const entry = [
    "season1-490-forward-install",
    manifest.worldProgramSha256,
    manifest.worldCommit,
    24,
  ];
  const receipt = {
    manifestSha256,
    programSha256: manifest.worldProgramSha256,
    runtimeEnrollmentSha256: manifest.runtimeEnrollmentSha256,
    initialPermit: manifest.initialPermit,
    targetSha256: manifest.targetSha256,
    h0ManifestSha256: manifest.h0ManifestSha256,
    catalogAfterSha256: manifest.catalogAfterSha256,
    legacyRolesSha256: null,
    ledgerSha256: null,
  };
  const expiry = sql(manifest.expiresAt);
  const target = sql(manifest.targetSha256);
  const program = `begin;
set local search_path = pg_catalog, pg_temp;
select pg_advisory_xact_lock(629011,490);
lock table world_v2.schema_release in share row exclusive mode;
select 1 from world_v2.world_head where world_id=${sql(world)} for update;
do $pre$
begin
  if session_user <> 'postgres' or current_user <> session_user or current_setting('role') <> 'none'
     or not exists(select from pg_roles where rolname=session_user and rolcreaterole and not rolsuper)
     or clock_timestamp() < ${sql(manifest.issuedAt)}::timestamptz or clock_timestamp() >= ${expiry}::timestamptz
     or (${targetSql}) is distinct from ${target}
     or (${ledgerSql}) is distinct from ${sql(JSON.stringify(source.baseline))}::jsonb
     or ${catalogExpression} is distinct from ${sql(manifest.catalogBeforeSha256)}
     or (select digest from (${h0BrokerIdentitySql}) h0_binding) is distinct from ${sql(manifest.h0BrokerSha256)}
     or not (${idleSql}) or not (${allowedBefore})
  then raise exception 'SEASON1_490_FORWARD_PRECONDITION_DENIED'; end if;
end $pre$;
select set_config('econmind.season1_forward_h0_receipt', ${sql(manifest.h0ManifestSha256)}, true);
select set_config('econmind.season1_forward_legacy_roles', (${legacyRoles}), true);
${runtimeEnrollmentProgram(source, manifest, initialPermitProgram(verifiedPermit))}
${setup}
do $post$
begin
  if clock_timestamp() >= ${expiry}::timestamptz or (${targetSql}) is distinct from ${target}
    or (${legacyRoles}) is distinct from current_setting('econmind.season1_forward_legacy_roles')
    or ${catalogExpression} is distinct from ${sql(manifest.catalogAfterSha256)}
    or not (${exactExecute("world_v2.season1_simulation_target_sha256()", "world_v2_season1_490_owner")})
    or not (${idleSql}) or not (${allowedAfter})
  then raise exception 'SEASON1_490_FORWARD_POSTCONDITION_DENIED'; end if;
end $post$;
insert into world_v2.schema_release(migration_id,artifact_sha256,source_repo_commit,release_order)
  values (${entry.slice(0, 3).map(sql).join(",")},24);
do $record$
declare recorded_at timestamptz := clock_timestamp();
begin
  if recorded_at < ${sql(manifest.issuedAt)}::timestamptz or recorded_at >= ${expiry}::timestamptz
  then raise exception 'SEASON1_490_FORWARD_INSTALL_RECEIPT_OUTSIDE_WINDOW'; end if;
  insert into ${outerReceipt}(receipt)
  select ${sql(JSON.stringify(receipt))}::jsonb || jsonb_build_object(
    'installedAt',to_char(recorded_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'ledgerSha256',${digestSql(`(${ledgerSql})`)},
    'legacyRolesSha256',current_setting('econmind.season1_forward_legacy_roles'));
end $record$;
commit;`;
  return { program, programSha256: hash(program), manifestSha256 };
}

export function verifyForward490InstallationSignature({
  manifest,
  signature,
  enrollment,
  now = Date.now(),
}) {
  return checkRelease({ manifest, signature, enrollment, now, historic: true });
}

export async function verifyForward490Readback({
  tx,
  manifest,
  signature,
  enrollment = forward490Registration,
  now = Date.now(),
}) {
  const manifestSha256 = verifyForward490InstallationSignature({
    manifest,
    signature,
    enrollment,
    now,
  });
  await tx.query("set local search_path = pg_catalog, pg_temp");
  const {
    rows: [independent],
  } = await tx.query(`select session_user as login,
    current_user=session_user and current_setting('role')='none'
      and current_setting('transaction_read_only')='on' as scoped,
    ${catalogExpression} as digest`);
  requireProof(
    independent?.login === manifest.reader &&
      independent.scoped === true &&
      independent.digest === manifest.catalogAfterSha256,
    "INDEPENDENT_CATALOG_UNVERIFIED",
  );
  const result = await tx.query(`select ${auditRoutine} as receipt`);
  const receipt = result.rows[0]?.receipt;
  const installed = Date.parse(receipt?.installedAt);
  requireProof(
    result.rows.length === 1 &&
      receipt?.manifestSha256 === manifestSha256 &&
      receipt.programSha256 === manifest.worldProgramSha256 &&
      receipt.runtimeEnrollmentSha256 === manifest.runtimeEnrollmentSha256 &&
      forward490Canonical(receipt.initialPermit) ===
        forward490Canonical(manifest.initialPermit) &&
      typeof receipt.installedAt === "string" &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/u.test(
        receipt.installedAt,
      ) &&
      installed >= Date.parse(manifest.issuedAt) &&
      installed < Date.parse(manifest.expiresAt) &&
      installed <= now &&
      receipt.targetSha256 === manifest.targetSha256 &&
      receipt.h0ManifestSha256 === manifest.h0ManifestSha256 &&
      receipt.catalogAfterSha256 === manifest.catalogAfterSha256 &&
      sha.test(receipt.legacyRolesSha256 ?? "") &&
      sha.test(receipt.ledgerSha256 ?? ""),
    "READBACK_UNVERIFIED",
  );
  return receipt;
}

export function describeForward490(source, bindings = null) {
  requireProof(
    bindings === null ||
      (bindings.publisher !== bindings.reader &&
        [bindings.publisher, bindings.reader].every(validForward490Login)),
    "RUNTIME_IDENTITIES_UNVERIFIED",
  );
  return {
    state: "REVIEW_ONLY",
    registered: forward490Registration !== null,
    worldManifestSha256: manifestPin,
    worldProgramSha256: programPin,
    catalogQuerySha256: hash(forward490CatalogSql),
    baselineInventorySha256: hash(forward490Canonical(source.baseline)),
    catalogQuery: forward490CatalogSql,
    runtimeEnrollmentSha256: bindings ? runtimeAclDigest(bindings) : null,
    reviewWorldProgram: bindings
      ? runtimeEnrollmentProgram(source, bindings)
      : null,
    reviewSetup: bindings ? receiptProgram(bindings).setup : null,
  };
}

if (
  process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url
) {
  const [flag, root] = process.argv.slice(2);
  requireProof(
    flag === "--review" &&
      process.argv.length === 4 &&
      path.isAbsolute(root ?? ""),
    "REVIEW_ONLY",
  );
  const { catalogQuery, reviewSetup, reviewWorldProgram, ...metadata } =
    describeForward490(await loadForward490Source(root));
  console.log(JSON.stringify(metadata, null, 2));
}
