// Pure synthetic fixture only. No GitHub, DB, credential, SQL renderer, or
// external action. Exact official protection/run/approval primitives are
// extracted unchanged for this local source review, not copied into production.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  canonical,
  FIXED as fixed,
} from "../../scripts/season1-dual-admin-atomic-import.mjs";
import { validateProtection } from "../../scripts/check-world-v2-season1-install-protection.mjs";
import {
  verifySeason1NativeRun,
  verifySeason1NativeApproval,
} from "../../scripts/world-v2-season1-490-install-review.mjs";
import { pair } from "../../scripts/preopen-recovery/session.mjs";
import {
  parseContinuousSuccessorReview,
  buildReviewPins,
  verifyBoundTransactionReview,
  verifyCompletedBReview,
  verifyFreshBObservationReview,
  verifyNativeContextReview,
  verifyWorldSourceReviewLineage,
  verifyPriorBLineageReview,
  inspectContinuousSuccessorGithubReview,
} from "../../scripts/c-continuous-successor-context-review.mjs";
const H = (x) => x.repeat(64),
  G = (x) => x.repeat(40),
  sha = (x) => createHash("sha256").update(x).digest("hex");
const now = Date.parse("2030-01-01T00:00:00.000Z"),
  T = (ms) => new Date(now + ms).toISOString();
const world = "WORLD_POSTWAR_GCU_OPENING_20261029_V1";
const families = [
  "DAILY_SETTLEMENT",
  "INDUSTRY_WORK",
  "INDUSTRY_WAGE",
  "SOCIAL_MATCH",
  "BENEFICIAL_RENT",
  "TRADE_DELIVERY",
];
const checks = {
  411: [
    "Continuous owner and due review (isolated)",
    "V09 PostgreSQL candidate",
    "Continuous atomic Industry registration review",
    "PREOPEN epoch owner and fresh C source review",
  ],
  412: ["V09 PostgreSQL candidate", "Social day-zero exact tick (review only)"],
  414: [
    "V09 PostgreSQL candidate",
    "Continuous owner and due review (isolated)",
    "PREOPEN epoch owner and fresh C source review",
  ],
  416: ["PREOPEN epoch owner and fresh C source review"],
};
const environment = {
  name: "supabase-production",
  id: fixed.envId,
  can_admins_bypass: false,
  deployment_branch_policy: {
    protected_branches: false,
    custom_branch_policies: true,
  },
  protection_rules: [
    {
      id: 1,
      type: "required_reviewers",
      prevent_self_review: true,
      reviewers: [
        {
          type: "User",
          reviewer: { id: fixed.reviewerId, login: "samuelq800" },
        },
      ],
    },
    { id: 2, type: "branch_policy" },
  ],
};
const policies = {
  total_count: 1,
  branch_policies: [{ id: 3, name: "main", type: "branch" }],
};
const protection = validateProtection(environment, policies, {
  environmentId: fixed.envId,
});
const familyVerifiers = Object.fromEntries(families.map((f) => [f, H("a")]));
const p = Object.fromEntries(
  [
    "target",
    "ticket",
    "clock",
    "catalog",
    "catalogHelper",
    "sourceFenceHelper",
    "predecessor",
    "liveSessions",
    "stage",
    "familyGate",
    "industryScope",
    "industryWrapper",
    "lateWriteGuard",
    "sourceChangeGuard",
  ].map((k) => [k, H("b")]),
);
const syntheticPriorOuter = canonical({
  purpose: "SYNTHETIC_B_OUTER_NOT_AUTHORITY",
  revision: "fixture-only",
});
const intent = {
  osCommit: G("a"),
  worldCommit: G("c"),
  protection,
  expiresAt: T(1200000),
  worldId: world,
  registrationRef: "SYNTHETIC_C_REVIEW",
  b: {
    runId: "100",
    outerManifestSha256: sha(syntheticPriorOuter),
    osCommit: G("d"),
    worldCommit: G("e"),
    readbackSha256: H("d"),
    preopenRef: "SYNTHETIC_B_REVIEW",
    authorityEpoch: "1",
    bindingSha256: H("e"),
    capacitySha256: H("f"),
    targetSha256: p.target,
    admissionRef: "SYNTHETIC_ADMISSION",
    openingBatchId: "SYNTHETIC_BATCH",
    holderId: "SYNTHETIC_HOLDER",
    writerSessionSha256: H("a"),
    epochReceiptSha256: H("b"),
    authorityUntil: T(2400000),
  },
  pins: { ...p, sourceRevision: "5", industryCount: "1", familyVerifiers },
  familyEvidence: Object.fromEntries(
    families.map((f) => [
      f,
      {
        issuerBindingSha256: H("a"),
        originalRegisterSha256: H("b"),
        custodyReadbackSha256: H("c"),
        verifierSha256: familyVerifiers[f],
        independentReviewSha256: H("d"),
      },
    ]),
  ),
  wagePins: Object.fromEntries(
    [
      "publisher",
      "cutoff",
      "source",
      "link",
      "ownerSource",
      "ownerLink",
      "capture",
      "drain",
      "stage",
      "reader",
    ].map((k) => [k, k === "stage" ? p.stage : H("c")]),
  ),
  scopeApprovalSha256: H("e"),
  sourceInventorySha256: H("f"),
  protectedJobReviewSha256: H("a"),
  executionBudgetMs: "15000",
  sourceReviews: Object.fromEntries(
    Object.keys(checks).map((n) => [
      n,
      {
        head: G("a"),
        mergeCommit: G("b"),
        authorId: String(fixed.dispatcherId),
      },
    ]),
  ),
};
function fixtureBoundSql(i) {
  const nativeIntentCanonical = canonical(i);
  return Buffer.from(
    "SYNTHETIC REVIEW-ONLY SQL " +
      canonical({
        ...i.pins,
        nativeIntentCanonical,
        nativeIntentSha256: sha(nativeIntentCanonical),
      }),
    "utf8",
  );
}
function outer(i) {
  const inner = sha(canonical(i));
  return {
    schemaVersion: "season1-native-continuous-successor-review-v1",
    purpose: "REGISTER_WORLD_SEASON1_NATIVE_CONTINUOUS_SUCCESSOR_NO_START",
    intent: i,
    intentSha256: inner,
    boundSqlSha256: sha(fixtureBoundSql(i)),
  };
}
function parsed(o) {
  const raw = canonical(o);
  return parseContinuousSuccessorReview(raw, sha(raw), { now });
}
const o = outer(intent),
  m = parsed(o),
  digest = sha(canonical(o));
