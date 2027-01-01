/** Source-only C protected successor context review. This module deliberately
 * has NO dispatcher, DB credential, SQL renderer or production execution. Optional GitHub-only read-only inspection requires exact context.
 * Future reviewed OS wiring must import its existing native primitives. */
import { createHash } from "node:crypto";
import {
  FIXED,
  canonical as officialCanonical,
} from "./season1-dual-admin-atomic-import.mjs";
import {
  githubReadOnly,
  validateProtection as officialProtection,
} from "./check-world-v2-season1-install-protection.mjs";
import {
  verifySeason1NativeRun as officialNativeRun,
  verifySeason1NativeApproval as officialNativeApproval,
} from "./world-v2-season1-490-install-review.mjs";
import { validateSuccessorOuter as officialBOuter } from "./preopen-recovery/consumed-claim-native-authority-review.mjs";
import { pair as officialLeasePair } from "./preopen-recovery/session.mjs";
import { jsonGet } from "./preopen-first-epoch-protected-readonly-http.mjs";
import { industryWorldGet } from "./season1-native-industry-context-review.mjs";
const H = /^[a-f0-9]{64}$/u,
  G = /^[a-f0-9]{40}$/u,
  ID = /^[1-9][0-9]{0,15}$/u;
const W = "WORLD_POSTWAR_GCU_OPENING_20261029_V1";
const F = [
  "DAILY_SETTLEMENT",
  "INDUSTRY_WORK",
  "INDUSTRY_WAGE",
  "SOCIAL_MATCH",
  "BENEFICIAL_RENT",
  "TRADE_DELIVERY",
];
const WAGE = [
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
];
const PIN = [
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
];
const BWORKFLOW =
  ".github/workflows/recover-consumed-preopen-claim-successor.yml";
const CWORKFLOW = ".github/workflows/release-world-v2-schema.yml";
const purpose = "REGISTER_WORLD_SEASON1_NATIVE_CONTINUOUS_SUCCESSOR_NO_START";
const title = (d) => "Season 1 native continuous successor enrollment " + d;
const sha = (x) => createHash("sha256").update(x).digest("hex");
const need = (condition, code) => {
  if (!condition) throw Error("CONTINUOUS_SUCCESSOR_REVIEW_" + code);
};
const shape = (x, keys) =>
  x !== null &&
  typeof x === "object" &&
  Object.getPrototypeOf(x) === Object.prototype &&
  Object.keys(x).sort().join(",") === keys.slice().sort().join(",");
const dig = (x) => typeof x === "string" && H.test(x) && !/^0+$/.test(x);
const git = (x) => typeof x === "string" && G.test(x) && !/^0+$/u.test(x),
  runId = (x) => typeof x === "string" && ID.test(x);
const ref = (x) => typeof x === "string" && /^[A-Z][A-Z0-9_-]{0,255}$/u.test(x);
const sourceRef = (x) =>
  typeof x === "string" && /^[A-Za-z][A-Za-z0-9._:-]{0,255}$/u.test(x);
const parsed = new WeakMap();
const REVIEWS = Object.freeze({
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
});
const decimal = (x) =>
  typeof x === "string" &&
  /^(0|[1-9][0-9]{0,18})$/u.test(x) &&
  BigInt(x) <= 9223372036854775807n;
const time = (x) =>
  typeof x === "string" &&
  Number.isFinite(Date.parse(x)) &&
  new Date(Date.parse(x)).toISOString() === x
    ? Date.parse(x)
    : NaN;
function immutable(x) {
  if (x && typeof x === "object") {
    Object.values(x).forEach(immutable);
    Object.freeze(x);
  }
  return x;
}
/** Use existing canonical from season1-dual-admin-atomic-import.mjs.
 * Inner intent is hashed first. Exact rendered SQL can then bind that digest;
 * outer manifest binds both inner SHA and bound transaction SHA, avoiding a
 * self-referencing manifest/SQL hash cycle. The outer digest is approved. */
