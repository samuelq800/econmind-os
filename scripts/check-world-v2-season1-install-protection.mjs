import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFile, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { verifyScopedManifest } from "./season1-scoped-readback-manifest.mjs";
import {
  prepareScopedReadbackReview,
  releaseBinding,
  renderScopedReadbackTransition,
} from "./review-world-v2-season1-scoped-readback.mjs";

const repo = "samuelq800/econmind-os";
const repositoryId = 1308370230;
const ownerId = 258837680;
const environmentName = "supabase-production";
const environmentId = 29683682828;
const reviewerId = ownerId;
const reviewerLogin = "samuelq800";
const installWorkflow =
  ".github/workflows/install-world-v2-season1-scoped-readback.yml";
const reviewWorkflow =
  ".github/workflows/release-world-v2-registered-node-schema.yml";
const reviewRunId = 47524389541;
const reviewCommit = "619e0ec3a8132b05fd2e0ab4b87dcba3149965b0";
const reviewBranch = "codex/season1-scoped-readback-release-review";
const protectedFiles = [
  [
    "season1-scoped-readback-review/catalog.sql",
    "8926aac8dd89a8f984ce71c38d312fde9321c606cac119156f14098b1abbaca5",
  ],
  [
    "review-world-v2-season1-scoped-readback.mjs",
    "757a2f84174aad6ac27c63a5b5dbf6a63c8cef72d3620e69237eebcfb47efe5c",
  ],
  [
    "release-world-v2-registered-node-schema.mjs",
    "258660d0c2c784701dc5a568a2742bdaac3faa2544e85f6a6455ccbe63b3b9d4",
  ],
];
const hex = /^[a-f0-9]{64}$/u;
const gitSha = /^[a-f0-9]{40}$/u;
const isId = (value) => Number.isSafeInteger(value) && value > 0;
const digest = (value) => createHash("sha256").update(value).digest("hex");
const stop = (code) => {
  throw new Error(code);
};

async function assertReviewedSource() {
  for (const [name, sha] of protectedFiles) {
    if (digest(await readFile(new URL(name, import.meta.url))) !== sha)
      stop("REVIEWED_RELEASE_CODE_CHANGED");
  }
  await prepareScopedReadbackReview(releaseBinding);
}

function validateBinding(binding, run) {
  const reviewers = binding?.reviewerIds;
  if (
    binding?.environmentId !== environmentId ||
    !Array.isArray(reviewers) ||
    reviewers.length !== 1 ||
    reviewers[0] !== reviewerId ||
    typeof binding.installCommit !== "string" ||
    !gitSha.test(binding.installCommit) ||
    typeof binding.baselineSha256 !== "string" ||
    !hex.test(binding.baselineSha256) ||
    binding.projectRef !== releaseBinding.projectRef ||
    binding.auditLogin !== releaseBinding.auditLogin ||
    binding.forwardSha256 !== releaseBinding.forwardSha256 ||
    binding.rollbackSha256 !== releaseBinding.rollbackSha256
  )
    stop("OWNER_RELEASE_BINDING_UNVERIFIED");

  if (
    !isId(binding.authorizedDispatcherId) ||
    binding.authorizedDispatcherId === reviewerId ||
    run.actorId !== binding.authorizedDispatcherId
  )
    stop("INDEPENDENT_INSTALL_DISPATCHER_UNVERIFIED");

  if (
    run.repository !== repo ||
    run.repositoryId !== repositoryId ||
    run.ref !== "refs/heads/main" ||
    run.event !== "workflow_dispatch" ||
    run.attempt !== 1 ||
    !isId(run.id) ||
    run.sha !== binding.installCommit ||
    run.checkoutSha !== binding.installCommit ||
    run.workflowRef !== repo + "/" + installWorkflow + "@refs/heads/main" ||
    run.workflowSha !== binding.installCommit
  )
    stop("REVIEWED_INSTALL_RUN_BINDING_MISMATCH");
}

