/** Reviewed alternate Season 1 import. No third-party witness service, no
 * synthetic permit. The existing GitHub protected environment still authorizes
 * the exact manifest. Imports source only, never admission, commands or clock. */
import { createHash } from "node:crypto";
import {
  chunkedRecoveryPin,
  renderProtectedChunkedRecovery,
  chunkedReadbackPredicate,
} from "./season1-chunked-recovery-adapter.mjs";
import {
  RECOVERY,
  recoveryLockSql,
  recoveryStageGuardSql,
  verifyRecoveryHistory,
} from "./season1-dual-admin-recovery.mjs";
import { validateProtection } from "./check-world-v2-season1-install-protection.mjs";
import {
  verifySeason1NativeRun,
  verifySeason1NativeApproval,
} from "./world-v2-season1-490-install-review.mjs";

export const FIXED = Object.freeze({
  projectRef: "vimksjrhaxdpnkvgsavz",
  worldId: "WORLD_POSTWAR_GCU_OPENING_20261029_V1",
  seedId: "SEED_POSTWAR_GCU_OPENING_20261029_V1",
  seedFingerprint:
    "sha256:cd6cd0825fd8b15c13dab28f030e2df24b804d5675e132ff77715a20ec67056a",
  rawSeed: "835f9ec096746e3bc8f8cd1a7235fc7a2af0daee06d4ceeedff1fdff99d0262f",
  data: "8c2e002caeab7a59c866e653f29be039bbbd78e2b6f9911658db82c9c39c86ee",
  conversion:
    "06dbb3b13868528689be1a1918b68fd5f51eacb85697c204cfbb9eea522219b4",
  profile: "fc4bb1107ebd8501bc097229deb4b1bb8eb762739e177c58af0d53dbede2e699",
  ledger: "530cc4522fe42567d2308f7b514c62c40baf2c076b5171b68d0073cc0af9ed43",
  worldCommit: "752f4cf46ed5edcb9cf4ecfb74fdd2a79fd5023b",
  repo: "samuelq800/econmind-os",
  envId: 29683682828,
  dispatcherId: 134145263,
  reviewerId: 258837680,
});
const categories = [
  "countryAllocationAndSeats",
  "facilityOperations",
  "mineralExtraction",
  "waterRights",
  "gridAndPower",
  "employmentAndWages",
  "publicServiceAssets",
];
const keys = Array.from({ length: 70 }, (_, i) =>
  categories.map((c) => "COUNTRY_" + String(i + 1).padStart(2, "0") + ":" + c),
).flat();
const sha = (x) => createHash("sha256").update(x).digest("hex");
const need = (ok, code) => {
  if (!ok) throw Error("SEASON1_DUAL_ADMIN_" + code);
};
const hex = (x) => typeof x === "string" && /^[a-f0-9]{64}$/.test(x);
const commit = (x) => typeof x === "string" && /^[a-f0-9]{40}$/.test(x);
function normalize(x) {
  if (x === null || typeof x === "string" || typeof x === "boolean") return x;
  if (Array.isArray(x)) return x.map(normalize);
  need(
    x && typeof x === "object" && Object.getPrototypeOf(x) === Object.prototype,
    "NON_CANONICAL_SEED",
  );
  return Object.fromEntries(
    Object.keys(x)
      .sort()
      .map((k) => [k, normalize(x[k])]),
  );
}
export const canonical = (x) => JSON.stringify(normalize(x));
export function packageEvidence(rawSeed, conversion, data) {
  need(
    rawSeed.length === 125315829 && sha(rawSeed) === FIXED.rawSeed,
    "SEED_BYTES",
  );
  need(
    conversion.length === 4608 && sha(conversion) === FIXED.conversion,
    "CONVERSION_BYTES",
  );
  need(data.length === 2255861 && sha(data) === FIXED.data, "DATA_BYTES");
  const { fingerprint, ...payload } = JSON.parse(rawSeed.toString("utf8"));
  const seed = canonical(payload);
  need(
    fingerprint === FIXED.seedFingerprint &&
      "sha256:" + sha("SHA-256\n" + seed) === fingerprint &&
      payload.worldId === FIXED.worldId &&
      payload.seedId === FIXED.seedId,
    "SEED_FINGERPRINT",
  );
  const jsonl = data.toString("utf8");
  need(jsonl.endsWith("\n"), "DATA_TERMINATOR");
  const lines = jsonl.slice(0, -1).split("\n");
  need(lines.length === keys.length, "DATA_COUNT");
  const records = lines.map((line, i) => {
    const x = JSON.parse(line);
    need(
      x.recordId === keys[i] && x.formalAuthorization?.status === "待补",
      "DATA_KEY",
    );
    return [keys[i], sha(line)];
  });
  return { seed, replay: canonical(payload.replayBinding), jsonl, records };
}
const targetSql = `select encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),(select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex') from pg_control_system() where not pg_is_in_recovery() and inet_server_addr() is not null`;
const activityTables = [
  "runtime_opening_admission",
  "runtime_read_seat",
  "runtime_admission_publication_permit",
  "runtime_admission_publication_revocation",
  "world_command_execution_registration",
  "world_command_execution_revocation",
  "world_writer_lease",
  "command_submission",
  "authoritative_event",
  "current_commit_authorization",
  "financial_posting_batch",
  "world_head",
  "opening_seed",
];
// A previously staged official package must only enter the reviewed recovery.
const existingStageSql = (exceptRelation = null) =>
  "select exists(select from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='world_v2' and c.relname ~ '^season1_dual_admin_stage_'" +
  (exceptRelation === null
    ? ""
    : " and c.relname <> '" + exceptRelation + "'") +
  ") as occupied";
