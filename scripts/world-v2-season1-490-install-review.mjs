/** Fixed source registration and evidence validation for the OS release chain.
 * Review mode emits metadata only. Execution calls separately registered RPCs. */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import path from "node:path";
import { promisify } from "node:util";
import { validateProtection } from "./check-world-v2-season1-install-protection.mjs";

const exec = promisify(execFile);
const worldRepo = "samuelq800/econmind-os-world-simulation";
const osRepo = "samuelq800/econmind-os";
const remote = `https://github.com/${worldRepo}.git`;
const worldRepoId = 1360383200;
const osRepoId = 1308370230;
const ownerId = 258837680;
const worldReviewer = Object.freeze({ id: 134145263, login: "Lagesan" });
const environmentId = 29683682828;
const hex = /^[a-f0-9]{64}$/u;
const commit = /^[a-f0-9]{40}$/u;
const login = /^[a-z][a-z0-9_]{0,62}$/u;
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const id = (value) => Number.isSafeInteger(value) && value > 0;
const validExpiry = (value, now) =>
  typeof value === "string" &&
  Date.parse(value) > now &&
  new Date(value).toISOString() === value;
export const season1SimulationSource = Object.freeze({
  pullRequest: 222,
  reviewedHead: "2ffc365c161f0f30dd832b056ed1431ce10adf83",
  projectRef: "vimksjrhaxdpnkvgsavz",
  database: "postgres",
  tlsHost: "db.vimksjrhaxdpnkvgsavz.supabase.co",
  worldId: "WORLD_POSTWAR_GCU_OPENING_20261029_V1",
  seedId: "SEED_POSTWAR_GCU_OPENING_20261029_V1",
  seedFingerprint:
    "sha256:cd6cd0825fd8b15c13dab28f030e2df24b804d5675e132ff77715a20ec67056a",
  baselinePath: "database/migrations/manifest.json",
  baselineSha256:
    "e675bd8bd18ba6c51aeffa674320dba3ac79299b7e12eeef834fe28547f9025e",
  conversionManifestSha256:
    "06dbb3b13868528689be1a1918b68fd5f51eacb85697c204cfbb9eea522219b4",
  dataSha256:
    "8c2e002caeab7a59c866e653f29be039bbbd78e2b6f9911658db82c9c39c86ee",
});
const fixed = season1SimulationSource;
const proposals = [
  {
    id: "runtime-read-binding-storage",
    sha256: "8bb715881ebbe78336d11460306421b136f215f451c0253817b14d3916e7c0fe",
    baseline: [
      "0002_world_v2_command_event_ledger",
      "0011_world_v2_current_commit_authorization",
      "0016_world_v2_opening_seed",
    ],
    dependencies: [],
    wrapsTransaction: false,
  },
  {
    id: "runtime-admission-publication",
    sha256: "d4b927c8562175a625c9548cc519608a1038c4d08377d95debb95d1906cf0ced",
    baseline: ["0002_world_v2_command_event_ledger"],
    dependencies: ["runtime-read-binding-storage"],
    wrapsTransaction: true,
  },
  {
    id: "season1-opening-simulation-source",
    sha256: "2b7b53b8438e07319f2318389aec76a6b9bbf72f09891aa48e956a3202477288",
    baseline: ["0016_world_v2_opening_seed"],
    dependencies: [
      "runtime-read-binding-storage",
      "runtime-admission-publication",
    ],
    wrapsTransaction: true,
  },
];
const packageRoot =
  "docs/reports/world-connection/season1-adr21-conversion/review-package";

// Deliberately empty in OS main until the actual reviewed World merge is registered.
export const season1SimulationInstallRegistration = null;

function check(condition, code) {
  if (!condition) throw new Error(code);
}

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`)
      .join(",")}}`;
  check(value !== undefined, "SEASON1_NONCANONICAL_EVIDENCE");
  return JSON.stringify(value);
}

function same(row, expected) {
  return (
    row && Object.entries(expected).every(([key, value]) => row[key] === value)
  );
}