// The actual B manifest validator is not exercised here; this fixture only verifies its call/byte/intent binding.
const natives = {
  fixed,
  validateProtection,
  verifySeason1NativeRun,
  verifySeason1NativeApproval,
  priorRaw: syntheticPriorOuter,
  validateSuccessorOuter: (raw, digest, created) => {
    assert.equal(raw, syntheticPriorOuter);
    assert.equal(digest, sha(raw));
    assert.equal(created, now - 60000);
    return {
      recovery: {
        i: {
          osCommit: intent.b.osCommit,
          worldCommit: intent.b.worldCommit,
          authorityEpoch: intent.b.authorityEpoch,
          capacityBindingSha256: intent.b.capacitySha256,
          registrationRef: intent.b.preopenRef,
          holderId: intent.b.holderId,
          authorityUntil: intent.b.authorityUntil,
        },
      },
    };
  },
};
const reviewPins = buildReviewPins(m);
assert.equal(reviewPins.nativeIntentSha256, o.intentSha256);
assert.equal(reviewPins.nativeIntentCanonical, canonical(m.intent));
assert.equal(
  sha(reviewPins.nativeIntentCanonical),
  reviewPins.nativeIntentSha256,
);
assert.deepEqual(
  JSON.parse(reviewPins.nativeIntentCanonical).pins,
  m.intent.pins,
);
assert.equal(Object.hasOwn(reviewPins, "nativeManifest"), false);
assert.notEqual(reviewPins.nativeIntentSha256, digest);
assert.equal(fixtureBoundSql(intent).includes(digest), false);
assert.equal(
  verifyBoundTransactionReview(m, digest, fixtureBoundSql(intent)).canRegister,
  false,
);
let negative = 0;
const denies = (fn, pattern) => {
  assert.throws(fn, pattern);
  negative++;
};
denies(() => parsed({ ...o, intentSha256: H("f") }), /INNER_DIGEST/);
denies(
  () =>
    verifyBoundTransactionReview(
      m,
      digest,
      Buffer.concat([fixtureBoundSql(intent), Buffer.from(" ")]),
    ),
  /EXACT_BOUND_TRANSACTION_SHA/,
);
denies(
  () =>
    verifyBoundTransactionReview(m, o.intentSha256, fixtureBoundSql(intent)),
  /PARSED_OUTER_DIGEST_REQUIRED/,
);
denies(
  () => verifyBoundTransactionReview(o, digest, fixtureBoundSql(intent)),
  /PARSED_OUTER_DIGEST_REQUIRED/,
);
for (const field of ["nativeIntentSha256", "nativeIntentCanonical"]) {
  denies(() => {
    const x = structuredClone(intent);
    x.pins[field] = H("a");
    return parsed(outer(x));
  }, /EXACT_416_PINS/);
}