const occupiedSql = `select exists(select from (values ('world_v2.season1_h0_ticket'),('world_v2.opening_seed_simulation_source'),('world_v2.season1_simulation_permit'),('world_v2.season1_490_forward_installation')) t(n) where to_regclass(n) is not null)
 or exists(select from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='world_v2' and p.proname ~ '^((read_|import_)?season1_simulation|season1_h0_|initialize_season1_h0|audit_season1_h0|read_season1_simulation|require_season1_simulation)') as occupied`;
// Under the existing exclusive locks a failed insert can leave a physical heap
// page without any visible row. Require exact logical head emptiness, not zero bytes.
// Other protected relations retain their original strict physical guard.
export const idleRelationsSql = `select count(*)=${activityTables.length} and bool_and(c.relkind='r' and c.relpersistence='p' and not c.relispartition and not c.relhassubclass and case when c.relname='world_head' then not exists(select from world_v2.world_head) else pg_relation_size(c.oid)=0 end) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='world_v2' and c.relname in (${activityTables.map((x) => "'" + x + "'").join(",")})`;
const baselineSql = `select current_user=session_user and session_user='postgres' and current_setting('role')='none' and exists(select from pg_roles where rolname=session_user and rolbypassrls) as admin,
 current_setting('server_version_num')::int between 170000 and 179999 as pg17,
 (${targetSql}) as target,
 (select count(*)=23 and encode(sha256(convert_to(replace(jsonb_agg(jsonb_build_array(migration_id,artifact_sha256,source_repo_commit,release_order) order by release_order)::text,' ',''),'UTF8')),'hex')='${FIXED.ledger}' from world_v2.schema_release) as ledger,
 (${idleRelationsSql}) as idle,
 (select count(*)=1 from pg_trigger where tgrelid='world_v2.runtime_opening_admission'::regclass and tgname='runtime_opening_admission_requires_real_publication' and tgenabled='O') as original_guard`;