export function parseContinuousSuccessorReview(
  raw,
  digest,
  { canonical = officialCanonical, now = Date.now() } = {},
) {
  need(typeof canonical === "function", "OFFICIAL_CANONICAL_REQUIRED");
  need(
    typeof raw === "string" &&
      Buffer.byteLength(raw) < 64000 &&
      dig(digest) &&
      sha(raw) === digest,
    "OUTER_DIGEST",
  );
  let m;
  try {
    m = JSON.parse(raw);
    need(raw === canonical(m), "OUTER_CANONICAL");
  } catch {
    throw Error("CONTINUOUS_SUCCESSOR_REVIEW_OUTER_CANONICAL");
  }
  need(
    shape(m, [
      "schemaVersion",
      "purpose",
      "intent",
      "intentSha256",
      "boundSqlSha256",
    ]) &&
      m.schemaVersion === "season1-native-continuous-successor-review-v1" &&
      m.purpose === purpose &&
      dig(m.intentSha256) &&
      dig(m.boundSqlSha256),
    "OUTER_SHAPE",
  );
  const i = m.intent;
  need(
    shape(i, [
      "osCommit",
      "worldCommit",
      "protection",
      "expiresAt",
      "worldId",
      "registrationRef",
      "b",
      "pins",
      "familyEvidence",
      "wagePins",
      "scopeApprovalSha256",
      "sourceInventorySha256",
      "protectedJobReviewSha256",
      "executionBudgetMs",
      "sourceReviews",
    ]),
    "INTENT_SHAPE",
  );
  const innerCanonical = canonical(i);
  need(sha(innerCanonical) === m.intentSha256, "INNER_DIGEST");
  need(
    git(i.osCommit) &&
      git(i.worldCommit) &&
      dig(i.protection) &&
      i.worldId === W &&
      ref(i.registrationRef) &&
      dig(i.scopeApprovalSha256) &&
      dig(i.sourceInventorySha256) &&
      dig(i.protectedJobReviewSha256),
    "INTENT_BINDING",
  );
  const expiry = time(i.expiresAt);
  need(
    expiry > now &&
      expiry <= now + 55 * 60000 &&
      decimal(i.executionBudgetMs) &&
      Number(i.executionBudgetMs) >= 1000 &&
      Number(i.executionBudgetMs) <= 27000,
    "EXPIRY_OR_EXECUTION_BUDGET",
  );
  const b = i.b;
  need(
    shape(b, [
      "runId",
      "outerManifestSha256",
      "osCommit",
      "worldCommit",
      "readbackSha256",
      "preopenRef",
      "authorityEpoch",
      "bindingSha256",
      "capacitySha256",
      "targetSha256",
      "admissionRef",
      "openingBatchId",
      "holderId",
      "writerSessionSha256",
      "epochReceiptSha256",
      "authorityUntil",
    ]),
    "PRIOR_B_BINDING",
  );
  need(
    runId(b.runId) &&
      git(b.osCommit) &&
      git(b.worldCommit) &&
      [
        b.outerManifestSha256,
        b.readbackSha256,
        b.bindingSha256,
        b.capacitySha256,
        b.targetSha256,
        b.writerSessionSha256,
        b.epochReceiptSha256,
      ].every(dig) &&
      ref(b.preopenRef) &&
      b.preopenRef !== i.registrationRef &&
      decimal(b.authorityEpoch) &&
      BigInt(b.authorityEpoch) > 0n &&
      sourceRef(b.admissionRef) &&
      sourceRef(b.openingBatchId) &&
      sourceRef(b.holderId) &&
      time(b.authorityUntil) >= expiry,
    "PRIOR_B_BINDING",
  );
  const p = i.pins;
  // Both renderer-added inner binding fields and the legacy nativeManifest
  // are forbidden inside intent.pins; see buildReviewPins.
  need(
    shape(p, [...PIN, "sourceRevision", "industryCount", "familyVerifiers"]) &&
      PIN.every((k) => dig(p[k])) &&
      p.target === b.targetSha256 &&
      decimal(p.sourceRevision) &&
      decimal(p.industryCount) &&
      Number(p.industryCount) > 0 &&
      Number(p.industryCount) <= 10000,
    "EXACT_416_PINS",
  );
  need(
    shape(p.familyVerifiers, F) && F.every((k) => dig(p.familyVerifiers[k])),
    "SIX_EXACT_VERIFIERS",
  );
  need(shape(i.familyEvidence, F), "SIX_DOMAIN_EVIDENCE");
  for (const f of F) {
    const v = i.familyEvidence[f];
    need(
      shape(v, [
        "issuerBindingSha256",
        "originalRegisterSha256",
        "custodyReadbackSha256",
        "verifierSha256",
        "independentReviewSha256",
      ]) &&
        Object.values(v).every(dig) &&
        v.verifierSha256 === p.familyVerifiers[f],
      "DOMAIN_OWNER_OR_ORIGINAL_" + f,
    );
  }
  need(
    shape(i.wagePins, WAGE) &&
      WAGE.every((k) => dig(i.wagePins[k])) &&
      i.wagePins.stage === p.stage,
    "WAGE_PINS",
  );
  need(shape(i.sourceReviews, Object.keys(REVIEWS)), "EXACT_SOURCE_REVIEW_SET");
  for (const n of Object.keys(REVIEWS)) {
    const v = i.sourceReviews[n];
    need(
      shape(v, ["head", "mergeCommit", "authorId"]) &&
        git(v.head) &&
        git(v.mergeCommit) &&
        runId(v.authorId),
      "SOURCE_REVIEW_PIN_" + n,
    );
  }
  const f = immutable(m);
  parsed.set(f, Object.freeze({ outerDigest: digest, innerCanonical }));
  return f;
}
/** #416 receives exact INNER canonical bytes + SHA, not outer digest.
 * The existing native approval binds the outer manifest's inner and SQL SHA. */
