import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  compactOwnerExecPlanDigest,
  validateCompactOwnerExecManifest,
  validateCompactOwnerExecReadback,
  verifyCompactOwnerExecPrior,
} from "./compact-owner-exec-native-release.mjs";
const root = process.argv[2];
assert.ok(root, "reviewed World source checkout required");
const sourcePaths = {
  industry:
    "database/proposals/industry-chunked-opening/industry-compact-opening-custody.sql",
  rent: "database/proposals/beneficial-rent-chunked-opening/beneficial-rent-compact-scope.sql",
};
const expected = {
  industry: [
    "41001ee9b6ac9a0486180f8e19885b7a7d5809bb170ea551e8cf0408b6bc185d",
    "8e507424b505da06372f37d5a8f83ee79cd7af0e0f932439a12f1c41d820a5b0",
  ],
  rent: [
    "b05319c90aa527f22afbce43b352e1e9a0bfbee218813db876704f63e89659d1",
    "562dbd2c0f3b7cf7a49ceeec717940ff83b4c9b0d178ac39e0628b79fb117a24",
  ],
};
let count = 0;
const pass = (x) => {
  count++;
  assert.ok(x);
};
const rejects = (f) => {
  count++;
  assert.throws(f);
};
const now = Date.parse("2026-01-01T00:00:00.000Z");
for (const scope of ["industry", "rent"]) {
  const s = await readFile(path.join(root, sourcePaths[scope]), "utf8");
  const d = compactOwnerExecPlanDigest(scope, s);
  pass(d.scope === scope);
  pass(d.boundSqlSha256 === expected[scope][0]);
  pass(d.readbackSha256 === expected[scope][1]);
  pass(!Object.hasOwn(d, "sql"));
  pass(!Object.hasOwn(d, "readback"));
  const m = {
    schemaVersion: "season1-native-compact-owner-exec-v1",
    ...d,
    osCommit: "a".repeat(40),
    worldCommit: "b".repeat(40),
    protection: "c".repeat(64),
    expiresAt: "2026-01-01T00:20:00.000Z",
  };
  pass(validateCompactOwnerExecManifest(m, now) === m);
  for (const bad of [
    { ...m, scope: "both" },
    { ...m, priorNativeRunId: "1" },
    { ...m, purpose: "OTHER" },
    { ...m, protection: "0".repeat(64) },
    { ...m, expiresAt: "2026-01-01T01:10:00.000Z" },
    { ...m, extra: true },
    { ...m, sourceSqlSha256: "2".repeat(64) },
    { ...m, priorEvidence: "FAKE" },
    { ...m, priorIndependentReadbackSha256: "0".repeat(64) },
    { ...m, worldCommit: ["b".repeat(40)] },
  ])
    rejects(() => validateCompactOwnerExecManifest(bad, now));
  rejects(() => compactOwnerExecPlanDigest(scope, s + "\n"));
  rejects(() => compactOwnerExecPlanDigest("both", s));
  const title =
    (scope === "industry"
      ? "Season 1 native Industry compact publication "
      : "Season 1 native beneficial rent compact publication ") +
    d.priorManifestSha256;
  const prior = {
    id: Number(d.priorNativeRunId),
    status: "completed",
    conclusion: scope === "industry" ? "success" : "failure",
    run_attempt: 1,
    path: ".github/workflows/release-world-v2-schema.yml",
    repository: { id: 1308370230, full_name: "samuelq800/econmind-os" },
    head_repository: { id: 1308370230 },
    head_sha:
      scope === "industry"
        ? "7f76d0496fdb76d58f302c55fc55b2cb707b948b"
        : "bb8540c72a8a09a8b6a12f1adef03de4cc36868b",
    head_branch: "main",
    event: "workflow_dispatch",
    actor: { id: 134145263 },
    triggering_actor: { id: 134145263 },
    display_title: title,
  };
  const approval = [
    {
      environments: [{ name: "supabase-production", id: 29683682828 }],
      state: "approved",
      user: { id: 258837680 },
    },
  ];
  pass(verifyCompactOwnerExecPrior(m, prior, approval));
  rejects(() =>
    verifyCompactOwnerExecPrior(
      m,
      { ...prior, conclusion: scope === "industry" ? "failure" : "success" },
      approval,
    ),
  );
  rejects(() =>
    verifyCompactOwnerExecPrior(
      m,
      { ...prior, actor: { id: 258837680 } },
      approval,
    ),
  );
  rejects(() => verifyCompactOwnerExecPrior(m, prior, []));
  rejects(() =>
    verifyCompactOwnerExecPrior(
      m,
      { ...prior, head_sha: "c".repeat(40) },
      approval,
    ),
  );
  rejects(() =>
    verifyCompactOwnerExecPrior(
      m,
      { ...prior, repository: { id: 1 } },
      approval,
    ),
  );
  pass(
    validateCompactOwnerExecReadback([
      { read_only: true, exact_scope_post: true },
    ]),
  );
  for (const rows of [
    [],
    [[], [{ read_only: true, exact_scope_post: true }], []],
    [
      { read_only: true, exact_scope_post: true },
      { read_only: true, exact_scope_post: true },
    ],
    [{ exact_scope_post: true }],
    [{ read_only: false, exact_scope_post: true }],
    [{ read_only: true, exact_scope_post: false }],
    [{ read_only: true, exact_scope_post: "true" }],
  ])
    rejects(() => validateCompactOwnerExecReadback(rows));
  console.log(
    JSON.stringify({
      scope,
      sourceSqlSha256: d.sourceSqlSha256,
      reviewSqlSha256: d.reviewSqlSha256,
      boundSqlSha256: d.boundSqlSha256,
      readbackSha256: d.readbackSha256,
    }),
  );
}
console.log("ISOLATED_NATIVE_C_METADATA_AND_REVIEW_NO_PRODUCTION", count);
