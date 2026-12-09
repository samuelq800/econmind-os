import test from "node:test";
import assert from "node:assert/strict";
import { manifestPath, repository, verifyMerge, verifyMergeOnlyAuthorization } from "./check-world-season1-merge-only.mjs";

const fixture = () => {
  const sha = "a".repeat(40), head = "b".repeat(40);
  const pr = { number: 1, merged: true,
    base: { ref: "main", repo: { full_name: repository } },
    head: { sha: head, repo: { full_name: repository } },
    merge_commit_sha: sha, merged_by: { id: 134145263 }, changed_files: 1 };
  const event = { action: "closed", repository: { full_name: repository }, pull_request: structuredClone(pr) };
  return [event, pr, [{ filename: manifestPath, status: "added" }],
    { season: 1, operation: "initial-opening", worldH0Commit: head, worldInstallCommit: head,
      targetSha256: "c".repeat(64), packageSha256: "d".repeat(64) },
    { ref: "refs/heads/main", sha }];
};

for (const merger of [134145263, 258837680]) {
  test("accepts valid evidence for enrolled merger " + merger, () => {
    const input = fixture();
    input[1].merged_by.id = merger;
    assert.equal(verifyMerge(...input).mode, "PREFLIGHT_ONLY");
  });
}

for (const [label, mutate] of [
  ["not a merge", ([event]) => { event.pull_request.merged = false; }],
  ["different repository", ([event]) => { event.repository.full_name = "someone/fork"; }],
  ["fork branch", ([, pr]) => { pr.head.repo.full_name = "someone/fork"; }],
  ["unregistered merger", ([, pr]) => { pr.merged_by.id = 100; }],
  ["wrong base", ([, pr]) => { pr.base.ref = "preview"; }],
  ["wrong revision", ([,,,, context]) => { context.sha = "e".repeat(40); }],
  ["changed PR head", ([, pr]) => { pr.head.sha = "e".repeat(40); }],
  ["mixed changes", ([, pr]) => { pr.changed_files = 2; }],
  ["ordinary PR", ([,, files]) => { files[0].filename = "README.md"; }],
  ["existing target manifest", ([,, files]) => { files[0].status = "modified"; }],
  ["invalid target digest", ([,,, manifest]) => { manifest.targetSha256 = "garbage"; }],
  ["non-string digest", ([,,, manifest]) => { manifest.targetSha256 = ["c".repeat(64)]; }],
  ["extra action", ([,,, manifest]) => { manifest.startClock = true; }],
  ["non-opening operation", ([,,, manifest]) => { manifest.operation = "start"; }],
]) {
  test("rejects " + label, () => {
    const input = fixture();
    mutate(input);
    assert.throws(() => verifyMerge(...input));
  });
}

const policyFixture = () => {
  const data = fixture();
  data[4].runId = 20;
  const registration = { ...data[3], enabled: true, environmentId: 73, expiresAt: "2026-12-31T00:00:00Z" };
  const environment = {
    name: "world-season1-merge-only", id: 73, can_admins_bypass: false,
    deployment_branch_policy: { custom_branch_policies: true, protected_branches: false },
    protection_rules: [{ id: 3, type: "branch_policy" }],
  };
  const policies = { total_count: 1, branch_policies: [{ id: 4, name: "main", type: "branch" }] };
  const run = {
    id: 20, run_attempt: 1, event: "pull_request", head_sha: data[4].sha,
    actor: { id: 134145263 }, triggering_actor: { id: 134145263 },
    repository: { full_name: repository },
    path: ".github/workflows/release-world-season1-merge-only.yml",
  };
  return [...data, registration, environment, policies, run, Date.parse("2026-12-09T00:00:00Z")];
};

test("accepts an exact enrolled merge without requiring human approval", () => {
  assert.equal(verifyMergeOnlyAuthorization(...policyFixture()).mode, "MERGE_EVIDENCE_VERIFIED");
});

for (const [label, mutate] of [
  ["no registration", (a) => { a[5] = null; }],
  ["target mismatch", (a) => { a[5].targetSha256 = "e".repeat(64); }],
  ["expired registration", (a) => { a[5].expiresAt = "2026-12-08T00:00:00Z"; }],
  ["legacy environment", (a) => { a[6].name = "supabase-production"; }],
  ["human-approval rule on dedicated environment", (a) => {
    a[6].protection_rules.push({ id: 5, type: "required_reviewers" });
  }],
  ["environment branch widened", (a) => { a[7].branch_policies[0].name = "*"; }],
  ["wrong runtime", (a) => { a[8].path = ".github/workflows/check-world-season1-merge-only.yml"; }],
  ["run replay", (a) => { a[8].run_attempt = 2; }],
  ["triggerer mismatch", (a) => { a[8].triggering_actor.id = 258837680; }],
]) {
  test("merge-only policy rejects " + label, () => {
    const args = policyFixture();
    mutate(args);
    assert.throws(() => verifyMergeOnlyAuthorization(...args));
  });
}