export function buildReviewPins(m) {
  need(parsed.has(m), "PARSED_MANIFEST_REQUIRED");
  return immutable({
    ...m.intent.pins,
    nativeIntentSha256: m.intentSha256,
    nativeIntentCanonical: parsed.get(m).innerCanonical,
  });
}
/** Source-only byte check. Actual protected renderer must compare the exact
 * SQL it would submit against the independently approved OUTER boundSqlSha256.
 * No SQL execution, no authorization and no digest self-reference. */
export function verifyBoundTransactionReview(m, digest, sqlBytes) {
  need(parsed.get(m)?.outerDigest === digest, "PARSED_OUTER_DIGEST_REQUIRED");
  need(
    Buffer.isBuffer(sqlBytes) &&
      sqlBytes.length > 0 &&
      sha(sqlBytes) === m.boundSqlSha256,
    "EXACT_BOUND_TRANSACTION_SHA",
  );
  return Object.freeze({
    classification: "SOURCE_ONLY_BOUND_SQL_BYTES_REVIEW",
    canRegister: false,
    canIssue: false,
    canStart: false,
  });
}
/** Prior B is a COMPLETED run of its own workflow, never the old C original
 * registrar or the earlier failed PREOPEN attempt. Existing approval verifier
 * is used with exact prior title. Future source review must also pin actual B
 * run's exact integrated commit in current ancestry and read back live B. */