async function inventory(sourceRoot, revision) {
  check(
    sourceRoot && path.isAbsolute(sourceRoot),
    "ABSOLUTE_WORLD_SOURCE_REQUIRED",
  );
  const git = async (...args) => {
    const { stdout } = await exec(
      "git",
      ["--no-replace-objects", "-C", sourceRoot, ...args],
      { encoding: "buffer", maxBuffer: 8 * 1024 * 1024 },
    );
    return stdout;
  };
  check(
    (await git("remote", "get-url", "origin")).toString().trim() === remote,
    "SEASON1_WORLD_ORIGIN_MISMATCH",
  );
  check(
    (await git("rev-parse", "HEAD")).toString().trim() === revision &&
      (await git("status", "--porcelain=v1", "--untracked-files=all"))
        .length === 0,
    "SEASON1_EXACT_CLEAN_WORLD_COMMIT_REQUIRED",
  );
  const read = async (relative, expected) => {
    const raw = await git("show", `${revision}:${relative}`);
    check(
      hash(raw) === expected,
      "SEASON1_PINNED_SOURCE_BYTES_MISMATCH:" + relative,
    );
    return raw.toString("utf8");
  };
  const baseline = JSON.parse(
    await read(fixed.baselinePath, fixed.baselineSha256),
  );
  check(
    baseline.production_publisher === "main-site-release-chain" &&
      baseline.world_repository_production_mutation === false &&
      baseline.migrations.length === 23,
    "SEASON1_WORLD_BASELINE_MISMATCH",
  );
  for (const entry of baseline.migrations) await read(entry.path, entry.sha256);
  const conversionManifest = await read(
    `${packageRoot}/conversion-manifest.json`,
    fixed.conversionManifestSha256,
  );
  const conversion = JSON.parse(conversionManifest);
  const simulationJsonl = await read(
    `${packageRoot}/season1-production-simulation.jsonl`,
    fixed.dataSha256,
  );
  check(
    same(conversion.scope, {
      season: 1,
      worldId: fixed.worldId,
      seedId: fixed.seedId,
      seedFingerprint: fixed.seedFingerprint,
    }) &&
      same(conversion.output, { records: 490, sha256: fixed.dataSha256 }) &&
      same(conversion.validation, {
        status: "PASS",
        countryCount: 70,
        categoriesPerCountry: 7,
      }),
    "SEASON1_CONVERSION_SCOPE_MISMATCH",
  );

  const baselineIds = new Set(
    baseline.migrations.map((item) => item.migration_id),
  );
  const seen = new Set();
  const steps = [];
  const bodies = [];
  for (const proposal of proposals) {
    const relative = `database/proposals/${proposal.id}.sql`;
    check(
      !baseline.migrations.some((item) => item.path === relative) &&
        proposal.baseline.every((dependency) => baselineIds.has(dependency)) &&
        proposal.dependencies.every((dependency) => seen.has(dependency)),
      "SEASON1_PROPOSAL_DEPENDENCY_MISMATCH",
    );
    const original = await read(relative, proposal.sha256);
    // Work with the exact pinned bytes. Detach only the two historically
    // self-transactional wrappers before fingerprinting their outer-transaction bodies.
    const standalone =
      /^(?<preamble>(?:--[^\n]*\n)*)begin;\n(?<body>[\s\S]*)commit;\n$/u.exec(
        original,
      );
    check(
      Boolean(standalone) === proposal.wrapsTransaction,
      "SEASON1_TRANSACTION_WRAPPER_MISMATCH",
    );
    const body = standalone
      ? standalone.groups.preamble + standalone.groups.body
      : original;
    check(
      !/^(?:begin|commit|rollback);\s*$/imu.test(body),
      "SEASON1_NESTED_TRANSACTION_BOUNDARY",
    );
    bodies.push(body);
    steps.push({
      id: proposal.id,
      path: relative,
      sourceSha256: proposal.sha256,
      bodySha256: hash(body),
      dependencies: proposal.dependencies,
      baselineDependencies: proposal.baseline,
      sourceTransactionWrapper: proposal.wrapsTransaction,
    });
    seen.add(proposal.id);
  }
  const candidate = {
    sourceCommit: revision,
    ...fixed,
    steps,
    transaction:
      "ONE_OS_OWNED_TRANSACTION_WITH_TARGET_H0_CATALOG_AND_LEDGER_GUARDS",
  };
  return { candidate, baseline, bodies, conversionManifest, simulationJsonl };
}

export async function loadSeason1SimulationExecutionSource(
  sourceRoot,
  revision,
) {
  check(
    commit.test(revision ?? ""),
    "FINAL_WORLD_INSTALL_REGISTRATION_MISSING",
  );
  const source = await inventory(sourceRoot, revision);
  return { ...source, candidateSha256: hash(canonical(source.candidate)) };
}