denies(
  () =>
    parseContinuousSuccessorReview(canonical(o), H("a"), { canonical, now }),
  /OUTER_DIGEST/,
);
denies(() => {
  const x = structuredClone(intent);
  x.pins.nativeManifest = H("a");
  return parsed(outer(x));
}, /EXACT_416_PINS/);
denies(() => {
  const x = structuredClone(intent);
  delete x.familyEvidence.TRADE_DELIVERY;
  return parsed(outer(x));
}, /SIX_DOMAIN_EVIDENCE/);
denies(() => {
  const x = structuredClone(intent);
  delete x.familyEvidence.SOCIAL_MATCH.issuerBindingSha256;
  return parsed(outer(x));
}, /DOMAIN_OWNER_OR_ORIGINAL_SOCIAL_MATCH/);
denies(() => {
  const x = structuredClone(intent);
  delete x.familyEvidence.DAILY_SETTLEMENT.originalRegisterSha256;
  return parsed(outer(x));
}, /DOMAIN_OWNER_OR_ORIGINAL_DAILY_SETTLEMENT/);
denies(() => {
  const x = structuredClone(intent);
  delete x.b.epochReceiptSha256;
  return parsed(outer(x));
}, /PRIOR_B_BINDING/);
denies(() => {
  const x = structuredClone(intent);
  x.expiresAt = T(-1);
  return parsed(outer(x));
}, /EXPIRY/);
denies(() => buildReviewPins(o), /PARSED_MANIFEST_REQUIRED/);
const actor = { id: fixed.dispatcherId },
  repo = { id: 1308370230 };
