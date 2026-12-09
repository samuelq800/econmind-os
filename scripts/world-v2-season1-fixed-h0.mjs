/** The fixed H0 operation. It cannot install its own database boundary. */
import { createHash, createPublicKey, verify } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { validateProtection } from "./check-world-v2-season1-install-protection.mjs";
import { validateSeason1Transport } from "./season1-490-transport.mjs";
import {
  season1SimulationSource as fixed,
  verifyRegisteredWorldSeason1Release,
  verifySeason1NativeApproval,
  verifySeason1NativeRun,
} from "./world-v2-season1-490-install-review.mjs";

export const season1H0Registration = null;
// Native World source evidence. Production identity and approval are enrolled separately.
export const season1H0WorldProposal = Object.freeze({
  h0ProposalPull: 233,
  h0ProposalHead: "90d35e2022d9a3f08b63d8578ed69287d8389043",
  h0ProposalMerge: "24cf2055582955b52ccbd59c1cb65e6f12758008",
  h0ProposalReview: 6254589986,
  h0ProposalReviewer: 134145263,
  h0ProposalReviewerLogin: "Lagesan",
  h0ProposalChecks: Object.freeze([
    "Fixed H0 disposable PostgreSQL",
    "Disposable PostgreSQL V09/V10 evidence",
    "Isolated official pnpm check",
  ]),
});
const worldRepo = "/repos/samuelq800/econmind-os-world-simulation";
const pack = Object.freeze({
  worldCommit: "68bc31c47013c1c5cfb3da7df679a7872ec38917",
  baselineSha256: fixed.baselineSha256,
  sourceCommit: "4831f00cb0006141f19d28a1e8b51dd0dbabbefd",
  rawParentSha256:
    "ee2f777126e9050ce7139e2d9d9e24d2ec7305de95b8380d3e4c35fc4edb314f",
  rawSeedSha256:
    "835f9ec096746e3bc8f8cd1a7235fc7a2af0daee06d4ceeedff1fdff99d0262f",
  worldId: fixed.worldId,
  seedId: fixed.seedId,
  seedFingerprint: fixed.seedFingerprint,
  proposalPath: "database/proposals/season1-fixed-h0-initialization.sql",
  proposalSha256:
    "e92e1e00215d0470260fa53b7b460a655ee7503d2f7f72822ce421ebf2dda4e7",
});
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const hex = /^[0-9a-f]{64}$/u;
const commit = /^[0-9a-f]{40}$/u;
const login = /^[a-z][a-z0-9_]{0,62}$/u;
const positiveId = (value) => Number.isSafeInteger(value) && value > 0;
const domain = "EconMindOS/season1-fixed-h0-execution/v1\n";
const requireEvidence = (ok, code) => {
  if (!ok) throw new Error(`SEASON1_H0_${code}`);
};
const canonical = (value) => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`)
      .join(",")}}`;
  requireEvidence(value !== undefined, "EVIDENCE_INVALID");
  return JSON.stringify(value);
};
export const season1H0PackSha256 = digest(canonical(pack));