export async function reviewSeason1SimulationInstall(sourceRoot) {
  const { candidate } = await inventory(sourceRoot, fixed.reviewedHead);
  return {
    status: "REVIEW_ONLY",
    registerForProduction: false,
    transport: "UNAVAILABLE",
    pending: "WORLD_MERGE_AND_EXACT_INDEPENDENT_REVIEW_REQUIRED",
    candidate,
    candidateSha256: hash(canonical(candidate)),
  };
}

export function verifyRegisteredWorldSeason1Release(registration, world) {
  check(
    commit.test(registration?.mergedCommit ?? "") &&
      id(registration.worldReviewId) &&
      id(registration.worldReviewerId),
    "FINAL_WORLD_INSTALL_REGISTRATION_MISSING",
  );
  check(
    registration.worldReviewerId === worldReviewer.id,
    "FINAL_WORLD_REVIEWER_UNVERIFIED",
  );
  const { pull, reviews, reviewerPermission, main, mergeOnMain } = world ?? {};
  const review =
    Array.isArray(reviews) &&
    reviews
      .filter(
        (item) =>
          item.user?.id === registration.worldReviewerId &&
          ["APPROVED", "CHANGES_REQUESTED", "DISMISSED"].includes(item.state),
      )
      .at(-1);
  const comparedHead =
    mergeOnMain?.status === "identical"
      ? mergeOnMain.base_commit?.sha
      : mergeOnMain?.commits?.at(-1)?.sha;
  check(
    pull?.number === fixed.pullRequest &&
      pull.merged === true &&
      pull.state === "closed" &&
      pull.draft === false &&
      pull.merge_commit_sha === registration.mergedCommit &&
      pull.base?.ref === "main" &&
      pull.base.repo?.id === worldRepoId &&
      pull.head?.sha === fixed.reviewedHead &&
      pull.head.repo?.id === worldRepoId &&
      pull.user?.id &&
      pull.user.id !== registration.worldReviewerId &&
      review?.id === registration.worldReviewId &&
      review.state === "APPROVED" &&
      review.commit_id === fixed.reviewedHead &&
      Number.isFinite(Date.parse(review.submitted_at)) &&
      Date.parse(review.submitted_at) < Date.parse(pull.merged_at) &&
      review.user?.id === registration.worldReviewerId &&
      review.user.login === worldReviewer.login &&
      reviewerPermission?.user?.id === registration.worldReviewerId &&
      reviewerPermission.user.login === worldReviewer.login &&
      ["write", "maintain", "admin"].includes(reviewerPermission.permission) &&
      main?.name === "main" &&
      commit.test(main.commit?.sha ?? "") &&
      comparedHead === main.commit.sha &&
      mergeOnMain?.base_commit?.sha === registration.mergedCommit &&
      mergeOnMain.merge_base_commit?.sha === registration.mergedCommit &&
      ["identical", "ahead"].includes(mergeOnMain.status),
    "FINAL_WORLD_MERGE_OR_REVIEW_UNVERIFIED",
  );
}

/** Observations come from the protected OS release chain and independent
 * audited read-only session. This verifier emits a review result, not SQL. */