export const atomicImportSql = `
-- Deliberate alternative to the uninstalled permit-based forward installer.
-- Do not stack the two recipes. Existing admission/execution ACLs unchanged.
alter table only world_v2.runtime_opening_admission add constraint season1_block_admission_until_review check(world_id <> '${FIXED.worldId}');
create table world_v2.opening_seed_simulation_source (
 world_id text primary key check(world_id='${FIXED.worldId}'),
 seed_fingerprint text not null check(seed_fingerprint='${FIXED.seedFingerprint}'),
 authorization_reference text not null unique check(authorization_reference ~ '^DUALADMIN_[A-F0-9]{64}$'),
 release_manifest_sha256 text not null check(release_manifest_sha256 ~ '^[a-f0-9]{64}$'),
 authorization_manifest_sha256 text not null check(authorization_manifest_sha256 ~ '^[a-f0-9]{64}$'),
 target_sha256 text not null check(target_sha256 ~ '^[a-f0-9]{64}$'),
 native_run_id bigint not null check(native_run_id > 0),
 approval_actor_id bigint not null check(approval_actor_id=${FIXED.reviewerId}),
 reviewed_os_commit text not null check(reviewed_os_commit ~ '^[a-f0-9]{40}$'),
 rows_jsonl text not null check(octet_length(rows_jsonl)=2255861 and encode(sha256(convert_to(rows_jsonl,'UTF8')),'hex')='${FIXED.data}'),
 written_at timestamptz not null default clock_timestamp(),
 foreign key(world_id,seed_fingerprint) references world_v2.opening_seed(world_id,seed_fingerprint)
);
alter table world_v2.opening_seed_simulation_source enable row level security;
alter table world_v2.opening_seed_simulation_source force row level security;
revoke all on world_v2.opening_seed_simulation_source from public,anon,authenticated,service_role,world_v2_api_reader,world_v2_api_login,world_v2_admission_owner,world_v2_admission_release;
create trigger opening_simulation_immutable before update or delete on world_v2.opening_seed_simulation_source for each row execute function world_v2.reject_authoritative_history_mutation();
create trigger opening_simulation_no_truncate before truncate on world_v2.opening_seed_simulation_source for each statement execute function world_v2.reject_authoritative_history_mutation();
create function world_v2.read_season1_simulation_source(p_world text)
returns table(release_manifest_sha256 text,target_sha256 text,conversion_manifest_sha256 text,data_sha256 text,seed_fingerprint text,world_version text,event_sequence text,admitted boolean,records jsonb)
language plpgsql stable security definer set search_path=pg_catalog,pg_temp as $read$
begin
 if p_world is distinct from '${FIXED.worldId}' or current_setting('transaction_read_only') <> 'on' then raise exception 'SEASON1_SIMULATION_READ_SCOPE_DENIED' using errcode='42501'; end if;
 return query select s.release_manifest_sha256,s.target_sha256,'${FIXED.conversion}'::text,encode(sha256(convert_to(s.rows_jsonl,'UTF8')),'hex'),s.seed_fingerprint,h.world_version::text,h.event_sequence::text,
 exists(select from world_v2.runtime_opening_admission a where a.world_id=p_world),
 (select jsonb_agg(jsonb_build_array(line::json->>'recordId',encode(sha256(convert_to(line,'UTF8')),'hex')) order by ordinal) from string_to_table(left(s.rows_jsonl,-1),E'\\n') with ordinality as lines(line,ordinal))
 from world_v2.opening_seed_simulation_source s join world_v2.world_head h using(world_id) where s.world_id=p_world and s.target_sha256=(${targetSql});
end $read$;
create function world_v2.read_season1_simulation_receipt(p_world text)
returns table(release_manifest_sha256 text,target_sha256 text,conversion_manifest_sha256 text,data_sha256 text,seed_fingerprint text,world_version text,event_sequence text,admitted boolean,records jsonb,batch_id text,written_at text)
language sql stable security definer set search_path=pg_catalog,pg_temp as $receipt$
 select r.*,s.authorization_reference,to_char(s.written_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
 from world_v2.read_season1_simulation_source(p_world) r join world_v2.opening_seed_simulation_source s on s.world_id=p_world and s.seed_fingerprint=r.seed_fingerprint
$receipt$;
revoke all on function world_v2.read_season1_simulation_source(text),world_v2.read_season1_simulation_receipt(text) from public,anon,authenticated,service_role,world_v2_api_reader,world_v2_api_login,world_v2_admission_owner,world_v2_admission_release;
do $source_acl$ begin
 if exists(select from pg_class c cross join lateral aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a where c.oid='world_v2.opening_seed_simulation_source'::regclass and a.grantee<>c.relowner)
 or exists(select from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where p.oid in ('world_v2.read_season1_simulation_source(text)'::regprocedure,'world_v2.read_season1_simulation_receipt(text)'::regprocedure) and a.grantee<>p.proowner) then raise exception 'SEASON1_DUAL_ADMIN_SOURCE_ACL'; end if;
end $source_acl$;
-- No runtime LOGIN/grant here. Bind the actual source consumer separately;
-- the two existing admins may independently verify through their own session.
`;
const workflowPath = ".github/workflows/release-world-v2-schema.yml";
export function buildManifest({
  osCommit,
  protection,
  target,
  beforeProfile,
  releaseManifest,
  expiresAt,
  recover = false,
}) {
  need(
    commit(osCommit) && [protection, target, beforeProfile].every(hex),
    "MANIFEST",
  );
  const release = JSON.parse(releaseManifest);
  need(
    canonical(release) === releaseManifest &&
      Object.keys(release).length === 15 &&
      release.schemaVersion === "season1-simulation-release-v1" &&
      release.purpose === "IMPORT_SEASON1_SIMULATION_SOURCE_ONLY" &&
      release.worldId === FIXED.worldId &&
      release.seedId === FIXED.seedId &&
      release.seedFingerprint === FIXED.seedFingerprint &&
      release.dataSha256 === FIXED.data &&
      release.conversionManifestSha256 === FIXED.conversion &&
      release.projectRef === FIXED.projectRef &&
      release.targetSha256 === target &&
      release.commit === FIXED.worldCommit &&
      release.publisherRole === "postgres" &&
      release.registeredNode === "PREOPEN_SOURCE_ONLY_NOT_REGISTERED" &&
      release.readerRole !== release.publisherRole &&
      /^[a-z][a-z0-9_]{0,62}$/.test(release.readerRole) &&
      [release.registeredNode, release.buildRef, release.rollbackRef].every(
        (x) => typeof x === "string" && x.trim(),
      ),
    "RELEASE_BINDING",
  );
  need(
    typeof expiresAt === "string" &&
      new Date(expiresAt).toISOString() === expiresAt,
    "EXPIRY",
  );
  if (recover)
    need(
      target === RECOVERY.target &&
        beforeProfile === RECOVERY.beforeProfile &&
        sha(releaseManifest) === RECOVERY.releaseManifestSha256,
      "RECOVERY_EXACT_RELEASE",
    );
  return {
    purpose: "ATOMIC_SEASON1_H0_490_ONLY",
    repository: FIXED.repo,
    osCommit,
    worldCommit: FIXED.worldCommit,
    protection,
    target,
    beforeProfile,
    releaseManifestSha256: sha(releaseManifest),
    sqlSha256: sha(atomicImportSql),
    profileSha256: FIXED.profile,
    rawSeedSha256: FIXED.rawSeed,
    dataSha256: FIXED.data,
    conversionSha256: FIXED.conversion,
    expiresAt,
    ...(recover
      ? {
          recoveryStageManifestSha256: RECOVERY.oldManifest,
          recoveryStageOid: RECOVERY.stageOid,
          recoveryRunId: RECOVERY.oldRunId,
          recoveryRunCommit: RECOVERY.oldCommit,
          recoveryJobId: RECOVERY.oldJobId,
          recoveryLockSha256: sha(recoveryLockSql),
          recoveryStageGuardSha256: sha(recoveryStageGuardSql),
          recoveryFailedPredecessorRunId: RECOVERY.failedLeanPredecessorRunId,
          recoveryFailedPredecessorJobId: RECOVERY.failedLeanPredecessorJobId,
          recoveryFailedPredecessorCommit: RECOVERY.failedLeanPredecessorCommit,
          recoveryFailedPredecessorManifest:
            RECOVERY.failedLeanPredecessorManifest,
          recoveryLeanSqlSha256: sha(leanRecoveryStatements.toString()),
          recoveryChunked: chunkedRecoveryPin(),
        }
      : {}),
  };
}
const lockSql =
  "lock table world_v2.schema_release, " +
  activityTables.map((x) => "world_v2." + x).join(", ") +
  " in access exclusive mode";