export function verifyCompletedBReview(
  m,
  run,
  approvals,
  {
    fixed = FIXED,
    verifySeason1NativeApproval = officialNativeApproval,
    priorRaw,
    validateSuccessorOuter = officialBOuter,
  } = {},
) {
  need(parsed.has(m), "PARSED_MANIFEST_REQUIRED");
  const b = m.intent.b;
  need(
    fixed?.repo === "samuelq800/econmind-os" &&
      typeof verifySeason1NativeApproval === "function" &&
      typeof validateSuccessorOuter === "function",
    "OFFICIAL_PRIMITIVES_REQUIRED",
  );
  need(
    String(run?.id) === b.runId &&
      run.status === "completed" &&
      run.conclusion === "success" &&
      run.run_attempt === 1 &&
      run.repository?.id === 1308370230 &&
      run.head_repository?.id === 1308370230 &&
      run.head_sha === b.osCommit &&
      run.head_branch === "main" &&
      run.event === "workflow_dispatch" &&
      run.path === BWORKFLOW &&
      run.actor?.id === fixed.dispatcherId &&
      run.triggering_actor?.id === fixed.dispatcherId,
    "PRIOR_B_NATIVE_RUN",
  );
  verifySeason1NativeApproval(
    { authorizedManifestSha256: b.outerManifestSha256 },
    { run, approvals },
    b.outerManifestSha256,
    "Season 1 consumed PREOPEN claim successor " + b.outerManifestSha256,
  );
  // Use the existing B outer validator at the actual historical run creation
  // time, not an expired manifest reinterpreted as fresh authority.
  need(
    typeof priorRaw === "string" &&
      sha(priorRaw) === b.outerManifestSha256 &&
      Number.isFinite(Date.parse(run.created_at)),
    "PRIOR_B_OUTER_BYTES",
  );
  const reviewed = validateSuccessorOuter(
    priorRaw,
    b.outerManifestSha256,
    Date.parse(run.created_at),
  );
  const bi = reviewed?.recovery?.i;
  need(
    bi?.osCommit === b.osCommit &&
      bi.worldCommit === b.worldCommit &&
      bi.authorityEpoch === b.authorityEpoch &&
      bi.capacityBindingSha256 === b.capacitySha256 &&
      bi.registrationRef === b.preopenRef &&
      bi.holderId === b.holderId &&
      bi.authorityUntil === b.authorityUntil,
    "PRIOR_B_SIGNED_INTENT_BINDING",
  );
  return true;
}
/** Fresh DB readback is provided by a reviewed native read-only collector, NOT
 * by caller booleans/HTTP health. This checks normalized observation only; no
 * connection or production authority. Lease renewal may change timestamps,
 * never the pinned epoch/binding/holder. No START or control row is allowed. */