export function validateProtection(env, policies, binding) {
  if (
    env?.name !== environmentName ||
    env.id !== binding.environmentId ||
    env.can_admins_bypass !== false ||
    env.deployment_branch_policy?.protected_branches !== false ||
    env.deployment_branch_policy?.custom_branch_policies !== true ||
    !Array.isArray(env.protection_rules) ||
    !env.protection_rules.every((rule) => rule && isId(rule.id))
  )
    stop("ENVIRONMENT_PROTECTION_UNVERIFIED");

  const rules = env.protection_rules;
  const required = rules.filter(({ type }) => type === "required_reviewers");
  const branchRules = rules.filter(({ type }) => type === "branch_policy");
  const reviewerRule = required[0];
  const actualReviewers = reviewerRule?.reviewers;
  const actualReviewer = actualReviewers?.[0];
  if (
    rules.length !== 2 ||
    required.length !== 1 ||
    branchRules.length !== 1 ||
    reviewerRule.prevent_self_review !== true ||
    !Array.isArray(actualReviewers) ||
    actualReviewers.length !== 1 ||
    actualReviewer?.type !== "User" ||
    actualReviewer.reviewer?.id !== reviewerId ||
    actualReviewer.reviewer?.login !== reviewerLogin
  )
    stop("ENVIRONMENT_REVIEWERS_UNVERIFIED");

  const policy = policies?.branch_policies?.[0];
  if (
    policies?.total_count !== 1 ||
    !Array.isArray(policies.branch_policies) ||
    policies.branch_policies.length !== 1 ||
    !isId(policy?.id) ||
    policy.name !== "main" ||
    policy.type !== "branch"
  )
    stop("ENVIRONMENT_MAIN_ONLY_POLICY_UNVERIFIED");

  return digest(
    JSON.stringify({
      environmentId: env.id,
      reviewerRuleId: reviewerRule.id,
      reviewerId,
      reviewerLogin,
      branchRuleId: branchRules[0].id,
      branchPolicyId: policy.id,
      canAdminsBypass: env.can_admins_bypass,
      preventSelfReview: reviewerRule.prevent_self_review,
    }),
  );
}

