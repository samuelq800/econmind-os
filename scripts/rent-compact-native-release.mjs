/** Exact one-row rent scope publication behind the existing native protected approval. No new grants, credentials, activation, lease or start. */
import { readFile, writeFile, appendFile, realpath } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { FIXED } from "./season1-dual-admin-atomic-import.mjs";
import { safeManagementDiagnostic } from "./season1-dual-admin-recovery.mjs";
import {
  readRentCompactManifest,
  verifyRentCompactNativeContext,
  rentCompactSchemaBase,
  loadExactRentOriginal,
} from "./rent-native-context-review.mjs";
import { renderRentCompactPublicationReview } from "./rent-compact-publication-review.mjs";
const env = process.env,
  sha = (x) => createHash("sha256").update(x).digest("hex");
const need = (ok, c) => {
  if (!ok) throw Error("NATIVE_BENEFICIAL_RENT_COMPACT_RELEASE_" + c);
};
const head = "BEGIN ISOLATION LEVEL READ COMMITTED;\n",
  sentinel =
    "DO $review_only$ BEGIN RAISE EXCEPTION 'BENEFICIAL_RENT_COMPACT_PUBLICATION_REVIEW_ONLY_UNBOUND'; END $review_only$;\n";
export async function sealRentCompactNativePlan(
  root,
  m,
  manifestText,
  bundleText,
  { requireGit = true } = {},
) {
  const actual = await realpath(root);
  if (requireGit)
    need(
      actual === path.resolve(root) &&
        execFileSync("git", ["-C", actual, "rev-parse", "HEAD"], {
          encoding: "utf8",
        }).trim() === m.worldCommit &&
        !execFileSync(
          "git",
          ["-C", actual, "status", "--porcelain=v1", "--untracked-files=all"],
          { encoding: "utf8" },
        ).trim(),
      "EXACT_CLEAN_WORLD_CHECKOUT",
    );
  const original = await loadExactRentOriginal(
    actual,
    rentCompactSchemaBase(m),
  );
  const p = renderRentCompactPublicationReview(
    original,
    manifestText,
    bundleText,
  );
  need(
    p.classification === "REVIEW_ONLY_NOT_EXECUTABLE" &&
      p.sha256 === m.compactReviewSqlSha256 &&
      sha(p.sql) === p.sha256,
    "EXACT_UNBOUND_REVIEW",
  );
  need(
    p.sql.startsWith(head + sentinel) && p.sql.split(sentinel).length === 2,
    "EXACT_ABORT_SENTINEL",
  );
  const sql = head + p.sql.slice((head + sentinel).length);
  need(
    !sql.includes("BENEFICIAL_RENT_COMPACT_PUBLICATION_REVIEW_ONLY_UNBOUND") &&
      sha(sql) === m.compactBoundSqlSha256 &&
      Buffer.byteLength(sql) === 61597 &&
      sha(p.readback) === m.compactReadbackSha256,
    "EXACT_BOUND_SQL",
  );
  return { sql, readback: p.readback };
}
async function management(sql, readOnly = false) {
  need(env.SUPABASE_ACCESS_TOKEN, "PRODUCTION_CREDENTIAL");
  const r = await fetch(
    "https://api.supabase.com/v1/projects/" +
      FIXED.projectRef +
      "/database/query",
    {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(120000),
      headers: {
        Authorization: "Bearer " + env.SUPABASE_ACCESS_TOKEN,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query: sql, read_only: readOnly }),
    },
  );
  if (!r.ok) {
    console.error(
      JSON.stringify({
        httpStatus: r.status,
        ...safeManagementDiagnostic(await r.text()),
      }),
    );
    throw Error(
      "NATIVE_BENEFICIAL_RENT_COMPACT_REQUEST_FAILED_RECONCILE_READ_ONLY",
    );
  }
  return r.json();
}
const fields = [
  "secure_catalog",
  "exact_compact",
  "original_private_acl",
  "exact_source",
  "h0_no_start",
];
export function validateRentCompactNativeReadback(rows) {
  need(
    Array.isArray(rows) &&
      rows.length === 1 &&
      fields.every((k) => rows[0]?.[k] === true),
    "POSTREADBACK",
  );
  return true;
}
const input = () =>
  readRentCompactManifest(
    env.SEASON1_NATIVE_RENT_COMPACT_MANIFEST,
    env.SEASON1_MANIFEST_SHA256,
  );
async function localPlan(m) {
  const root = path.join(env.GITHUB_WORKSPACE, "world-native-rent-compact");
  const [manifest, bundle] = await Promise.all([
    readFile(path.join(env.RUNNER_TEMP, "rent-manifest.json"), "utf8"),
    readFile(path.join(env.RUNNER_TEMP, "rent-bundle.json"), "utf8"),
  ]);
  return sealRentCompactNativePlan(root, m, manifest, bundle);
}
async function run(mode) {
  const m = input(),
    options = { env, execute: mode !== "preflight" };
  if (mode === "preflight") {
    need(!env.SUPABASE_ACCESS_TOKEN, "PREFLIGHT_NO_PRODUCTION_CREDENTIAL");
    const { protection } = await verifyRentCompactNativeContext(m, options);
    await appendFile(
      env.GITHUB_OUTPUT,
      "environment=supabase-production\nprotection=" + protection + "\n",
    );
    console.log("NATIVE_BENEFICIAL_RENT_COMPACT_PREFLIGHT_OK");
  } else if (mode === "render") {
    need(!env.SUPABASE_ACCESS_TOKEN, "RENDER_NO_PRODUCTION_CREDENTIAL");
    await verifyRentCompactNativeContext(m, options);
    const p = await localPlan(m);
    await writeFile(
      path.join(env.RUNNER_TEMP, "native-rent-compact-plan.sql"),
      p.sql,
      {
        mode: 0o600,
        flag: "wx",
      },
    );
    console.log("NATIVE_BENEFICIAL_RENT_COMPACT_EXACT_RENDER_OK");
  } else if (mode === "execute") {
    await verifyRentCompactNativeContext(m, options);
    const p = await localPlan(m);
    const sql = await readFile(
      path.join(env.RUNNER_TEMP, "native-rent-compact-plan.sql"),
      "utf8",
    );
    need(
      sql === p.sql &&
        sha(sql) === m.compactBoundSqlSha256 &&
        Date.parse(m.expiresAt) > Date.now(),
      "EXACT_APPROVED_SQL",
    );
    // Only after original native actor, protection and independent approval.
    // One transaction; ambiguous write responses are never blindly retried.
    await management(sql);
    validateRentCompactNativeReadback(await management(p.readback, true));
    console.log("NATIVE_BENEFICIAL_RENT_COMPACT_PUBLISHED_NO_READER_NO_START");
  } else throw Error("NATIVE_BENEFICIAL_RENT_COMPACT_RELEASE_MODE");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  run(process.argv[2]).catch((e) => {
    console.error(String(e?.message ?? e));
    process.exitCode = 1;
  });