export function verifyFreshBObservationReview(
  m,
  r,
  now = Date.now(),
  { pair = officialLeasePair, leaseRows } = {},
) {
  need(parsed.has(m), "PARSED_MANIFEST_REQUIRED");
  const b = m.intent.b;
  need(
    shape(r, [
      "readOnly",
      "observedAt",
      "targetSha256",
      "worldId",
      "preopenRef",
      "authorityEpoch",
      "bindingSha256",
      "capacitySha256",
      "admissionRef",
      "openingBatchId",
      "holderId",
      "writerSessionSha256",
      "epochReceiptSha256",
      "leaseFence",
      "leaseExpiresAt",
      "authorityUntil",
      "liveWriter",
      "currentRegisteredTicketCount",
      "currentWriterLeaseCount",
      "cTicketCount",
      "clockBindingCount",
      "familyCount",
      "controlCount",
      "startCount",
      "hostReleaseCount",
    ]),
    "B_LIVE_OBSERVATION",
  );
  need(
    r.readOnly === true &&
      r.liveWriter === true &&
      time(r.observedAt) <= now &&
      now - time(r.observedAt) < 5000,
    "B_FRESH_READONLY_AND_WRITER",
  );
  for (const k of [
    "targetSha256",
    "preopenRef",
    "authorityEpoch",
    "bindingSha256",
    "capacitySha256",
    "admissionRef",
    "openingBatchId",
    "holderId",
    "writerSessionSha256",
    "epochReceiptSha256",
    "authorityUntil",
  ])
    need(r[k] === b[k], "B_LIVE_PIN_" + k);
  need(
    r.worldId === W &&
      r.leaseFence === b.authorityEpoch &&
      time(r.leaseExpiresAt) >
        now + Number(m.intent.executionBudgetMs) + 3000 &&
      time(r.authorityUntil) >= time(m.intent.expiresAt) &&
      r.currentRegisteredTicketCount === "1" &&
      r.currentWriterLeaseCount === "1",
    "B_TICKET_LEASE_RECEIPT",
  );
  for (const k of [
    "cTicketCount",
    "clockBindingCount",
    "familyCount",
    "controlCount",
    "startCount",
    "hostReleaseCount",
  ])
    need(r[k] === "0", "C_FRESH_NO_START_" + k);
  // Existing B dual-reader pair is the authority for lease semantics: 5s
  // freshness, 30s TTL, no revoked/mismatched facts. Never substitute a
  // caller-provided lease boolean or call verifyRenewal's first-ordinal path.
  need(
    typeof pair === "function" && Array.isArray(leaseRows),
    "EXISTING_B_DUAL_READER_REQUIRED",
  );
  const lease = pair(
    {
      registrationRef: b.preopenRef,
      holderId: b.holderId,
      authorityUntil: b.authorityUntil,
    },
    leaseRows,
    now,
  );
  need(
    typeof lease?.ordinal === "string" &&
      /^[1-9]\d{0,17}$/.test(lease.ordinal) &&
      lease.ordinal !== "1" &&
      lease.fencing_token === r.leaseFence &&
      lease.expiry === r.leaseExpiresAt &&
      leaseRows[1]?.[0]?.observed === r.observedAt,
    "EXACT_B_DUAL_READER_BINDING",
  );
  return true;
}
/** Review only: native environment/main/run/protection checks use the existing
 * official implementations and injected observations. This function never
 * contacts production nor returns canRegister. Real workflow must perform
 * authentic World ancestry/reviews/CI and read-only provider observation. */
