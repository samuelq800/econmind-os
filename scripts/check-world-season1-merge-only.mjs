import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export const repository = "samuelq800/econmind-os";
export const manifestPath = "release/world-season1/production.json";
const main = "refs/heads/main";
const allowed = new Set([134145263, 258837680]);
const revision = /^[0-9a-f]{40}$/;
const digest = /^[0-9a-f]{64}$/;
const matches = (pattern, value) => typeof value === "string" && pattern.test(value);
const requireEvidence = (condition, message) => {
  if (!condition) throw new Error(message);
};

// This check does not issue or authorize production credentials. Target
// registration, exact-head CI, input readback and replay prevention are separate.
export function verifyMerge(event, pr, files, manifest, context) {
  requireEvidence(
    event?.action === "closed" && event?.pull_request?.merged === true &&
    context?.ref === main && event?.repository?.full_name === repository &&
    matches(revision, context?.sha),
    "Expected a protected main merge",
  );
  const id = event.pull_request.number;
  requireEvidence(
    Number.isSafeInteger(id) && id > 0 && pr?.number === id &&
    pr?.merged === true && pr?.base?.ref === "main" &&
    pr?.base?.repo?.full_name === repository &&
    pr?.head?.repo?.full_name === repository &&
    matches(revision, pr?.head?.sha) &&
    event.pull_request.head?.sha === pr.head.sha &&
    pr?.merge_commit_sha === context.sha &&
    event.pull_request.merge_commit_sha === context.sha &&
    allowed.has(pr?.merged_by?.id),
    "Merge evidence does not match",
  );
  requireEvidence(
    pr?.changed_files === 1 && Array.isArray(files) && files.length === 1 &&
    files[0].filename === manifestPath && files[0].status === "added",
    "Require one newly added Season 1 release manifest and no other changes",
  );
  const keys = ["season", "operation", "worldH0Commit", "worldInstallCommit", "targetSha256", "packageSha256"];
  requireEvidence(
    manifest && typeof manifest === "object" && !Array.isArray(manifest) &&
    Object.keys(manifest).length === keys.length && keys.every((key) => Object.hasOwn(manifest, key)) &&
    manifest.season === 1 && manifest.operation === "initial-opening" &&
    matches(revision, manifest.worldH0Commit) && matches(revision, manifest.worldInstallCommit) &&
    matches(digest, manifest.targetSha256) && matches(digest, manifest.packageSha256),
    "Invalid Season 1 opening manifest",
  );
  return { mode: "PREFLIGHT_ONLY", pr: id, mergeCommit: context.sha };
}

// The dedicated merge-only path must never inherit the legacy production
// environment or accept a caller-provided approval flag. Its registration
// must come from trusted release configuration, not the PR manifest.
export function verifyMergeOnlyAuthorization(
  event, pr, files, manifest, context, registration, environment, branchPolicies, run, now,
) {
  const evidence = verifyMerge(event, pr, files, manifest, context);
  const safeId = (value) => Number.isSafeInteger(value) && value > 0;
  requireEvidence(
    registration?.enabled === true && safeId(registration.environmentId) &&
    registration.season === 1 && registration.operation === "initial-opening" &&
    registration.worldH0Commit === manifest.worldH0Commit &&
    registration.worldInstallCommit === manifest.worldInstallCommit &&
    registration.targetSha256 === manifest.targetSha256 &&
    registration.packageSha256 === manifest.packageSha256 &&
    typeof registration.expiresAt === "string" && Number.isFinite(now) &&
    Date.parse(registration.expiresAt) > now,
    "MERGE_ONLY_PRODUCTION_TARGET_NOT_REGISTERED",
  );
  const policy = branchPolicies?.branch_policies?.[0];
  const rules = environment?.protection_rules;
  requireEvidence(
    environment?.name === "world-season1-merge-only" &&
    environment.id === registration.environmentId &&
    environment.can_admins_bypass === false &&
    environment.deployment_branch_policy?.custom_branch_policies === true &&
    environment.deployment_branch_policy?.protected_branches === false &&
    Array.isArray(rules) && rules.length === 1 &&
    rules[0]?.type === "branch_policy" && safeId(rules[0].id) &&
    branchPolicies?.total_count === 1 && branchPolicies?.branch_policies?.length === 1 &&
    safeId(policy?.id) && policy.name === "main" && policy.type === "branch",
    "MERGE_ONLY_ENVIRONMENT_UNVERIFIED",
  );
  requireEvidence(
    safeId(run?.id) && run.id === context.runId && run.run_attempt === 1 &&
    run.event === "pull_request" && run.head_sha === evidence.mergeCommit &&
    run.repository?.full_name === repository &&
    run.actor?.id === pr.merged_by.id && run.triggering_actor?.id === pr.merged_by.id &&
    run.path === ".github/workflows/release-world-season1-merge-only.yml",
    "MERGE_ONLY_RUN_UNVERIFIED",
  );
  return Object.freeze({
    mode: "MERGE_EVIDENCE_VERIFIED",
    pr: evidence.pr,
    osCommit: evidence.mergeCommit,
    runId: run.id,
    mergedBy: pr.merged_by.id,
    environmentId: environment.id,
    targetSha256: manifest.targetSha256,
  });
}

async function run() {
  const event = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, "utf-8"));
  const id = event?.pull_request?.number;
  requireEvidence(Number.isSafeInteger(id) && id > 0, "Invalid pull request number");
  requireEvidence(process.env.GITHUB_TOKEN, "GitHub read token missing");
  const get = async (path) => {
    const response = await fetch("https://api.github.com/repos/" + repository + path, {
      redirect: "error",
      headers: { Authorization: "Bearer " + process.env.GITHUB_TOKEN, Accept: "application/vnd.github+json" },
    });
    requireEvidence(response.ok, "GitHub readback failed: " + response.status);
    return response.json();
  };
  const pr = await get("/pulls/" + id);
  const total = pr?.changed_files;
  requireEvidence(
    Number.isSafeInteger(total) && total > 0 && total <= 3000,
    "Invalid changed-file count",
  );
  const files = [];
  const names = new Set();
  for (let page = 1; files.length < total; page += 1) {
    const batch = await get("/pulls/" + id + "/files?per_page=100&page=" + page);
    requireEvidence(
      Array.isArray(batch) && batch.length === Math.min(100, total - files.length),
      "Incomplete changed-file evidence",
    );
    for (const file of batch) {
      requireEvidence(
        typeof file?.filename === "string" && file.filename.length > 0 &&
          !names.has(file.filename),
        "Invalid changed-file evidence",
      );
      names.add(file.filename);
      files.push(file);
    }
  }
  // The workflow also runs when its own source is merged.
  if (!names.has(manifestPath)) {
    console.log("Not a Season 1 release manifest merge");
    return;
  }
  const manifest = JSON.parse(await readFile(manifestPath, "utf-8"));
  console.log(JSON.stringify(verifyMerge(event, pr, files, manifest, {
    ref: process.env.GITHUB_REF,
    sha: process.env.GITHUB_SHA,
  })));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
