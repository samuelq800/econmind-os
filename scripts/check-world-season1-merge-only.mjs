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
  const [pr, files, manifest] = await Promise.all([
    get("/pulls/" + id),
    get("/pulls/" + id + "/files?per_page=2"),
    readFile(manifestPath, "utf-8").then(JSON.parse),
  ]);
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