function checkNativeContextEnv(m, e, fixed, protectedStage) {
  const i = m.intent,
    job = protectedStage
      ? "season1-native-continuous-successor-protected"
      : "season1-native-continuous-successor-preflight";
  need(
    e.GITHUB_ACTIONS === "true" &&
      e.GITHUB_REPOSITORY === fixed.repo &&
      e.GITHUB_REF === "refs/heads/main" &&
      e.GITHUB_EVENT_NAME === "workflow_dispatch" &&
      e.GITHUB_RUN_ATTEMPT === "1" &&
      e.GITHUB_ACTOR_ID === String(fixed.dispatcherId) &&
      e.GITHUB_SHA === i.osCommit &&
      e.GITHUB_WORKFLOW_SHA === i.osCommit &&
      e.GITHUB_WORKFLOW_REF ===
        fixed.repo + "/" + CWORKFLOW + "@refs/heads/main" &&
      e.GITHUB_JOB === job &&
      runId(e.GITHUB_RUN_ID) &&
      e.GITHUB_RUN_ID !== i.b.runId &&
      !e.SUPABASE_ACCESS_TOKEN,
    "NATIVE_CONTEXT_NO_DB_CREDENTIAL",
  );
  need(
    ![
      "RECOVERY_RELEASE_PASSWORD",
      "RECOVERY_FACT_PASSWORD",
      "RECOVERY_STATE_PASSWORD",
      "PREOPEN_RELEASE_PASSWORD",
      "PREOPEN_FACT_PASSWORD",
      "PREOPEN_STATE_PASSWORD",
    ].some((k) => e[k]),
    "NATIVE_REVIEW_NO_ROLE_CREDENTIALS",
  );
}
export function verifyNativeContextReview(
  m,
  digest,
  {
    env: e,
    fixed = FIXED,
    run,
    osMain,
    worldMain,
    environment,
    policies,
    approvals,
    protectedStage = false,
    validateProtection = officialProtection,
    verifySeason1NativeRun = officialNativeRun,
    verifySeason1NativeApproval = officialNativeApproval,
  },
) {
  need(parsed.get(m)?.outerDigest === digest, "PARSED_OUTER_DIGEST_REQUIRED");
  need(
    [
      validateProtection,
      verifySeason1NativeRun,
      verifySeason1NativeApproval,
    ].every((x) => typeof x === "function") &&
      fixed?.repo === "samuelq800/econmind-os",
    "OFFICIAL_PRIMITIVES_REQUIRED",
  );
  const i = m.intent;
  checkNativeContextEnv(m, e, fixed, protectedStage);
  need(
    osMain === i.osCommit &&
      worldMain === i.worldCommit &&
      String(run?.id) === e.GITHUB_RUN_ID &&
      run.display_title === title(digest),
    "CURRENT_EXACT_MAIN_RUN",
  );
  const protection = validateProtection(environment, policies, {
    environmentId: fixed.envId,
  });
  need(protection === i.protection, "EXACT_PROTECTION");
  verifySeason1NativeRun(
    {
      osCommit: i.osCommit,
      dispatcherId: fixed.dispatcherId,
      workflowPath: CWORKFLOW,
    },
    { run, mainCommit: osMain },
  );
  if (protectedStage) {
    need(e.C_SUCCESSOR_PREFLIGHT_PROTECTION === protection, "PREFLIGHT_DRIFT");
    verifySeason1NativeApproval(
      { authorizedManifestSha256: digest },
      { run, approvals },
      digest,
      title(digest),
    );
  }
  return Object.freeze({
    classification: "SOURCE_ONLY_CONTEXT_REVIEW_NOT_EXECUTABLE",
    outerManifestSha256: digest,
    innerIntentSha256: m.intentSha256,
    canRegister: false,
    canIssue: false,
    canStart: false,
  });
}

/** Exact historical merged source reviews already required by the project.
 * Use existing read-only HTTP routes/complete compare pagination; this consumes
 * their normalized results and never submits approvals or updates any ref. */
export function verifyWorldSourceReviewLineage(
  m,
  observed,
  { fixed = FIXED } = {},
) {
  need(
    parsed.has(m) && shape(observed, Object.keys(REVIEWS)),
    "SOURCE_REVIEW_OBSERVATIONS",
  );
  for (const n of Object.keys(REVIEWS)) {
    const pin = m.intent.sourceReviews[n],
      o = observed[n],
      pr = o?.pr,
      cmp = o?.compare;
    const author = Number(pin.authorId);
    need(
      [fixed.dispatcherId, fixed.reviewerId].includes(author),
      "SOURCE_AUTHOR_" + n,
    );
    const reviewer =
      author === fixed.dispatcherId ? fixed.reviewerId : fixed.dispatcherId;
    need(
      pr?.number === Number(n) &&
        pr.merged === true &&
        pr.base?.ref === "main" &&
        pr.head?.sha === pin.head &&
        pr.merge_commit_sha === pin.mergeCommit &&
        pr.user?.id === author,
      "SOURCE_MERGE_" + n,
    );
    need(
      exactNormalizedCompare(cmp, pin.mergeCommit, m.intent.worldCommit),
      "SOURCE_ANCESTRY_" + n,
    );
    const decisions = Array.isArray(o.reviews)
      ? o.reviews
          .filter(
            (r) =>
              r.user?.id === reviewer &&
              ["APPROVED", "CHANGES_REQUESTED", "DISMISSED"].includes(r.state),
          )
          .sort((a, b) => Number(b.id) - Number(a.id))
      : [];
    need(
      decisions[0]?.state === "APPROVED" &&
        decisions[0]?.commit_id === pin.head,
      "SOURCE_INDEPENDENT_REVIEW_" + n,
    );
    need(Array.isArray(o.ci?.workflow_runs), "SOURCE_CHECKS_" + n);
    for (const name of REVIEWS[n]) {
      const run = o.ci.workflow_runs
        .filter(
          (r) =>
            r.name === name &&
            r.head_sha === pin.head &&
            r.event === "pull_request",
        )
        .sort((a, b) => Number(b.id) - Number(a.id))[0];
      need(
        run?.status === "completed" && run.conclusion === "success",
        "SOURCE_CHECKS_" + n,
      );
    }
  }
  return true;
}