const one = async (client, q, p = []) => {
  const { rows } = await client.query(q, p);
  need(rows.length === 1, "QUERY_RESULT");
  return rows[0];
};
export async function validateReadback(
  client,
  { target, releaseManifestSha256, batch, records },
) {
  const row = await one(
    client,
    "select * from world_v2.read_season1_simulation_receipt($1)",
    [FIXED.worldId],
  );
  need(
    row.target_sha256 === target &&
      row.release_manifest_sha256 === releaseManifestSha256 &&
      row.conversion_manifest_sha256 === FIXED.conversion &&
      row.data_sha256 === FIXED.data &&
      row.seed_fingerprint === FIXED.seedFingerprint &&
      row.world_version === "0" &&
      row.event_sequence === "0" &&
      row.admitted === false &&
      row.batch_id === batch &&
      canonical(row.records) === canonical(records) &&
      typeof row.written_at === "string" &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(row.written_at),
    "READBACK_MISMATCH",
  );
  const head = await one(
    client,
    `select (select count(*) from world_v2.world_head)=1 and (select count(*) from world_v2.opening_seed)=1 and exists(select from world_v2.opening_seed where world_id=$1 and seed_id=$2 and seed_fingerprint=$3 and 'sha256:'||encode(sha256(convert_to(E'SHA-256\\n'||canonical_payload,'UTF8')),'hex')=$3 and opening_world_version=0 and replay_binding=(canonical_payload::json->'replayBinding')::text) as exact`,
    [FIXED.worldId, FIXED.seedId, FIXED.seedFingerprint],
  );
  need(head.exact === true, "H0_READBACK_MISMATCH");
  for (const table of activityTables.filter(
    (x) => !["world_head", "opening_seed"].includes(x),
  ))
    need(
      await one(
        client,
        "select not exists(select from world_v2." + table + ") as empty",
      ).then((x) => x.empty),
      "ACTIVITY_PRESENT",
    );
  return {
    status: "READBACK_VERIFIED",
    worldId: FIXED.worldId,
    target,
    releaseManifestSha256,
    batch,
    writtenAt: row.written_at,
    records: records.length,
    admitted: false,
    clockStarted: false,
  };
}
/** The native approved action must use the main commit and exact manifest.
 * A caller cannot opt out of native approval or supply a dummy permit. */
export async function executeAtomicImport({
  client,
  rawSeed,
  conversion,
  data,
  profileSql,
  manifest,
  releaseManifest,
  os,
  now = Date.now(),
}) {
  const pack = packageEvidence(rawSeed, conversion, data);
  need(sha(profileSql) === FIXED.profile, "PROFILE_SOURCE");
  const protection = validateProtection(os.environment, os.branchPolicies, {
    environmentId: FIXED.envId,
  });
  const expected = buildManifest({
    osCommit: os.mainCommit,
    protection,
    target: manifest.target,
    beforeProfile: manifest.beforeProfile,
    releaseManifest,
    expiresAt: manifest.expiresAt,
  });
  need(
    canonical(expected) === canonical(manifest) &&
      Date.parse(manifest.expiresAt) > now,
    "MANIFEST_CHANGED",
  );
  const manifestSha256 = sha(canonical(manifest));
  const registration = {
    osCommit: manifest.osCommit,
    dispatcherId: FIXED.dispatcherId,
    workflowPath,
    authorizedManifestSha256: manifestSha256,
  };
  verifySeason1NativeRun(registration, os);
  verifySeason1NativeApproval(
    registration,
    os,
    manifestSha256,
    `Season 1 490 import ${manifestSha256}`,
  );
  const batch = "DUALADMIN_" + manifestSha256.toUpperCase();
  let began = false;
  try {
    await client.query("begin isolation level serializable");
    began = true;
    await client.query("set local search_path=pg_catalog,pg_temp");
    await client.query("set local lock_timeout='15s'");
    await client.query(lockSql);
    const b = await one(client, baselineSql);
    need(
      b.admin === true &&
        b.pg17 === true &&
        b.target === manifest.target &&
        b.ledger === true &&
        b.original_guard === true,
      "BASELINE",
    );
    const existing = await one(client, occupiedSql);
    need(
      !(await one(client, existingStageSql())).occupied,
      "EXISTING_STAGE_RECOVERY_ONLY",
    );
    if (existing.occupied)
      throw Error("SEASON1_DUAL_ADMIN_EXISTING_OBJECTS_RECONCILE_READ_ONLY");
    need(b.idle === true, "BASELINE_NOT_EMPTY");
    const p = await one(client, profileSql);
    need(p.digest === manifest.beforeProfile, "CATALOG_DRIFT");
    need(Date.parse(manifest.expiresAt) > Date.now(), "APPROVAL_EXPIRED");
    await client.query(atomicImportSql);
    await client.query(
      "insert into world_v2.world_head(world_id,world_version,event_sequence) values($1,0,0)",
      [FIXED.worldId],
    );
    await client.query(
      "insert into world_v2.opening_seed(world_id,seed_id,opening_world_version,replay_binding,canonical_payload,seed_fingerprint,bootstrapped_at_real) values($1,$2,0,$3,$4,$5,clock_timestamp())",
      [
        FIXED.worldId,
        FIXED.seedId,
        pack.replay,
        pack.seed,
        FIXED.seedFingerprint,
      ],
    );
    await client.query(
      "insert into world_v2.opening_seed_simulation_source(world_id,seed_fingerprint,authorization_reference,release_manifest_sha256,authorization_manifest_sha256,target_sha256,native_run_id,approval_actor_id,reviewed_os_commit,rows_jsonl) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
      [
        FIXED.worldId,
        FIXED.seedFingerprint,
        batch,
        manifest.releaseManifestSha256,
        manifestSha256,
        manifest.target,
        os.run.id,
        FIXED.reviewerId,
        manifest.osCommit,
        pack.jsonl,
      ],
    );
    // In-transaction verification of stored source. Both rows and the new source
    // are atomic with the HOLD. Never call the read-only-only routine in a write tx.
    const stored = await one(
      client,
      `select (select count(*) from world_v2.opening_seed_simulation_source)=1 and exists(select from world_v2.opening_seed_simulation_source where authorization_reference=$1 and encode(sha256(convert_to(rows_jsonl,'UTF8')),'hex')=$2) and exists(select from world_v2.opening_seed where world_id=$3 and 'sha256:'||encode(sha256(convert_to(E'SHA-256\\n'||canonical_payload,'UTF8')),'hex')=$4) as exact`,
      [batch, FIXED.data, FIXED.worldId, FIXED.seedFingerprint],
    );
    need(
      stored.exact === true && Date.parse(manifest.expiresAt) > Date.now(),
      "ATOMIC_CHECK",
    );
    await client.query("commit");
    began = false;
    return {
      status: "COMMITTED_AWAIT_INDEPENDENT_READBACK",
      batch,
      target: manifest.target,
      releaseManifestSha256: manifest.releaseManifestSha256,
      records: 490,
      clockStarted: false,
    };
  } catch (e) {
    if (began) await client.query("rollback").catch(() => {});
    throw e;
  }
}
/** Must be invoked independently, through the *other* administrator's own
 * authorized connection. Separate GitHub native approval proves review; a
 * caller's self-reported account cannot prove independent readback. */