const BRun = {
  id: 100,
  created_at: T(-60000),
  status: "completed",
  conclusion: "success",
  run_attempt: 1,
  repository: repo,
  head_repository: repo,
  head_sha: intent.b.osCommit,
  head_branch: "main",
  event: "workflow_dispatch",
  path: ".github/workflows/recover-consumed-preopen-claim-successor.yml",
  actor,
  triggering_actor: actor,
  display_title:
    "Season 1 consumed PREOPEN claim successor " + intent.b.outerManifestSha256,
};
const approvals = [
  {
    state: "approved",
    user: { id: fixed.reviewerId },
    environments: [{ id: fixed.envId, name: "supabase-production" }],
  },
];
assert.equal(verifyCompletedBReview(m, BRun, approvals, natives), true);
denies(
  () =>
    verifyCompletedBReview(m, BRun, approvals, {
      priorRaw: syntheticPriorOuter,
    }),
  /SUCCESSOR_NATIVE_AUTHORITY_HOLD/,
);
denies(
  () =>
    verifyCompletedBReview(
      m,
      { ...BRun, path: ".github/workflows/release-world-v2-schema.yml" },
      approvals,
      natives,
    ),
  /PRIOR_B_NATIVE_RUN/,
);
denies(
  () =>
    verifyCompletedBReview(
      m,
      { ...BRun, conclusion: "failure" },
      approvals,
      natives,
    ),
  /PRIOR_B_NATIVE_RUN/,
);
denies(
  () => verifyCompletedBReview(m, BRun, [], natives),
  /NATIVE_APPROVAL_UNVERIFIED/,
);
denies(
  () =>
    verifyCompletedBReview(m, BRun, approvals, {
      ...natives,
      priorRaw: "different bytes",
    }),
  /PRIOR_B_OUTER_BYTES/,
);
denies(
  () =>
    verifyCompletedBReview(m, BRun, approvals, {
      ...natives,
      validateSuccessorOuter: () => ({
        recovery: { i: { worldCommit: G("f") } },
      }),
    }),
  /PRIOR_B_SIGNED_INTENT_BINDING/,
);
const comparison = (from, to) => ({
  base_commit: { sha: from },
  merge_base_commit: { sha: from },
  behind_by: 0,
  status: "ahead",
  total_commits: 1,
  ahead_by: 1,
  commits: [{ sha: to }],
});
assert.equal(
  verifyPriorBLineageReview(m, {
    osCompare: comparison(intent.b.osCommit, intent.osCommit),
    worldCompare: comparison(intent.b.worldCommit, intent.worldCommit),
  }),
  true,
);
denies(
  () =>
    verifyPriorBLineageReview(m, {
      osCompare: comparison(intent.b.osCommit, G("f")),
      worldCompare: comparison(intent.b.worldCommit, intent.worldCommit),
    }),
  /PRIOR_B_CURRENT_MAIN_ANCESTRY/,
);
const b = intent.b;
const live = {
  readOnly: true,
  observedAt: T(-1000),
  targetSha256: b.targetSha256,
  worldId: world,
  preopenRef: b.preopenRef,
  authorityEpoch: b.authorityEpoch,
  bindingSha256: b.bindingSha256,
  capacitySha256: b.capacitySha256,
  admissionRef: b.admissionRef,
  openingBatchId: b.openingBatchId,
  holderId: b.holderId,
  writerSessionSha256: b.writerSessionSha256,
  epochReceiptSha256: b.epochReceiptSha256,
  leaseFence: b.authorityEpoch,
  leaseExpiresAt: T(25000),
  authorityUntil: b.authorityUntil,
  liveWriter: true,
  currentRegisteredTicketCount: "1",
  currentWriterLeaseCount: "1",
  cTicketCount: "0",
  clockBindingCount: "0",
  familyCount: "0",
  controlCount: "0",
  startCount: "0",
  hostReleaseCount: "0",
};
const common = {
  registration_ref: b.preopenRef,
  revision: "0",
  holder_id: b.holderId,
  fencing_token: b.authorityEpoch,
  acquired: T(-40000),
  renewed: T(-5000),
  expiry: T(25000),
};
const leaseRows = [
  [{ ...common, ordinal: "2" }],
  [{ ...common, observed: T(-1000), revoked: false }],
];
const dual = { pair, leaseRows };
assert.equal(verifyFreshBObservationReview(m, live, now, { leaseRows }), true);
const first = { ...common, acquired: common.renewed };
denies(
  () =>
    verifyFreshBObservationReview(m, live, now, {
      leaseRows: [
        [{ ...first, ordinal: "1" }],
        [{ ...first, observed: live.observedAt, revoked: false }],
      ],
    }),
  /EXACT_B_DUAL_READER_BINDING/,
);
denies(
  () => verifyFreshBObservationReview(m, live, now),
  /EXISTING_B_DUAL_READER_REQUIRED/,
);
denies(
  () =>
    verifyFreshBObservationReview(m, live, now, {
      pair,
      leaseRows: [[leaseRows[0][0]], [{ ...leaseRows[1][0], revoked: true }]],
    }),
  /RECOVERY_DUAL_READ/,
);
denies(
  () =>
    verifyFreshBObservationReview(m, live, now, {
      pair,
      leaseRows: [
        [leaseRows[0][0]],
        [{ ...leaseRows[1][0], holder_id: "OTHER" }],
      ],
    }),
  /RECOVERY_DUAL_READ/,
);
denies(
  () =>
    verifyFreshBObservationReview(
      m,
      { ...live, leaseExpiresAt: T(24000) },
      now,
      dual,
    ),
  /EXACT_B_DUAL_READER_BINDING/,
);
for (const [delta, pattern] of [
  [{ currentRegisteredTicketCount: "0" }, /B_TICKET_LEASE_RECEIPT/],
  [{ currentWriterLeaseCount: "0" }, /B_TICKET_LEASE_RECEIPT/],
  [{ epochReceiptSha256: "" }, /B_LIVE_PIN_epochReceiptSha256/],
  [{ leaseExpiresAt: T(1000) }, /B_TICKET_LEASE_RECEIPT/],
  [{ leaseFence: "2" }, /B_TICKET_LEASE_RECEIPT/],
  [{ observedAt: T(-100000) }, /B_FRESH_READONLY/],
  [{ liveWriter: false }, /B_FRESH_READONLY/],
  [{ startCount: "1" }, /C_FRESH_NO_START/],
  [{ controlCount: "1" }, /C_FRESH_NO_START/],
])
  denies(
    () => verifyFreshBObservationReview(m, { ...live, ...delta }, now, dual),
    pattern,
  );
