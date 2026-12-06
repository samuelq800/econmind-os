import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { test } from "node:test";
import {
  reviewSeason1SimulationInstall,
  verifySeason1SimulationInstallEvidence,
} from "./world-v2-season1-490-install-review.mjs";
import { validateProtection } from "./check-world-v2-season1-install-protection.mjs";

const sourceRoot = process.env.WORLD_V2_RELEASE_SOURCE_ROOT;
const root = new URL("../", import.meta.url);
const renderer = "scripts/render-world-v2-release-query.mjs";
const orderedProposals = [
  "runtime-read-binding-storage",
  "runtime-admission-publication",
  "season1-opening-simulation-source",
];
const hash = (text) => createHash("sha256").update(text).digest("hex");
function normalized(value) {
  if (Array.isArray(value)) return value.map(normalized);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, normalized(value[key])]),
  );
}
const digest = (value) => hash(JSON.stringify(normalized(value)));

test("existing release renderer reviews the exact World bytes in dependency order and emits metadata only", async () => {
  const inspected = await reviewSeason1SimulationInstall(sourceRoot);
  const report = JSON.parse(
    execFileSync(process.execPath, [renderer, "--review-season1-simulation"], {
      cwd: root,
    }),
  );
  assert.deepEqual(report, inspected);
  assert.equal(report.status, "REVIEW_ONLY");
  assert.equal(report.registerForProduction, false);
  assert.equal(report.transport, "UNAVAILABLE");
  assert.equal(
    report.candidate.sourceCommit,
    "2ffc365c161f0f30dd832b056ed1431ce10adf83",
  );
  assert.deepEqual(
    report.candidate.steps.map((step) => step.id),
    orderedProposals,
  );
  assert.deepEqual(
    report.candidate.steps.map((step) => step.sourceTransactionWrapper),
    [false, true, true],
  );
  assert.deepEqual(
    report.candidate.steps.map((step) => step.bodySha256),
    [
      "8bb715881ebbe78336d11460306421b136f215f451c0253817b14d3916e7c0fe",
      "0a82a9aa7e8659910f96ca73321f75133534f76c0ac4a7b4637b5df349c30eb0",
      "a4e59f8ea5b403e55b51a35218d524de3e8a610a33093d6dd18b608353e8954c",
    ],
  );
  assert.equal(
    report.candidate.steps[2].sourceSha256,
    "2b7b53b8438e07319f2318389aec76a6b9bbf72f09891aa48e956a3202477288",
  );
  assert(!Object.hasOwn(report, "query") && !Object.hasOwn(report, "sql"));
  assert(report.candidate.steps.every((step) => !Object.hasOwn(step, "sql")));
  assert.throws(
    () =>
      execFileSync(
        process.execPath,
        [
          renderer,
          "--review-season1-simulation",
          "--sql-output",
          "/tmp/unused",
        ],
        { cwd: root, stdio: "pipe" },
      ),
    /WORLD_V2_RELEASE_RENDER_ARGUMENTS_INVALID/u,
  );
  assert.throws(
    () =>
      execFileSync(
        process.execPath,
        [
          renderer,
          "--mode",
          "apply",
          "--output",
          "/tmp/unused",
          "--expectation-output",
          "/tmp/unused-expectation",
        ],
        { cwd: root, stdio: "pipe" },
      ),
    /WORLD_V2_RELEASE_SOURCE_COMMIT_MISMATCH/u,
  );
  await assert.rejects(
    reviewSeason1SimulationInstall(root.pathname),
    /SEASON1_WORLD_ORIGIN_MISMATCH/u,
  );
});

test("the actual unregistered production candidate stops before looking for transport or target evidence", async () => {
  await assert.rejects(
    verifySeason1SimulationInstallEvidence({ sourceRoot }),
    /FINAL_WORLD_INSTALL_REGISTRATION_MISSING/u,
  );
});