export async function independentVerify({
  client,
  rawSeed,
  conversion,
  data,
  manifest,
  profileSql,
}) {
  need(sha(profileSql) === FIXED.profile, "PROFILE_SOURCE");
  const pack = packageEvidence(rawSeed, conversion, data);
  const batch = "DUALADMIN_" + sha(canonical(manifest)).toUpperCase();
  await client.query("begin isolation level repeatable read read only");
  try {
    const identity = await one(
      client,
      "select current_setting('transaction_read_only')='on' and session_user='postgres' and current_user=session_user as ok",
    );
    need(identity.ok === true, "INDEPENDENT_SESSION");
    const receipt = await validateReadback(client, {
      target: manifest.target,
      releaseManifestSha256: manifest.releaseManifestSha256,
      batch,
      records: pack.records,
    });
    const p = await one(
      client,
      `select exists(select from world_v2.opening_seed_simulation_source where authorization_reference=$1 and authorization_manifest_sha256=$2 and reviewed_os_commit=$3 and approval_actor_id=$4 and native_run_id>0) and exists(select from pg_constraint where conrelid=\x27world_v2.runtime_opening_admission\x27::regclass and conname=\x27season1_block_admission_until_review\x27 and convalidated and conislocal and pg_get_expr(conbin,conrelid)=\x27(world_id <> \x27\x27WORLD_POSTWAR_GCU_OPENING_20261029_V1\x27\x27::text)\x27) as ok`,
      [batch, sha(canonical(manifest)), manifest.osCommit, FIXED.reviewerId],
    );
    need(p.ok === true, "PROVENANCE_OR_HOLD_MISSING");
    const marker = "from pg_constraint where conrelid=c.oid)";
    need(profileSql.split(marker).length === 2, "PROFILE_BOUNDARY");
    const comparable = profileSql.replace(
      marker,
      "from pg_constraint where conrelid=c.oid and not (c.relname=\x27runtime_opening_admission\x27 and conname=\x27season1_block_admission_until_review\x27))",
    );
    const post = await one(client, comparable);
    need(post.digest === manifest.beforeProfile, "POST_CATALOG_DRIFT");
    return receipt;
  } finally {
    await client.query("rollback");
  }
}

/** Managed API transport alternative: no DSN or new storage service needed.
 * Stage private immutable bytea chunks; final transaction assembles the exact
 * payloads, writes H0+490 atomically, and removes the staging table.
 * Build only after real native approval. Never send a chunk or final SQL from
 * a fixture or from an unverified run. No retry of the final commit on loss. */