export async function verifySeason1H0Proposal(get, registered) {
  const {
    h0ProposalPull: pull,
    h0ProposalMerge: merged,
    h0ProposalHead: head,
    h0ProposalReview: review,
    h0ProposalReviewer: reviewer,
    h0ProposalChecks: requiredChecks,
  } = registered;
  requireEvidence(
    [pull, review, reviewer].every(positiveId) &&
      commit.test(merged ?? "") &&
      commit.test(head ?? "") &&
      Array.isArray(requiredChecks) &&
      requiredChecks.length > 0 &&
      new Set(requiredChecks).size === requiredChecks.length &&
      requiredChecks.every(
        (name) =>
          typeof name === "string" && name.trim() === name && name.length > 0,
      ),
    "WORLD_PROPOSAL_NOT_REGISTERED",
  );
  const [pr, reviews, headCommit, mergeCommit, current, contents, checks] =
    await Promise.all([
      get(`${worldRepo}/pulls/${pull}`),
      get(`${worldRepo}/pulls/${pull}/reviews?per_page=100`),
      get(`${worldRepo}/git/commits/${head}`),
      get(`${worldRepo}/git/commits/${merged}`),
      get(`${worldRepo}/compare/${merged}...main`),
      get(`${worldRepo}/contents/${pack.proposalPath}?ref=${merged}`),
      get(`${worldRepo}/commits/${head}/check-runs?filter=latest&per_page=100`),
    ]);
  const record =
    Array.isArray(reviews) &&
    reviews
      .filter(
        (entry) =>
          entry.user?.id === reviewer &&
          ["APPROVED", "CHANGES_REQUESTED", "DISMISSED"].includes(entry.state),
      )
      .at(-1);
  requireEvidence(
    pr.number === pull &&
      pr.base?.ref === "main" &&
      pr.base?.repo?.id === 1360383200 &&
      pr.base?.repo?.owner?.id === 258837680 &&
      pr.head?.repo?.id === 1360383200 &&
      pr.state === "closed" &&
      pr.draft === false &&
      pr.head?.sha === head &&
      pr.merged === true &&
      pr.merge_commit_sha === merged &&
      record?.id === review &&
      record.state === "APPROVED" &&
      record.commit_id === head &&
      record.user?.id === reviewer &&
      reviewer !== pr.user?.id &&
      record.user?.login === registered.h0ProposalReviewerLogin &&
      ["OWNER", "MEMBER", "COLLABORATOR"].includes(record.author_association) &&
      Date.parse(record.submitted_at) < Date.parse(pr.merged_at) &&
      record.body
        ?.split(/\r?\n/u)
        .filter(
          (line) => line === `Season1-H0-Pack-SHA256: ${season1H0PackSha256}`,
        ).length === 1 &&
      checks.total_count === checks.check_runs?.length &&
      requiredChecks.every((name) => {
        const matched = checks.check_runs.filter(
          (result) => result.name === name,
        );
        return (
          matched.length === 1 &&
          matched[0].head_sha === head &&
          matched[0].app?.slug === "github-actions" &&
          matched[0].status === "completed" &&
          matched[0].conclusion === "success" &&
          Date.parse(matched[0].completed_at) < Date.parse(record.submitted_at)
        );
      }) &&
      headCommit.sha === head &&
      mergeCommit.sha === merged &&
      commit.test(headCommit.tree?.sha ?? "") &&
      headCommit.tree.sha === mergeCommit.tree?.sha &&
      ["ahead", "identical"].includes(current.status) &&
      current.merge_base_commit?.sha === merged &&
      contents.path === pack.proposalPath &&
      contents.encoding === "base64" &&
      digest(Buffer.from(contents.content, "base64")) === pack.proposalSha256,
    "WORLD_PROPOSAL_EVIDENCE_UNVERIFIED",
  );
}

// Hash the registrar-owned target helper together with the NOLOGIN H0 routines.
// Its exact definition and only permitted grantee are checked by the independent reader.
export const h0BrokerIdentitySql = `with helper as (
  select jsonb_build_array(pg_get_userbyid(p.proowner), pg_get_functiondef(p.oid),
    (select jsonb_agg(jsonb_build_array(pg_get_userbyid(a.grantor), pg_get_userbyid(a.grantee),
      a.privilege_type, a.is_grantable) order by pg_get_userbyid(a.grantee))
      from aclexplode(p.proacl) a)) as identity
  from pg_catalog.pg_proc p
  join pg_catalog.pg_language lang on lang.oid = p.prolang
  join pg_catalog.pg_roles grantee on grantee.rolname = 'world_v2_season1_h0_owner'
  where p.oid = to_regprocedure('world_v2.season1_h0_target_sha256()')
    and pg_get_userbyid(p.proowner) = 'postgres'
    and p.prosecdef and p.pronargs = 0 and not p.proretset and p.prorettype = 'pg_catalog.text'::regtype
    and lang.lanname = 'sql' and p.provolatile = 's'
    and p.proconfig = array['search_path=pg_catalog, pg_temp']
    and (select count(*) = 2 and count(*) filter (where a.grantee = grantee.oid) = 1
      and bool_and(a.grantor = p.proowner and a.privilege_type = 'EXECUTE'
        and (a.grantee = p.proowner or (a.grantee = grantee.oid and not a.is_grantable)))
      from aclexplode(p.proacl) a)
)
select
  case when (select count(*) from helper) = 1 and count(*) = 3
    and to_regrole('world_v2_h0_bootstrap') is null and bool_and(pg_catalog.pg_get_userbyid(p.proowner) = 'world_v2_season1_h0_owner')
    and bool_and(p.prosecdef = (p.proname <> 'season1_h0_state'))
    and bool_and(not exists (
      select from pg_catalog.pg_roles owner where owner.oid = p.proowner and
      (rolcanlogin or rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication or rolinherit
         or has_schema_privilege(owner.oid, 'world_v2', 'CREATE')
         or exists (select from pg_catalog.pg_auth_members m where m.member = owner.oid or m.roleid = owner.oid))
    ))
    and bool_and(not exists (
      select from pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner))) a
      where a.grantee = 0 and a.privilege_type = 'EXECUTE'
    ))
  then encode(sha256(convert_to(jsonb_build_array(
    (select identity from helper), jsonb_agg(pg_get_functiondef(p.oid) order by p.proname)
  )::text,'UTF8')),'hex')
  end as digest
  from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'world_v2' and p.oid in (
    to_regprocedure('world_v2.initialize_season1_h0(text,text,text)'),
    to_regprocedure('world_v2.audit_season1_h0(text,text)'),
    to_regprocedure('world_v2.season1_h0_state(text,text,boolean)'))`;