async function fixture() {
  const { candidate, candidateSha256 } =
    await reviewSeason1SimulationInstall(sourceRoot);
  const head = candidate.sourceCommit;
  const osCommit = "d".repeat(40);
  const workflowPath = ".github/workflows/release-world-v2-schema.yml";
  const worldReviewId = 261133;
  const worldReviewer = { id: 134145263, login: "Lagesan" };
  const worldReviewerId = worldReviewer.id;
  const dispatcherId = 261199;
  const owner = { id: 258837680, login: "samuelq800" };
  const osRepo = { id: 1308370230 };
  const worldRepo = { id: 1360383200 };
  const runId = 261222;
  const environment = {
    name: "supabase-production",
    id: 29683682828,
    can_admins_bypass: false,
    deployment_branch_policy: {
      protected_branches: false,
      custom_branch_policies: true,
    },
    protection_rules: [
      { id: 75361182, type: "branch_policy" },
      {
        id: 75361138,
        type: "required_reviewers",
        prevent_self_review: true,
        reviewers: [{ type: "User", reviewer: owner }],
      },
    ],
  };
  const branchPolicies = {
    total_count: 1,
    branch_policies: [{ id: 69637180, name: "main", type: "branch" }],
  };
  const world = {
    pull: {
      number: 222,
      merged: true,
      draft: false,
      state: "closed",
      merge_commit_sha: head,
      user: owner,
      head: { repo: worldRepo, sha: head },
      base: { ref: "main", repo: worldRepo },
    },
    reviews: [
      {
        id: worldReviewId,
        user: worldReviewer,
        commit_id: head,
        state: "APPROVED",
      },
    ],
    reviewerPermission: { permission: "write", user: worldReviewer },
    main: { name: "main", commit: { sha: head } },
    mergeOnMain: {
      status: "identical",
      base_commit: { sha: head },
      merge_base_commit: { sha: head },
    },
  };
  const target = {
    runId,
    projectRef: candidate.projectRef,
    database: candidate.database,
    tlsHost: candidate.tlsHost,
    tlsVerified: true,
    targetSha256: "a".repeat(64),
    catalogSha256: "b".repeat(64),
    worldId: candidate.worldId,
    seedId: candidate.seedId,
    seedFingerprint: candidate.seedFingerprint,
    worldVersion: "0",
    eventSequence: "0",
    admitted: false,
    clockStarted: false,
    catalogState: "EXACT_READY_FOR_ORDERED_INSTALL",
    proposals: orderedProposals.map((id) => ({ id, state: "ABSENT" })),
    installer: {
      name: "simulation_install_test",
      verified: true,
      elevated: false,
      bindingSha256: "c".repeat(64),
      canApplyExactTransaction: true,
    },
    reader: {
      name: "simulation_reader_test",
      verified: true,
      elevated: false,
      bindingSha256: "d".repeat(64),
      readOnly: true,
      canWrite: false,
    },
    transaction: {
      sha256: "e".repeat(64),
      guardH0AndCatalog: true,
      lockAndLedgerAtomic: true,
      independentPostInstallRequired: true,
      expectedPostInstallCatalogSha256: "f".repeat(64),
    },
  };
  const manifest = {
    purpose: "INSTALL_SEASON1_SIMULATION_SCHEMA_ONLY",
    candidateSha256,
    repository: "samuelq800/econmind-os",
    installCommit: osCommit,
    environmentId: environment.id,
    runId,
    protection: validateProtection(environment, branchPolicies, {
      environmentId: environment.id,
    }),
    targetSha256: target.targetSha256,
    catalogSha256: target.catalogSha256,
    targetReceiptSha256: digest(target),
    renderedTransactionSha256: target.transaction.sha256,
    postInstallCatalogSha256:
      target.transaction.expectedPostInstallCatalogSha256,
    installer: target.installer.name,
    reader: target.reader.name,
    rollbackRef: "fixture-reversal",
    expiresAt: "2026-12-06T14:00:00.000Z",
  };
  const authorizedManifestSha256 = digest(manifest);
  const os = {
    environment,
    branchPolicies,
    mainCommit: osCommit,
    run: {
      id: runId,
      status: "in_progress",
      run_attempt: 1,
      repository: osRepo,
      head_repository: osRepo,
      head_sha: osCommit,
      head_branch: "main",
      event: "workflow_dispatch",
      path: workflowPath,
      actor: { id: dispatcherId },
      triggering_actor: { id: dispatcherId },
      display_title: `Season 1 490 installation ${authorizedManifestSha256}`,
    },
    approvals: [
      {
        environments: [{ id: environment.id, name: environment.name }],
        state: "approved",
        user: owner,
      },
    ],
  };
  return {
    sourceRoot,
    now: Date.parse("2026-12-06T13:00:00.000Z"),
    world,
    os,
    manifest,
    target: { ...target, targetReceiptSha256: manifest.targetReceiptSha256 },
    registration: {
      mergedCommit: head,
      worldReviewId,
      worldReviewerId,
      osCommit,
      workflowPath,
      dispatcherId,
      authorizedManifestSha256,
    },
  };
}