const workflow = ".github/workflows/release-world-v2-schema.yml";
const run = {
  id: 101,
  status: "in_progress",
  run_attempt: 1,
  repository: repo,
  head_repository: repo,
  head_sha: intent.osCommit,
  head_branch: "main",
  event: "workflow_dispatch",
  path: workflow,
  actor,
  triggering_actor: actor,
  display_title: "Season 1 native continuous successor enrollment " + digest,
};
const env = {
  GITHUB_ACTIONS: "true",
  GITHUB_REPOSITORY: fixed.repo,
  GITHUB_REF: "refs/heads/main",
  GITHUB_EVENT_NAME: "workflow_dispatch",
  GITHUB_RUN_ATTEMPT: "1",
  GITHUB_ACTOR_ID: String(fixed.dispatcherId),
  GITHUB_SHA: intent.osCommit,
  GITHUB_WORKFLOW_SHA: intent.osCommit,
  GITHUB_WORKFLOW_REF: fixed.repo + "/" + workflow + "@refs/heads/main",
  GITHUB_JOB: "season1-native-continuous-successor-preflight",
  GITHUB_RUN_ID: "101",
};
const ctx = {
  ...natives,
  env,
  run,
  osMain: intent.osCommit,
  worldMain: intent.worldCommit,
  environment,
  policies,
  approvals,
};
assert.equal(
  verifyNativeContextReview(m, digest, {
    ...ctx,
    validateProtection: undefined,
    verifySeason1NativeRun: undefined,
    verifySeason1NativeApproval: undefined,
  }).canRegister,
  false,
);
const protectedCtx = {
  ...ctx,
  protectedStage: true,
  env: {
    ...env,
    GITHUB_JOB: "season1-native-continuous-successor-protected",
    C_SUCCESSOR_PREFLIGHT_PROTECTION: protection,
  },
};
assert.equal(
  verifyNativeContextReview(m, digest, protectedCtx).canStart,
  false,
);
const changedOuter = { ...o, boundSqlSha256: H("f") };
const changedParsed = parsed(changedOuter);
denies(
  () =>
    verifyNativeContextReview(
      changedParsed,
      sha(canonical(changedOuter)),
      protectedCtx,
    ),
  /CURRENT_EXACT_MAIN_RUN/,
);
denies(
  () => verifyNativeContextReview(m, digest, { ...ctx, worldMain: G("d") }),
  /CURRENT_EXACT_MAIN_RUN/,
);
denies(
  () =>
    verifyNativeContextReview(m, digest, {
      ...ctx,
      env: { ...env, SUPABASE_ACCESS_TOKEN: "SYNTHETIC_DO_NOT_USE" },
    }),
  /NATIVE_CONTEXT_NO_DB_CREDENTIAL/,
);
denies(
  () =>
    verifyNativeContextReview(m, digest, { ...protectedCtx, approvals: [] }),
  /NATIVE_APPROVAL_UNVERIFIED/,
);
denies(
  () =>
    verifyNativeContextReview(m, digest, {
      ...protectedCtx,
      environment: { ...environment, can_admins_bypass: true },
    }),
  /ENVIRONMENT_PROTECTION_UNVERIFIED/,
);
denies(
  () =>
    verifyNativeContextReview(m, digest, {
      ...protectedCtx,
      env: { ...protectedCtx.env, C_SUCCESSOR_PREFLIGHT_PROTECTION: H("d") },
    }),
  /PREFLIGHT_DRIFT/,
);
const observed = Object.fromEntries(
  Object.entries(checks).map(([n, list]) => [
    n,
    {
      pr: {
        number: Number(n),
        merged: true,
        base: { ref: "main" },
        head: { sha: G("a") },
        merge_commit_sha: G("b"),
        user: { id: fixed.dispatcherId },
      },
      compare: comparison(G("b"), intent.worldCommit),
      reviews: [
        {
          id: 1,
          user: { id: fixed.reviewerId },
          state: "APPROVED",
          commit_id: G("a"),
        },
      ],
      ci: {
        workflow_runs: list.map((name, id) => ({
          id: id + 1,
          name,
          head_sha: G("a"),
          event: "pull_request",
          status: "completed",
          conclusion: "success",
        })),
      },
    },
  ]),
);
assert.equal(verifyWorldSourceReviewLineage(m, observed, { fixed }), true);
denies(() => {
  let x = structuredClone(observed);
  x["411"].pr.merged = false;
  return verifyWorldSourceReviewLineage(m, x, { fixed });
}, /SOURCE_MERGE_411/);
denies(() => {
  let x = structuredClone(observed);
  x["416"].reviews[0].commit_id = G("d");
  return verifyWorldSourceReviewLineage(m, x, { fixed });
}, /SOURCE_INDEPENDENT_REVIEW_416/);
denies(() => {
  let x = structuredClone(observed);
  x["414"].ci.workflow_runs[0].conclusion = "failure";
  return verifyWorldSourceReviewLineage(m, x, { fixed });
}, /SOURCE_CHECKS_414/);
await assert.rejects(
  inspectContinuousSuccessorGithubReview("", H("a"), "", { env: {} }),
  /OUTER_DIGEST/,
);
negative++;
console.log(
  JSON.stringify({
    classification: "SOURCE_ONLY_C_PROTECTED_CONTEXT_FIXTURE_PASS",
    syntheticPositiveCases: 7,
    negative,
    productionAuthority: false,
    canRegister: false,
    canStart: false,
  }),
);
