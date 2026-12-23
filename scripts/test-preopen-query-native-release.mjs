import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  validatePreopenQueryManifest,
  renderPreopenQueryInstall,
  renderPreopenQueryPlan,
  worldGet,
  purpose,
  sourceSha,
} from "./preopen-query-native-release.mjs";
const H = (x) => createHash("sha256").update(x).digest("hex");
const now = Date.parse("2026-12-24T00:00:00.000Z");
const m = {
  schemaVersion: "season1-native-preopen-query-install-v1",
  purpose,
  osCommit: "a".repeat(40),
  worldCommit: "b".repeat(40),
  worldReaderHead: "3c217d07e7a756212059080e96b2fd43bd6a0393",
  worldQueryHead: "134b9b36814061be4d9441c9310aef0213b9fba0",
  priorNativeRunId: "51380259424",
  priorManifestSha256:
    "5ede20d8149f63cdc6d6bdf7953af41a1bd83517dd273a3efb5ca86744710aba",
  sourceSqlSha256: sourceSha,
  planSha256: "c".repeat(64),
  protection: "d".repeat(64),
  expiresAt: "2026-12-24T00:30:00.000Z",
};
const source = readFileSync(process.argv[2], "utf8");
assert.equal(H(source), sourceSha);
assert.equal(validatePreopenQueryManifest(m, now), m);
const sql = renderPreopenQueryInstall(source, m, now);
assert.match(sql, /CREATE ROLE world_v2_preopen_query NOLOGIN/);
assert.doesNotMatch(sql, /REVIEW_ONLY_UNBOUND|LOGIN PASSWORD/);
assert.equal(
  sql,
  source.replace(
    "DO $review_only$ BEGIN RAISE EXCEPTION 'PREOPEN_QUERY_IDENTITY_REVIEW_ONLY_UNBOUND'; END $review_only$;\n",
    "",
  ),
);
const bytes = renderPreopenQueryPlan(source, m, now);
const plan = JSON.parse(bytes);
assert.equal(plan.sha256, H(sql));
assert.equal(plan.sql, sql);
assert.equal(plan.purpose, purpose);
assert.match(plan.readback, /no_raw/);
assert.match(plan.readback, /no_runtime/);
assert.equal(
  renderPreopenQueryPlan(source, { ...m, planSha256: H(bytes) }, now),
  bytes,
);
for (const bad of [
  { ...m, worldQueryHead: "c".repeat(40) },
  { ...m, worldReaderHead: "c".repeat(40) },
  { ...m, priorNativeRunId: "1" },
  { ...m, expiresAt: "2026-12-24T00:00:00.000Z" },
  { ...m, extra: true },
  { ...m, sourceSqlSha256: "f".repeat(64) },
])
  assert.throws(() => validatePreopenQueryManifest(bad, now), /MANIFEST/);
assert.throws(
  () => renderPreopenQueryInstall(source + " ", m, now),
  /SOURCE_BYTES/,
);
let count = 0;
const pauses = [];
const req = async () => {
  count++;
  return count < 4
    ? { ok: false, status: 403, headers: new Headers() }
    : { ok: true, json: async () => ({ merged: true }) };
};
assert.deepEqual(
  await worldGet(
    "/repos/samuelq800/econmind-os-world-simulation/pulls/293",
    "fixture-token",
    req,
    async (ms) => pauses.push(ms),
  ),
  { merged: true },
);
assert.equal(count, 4);
assert.deepEqual(pauses, [250, 500, 1000]);
await assert.rejects(
  worldGet(
    "/repos/samuelq800/econmind-os-world-simulation/pulls/999",
    "fixture-token",
    req,
  ),
  /WORLD_ROUTE/,
);
console.log(
  "PREOPEN_QUERY_NATIVE_CONTEXT_EXACT_SOURCE_NOLOGIN_ONLY_RETRY_PASS",
);
