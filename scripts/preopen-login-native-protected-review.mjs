/** Source-only secure release-plan construction. No real credentials are
 * generated, printed or dispatched by this module. A separate protected
 * workflow must first prove exact merged source, prior NOLOGIN release and
 * independent native approval before loading the environment secret. */
import { createHash } from "node:crypto";
import { canonical } from "./season1-dual-admin-atomic-import.mjs";
import { pathToFileURL } from "node:url";
import { readFile, realpath } from "node:fs/promises";
const H = (x) => createHash("sha256").update(x).digest("hex");
const need = (ok, c) => {
  if (!ok) throw Error("PREOPEN_LOGIN_PROTECTED_REVIEW_" + c);
};
const hex = /^[a-f0-9]{64}$/u,
  commit = /^[a-f0-9]{40}$/u,
  id = /^[1-9][0-9]{0,15}$/u;
export const purpose = "ENROLL_WORLD_SEASON1_NATIVE_PREOPEN_MACHINE_LOGINS";
export const sourceHead = "d7e61c1b9fe17aad8c86f7d1ba4a2d130cc5836b";
export const sourceSha =
  "b262e159070a1f7e141f3d37bd2449ff4696072ad9b6460061342bdea021b957";
export const queryHead = "134b9b36814061be4d9441c9310aef0213b9fba0";
const names = [
  "world_v2_preopen_release",
  "world_v2_preopen_writer",
  "world_v2_preopen_fact",
  "world_v2_preopen_state",
  "world_v2_preopen_query",
].sort();
const sentinel =
  "DO $review_only$ BEGIN RAISE EXCEPTION 'PREOPEN_LOGIN_ENROLLMENT_REVIEW_ONLY_UNBOUND'; END $review_only$;\n";
export function validatePreopenLoginManifest(m, now = Date.now()) {
  const keys = [
    "schemaVersion",
    "purpose",
    "osCommit",
    "worldCommit",
    "worldLoginHead",
    "worldQueryHead",
    "queryNativeRunId",
    "queryNativeManifestSha256",
    "sourceModuleSha256",
    "verifierMapSha256",
    "enrollmentSqlSha256",
    "planSha256",
    "protection",
    "expiresAt",
  ].sort();
  need(
    m &&
      Object.keys(m).sort().join(",") === keys.join(",") &&
      m.schemaVersion === "season1-native-preopen-machine-login-v1" &&
      m.purpose === purpose &&
      [m.osCommit, m.worldCommit].every((x) => commit.test(x ?? "")) &&
      m.worldLoginHead === sourceHead &&
      m.worldQueryHead === queryHead &&
      m.sourceModuleSha256 === sourceSha &&
      id.test(m.queryNativeRunId ?? "") &&
      Number.isSafeInteger(Number(m.queryNativeRunId)) &&
      [
        m.queryNativeManifestSha256,
        m.verifierMapSha256,
        m.enrollmentSqlSha256,
        m.planSha256,
        m.protection,
      ].every((x) => hex.test(x ?? "") && !/^0+$/.test(x)) &&
      typeof m.expiresAt === "string" &&
      Number.isFinite(Date.parse(m.expiresAt)) &&
      new Date(Date.parse(m.expiresAt)).toISOString() === m.expiresAt &&
      Date.parse(m.expiresAt) > now &&
      Date.parse(m.expiresAt) <= now + 3600000,
    "MANIFEST",
  );
  return m;
}
/** This non-secret plan contains only the exact authorization and digests. */
export function renderPreopenLoginProtectedMetadata(m, now = Date.now()) {
  validatePreopenLoginManifest(m, now);
  return canonical({
    purpose,
    sourceHead,
    sourceSha,
    queryHead,
    queryNativeRunId: m.queryNativeRunId,
    queryNativeManifestSha256: m.queryNativeManifestSha256,
    worldCommit: m.worldCommit,
    verifierMapSha256: m.verifierMapSha256,
    enrollmentSqlSha256: m.enrollmentSqlSha256,
    roles: names,
  });
}
/** Input must be the exact immutable checkout path, not a supplied callback.
 * Execute only after real production workflow approval; this renderer does
 * not itself grant authority and never prints SQL/verifiers. */
export async function renderPreopenLoginProtectedSql({
  m,
  sourcePath,
  expectedRoot,
  verifierSecret,
  now = Date.now(),
}) {
  validatePreopenLoginManifest(m, now);
  need(
    H(renderPreopenLoginProtectedMetadata(m, now)) === m.planSha256,
    "PLAN_DIGEST",
  );
  const root = await realpath(expectedRoot),
    file = await realpath(sourcePath);
  need(
    root === expectedRoot &&
      file ===
        root +
          "/database/proposals/helpers/render-preopen-login-enrollment-review.mjs" &&
      H(await readFile(file)) === sourceSha,
    "SOURCE",
  );
  let verifiers;
  try {
    verifiers = JSON.parse(verifierSecret);
  } catch {
    throw Error("PREOPEN_LOGIN_PROTECTED_REVIEW_SECRET_FORMAT");
  }
  need(
    verifiers &&
      Object.keys(verifiers).sort().join(",") === names.join(",") &&
      names.every((n) => typeof verifiers[n] === "string"),
    "FIXED_SECRET_MAP",
  );
  need(H(canonical(verifiers)) === m.verifierMapSha256, "SECRET_DIGEST");
  const source = await import(pathToFileURL(file).href);
  const result = source.renderPreopenLoginEnrollmentReview(verifiers);
  need(
    result.classification === "REVIEW_ONLY_NOT_EXECUTABLE" &&
      result.sha256 === H(result.sql) &&
      result.sql.split(sentinel).length === 2,
    "SOURCE_RENDER",
  );
  const sql = result.sql.replace(sentinel, "");
  need(
    H(sql) === m.enrollmentSqlSha256 &&
      Buffer.byteLength(sql) < 50000 &&
      !/\bGRANT\b|CREATE ROLE|CREATE USER/i.test(sql) &&
      names.every((n) => sql.includes("ALTER ROLE " + n + " LOGIN PASSWORD ")),
    "SQL_DIGEST_OR_SCOPE",
  );
  // Only a truly protected caller may submit this in memory via the fixed
  // existing project-management API. Do not serialize or log this object.
  return sql;
}