// Only recovery uses this path: independently compute complete ordered chunk
// digests from the pinned package; validate every stored byte in the same
// transaction before the direct INSERT. No 125MB PL/pgSQL variable or JSON parse.
function leanRecoveryStatements({
  table,
  bytes,
  chunkBytes,
  pack,
  stageManifest,
  batch,
  manifest,
  id,
  os,
  expiry,
}) {
  need(sha(pack.replay) === RECOVERY.replaySha256, "RECOVERY_REPLAY");
  const quote = (s) => "'" + s.replaceAll("'", "''") + "'";
  const expected = [];
  for (const [kind, value] of bytes)
    for (
      let offset = 0, ordinal = 0;
      offset < value.length;
      offset += chunkBytes, ordinal++
    ) {
      const part = value.subarray(offset, offset + chunkBytes);
      expected.push(`('${kind}',${ordinal},${part.length},'${sha(part)}')`);
    }
  need(expected.length === 62, "RECOVERY_EXPECTED_CHUNKS");
  const seedBytes = bytes.find(([kind]) => kind === "seed")[1];
  // Preserve UTF-8 exactly at arbitrary byte chunk boundaries. Move at most
  // three leading bytes of a split codepoint from the previous piece into the
  // next piece. The source bytes are fixed above; no lossy decoding/replacement.
  const utf8Slices = [];
  const decodedHash = createHash("sha256");
  let previousTrim = 0;
  for (
    let offset = 0, ordinal = 0;
    offset < seedBytes.length;
    offset += chunkBytes, ordinal++
  ) {
    const end = Math.min(offset + chunkBytes, seedBytes.length);
    let complete = end;
    while (complete < seedBytes.length && (seedBytes[complete] & 0xc0) === 0x80)
      complete--;
    const trim = end - complete;
    need(trim >= 0 && trim <= 3 && complete > offset, "RECOVERY_UTF8_BOUNDARY");
    const carry = seedBytes.subarray(offset - previousTrim, offset);
    const piece = Buffer.concat([carry, seedBytes.subarray(offset, complete)]);
    const valid = Buffer.from(
      new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(piece),
      "utf8",
    );
    need(valid.equals(piece), "RECOVERY_UTF8_BYTES");
    decodedHash.update(valid);
    utf8Slices.push(`(${ordinal},'${carry.toString("hex")}',${trim})`);
    previousTrim = trim;
  }
  need(
    previousTrim === 0 &&
      utf8Slices.length === RECOVERY.seedChunks &&
      decodedHash.digest("hex") === RECOVERY.seedSha256,
    "RECOVERY_UTF8_DIGEST",
  );

  return `
  do $toast$ begin if exists(select from pg_settings where name='default_toast_compression' and 'lz4'=any(enumvals)) then perform set_config('default_toast_compression','lz4',true); end if; end $toast$;
  do $fixed_chunks$ begin
  if exists(
    select from (values ${expected.join(",")}) e(kind,ordinal,length,digest)
      full join ${table} s using(kind,ordinal)
    where e.kind is null or s.kind is null
       or s.manifest_sha256 is distinct from '${stageManifest}'
       or octet_length(s.content) is distinct from e.length
       or s.chunk_sha256 is distinct from e.digest
       or encode(sha256(s.content),'hex') is distinct from e.digest
  ) then raise exception 'SEASON1_DUAL_ADMIN_STAGE_DIGEST'; end if;
  if clock_timestamp()>='${expiry}'::timestamptz then raise exception 'SEASON1_DUAL_ADMIN_EXPIRED'; end if;
  end $fixed_chunks$;
  insert into world_v2.world_head(world_id,world_version,event_sequence) values('${FIXED.worldId}',0,0);
  insert into world_v2.opening_seed(world_id,seed_id,opening_world_version,replay_binding,canonical_payload,seed_fingerprint,bootstrapped_at_real)
  select '${FIXED.worldId}','${FIXED.seedId}',0,${quote(pack.replay)},string_agg(convert_from(decode(u.carry_hex,'hex')||substring(s.content from 1 for octet_length(s.content)-u.trim),'UTF8'),'' order by s.ordinal),'${FIXED.seedFingerprint}',clock_timestamp()
  from ${table} s join (values ${utf8Slices.join(",")}) u(ordinal,carry_hex,trim) using(ordinal) where s.kind='seed';
  insert into world_v2.opening_seed_simulation_source(world_id,seed_fingerprint,authorization_reference,release_manifest_sha256,authorization_manifest_sha256,target_sha256,native_run_id,approval_actor_id,reviewed_os_commit,rows_jsonl)
  select '${FIXED.worldId}','${FIXED.seedFingerprint}','${batch}','${manifest.releaseManifestSha256}','${id}','${manifest.target}',${os.run.id},${FIXED.reviewerId},'${manifest.osCommit}',convert_from(string_agg(content,''::bytea order by ordinal),'UTF8')
  from ${table} where kind='jsonl';
  do $lean_commit$ begin
  if not exists(select from world_v2.opening_seed_simulation_source where authorization_reference='${batch}' and encode(sha256(convert_to(rows_jsonl,'UTF8')),'hex')='${FIXED.data}')
  or not exists(select from world_v2.opening_seed where world_id='${FIXED.worldId}' and seed_id='${FIXED.seedId}' and seed_fingerprint='${FIXED.seedFingerprint}' and opening_world_version=0 and replay_binding=${quote(pack.replay)} and octet_length(canonical_payload)=125315740)
  or clock_timestamp()>='${expiry}'::timestamptz then raise exception 'SEASON1_DUAL_ADMIN_ATOMIC_CHECK'; end if;
  end $lean_commit$;`;
}