export async function verifySeason1SimulationInstallEvidence({
  sourceRoot,
  registration = season1SimulationInstallRegistration,
  world,
  os,
  manifest,
  target,
  operation = "install",
  now = Date.now(),
}) {
  check(
    ["install", "import"].includes(operation),
    "SEASON1_RELEASE_OPERATION_INVALID",
  );
  const installing = operation === "install";
  verifyRegisteredWorldSeason1Release(registration, world);
  const { candidate } = await inventory(sourceRoot, registration.mergedCommit);
  const candidateSha256 = hash(canonical(candidate));

  const protection = validateProtection(os?.environment, os?.branchPolicies, {
    environmentId,
  });
  const { run, approvals } = os ?? {};
  check(
    commit.test(registration.osCommit ?? "") &&
      registration.osCommit === os.mainCommit &&
      id(registration.dispatcherId) &&
      registration.dispatcherId !== ownerId &&
      id(run?.id) &&
      run.status === "in_progress" &&
      run.run_attempt === 1 &&
      run.repository?.id === osRepoId &&
      run.head_repository?.id === osRepoId &&
      run.head_sha === registration.osCommit &&
      run.head_branch === "main" &&
      run.event === "workflow_dispatch" &&
      registration.workflowPath ===
        ".github/workflows/release-world-v2-schema.yml" &&
      run.path === registration.workflowPath &&
      run.actor?.id === registration.dispatcherId &&
      run.triggering_actor?.id === registration.dispatcherId,
    "OS_PROTECTED_INSTALL_RUN_UNVERIFIED",
  );

  check(
    manifest &&
      Object.keys(manifest).length === 15 &&
      same(manifest, {
        purpose: installing
          ? "INSTALL_SEASON1_SIMULATION_SCHEMA_ONLY"
          : "IMPORT_SEASON1_SIMULATION_SOURCE_ONLY",
        candidateSha256,
        repository: osRepo,
        installCommit: registration.osCommit,
        environmentId,
        protection,
      }) &&
      [
        manifest.targetSha256,
        manifest.catalogSha256,
        manifest.postInstallCatalogSha256,
        manifest.targetReceiptSha256,
        manifest.renderedTransactionSha256,
      ].every((value) => hex.test(value ?? "")) &&
      typeof manifest.rollbackRef === "string" &&
      manifest.rollbackRef.length > 0 &&
      validExpiry(manifest.expiresAt, now),
    "SEASON1_INSTALL_MANIFEST_INVALID_OR_EXPIRED",
  );
  const manifestSha256 = hash(canonical(manifest));
  const relevant = approvals?.filter((event) =>
    event.environments?.some(
      (env) => env.id === environmentId && env.name === "supabase-production",
    ),
  );
  check(
    registration.authorizedManifestSha256 === manifestSha256 &&
      run.display_title ===
        `Season 1 490 ${installing ? "installation" : "import"} ${manifestSha256}` &&
      relevant?.length === 1 &&
      relevant[0].state === "approved" &&
      relevant[0].user?.id === ownerId,
    "SEASON1_EXACT_NATIVE_APPROVAL_UNVERIFIED",
  );

  const disallowed = new Set([
    "postgres",
    "supabase_admin",
    "supabase_auth_admin",
    "service_role",
    "anon",
    "authenticated",
    "world_v2_admission_owner",
    "world_v2_admission_release",
  ]);
  const roles = [target?.installer, target?.reader];
  check(
    roles.every(
      (role) =>
        login.test(role?.name ?? "") &&
        !disallowed.has(role.name) &&
        hex.test(role.bindingSha256 ?? "") &&
        role.verified === true &&
        role.elevated === false,
    ) &&
      roles[0].name === registration.installerRole &&
      roles[1].name === registration.readerRole &&
      roles[0].bindingSha256 === registration.installerBindingSha256 &&
      roles[1].bindingSha256 === registration.readerBindingSha256 &&
      roles[0].name !== roles[1].name &&
      roles[0].bindingSha256 !== roles[1].bindingSha256 &&
      manifest.installer === roles[0].name &&
      manifest.reader === roles[1].name &&
      roles[0].canApplyExactTransaction === true &&
      roles[1].readOnly === true &&
      roles[1].canWrite === false,
    "SEASON1_INSTALLER_OR_INDEPENDENT_READER_UNVERIFIED",
  );
  const { targetReceiptSha256, ...observedTarget } = target ?? {};
  check(
    same(target, {
      projectRef: fixed.projectRef,
      database: fixed.database,
      tlsHost: fixed.tlsHost,
      tlsVerified: true,
      targetSha256: manifest.targetSha256,
      catalogSha256: installing
        ? manifest.catalogSha256
        : manifest.postInstallCatalogSha256,
      worldId: fixed.worldId,
      seedId: fixed.seedId,
      seedFingerprint: fixed.seedFingerprint,
      worldVersion: "0",
      eventSequence: "0",
      admitted: false,
      clockStarted: false,
      catalogState: installing
        ? "EXACT_READY_FOR_ORDERED_INSTALL"
        : "EXACT_INSTALLED_FOR_IMPORT",
    }) &&
      targetReceiptSha256 === manifest.targetReceiptSha256 &&
      hash(canonical(observedTarget)) === manifest.targetReceiptSha256 &&
      canonical(target.proposals) ===
        canonical(
          candidate.steps.map(({ id }) => ({
            id,
            state: installing ? "ABSENT" : "INSTALLED_EXACT",
          })),
        ) &&
      same(target.transaction, {
        sha256: manifest.renderedTransactionSha256,
        guardH0AndCatalog: true,
        lockAndLedgerAtomic: true,
        independentPostInstallRequired: true,
        expectedPostInstallCatalogSha256: manifest.postInstallCatalogSha256,
      }),
    "SEASON1_TARGET_H0_OR_TRANSACTION_EVIDENCE_UNVERIFIED",
  );
  return {
    status: "EVIDENCE_MATCHED_REVIEW_ONLY",
    transport: "UNAVAILABLE",
    manifestSha256,
    candidateSha256,
    independentPostInstallReadback: "REQUIRED",
    install: false,
  };
}