async function verifyBroker(tx, expected) {
  const { rows } = await tx.query(h0BrokerIdentitySql);
  requireEvidence(
    rows.length === 1 && rows[0].digest === expected,
    "BROKER_IDENTITY_UNVERIFIED",
  );
}

async function readH0(database, auth, ledger, states, verifySession) {
  return database.transaction(async (tx) => {
    await tx.query("set transaction isolation level repeatable read read only");
    await verifySession(tx);
    await verifyBroker(tx, auth.brokerSha256);
    const { rows } = await tx.query(
      "select world_v2.audit_season1_h0($1,$2) as receipt",
      [auth.manifestSha256, auth.targetSha256],
    );
    const receipt = rows[0]?.receipt;
    const initialized = receipt?.status === "H0";
    requireEvidence(
      rows.length === 1 &&
        states.includes(receipt?.status) &&
        receipt.manifestSha256 === auth.manifestSha256 &&
        receipt.targetSha256 === auth.targetSha256 &&
        receipt.worldId === pack.worldId &&
        receipt.seedId === pack.seedId &&
        receipt.seedFingerprint ===
          (initialized ? pack.seedFingerprint : null) &&
        receipt.worldVersion === (initialized ? "0" : null) &&
        receipt.eventSequence === (initialized ? "0" : null) &&
        (initialized
          ? Number.isFinite(Date.parse(receipt.writtenAt))
          : receipt.writtenAt === null) &&
        receipt.admitted === false &&
        receipt.clockStarted === false &&
        receipt.seats === 0 &&
        receipt.commands === 0 &&
        receipt.events === 0 &&
        receipt.writerLeases === 0 &&
        canonical(receipt.ledger ?? null) === canonical(ledger),
      "INDEPENDENT_READBACK_UNVERIFIED",
    );
    const { ledger: _ledger, ...result } = receipt;
    return result;
  });
}

async function loadBaseline(sourceRoot) {
  const baseline = await readFile(path.join(sourceRoot, fixed.baselinePath));
  requireEvidence(
    digest(baseline) === pack.baselineSha256,
    "BASELINE_UNVERIFIED",
  );
  const { migrations } = JSON.parse(baseline);
  requireEvidence(migrations.length === 23, "BASELINE_UNVERIFIED");
  return migrations.map(
    ({ migration_id, sha256, artifact_source_commit, release_order }) => [
      migration_id,
      sha256,
      artifact_source_commit,
      release_order,
    ],
  );
}

export async function verifySeason1H0BeforeInstall(
  database,
  registration,
  targetSha256,
  sourceRoot,
  verifySession,
) {
  const receipt = registration.h0Receipt;
  requireEvidence(
    receipt &&
      hex.test(receipt.manifestSha256 ?? "") &&
      hex.test(receipt.brokerSha256 ?? "") &&
      receipt.targetSha256 === targetSha256,
    "INSTALL_RECEIPT_NOT_REGISTERED",
  );
  return readH0(
    database,
    receipt,
    await loadBaseline(sourceRoot),
    ["H0"],
    verifySession,
  );
}

