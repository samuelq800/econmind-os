/** Read-only candidate provenance for the fixed Season 1 release. */
import { createHash } from "node:crypto";

const world = "/repos/samuelq800/econmind-os-world-simulation";
const worldRepoId = 1360383200;
const ownerId = 258837680;
const reviewers = new Map([
  [134145263, { id: 134145263, login: "Lagesan" }],
  [ownerId, { id: ownerId, login: "samuelq800" }],
]);
const policyMerge = "6769c1e00e8afb58825cff0c5e5a447e40091aa9";
const historicalPull = 222;
const historicalMerge = "86d258f14aa0da1b6c1237ebcc19f2ac926902ef";
const fullCommit = /^[a-f0-9]{40}$/u;
const hex = /^[a-f0-9]{64}$/u;
const id = (value) => Number.isSafeInteger(value) && value > 0;
export const season1ForwardChecks = Object.freeze([
  "P0 governance evidence",
  "Season 1 forward release inventory",
  "replay",
  "import-readback",
  "contracts-and-clients",
  "registered-node-image",
  "Disposable PostgreSQL V09/V10 evidence",
  "Isolated official pnpm check",
]);
const fail = (code) => {
  throw Error(code);
};

export function requireForwardRegistration(registration) {
  const {
    forwardCorrection: binding,
    mergedCommit,
    worldReviewId,
  } = registration ?? {};
  if (
    !id(binding?.pullRequest) ||
    binding.pullRequest <= 223 ||
    !fullCommit.test(binding.reviewedHead ?? "") ||
    binding.reviewedHead === "2ffc365c161f0f30dd832b056ed1431ce10adf83" ||
    !hex.test(binding.scopeSha256 ?? "") ||
    !fullCommit.test(mergedCommit ?? "") ||
    mergedCommit === historicalMerge ||
    !id(worldReviewId)
  )
    fail("FINAL_WORLD_INSTALL_REGISTRATION_MISSING");
  if (!reviewers.has(registration.worldReviewerId))
    fail("FINAL_WORLD_REVIEWER_UNVERIFIED");
  return binding;
}

export async function fetchSeason1ForwardReview(get, registration) {
  const binding = requireForwardRegistration(registration);
  const reviewer = reviewers.get(registration.worldReviewerId);
  const pr = `${world}/pulls/${binding.pullRequest}`;
  const merged = registration.mergedCommit;
  const [
    pull,
    reviews,
    reviewerPermission,
    main,
    mergeOnMain,
    timeline,
    scope,
    checks,
    headCommit,
    finalCommit,
    governance,
    history,
    historicalReviews,
  ] = await Promise.all([
    get(pr),
    get(`${pr}/reviews?per_page=100`),
    get(`${world}/collaborators/${reviewer.login}/permission`),
    get(`${world}/branches/main`),
    get(`${world}/compare/${merged}...main`),
    get(`${world}/issues/${binding.pullRequest}/timeline?per_page=100`),
    get(
      `${world}/contents/docs/governance/forward-corrections/${binding.pullRequest}.json?ref=${binding.reviewedHead}`,
    ),
    get(`${world}/commits/${binding.reviewedHead}/check-runs?per_page=100`),
    get(`${world}/git/commits/${binding.reviewedHead}`),
    get(`${world}/git/commits/${merged}`),
    get(`${world}/compare/${policyMerge}...${binding.reviewedHead}`),
    get(`${world}/pulls/${historicalPull}`),
    get(`${world}/pulls/${historicalPull}/reviews?per_page=100`),
  ]);
  return {
    pull,
    reviews,
    reviewerPermission,
    main,
    mergeOnMain,
    timeline,
    scope,
    checks: checks.check_runs,
    headCommit,
    finalCommit,
    governance,
    history,
    historicalReviews,
  };
}

function ancestors(evidence, ancestor) {
  return (
    evidence?.base_commit?.sha === ancestor &&
    evidence.merge_base_commit?.sha === ancestor &&
    ["identical", "ahead"].includes(evidence.status)
  );
}