function exactNormalizedCompare(cmp, from, to) {
  // The existing bounded jsonGet/normalizeExactCompare transport must assemble
  // all pages. Recheck exact target endpoint before using its result.
  return (
    cmp?.base_commit?.sha === from &&
    cmp.merge_base_commit?.sha === from &&
    cmp.behind_by === 0 &&
    Number.isSafeInteger(cmp.total_commits) &&
    cmp.total_commits >= 0 &&
    cmp.ahead_by === cmp.total_commits &&
    Array.isArray(cmp.commits) &&
    cmp.commits.length === cmp.total_commits &&
    cmp.commits.every((x) => git(x.sha)) &&
    new Set(cmp.commits.map((x) => x.sha)).size === cmp.total_commits &&
    (from === to
      ? cmp.status === "identical" && cmp.total_commits === 0
      : cmp.status === "ahead" &&
        cmp.total_commits > 0 &&
        cmp.commits.at(-1).sha === to)
  );
}
export function verifyPriorBLineageReview(m, { osCompare, worldCompare }) {
  need(parsed.has(m), "PARSED_MANIFEST_REQUIRED");
  need(
    exactNormalizedCompare(osCompare, m.intent.b.osCommit, m.intent.osCommit) &&
      exactNormalizedCompare(
        worldCompare,
        m.intent.b.worldCommit,
        m.intent.worldCommit,
      ),
    "PRIOR_B_CURRENT_MAIN_ANCESTRY",
  );
  return true;
}

const OS_PREFIX = "/repos/samuelq800/econmind-os";
const WORLD_PREFIX = "/repos/samuelq800/econmind-os-world-simulation";
/** Only new exact PR review/CI routes not covered by industryWorldGet. No
 * arbitrary URL, redirect, mutation or response-supplied pagination. */
async function readExactCReviewPage(n, head, kind, token) {
  need(
    Object.hasOwn(REVIEWS, n) &&
      git(head) &&
      ["reviews", "checks"].includes(kind) &&
      typeof token === "string" &&
      token.length > 0 &&
      !/\s/u.test(token),
    "FIXED_REVIEW_READ_ROUTE",
  );
  const suffix =
    kind === "reviews"
      ? "/pulls/" + n + "/reviews?per_page=100"
      : "/actions/runs?head_sha=" + head + "&event=pull_request&per_page=100";
  const response = await fetch(
    "https://api.github.com" + WORLD_PREFIX + suffix,
    {
      method: "GET",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        Authorization: "Bearer " + token,
      },
    },
  );
  need(
    response.status === 200 &&
      !response.headers.get("link")?.includes('rel="next"'),
    "EXACT_REVIEW_READ_COMPLETE",
  );
  const max = 4000000;
  const length = response.headers.get("content-length");
  need(
    length === null || (/^[0-9]+$/u.test(length) && Number(length) <= max),
    "EXACT_REVIEW_READ_SIZE",
  );
  const reader = response.body?.getReader();
  need(reader, "EXACT_REVIEW_READ_STREAM");
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      need(value instanceof Uint8Array, "EXACT_REVIEW_READ_CHUNK");
      size += value.byteLength;
      if (size > max) {
        await reader.cancel().catch(() => {});
        throw Error("CONTINUOUS_SUCCESSOR_REVIEW_READ_LIMIT");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return JSON.parse(
    new TextDecoder("utf-8", { fatal: true }).decode(
      Buffer.concat(chunks, size),
    ),
  );
}
/** Explicit future source-review inspector. No DB/role credential, no CLI,
 * no environment output or deployment route. The exact native job does not
 * exist in this source-only PR. If context or evidence is missing, fail before
 * fetching. GitHub read-only metadata cannot prove live DB/source custody. */
