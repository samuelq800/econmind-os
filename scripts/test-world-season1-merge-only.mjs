import test from "node:test";
import assert from "node:assert/strict";
import { manifestPath, repository, verifyMerge } from "./check-world-season1-merge-only.mjs";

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