export function createManagedStagePlan({
  rawSeed,
  conversion,
  data,
  profileSql,
  manifest,
  releaseManifest,
  os,
  history,
  now = Date.now(),
  chunkBytes = 2 * 1024 * 1024,
}) {
  const recover = Object.hasOwn(manifest, "recoveryStageManifestSha256");
  const pack = packageEvidence(rawSeed, conversion, data);
  if (recover) {
    need(chunkBytes === 2 * 1024 * 1024, "RECOVERY_CHUNK_SIZE");
    verifyRecoveryHistory(history ?? {});
    verifyRecoveryHistory(history?.predecessor ?? {}, true);
  }
  need(
    sha(profileSql) === FIXED.profile &&
      Number.isInteger(chunkBytes) &&
      chunkBytes >= 1024 &&
      chunkBytes <= 4 * 1024 * 1024,
    "STAGE_ARGS",
  );
  const protection = validateProtection(os.environment, os.branchPolicies, {
    environmentId: FIXED.envId,
  });
  const expected = buildManifest({
    osCommit: os.mainCommit,
    protection,
    target: manifest.target,
    beforeProfile: manifest.beforeProfile,
    releaseManifest,
    expiresAt: manifest.expiresAt,
    recover,
  });
  need(
    canonical(expected) === canonical(manifest) &&
      Date.parse(manifest.expiresAt) > now,
    "MANIFEST_CHANGED",
  );
  const id = sha(canonical(manifest));
  const registration = {
    osCommit: manifest.osCommit,
    dispatcherId: FIXED.dispatcherId,
    workflowPath,
    authorizedManifestSha256: id,
  };
  verifySeason1NativeRun(registration, os);
  verifySeason1NativeApproval(
    registration,
    os,
    id,
    `Season 1 490 import ${id}`,
  );
  const batch = "DUALADMIN_" + id.toUpperCase();
  const stageManifest = recover ? RECOVERY.oldManifest : id;
  const table = recover
    ? RECOVERY.stage
    : "world_v2.season1_dual_admin_stage_" + id.slice(0, 24);
  const expiry = manifest.expiresAt;
  const authority = `do $manager$ begin
 if not exists(select from (${baselineSql}) b where b.admin and b.pg17 and b.target='${manifest.target}' and b.ledger and b.original_guard and b.idle)
 or exists(select from (${occupiedSql}) x where x.occupied)
 ${recover ? "" : "or exists(select from (" + existingStageSql(table.slice("world_v2.".length)) + ") x where x.occupied)"}
 or (select digest from (${profileSql}) p) is distinct from '${manifest.beforeProfile}'
 or clock_timestamp()>='${expiry}'::timestamptz then raise exception 'SEASON1_DUAL_ADMIN_STAGE_BASELINE'; end if;
 end $manager$;`;
  const create = `begin; set local search_path=pg_catalog,pg_temp;
 ${authority}
 create table ${table} (
 manifest_sha256 text not null check(manifest_sha256='${id}'),
 kind text not null check(kind in ('seed','jsonl')),
 ordinal integer not null check(ordinal>=0),
 content bytea not null check(octet_length(content)>0 and octet_length(content)<=4194304),
 chunk_sha256 text not null check(encode(sha256(content),'hex')=chunk_sha256),
 primary key(kind,ordinal)
 );
 alter table ${table} enable row level security; alter table ${table} force row level security;
 revoke all on ${table} from public,anon,authenticated,service_role,world_v2_api_reader,world_v2_api_login;
 do $acl$ begin if exists(select from pg_class c cross join lateral aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a where c.oid='${table}'::regclass and a.grantee<>c.relowner) then raise exception 'SEASON1_DUAL_ADMIN_STAGE_ACL'; end if; end $acl$;
 commit;`;
  const bytes = [
    ["seed", Buffer.from(pack.seed)],
    ["jsonl", Buffer.from(pack.jsonl)],
  ];
  const counts = Object.fromEntries(
    bytes.map(([kind, value]) => [kind, Math.ceil(value.length / chunkBytes)]),
  );
  if (recover)
    need(
      counts.seed === RECOVERY.seedChunks &&
        counts.jsonl === RECOVERY.jsonlChunks &&
        sha(bytes[0][1]) === RECOVERY.seedSha256,
      "RECOVERY_PACKAGE_SHAPE",
    );
  function* chunks() {
    if (recover) return;
    for (const [kind, value] of bytes)
      for (
        let offset = 0, ordinal = 0;
        offset < value.length;
        offset += chunkBytes, ordinal++
      ) {
        const part = value.subarray(offset, offset + chunkBytes),
          digest = sha(part);
        yield {
          kind,
          ordinal,
          bytes: part.length,
          digest,
          sql: `begin; set local search_path=pg_catalog,pg_temp;
   do $stage$ begin
    if (session_user=current_user and session_user='postgres' and clock_timestamp()<'${expiry}'::timestamptz and (${targetSql})='${manifest.target}') is distinct from true then raise exception 'SEASON1_DUAL_ADMIN_STAGE_SCOPE'; end if;
   end $stage$;
   insert into ${table}(manifest_sha256,kind,ordinal,content,chunk_sha256) values('${id}','${kind}',${ordinal},decode('${part.toString("base64")}','base64'),'${digest}') on conflict(kind,ordinal) do nothing;
   do $verify$ begin if not exists(select from ${table} where manifest_sha256='${id}' and kind='${kind}' and ordinal=${ordinal} and chunk_sha256='${digest}' and octet_length(content)=${part.length}) then raise exception 'SEASON1_DUAL_ADMIN_STAGE_CONFLICT'; end if; end $verify$;
   commit;`,
        };
      }
  }
  const final = recover
    ? `begin isolation level serializable; set local search_path=pg_catalog,pg_temp; set local lock_timeout='15s'; set local statement_timeout='120s';
 ${recoveryLockSql} lock table ${table} in access exclusive mode;
 ${recoveryStageGuardSql}
 ${authority}
 ${atomicImportSql}
 ${renderProtectedChunkedRecovery({ pack, manifest, id, os, stageManifest, chunkBytes, fixed: FIXED, recovery: RECOVERY })}
 drop table ${table}; commit;`
    : `begin isolation level serializable; set local search_path=pg_catalog,pg_temp; set local lock_timeout='15s'; set local statement_timeout='120s';
 ${recover ? recoveryLockSql : lockSql + ";"} lock table ${table} in access exclusive mode;
 ${recover ? recoveryStageGuardSql : ""}
 ${authority}
 ${atomicImportSql}
 do $atomic$ declare seed_bytes bytea; data_bytes bytea; seed_text text; source_text text;
 begin
 if (select count(*) from ${table} where kind='seed') <> ${counts.seed}
 or (select count(*) from ${table} where kind='jsonl') <> ${counts.jsonl}
 or exists(select from ${table} where manifest_sha256 <> '${stageManifest}' or (kind='seed' and ordinal>=${counts.seed}) or (kind='jsonl' and ordinal>=${counts.jsonl}) or encode(sha256(content),'hex')<>chunk_sha256) then raise exception 'SEASON1_DUAL_ADMIN_STAGE_INCOMPLETE'; end if;
 select string_agg(content,''::bytea order by ordinal) into seed_bytes from ${table} where kind='seed';
 select string_agg(content,''::bytea order by ordinal) into data_bytes from ${table} where kind='jsonl';
 if octet_length(seed_bytes) is distinct from 125315740 or 'sha256:'||encode(sha256(convert_to(E'SHA-256\\n','UTF8')||seed_bytes),'hex') is distinct from '${FIXED.seedFingerprint}'
 or octet_length(data_bytes) is distinct from 2255861 or encode(sha256(data_bytes),'hex') is distinct from '${FIXED.data}' then raise exception 'SEASON1_DUAL_ADMIN_STAGE_DIGEST'; end if;
 seed_text:=convert_from(seed_bytes,'UTF8'); source_text:=convert_from(data_bytes,'UTF8');
 if clock_timestamp()>='${expiry}'::timestamptz then raise exception 'SEASON1_DUAL_ADMIN_EXPIRED'; end if;
 insert into world_v2.world_head(world_id,world_version,event_sequence) values('${FIXED.worldId}',0,0);
 insert into world_v2.opening_seed(world_id,seed_id,opening_world_version,replay_binding,canonical_payload,seed_fingerprint,bootstrapped_at_real) values('${FIXED.worldId}','${FIXED.seedId}',0,(seed_text::json->'replayBinding')::text,seed_text,'${FIXED.seedFingerprint}',clock_timestamp());
 insert into world_v2.opening_seed_simulation_source(world_id,seed_fingerprint,authorization_reference,release_manifest_sha256,authorization_manifest_sha256,target_sha256,native_run_id,approval_actor_id,reviewed_os_commit,rows_jsonl) values('${FIXED.worldId}','${FIXED.seedFingerprint}','${batch}','${manifest.releaseManifestSha256}','${id}','${manifest.target}',${os.run.id},${FIXED.reviewerId},'${manifest.osCommit}',source_text);
 if not exists(select from world_v2.opening_seed_simulation_source where authorization_reference='${batch}' and encode(sha256(convert_to(rows_jsonl,'UTF8')),'hex')='${FIXED.data}')
 or not exists(select from world_v2.opening_seed where world_id='${FIXED.worldId}' and 'sha256:'||encode(sha256(convert_to(E'SHA-256\\n'||canonical_payload,'UTF8')),'hex')='${FIXED.seedFingerprint}')
 or clock_timestamp()>='${expiry}'::timestamptz then raise exception 'SEASON1_DUAL_ADMIN_ATOMIC_CHECK'; end if;
 end $atomic$; drop table ${table}; commit;`;
  return {
    create: recover ? null : create,
    recovery: recover,
    chunks,
    final,
    table,
    batch,
    counts,
    expectedRecords: pack.records,
    manifestSha256: id,
  };
}
/** A single management API read-only statement. The transport must establish
 * REPEATABLE READ READ ONLY and use the other administrator's own connection.
 * Compare all 490 raw line hashes, exact H0, provenance/hold, idle counts and
 * the unchanged six-relation catalog (normalizing the single approved CHECK).
 * Never accept the writer's request response as independent verification. */