test("synthetic matching observations yield review evidence only, with independent post-install readback required", async () => {
  const result = await verifySeason1SimulationInstallEvidence(await fixture());
  assert.equal(result.status, "EVIDENCE_MATCHED_REVIEW_ONLY");
  assert.equal(result.install, false);
  assert.equal(result.transport, "UNAVAILABLE");
  assert.equal(result.independentPostInstallReadback, "REQUIRED");
});

for (const [name, change, code] of [
  [
    "GitHub preview merge SHA",
    (f) => {
      f.world.pull.merged = false;
    },
    /FINAL_WORLD_MERGE_OR_REVIEW_UNVERIFIED/u,
  ],
  [
    "World approval on the previous review pin",
    (f) => {
      f.world.reviews[0].commit_id = "bf5592f770963d647675432d62cc20b21b94846b";
    },
    /FINAL_WORLD_MERGE_OR_REVIEW_UNVERIFIED/u,
  ],
  [
    "another World writer registered in place of the delegated reviewer",
    (f) => {
      const user = { id: 261177, login: "other-reviewer" };
      f.registration.worldReviewerId = user.id;
      f.world.reviews[0].user = user;
      f.world.reviewerPermission.user = user;
    },
    /FINAL_WORLD_REVIEWER_UNVERIFIED/u,
  ],
  [
    "later World changes requested",
    (f) => {
      f.world.reviews.push({
        ...f.world.reviews[0],
        state: "CHANGES_REQUESTED",
      });
    },
    /FINAL_WORLD_MERGE_OR_REVIEW_UNVERIFIED/u,
  ],
  [
    "World merge outside main",
    (f) => {
      f.world.main.commit.sha = "0".repeat(40);
    },
    /FINAL_WORLD_MERGE_OR_REVIEW_UNVERIFIED/u,
  ],
  [
    "administrator bypass",
    (f) => {
      f.os.environment.can_admins_bypass = true;
    },
    /ENVIRONMENT_PROTECTION_UNVERIFIED/u,
  ],
  [
    "unregistered run path",
    (f) => {
      f.os.run.path = ".github/workflows/ci.yml";
    },
    /OS_PROTECTED_INSTALL_RUN_UNVERIFIED/u,
  ],
  [
    "self-triggering reviewer",
    (f) => {
      f.os.run.triggering_actor.id = 258837680;
    },
    /OS_PROTECTED_INSTALL_RUN_UNVERIFIED/u,
  ],
  [
    "missing native approval",
    (f) => {
      f.os.approvals = [];
    },
    /SEASON1_EXACT_NATIVE_APPROVAL_UNVERIFIED/u,
  ],
  [
    "changed release checksum",
    (f) => {
      f.manifest.renderedTransactionSha256 = "2".repeat(64);
    },
    /SEASON1_EXACT_NATIVE_APPROVAL_UNVERIFIED/u,
  ],
  [
    "expired manifest",
    (f) => {
      f.now = Date.parse("2026-12-07T00:00:00Z");
    },
    /SEASON1_INSTALL_MANIFEST_INVALID_OR_EXPIRED/u,
  ],
  [
    "privileged audit login",
    (f) => {
      f.target.reader.canWrite = true;
    },
    /SEASON1_INSTALLER_OR_INDEPENDENT_READER_UNVERIFIED/u,
  ],
  [
    "shared installer and auditor",
    (f) => {
      f.target.reader.name = f.target.installer.name;
    },
    /SEASON1_INSTALLER_OR_INDEPENDENT_READER_UNVERIFIED/u,
  ],
  [
    "advanced H0",
    (f) => {
      f.target.eventSequence = "1";
    },
    /SEASON1_TARGET_H0_OR_TRANSACTION_EVIDENCE_UNVERIFIED/u,
  ],
  [
    "unverified TLS",
    (f) => {
      f.target.tlsVerified = false;
    },
    /SEASON1_TARGET_H0_OR_TRANSACTION_EVIDENCE_UNVERIFIED/u,
  ],
  [
    "unbound transaction",
    (f) => {
      f.target.transaction.lockAndLedgerAtomic = false;
    },
    /SEASON1_TARGET_H0_OR_TRANSACTION_EVIDENCE_UNVERIFIED/u,
  ],
]) {
  test(`rejects ${name}`, async () => {
    const evidence = await fixture();
    change(evidence);
    await assert.rejects(
      verifySeason1SimulationInstallEvidence(evidence),
      code,
    );
  });
}