export async function verifyScopedInstallBoundary({
  get,
  binding,
  run,
  priorProtection,
}) {
  validateBinding(binding, run);
  await assertReviewedSource();
  const prefix = "/repos/" + repo;
  const envPath = prefix + "/environments/" + environmentName;
  // Read the Environment before exposing any Environment output to Actions.
  const env = await get(envPath);
  const policies = await get(
    envPath + "/deployment-branch-policies?per_page=100",
  );
  const environmentProtection = validateProtection(env, policies, binding);
  const protection = digest(
    JSON.stringify({
      environmentProtection,
      runId: run.id,
      dispatcherId: binding.authorizedDispatcherId,
      installCommit: binding.installCommit,
      baselineSha256: binding.baselineSha256,
      projectRef: binding.projectRef,
      auditLogin: binding.auditLogin,
      forwardSha256: binding.forwardSha256,
      rollbackSha256: binding.rollbackSha256,
      manifestSha256: binding.authorizedManifestSha256,
    }),
  );

  const [metadata, main, review, install] = await Promise.all([
    get(prefix),
    get(prefix + "/branches/main"),
    get(prefix + "/actions/runs/" + reviewRunId),
    get(prefix + "/actions/runs/" + run.id),
  ]);
  const ownedRun = (value) =>
    value?.repository?.id === repositoryId &&
    value.head_repository?.id === repositoryId;
  if (
    metadata?.id !== repositoryId ||
    metadata.full_name !== repo ||
    metadata.private !== false ||
    metadata.owner?.id !== ownerId ||
    metadata.owner?.type !== "User" ||
    metadata.default_branch !== "main" ||
    main?.name !== "main" ||
    main.commit?.sha !== binding.installCommit ||
    !ownedRun(review) ||
    review.id !== reviewRunId ||
    review.path !== reviewWorkflow ||
    review.head_sha !== reviewCommit ||
    review.head_branch !== reviewBranch ||
    review.event !== "workflow_dispatch" ||
    review.run_attempt !== 1 ||
    review.status !== "completed" ||
    review.conclusion !== "success" ||
    !ownedRun(install) ||
    install.id !== run.id ||
    install.path !== installWorkflow ||
    install.head_sha !== binding.installCommit ||
    install.head_branch !== "main" ||
    install.event !== "workflow_dispatch" ||
    install.run_attempt !== 1 ||
    install.status !== "in_progress" ||
    (binding.authorizedManifestSha256 !== undefined &&
      install.display_title !==
        "Scoped readback manifest " + binding.authorizedManifestSha256)
  )
    stop("GITHUB_REVIEW_OR_INSTALL_RUN_UNVERIFIED");

  if (
    install.actor?.id !== binding.authorizedDispatcherId ||
    install.triggering_actor?.id !== binding.authorizedDispatcherId
  )
    stop("INDEPENDENT_INSTALL_DISPATCHER_UNVERIFIED");

  const jobs = await get(
    prefix + "/actions/runs/" + reviewRunId + "/attempts/1/jobs?per_page=100",
  );
  if (
    jobs?.total_count !== 2 ||
    !Array.isArray(jobs.jobs) ||
    jobs.jobs.length !== 2 ||
    !jobs.jobs.every(
      (job) => job.run_id === reviewRunId && job.status === "completed",
    ) ||
    !jobs.jobs.some(
      (job) =>
        job.name === "season1-scoped-readback-review" &&
        job.conclusion === "success",
    ) ||
    !jobs.jobs.some(
      (job) => job.name === "release" && job.conclusion === "skipped",
    )
  )
    stop("NONPRODUCTION_REVIEW_JOBS_UNVERIFIED");

  if (priorProtection !== undefined) {
    if (priorProtection !== protection)
      stop("ENVIRONMENT_CHANGED_SINCE_PREFLIGHT");
    const approvals = await get(
      prefix + "/actions/runs/" + run.id + "/approvals",
    );
    if (!Array.isArray(approvals)) stop("ENVIRONMENT_APPROVAL_UNVERIFIED");
    const relevant = approvals.filter(
      (entry) =>
        Array.isArray(entry?.environments) &&
        entry.environments.some(
          (e) => e?.id === binding.environmentId && e.name === environmentName,
        ),
    );
    if (
      !relevant.some(
        (entry) => entry.state === "approved" && entry.user?.id === reviewerId,
      ) ||
      relevant.some(
        (entry) => entry.state !== "approved" || entry.user?.id !== reviewerId,
      )
    )
      stop("ENVIRONMENT_APPROVAL_UNVERIFIED");
  }

  return { environment: environmentName, protection };
}

export async function prepareApprovedScopedInstall({
  get,
  binding,
  run,
  priorProtection,
  manifest,
}) {
  if (typeof priorProtection !== "string" || !hex.test(priorProtection))
    stop("VERIFIED_ENVIRONMENT_PREFLIGHT_REQUIRED");
  await verifyScopedInstallBoundary({ get, binding, run, priorProtection });
  if (manifest !== undefined || binding.authorizedManifestSha256 !== undefined)
    verifyScopedManifest(manifest, binding);
  return renderScopedReadbackTransition({
    binding: releaseBinding,
    operation: manifest?.operation === "rollback" ? "rollback" : "forward",
    baselineSha256: binding.baselineSha256,
  });
}