export async function runSeason1FixedH0({
  sourceRoot,
  seedFile,
  registration,
  world,
  os,
  bundle,
  connect,
  now = Date.now(),
}) {
  verifyRegisteredWorldSeason1Release(registration, world);
  verifySeason1NativeRun(registration, os);
  const protection = validateProtection(os.environment, os.branchPolicies, {
    environmentId: 29683682828,
  });
  const transport = validateSeason1Transport(registration.transport, fixed);
  const { manifest, authorization, signature } = bundle;
  const roles = [registration.h0WriterRole, registration.readerRole];
  requireEvidence(
    transport.mode === "supavisor-session" &&
      registration.mergedCommit === pack.worldCommit &&
      roles.every(
        (role) =>
          login.test(role ?? "") &&
          ![
            "postgres",
            "supabase_admin",
            "supabase_auth_admin",
            "service_role",
            "anon",
            "authenticated",
          ].includes(role),
      ) &&
      roles[0] !== roles[1] &&
      commit.test(registration.h0ProposalMerge ?? "") &&
      hex.test(registration.h0WriterBindingSha256 ?? "") &&
      hex.test(registration.readerBindingSha256 ?? "") &&
      registration.h0WriterBindingSha256 !== registration.readerBindingSha256 &&
      hex.test(registration.h0TargetSha256 ?? "") &&
      hex.test(registration.h0BrokerSha256 ?? "") &&
      typeof manifest?.expiresAt === "string" &&
      Date.parse(manifest.expiresAt) > now &&
      new Date(manifest.expiresAt).toISOString() === manifest.expiresAt,
    "MANIFEST_OR_ENROLLMENT_UNVERIFIED",
  );
  const expected = {
    purpose: "INITIALIZE_FIXED_SEASON1_H0_ONLY",
    repository: "samuelq800/econmind-os",
    osCommit: registration.osCommit,
    environmentId: "29683682828",
    protection,
    packSha256: season1H0PackSha256,
    worldProposalCommit: registration.h0ProposalMerge,
    targetSha256: registration.h0TargetSha256,
    brokerSha256: registration.h0BrokerSha256,
    writer: roles[0],
    reader: roles[1],
    writerBindingSha256: registration.h0WriterBindingSha256,
    readerBindingSha256: registration.readerBindingSha256,
    transport,
    expiresAt: manifest.expiresAt,
  };
  requireEvidence(
    canonical(manifest) === canonical(expected),
    "MANIFEST_OR_ENROLLMENT_UNVERIFIED",
  );
  const manifestSha256 = digest(canonical(expected));
  verifySeason1NativeApproval(
    registration,
    os,
    manifestSha256,
    `Season 1 H0 initialization ${manifestSha256}`,
  );
  const expectedAuthorization = {
    schemaVersion: "season1-fixed-h0-execution-authorization-v1",
    manifestSha256,
    runId: String(os.run.id),
    environmentId: expected.environmentId,
    targetSha256: expected.targetSha256,
    expiresAt: expected.expiresAt,
  };
  const key = createPublicKey(registration.issuer.publicKeyPem);
  const sig = Buffer.from(
    typeof signature === "string" ? signature : "",
    "base64url",
  );
  requireEvidence(
    canonical(authorization ?? null) === canonical(expectedAuthorization) &&
      key.asymmetricKeyType === "ed25519" &&
      sig.length === 64 &&
      sig.toString("base64url") === signature &&
      verify(
        null,
        Buffer.from(domain + canonical(expectedAuthorization)),
        key,
        sig,
      ),
    "SIGNED_RUN_UNVERIFIED",
  );

  const ledger = await loadBaseline(sourceRoot);
  const auth = {
    ...expectedAuthorization,
    brokerSha256: expected.brokerSha256,
  };
  // No database connection until native approval and the issuer have been verified.
  const reader = await connect("reader", roles[1], transport);
  let writer;
  try {
    const before = await readH0(
      reader.database,
      auth,
      ledger,
      ["EMPTY", "H0"],
      reader.verifySession,
    );
    if (before.status === "H0")
      return { ...before, disposition: "ALREADY_BOOTSTRAPPED" };
    const bytes = await readFile(seedFile);
    requireEvidence(
      digest(bytes) === pack.rawSeedSha256,
      "FIXED_SEED_REQUIRED",
    );
    const { parseOpeningSeed, canonicalSerialize } = await import(
      pathToFileURL(path.join(sourceRoot, "packages/core/dist/index.js")).href
    );
    const { fingerprint, ...payload } = parseOpeningSeed(
      JSON.parse(bytes),
      digest,
    );
    requireEvidence(
      fingerprint === pack.seedFingerprint,
      "FIXED_SEED_REQUIRED",
    );
    writer = await connect("h0Writer", roles[0], transport);
    const disposition = await writer.database.transaction(async (tx) => {
      await writer.verifySession(tx);
      await verifyBroker(tx, auth.brokerSha256);
      const { rows } = await tx.query(
        "select world_v2.initialize_season1_h0($1,$2,$3) as disposition",
        [auth.manifestSha256, auth.targetSha256, canonicalSerialize(payload)],
      );
      requireEvidence(
        rows.length === 1 &&
          ["BOOTSTRAPPED", "ALREADY_BOOTSTRAPPED"].includes(
            rows[0].disposition,
          ),
        "WRITE_UNVERIFIED",
      );
      return rows[0].disposition;
    });
    return {
      ...(await readH0(
        reader.database,
        auth,
        ledger,
        ["H0"],
        reader.verifySession,
      )),
      disposition,
    };
  } finally {
    await Promise.allSettled([reader.close(), writer?.close()]);
  }
}