export async function inspectContinuousSuccessorGithubReview(
  raw,
  digest,
  priorRaw,
  { env = process.env, protectedStage = false } = {},
) {
  const m = parseContinuousSuccessorReview(raw, digest);
  checkNativeContextEnv(m, env, FIXED, protectedStage);
  need(
    typeof priorRaw === "string" &&
      sha(priorRaw) === m.intent.b.outerManifestSha256 &&
      typeof env.GITHUB_TOKEN === "string" &&
      env.GITHUB_TOKEN.length > 0,
    "ACTUAL_PRIOR_B_BYTES_TOKEN_REQUIRED",
  );
  const get = githubReadOnly(env.GITHUB_TOKEN),
    bounded = async (route) =>
      (await jsonGet(route, env.GITHUB_TOKEN, fetch)).body;
  const route = OS_PREFIX + "/actions/runs/" + env.GITHUB_RUN_ID,
    environmentRoute = OS_PREFIX + "/environments/supabase-production";
  const [run, osMain, worldMain, environment, policies, approvals] =
    await Promise.all([
      get(route),
      get(OS_PREFIX + "/branches/main"),
      bounded(WORLD_PREFIX + "/branches/main"),
      get(environmentRoute),
      get(environmentRoute + "/deployment-branch-policies?per_page=100"),
      protectedStage ? get(route + "/approvals") : null,
    ]);
  const context = verifyNativeContextReview(m, digest, {
    env,
    run,
    osMain: osMain?.commit?.sha,
    worldMain: worldMain?.commit?.sha,
    environment,
    policies,
    approvals,
    protectedStage,
  });
  const bRoute = OS_PREFIX + "/actions/runs/" + m.intent.b.runId;
  const [bRun, bApprovals, osCompare, worldCompare] = await Promise.all([
    get(bRoute),
    get(bRoute + "/approvals"),
    bounded(
      OS_PREFIX +
        "/compare/" +
        m.intent.b.osCommit +
        "..." +
        m.intent.osCommit +
        "?per_page=100",
    ),
    bounded(
      WORLD_PREFIX +
        "/compare/" +
        m.intent.b.worldCommit +
        "..." +
        m.intent.worldCommit +
        "?per_page=100",
    ),
  ]);
  verifyCompletedBReview(m, bRun, bApprovals, { priorRaw });
  verifyPriorBLineageReview(m, { osCompare, worldCompare });
  const observed = {};
  for (const n of Object.keys(REVIEWS)) {
    const pin = m.intent.sourceReviews[n];
    const [pr, compare, reviews, ci] = await Promise.all([
      industryWorldGet(WORLD_PREFIX + "/pulls/" + n, env.GITHUB_TOKEN),
      bounded(
        WORLD_PREFIX +
          "/compare/" +
          pin.mergeCommit +
          "..." +
          m.intent.worldCommit +
          "?per_page=100",
      ),
      readExactCReviewPage(n, pin.head, "reviews", env.GITHUB_TOKEN),
      readExactCReviewPage(n, pin.head, "checks", env.GITHUB_TOKEN),
    ]);
    observed[n] = { pr, compare, reviews, ci };
  }
  verifyWorldSourceReviewLineage(m, observed);
  return Object.freeze({
    ...context,
    classification: "GITHUB_READONLY_SOURCE_REVIEW_ONLY",
    requiresFreshLiveBObservation: true,
    requiresActualSixDomainEvidence: true,
    canRegister: false,
    canIssue: false,
    canStart: false,
  });
}