export function githubReadOnly(token, request = fetch) {
  if (!token) stop("GITHUB_READ_ONLY_EVIDENCE_INACCESSIBLE");
  return async (route) => {
    try {
      if (
        !/^\/repos\/samuelq800\/econmind-os(?:\/|$)/u.test(route) ||
        route.includes("..")
      )
        stop("GITHUB_READ_ONLY_EVIDENCE_INACCESSIBLE");
      const response = await request("https://api.github.com" + route, {
        method: "GET",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: "Bearer " + token,
          "X-GitHub-Api-Version": "2022-11-28",
        },
      });
      if (
        response.status !== 200 ||
        response.headers.get("link")?.includes('rel="next"')
      )
        stop("GITHUB_READ_ONLY_EVIDENCE_INACCESSIBLE");
      return await response.json();
    } catch {
      stop("GITHUB_READ_ONLY_EVIDENCE_INACCESSIBLE");
    }
  };
}

async function main() {
  const mode = process.argv[2];
  if (
    process.argv.length !== 3 ||
    !["--verify-before-environment", "--render-after-approval"].includes(mode)
  )
    stop("SCOPED_INSTALL_PROTECTION_MODE_REQUIRED");
  const env = process.env;
  let binding;
  let manifest;
  try {
    binding = JSON.parse(env.WORLD_V2_SCOPED_READBACK_OWNER_BINDING);
    manifest = JSON.parse(env.WORLD_V2_SCOPED_READBACK_MANIFEST);
  } catch {
    stop("OWNER_RELEASE_BINDING_UNVERIFIED");
  }
  const manifestSha256 = verifyScopedManifest(manifest, binding);
  if (env.SCOPED_READBACK_MANIFEST_SHA256 !== manifestSha256)
    stop("SCOPED_RELEASE_DISPATCH_MANIFEST_MISMATCH");

  if (
    mode === "--render-after-approval" &&
    (!hex.test(env.SCOPED_READBACK_PROTECTION_SHA256 ?? "") || !env.RUNNER_TEMP)
  )
    stop("VERIFIED_ENVIRONMENT_PREFLIGHT_REQUIRED");
  if (mode === "--verify-before-environment" && !env.GITHUB_OUTPUT)
    stop("VERIFIED_ENVIRONMENT_OUTPUT_REQUIRED");

  const input = {
    get: githubReadOnly(env.GITHUB_READ_ONLY_TOKEN),
    binding,
    manifest,
    run: {
      repository: env.GITHUB_REPOSITORY,
      repositoryId: Number(env.GITHUB_REPOSITORY_ID),
      ref: env.GITHUB_REF,
      event: env.GITHUB_EVENT_NAME,
      attempt: Number(env.GITHUB_RUN_ATTEMPT),
      id: Number(env.GITHUB_RUN_ID),
      actorId: Number(env.GITHUB_ACTOR_ID),
      sha: env.GITHUB_SHA,
      workflowRef: env.GITHUB_WORKFLOW_REF,
      workflowSha: env.GITHUB_WORKFLOW_SHA,
      checkoutSha: execFileSync("git", ["rev-parse", "HEAD"], {
        encoding: "utf8",
      }).trim(),
    },
    priorProtection:
      mode === "--render-after-approval"
        ? env.SCOPED_READBACK_PROTECTION_SHA256
        : undefined,
  };
  if (mode === "--verify-before-environment") {
    const decision = await verifyScopedInstallBoundary(input);
    await appendFile(
      env.GITHUB_OUTPUT,
      `environment=${decision.environment}\nprotection_sha256=${decision.protection}\n`,
    );
    return;
  }
  const sql = await prepareApprovedScopedInstall(input);
  await writeFile(
    path.join(
      env.RUNNER_TEMP,
      "season1-scoped-readback-" + manifest.operation + ".sql",
    ),
    sql,
    {
      flag: "wx",
      mode: 0o600,
    },
  );
  process.stdout.write("SCOPED_INSTALL_PLAN_RENDERED_NO_DATABASE_REQUEST\n");
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  main().catch((error) => {
    process.stderr.write(
      (/^[A-Z][A-Z0-9_]+$/u.test(error?.message)
        ? error.message
        : "SCOPED_INSTALL_PROTECTION_FAILED") + "\n",
    );
    process.exitCode = 1;
  });
}