export function managedReadbackSql({ manifest, profileSql }) {
  need(
    sha(profileSql) === FIXED.profile &&
      hex(manifest.target) &&
      hex(manifest.releaseManifestSha256) &&
      commit(manifest.osCommit),
    "READBACK_ARGS",
  );
  const id = sha(canonical(manifest)),
    batch = "DUALADMIN_" + id.toUpperCase();
  const marker = "from pg_constraint where conrelid=c.oid)";
  need(profileSql.split(marker).length === 2, "PROFILE_BOUNDARY");
  const normalized = profileSql.replace(
    marker,
    "from pg_constraint where conrelid=c.oid and not (c.relname='runtime_opening_admission' and conname='season1_block_admission_until_review'))",
  );
  return `begin isolation level repeatable read read only; set local search_path=pg_catalog,pg_temp;
 select jsonb_build_object(
 'readOnly',current_setting('transaction_read_only')='on',
 'target',(${targetSql}),
 'catalog',(select digest from (${normalized}) p),
 'receipt',(select to_jsonb(r) from world_v2.read_season1_simulation_receipt('${FIXED.worldId}') r),
 'provenance',exists(select from world_v2.opening_seed_simulation_source where authorization_reference='${batch}' and authorization_manifest_sha256='${id}' and reviewed_os_commit='${manifest.osCommit}' and approval_actor_id=${FIXED.reviewerId} and native_run_id>0),
 'hold',exists(select from pg_constraint where conrelid='world_v2.runtime_opening_admission'::regclass and conname='season1_block_admission_until_review' and convalidated and conislocal and pg_get_expr(conbin,conrelid)='(world_id <> ''WORLD_POSTWAR_GCU_OPENING_20261029_V1''::text)'),
 'h0',${manifest.recoveryChunked ? chunkedReadbackPredicate({ manifest, id, fixed: FIXED, recovery: RECOVERY }) : `(select count(*) from world_v2.world_head)=1 and (select count(*) from world_v2.opening_seed)=1 and exists(select from world_v2.opening_seed where world_id='${FIXED.worldId}' and seed_id='${FIXED.seedId}' and seed_fingerprint='${FIXED.seedFingerprint}' and encode(sha256(convert_to(canonical_payload,'UTF8')),'hex')='${RECOVERY.seedSha256}' and opening_world_version=0 and encode(sha256(convert_to(replay_binding,'UTF8')),'hex')='${RECOVERY.replaySha256}')`},
 'idle',(${activityTables
   .filter((t) => !["world_head", "opening_seed"].includes(t))
   .map((t) => "not exists(select from world_v2." + t + ")")
   .join(" and ")})
 ) as evidence;`;
}
export function verifyManagedReadback(evidence, { manifest, records }) {
  const batch = "DUALADMIN_" + sha(canonical(manifest)).toUpperCase(),
    r = evidence?.receipt;
  need(
    evidence?.readOnly === true &&
      evidence.target === manifest.target &&
      evidence.catalog === manifest.beforeProfile &&
      evidence.provenance === true &&
      evidence.hold === true &&
      evidence.h0 === true &&
      evidence.idle === true &&
      r?.target_sha256 === manifest.target &&
      r?.release_manifest_sha256 === manifest.releaseManifestSha256 &&
      r?.conversion_manifest_sha256 === FIXED.conversion &&
      r?.data_sha256 === FIXED.data &&
      r?.seed_fingerprint === FIXED.seedFingerprint &&
      r?.world_version === "0" &&
      r?.event_sequence === "0" &&
      r?.admitted === false &&
      r?.batch_id === batch &&
      typeof r.written_at === "string" &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(r.written_at) &&
      canonical(r.records) === canonical(records),
    "MANAGED_READBACK_MISMATCH",
  );
  return {
    status: "READBACK_VERIFIED",
    target: manifest.target,
    batch,
    writtenAt: r.written_at,
    records: 490,
    clockStarted: false,
  };
}