export function verifyRegisteredWorldSeason1Release(registration, evidence) {
  const binding = requireForwardRegistration(registration);
  const reviewer = reviewers.get(registration.worldReviewerId);
  const {
    pull,
    reviews,
    reviewerPermission,
    main,
    mergeOnMain,
    timeline,
    scope,
    checks,
    headCommit,
    finalCommit,
    governance,
    history,
    historicalReviews,
  } = evidence ?? {};
  const review =
    Array.isArray(reviews) &&
    reviews
      .filter(
        (item) =>
          item.user?.id === reviewer.id &&
          ["APPROVED", "CHANGES_REQUESTED", "DISMISSED"].includes(item.state),
      )
      .at(-1);
  const reviewedAt = Date.parse(review?.submitted_at);
  const mergeSha = registration.mergedCommit;
  if (
    pull?.number !== binding.pullRequest ||
    pull.merged !== true ||
    pull.state !== "closed" ||
    pull.draft !== false ||
    pull.merge_commit_sha !== mergeSha ||
    pull.base?.ref !== "main" ||
    pull.base.repo?.id !== worldRepoId ||
    pull.base.repo.owner?.id !== ownerId ||
    pull.head?.repo?.id !== worldRepoId ||
    pull.head.sha !== binding.reviewedHead ||
    !id(pull.user?.id) ||
    pull.user.id === reviewer.id ||
    review?.id !== registration.worldReviewId ||
    review.state !== "APPROVED" ||
    review.commit_id !== binding.reviewedHead ||
    review.user?.login !== reviewer.login ||
    !(reviewedAt < Date.parse(pull.merged_at)) ||
    main?.name !== "main" ||
    !fullCommit.test(main.commit?.sha ?? "") ||
    !ancestors(mergeOnMain, mergeSha) ||
    (mergeOnMain.status === "identical"
      ? mergeOnMain.base_commit.sha
      : mergeOnMain.commits?.at(-1)?.sha) !== main.commit.sha ||
    headCommit?.sha !== binding.reviewedHead ||
    finalCommit?.sha !== mergeSha ||
    !fullCommit.test(headCommit.tree?.sha ?? "") ||
    headCommit.tree.sha !== finalCommit.tree?.sha ||
    !ancestors(governance, policyMerge)
  )
    fail("FINAL_WORLD_MERGE_OR_REVIEW_UNVERIFIED");

  const nomination =
    Array.isArray(timeline) &&
    timeline
      .filter(
        (event) =>
          event.requested_reviewer?.id === reviewer.id &&
          ["review_requested", "review_request_removed"].includes(
            event.event,
          ) &&
          Date.parse(event.created_at) < reviewedAt,
      )
      .at(-1);
  if (
    (reviewer.id !== ownerId &&
      (nomination?.event !== "review_requested" ||
        nomination.actor?.id !== ownerId)) ||
    reviewerPermission?.user?.id !== reviewer.id ||
    reviewerPermission.user.login !== reviewer.login ||
    !["write", "maintain", "admin"].includes(reviewerPermission.permission)
  )
    fail("FINAL_WORLD_REVIEWER_UNVERIFIED");

  const bytes = Buffer.from(
    scope?.encoding === "base64" && typeof scope.content === "string"
      ? scope.content
      : "",
    "base64",
  );
  const scopePath = `docs/governance/forward-corrections/${binding.pullRequest}.json`;
  if (
    scope?.path !== scopePath ||
    createHash("sha256").update(bytes).digest("hex") !== binding.scopeSha256 ||
    !review.body
      ?.split(/\r?\n/u)
      .includes(`Forward-Correction-Scope-SHA256: ${binding.scopeSha256}`)
  )
    fail("FINAL_WORLD_FORWARD_SCOPE_UNVERIFIED");
  const record = JSON.parse(bytes);
  const archived =
    Array.isArray(historicalReviews) &&
    historicalReviews
      .filter(
        (item) =>
          item.state === "APPROVED" &&
          Date.parse(item.submitted_at) >= Date.parse(history?.merged_at),
      )
      .map(({ id, commit_id, submitted_at }) => [id, commit_id, submitted_at]);
  if (
    record?.schema_version !== "P0_FORWARD_CORRECTION-1" ||
    record.original_pull_request !== historicalPull ||
    record.original_merge_commit !== historicalMerge ||
    history?.number !== historicalPull ||
    history.merged !== true ||
    history.merge_commit_sha !== historicalMerge ||
    history.merged_at !== record.original_merged_at ||
    !Number.isFinite(Date.parse(history.merged_at)) ||
    !archived ||
    JSON.stringify(record.historical_late_approvals) !==
      JSON.stringify(archived) ||
    !["implementation", "sql", "data_digests", "permission_diff"].every(
      (key) =>
        Array.isArray(record[key]) &&
        record[key].length > 0 &&
        record[key].every(
          (entry) =>
            typeof entry === "string" && entry.trim() && entry.trim() !== "N/A",
        ),
    )
  )
    fail("FINAL_WORLD_FORWARD_SCOPE_UNVERIFIED");

  const names = new Set(
    Array.isArray(record.required_checks) ? record.required_checks : [],
  );
  if (
    !Array.isArray(checks) ||
    !Array.isArray(record.required_checks) ||
    names.size !== record.required_checks.length ||
    !season1ForwardChecks.every((name) => names.has(name)) ||
    ![...names].every((name) => checks.some((check) => check.name === name)) ||
    checks.some(
      (check) =>
        (check.conclusion !== "skipped" || names.has(check.name)) &&
        (check.head_sha !== binding.reviewedHead ||
          check.app?.slug !== "github-actions" ||
          check.status !== "completed" ||
          check.conclusion !== "success" ||
          !(Date.parse(check.completed_at) < reviewedAt)),
    )
  )
    fail("FINAL_WORLD_FORWARD_CHECKS_UNVERIFIED");
}
