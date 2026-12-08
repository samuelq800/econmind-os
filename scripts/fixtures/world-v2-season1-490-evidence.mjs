/** Synthetic GitHub evidence. Never a production registration. */
import { createHash } from "node:crypto";
import { season1ForwardChecks } from "../world-v2-season1-forward-review.mjs";
import { validateProtection } from "../check-world-v2-season1-install-protection.mjs";
export const hash = (text) => createHash("sha256").update(text).digest("hex");
function normalized(value) {
  if (Array.isArray(value)) return value.map(normalized);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, normalized(value[key])]),
  );
}
export const digest = (value) => hash(JSON.stringify(normalized(value)));
export function season1ReviewFixture(
  sourceRoot,
  { candidate, candidateSha256 },
  reviewedHead = "7".repeat(40),
) {
  const head = candidate.sourceCommit;
  const osCommit = "d".repeat(40);
  const workflowPath = ".github/workflows/release-world-v2-schema.yml";
  const worldReviewId = 261133;
  const worldReviewer = { id: 134145263, login: "Lagesan" };
  const worldReviewerId = worldReviewer.id;
  const dispatcherId = 261199;
  const owner = { id: 258837680, login: "samuelq800" };
  const osRepo = { id: 1308370230 };
  const worldRepo = { id: 1360383200, owner };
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
  const pullRequest = 999;
  const historicalMerge = "86d258f14aa0da1b6c1237ebcc19f2ac926902ef";
  const governanceMerge = "6769c1e00e8afb58825cff0c5e5a447e40091aa9";
  const historicalReview = {
    id: 6214043761,
    state: "APPROVED",
    commit_id: "2ffc365c161f0f30dd832b056ed1431ce10adf83",
    submitted_at: "2026-12-07T00:01:28Z",
  };
  const history = {
    number: 222,
    merged: true,
    merge_commit_sha: historicalMerge,
    merged_at: "2026-12-07T00:01:01Z",
  };
  const record = {
    schema_version: "P0_FORWARD_CORRECTION-1",
    original_pull_request: 222,
    original_merge_commit: historicalMerge,
    original_merged_at: history.merged_at,
    historical_late_approvals: [
      [
        historicalReview.id,
        historicalReview.commit_id,
        historicalReview.submitted_at,
      ],
    ],
    implementation: ["synthetic whole runtime scope"],
    sql: ["synthetic immutable SQL scope"],
    data_digests: ["synthetic pinned package"],
    permission_diff: ["synthetic access scope"],
    required_checks: season1ForwardChecks,
  };
  const scopeBytes = JSON.stringify(record);
  const scopeSha256 = hash(scopeBytes);
  const tree = { sha: "8".repeat(40) };
  const world = {
    pull: {
      number: pullRequest,
      merged: true,
      draft: false,
      state: "closed",
      merge_commit_sha: head,
      merged_at: "2026-12-06T12:00:00.000Z",
      user: owner,
      head: { repo: worldRepo, sha: reviewedHead },
      base: { ref: "main", repo: worldRepo },
    },
    reviews: [
      {
        id: worldReviewId,
        user: worldReviewer,
        commit_id: reviewedHead,
        submitted_at: "2026-12-06T11:59:00.000Z",
        state: "APPROVED",
        body: `Forward-Correction-Scope-SHA256: ${scopeSha256}`,
      },
    ],
    scope: {
      encoding: "base64",
      path: `docs/governance/forward-corrections/${pullRequest}.json`,
      content: Buffer.from(scopeBytes).toString("base64"),
    },
    timeline: [
      {
        event: "review_requested",
        actor: owner,
        requested_reviewer: worldReviewer,
        created_at: "2026-12-06T11:00:00.000Z",
      },
    ],
    checks: season1ForwardChecks.map((name) => ({
      name,
      head_sha: reviewedHead,
      app: { slug: "github-actions" },
      status: "completed",
      conclusion: "success",
      completed_at: "2026-12-06T11:58:00.000Z",
    })),
    headCommit: { sha: reviewedHead, tree },
    finalCommit: { sha: head, tree: { ...tree } },
    governance: {
      status: "ahead",
      base_commit: { sha: governanceMerge },
      merge_base_commit: { sha: governanceMerge },
    },
    history,
    historicalReviews: [historicalReview],
    reviewerPermission: { permission: "write", user: worldReviewer },
    main: { name: "main", commit: { sha: head } },
    mergeOnMain: {
      status: "identical",
      base_commit: { sha: head },
      merge_base_commit: { sha: head },
    },
  };
  const target = {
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
    proposals: candidate.steps.map(({ id }) => ({ id, state: "ABSENT" })),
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
      transport: {
        mode: "direct",
        host: candidate.tlsHost,
        port: "5432",
        projectRef: candidate.projectRef,
        database: candidate.database,
      },
      mergedCommit: head,
      forwardCorrection: { pullRequest, reviewedHead, scopeSha256 },
      worldReviewId,
      worldReviewerId,
      osCommit,
      workflowPath,
      dispatcherId,
      authorizedManifestSha256,
      installerRole: target.installer.name,
      readerRole: target.reader.name,
      installerBindingSha256: target.installer.bindingSha256,
      readerBindingSha256: target.reader.bindingSha256,
    },
  };
}
