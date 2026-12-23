import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { canonical } from "./season1-dual-admin-atomic-import.mjs";
import {
  validatePreopenLoginManifest,
  renderPreopenLoginProtectedMetadata,
  renderPreopenLoginProtectedSql,
  purpose,
  sourceHead,
  sourceSha,
  queryHead,
} from "./preopen-login-native-protected-review.mjs";
const H = (x) => createHash("sha256").update(x).digest("hex");
const now = Date.parse("2026-12-24T00:00:00.000Z"),
  root = await realpath(process.argv[2]);
const sourcePath =
  root +
  "/database/proposals/helpers/render-preopen-login-enrollment-review.mjs";
const source = await import(pathToFileURL(sourcePath).href);
const ephemeral = source.generatePreopenFixtureCredentials();
const v = Object.fromEntries(
  Object.entries(ephemeral).map(([role, x]) => [role, x.verifier]),
);
const raw = source.renderPreopenLoginEnrollmentReview(v).sql;
const sentinel =
  "DO $review_only$ BEGIN RAISE EXCEPTION 'PREOPEN_LOGIN_ENROLLMENT_REVIEW_ONLY_UNBOUND'; END $review_only$;\n";
const expected = raw.replace(sentinel, "");
let m = {
  schemaVersion: "season1-native-preopen-machine-login-v1",
  purpose,
  osCommit: "a".repeat(40),
  worldCommit: "b".repeat(40),
  worldLoginHead: sourceHead,
  worldQueryHead: queryHead,
  queryNativeRunId: "12345",
  queryNativeManifestSha256: "c".repeat(64),
  sourceModuleSha256: sourceSha,
  verifierMapSha256: H(canonical(v)),
  enrollmentSqlSha256: H(expected),
  planSha256: "d".repeat(64),
  protection: "e".repeat(64),
  expiresAt: "2026-12-24T00:30:00.000Z",
};
m = { ...m, planSha256: H(renderPreopenLoginProtectedMetadata(m, now)) };
const args = {
  m,
  sourcePath,
  expectedRoot: root,
  verifierSecret: JSON.stringify(v),
  now,
};
const result = await renderPreopenLoginProtectedSql(args);
assert.ok(result === expected);
const meta = renderPreopenLoginProtectedMetadata(m, now);
assert.ok(!meta.includes("SCRAM-SHA-256$"));
assert.ok(
  Object.values(ephemeral).every(
    (x) => !meta.includes(x.password) && !meta.includes(x.verifier),
  ),
);
await assert.rejects(
  renderPreopenLoginProtectedSql({
    ...args,
    verifierSecret: JSON.stringify({
      ...v,
      world_v2_preopen_release: v.world_v2_preopen_query,
    }),
  }),
  /SECRET_DIGEST/,
);
await assert.rejects(
  renderPreopenLoginProtectedSql({ ...args, sourcePath: root }),
  /SOURCE/,
);
await assert.rejects(
  renderPreopenLoginProtectedSql({
    ...args,
    m: { ...m, planSha256: "f".repeat(64) },
  }),
  /PLAN_DIGEST/,
);
assert.throws(
  () =>
    validatePreopenLoginManifest(
      { ...m, expiresAt: "2026-12-24T00:00:00.000Z" },
      now,
    ),
  /MANIFEST/,
);
assert.throws(
  () =>
    validatePreopenLoginManifest({ ...m, worldLoginHead: "0".repeat(40) }, now),
  /MANIFEST/,
);
console.log(
  "PREOPEN_LOGIN_PROTECTED_METADATA_SECRET_DIGEST_SCOPE_FIXTURE_PASS",
);
