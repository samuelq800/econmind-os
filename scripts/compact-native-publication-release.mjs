/** Protected compact source publication only; no reader grant, role creation,
 * registration, lease, clock, commands or start. */
import { readFile, writeFile, appendFile, realpath } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { FIXED } from "./season1-dual-admin-atomic-import.mjs";
import { safeManagementDiagnostic } from "./season1-dual-admin-recovery.mjs";
import {
  readCompactContext,
  verifyCompactContext,
  sealCompactReview,
} from "./compact-native-context-review.mjs";
const env = process.env,
  sha = (x) => createHash("sha256").update(x).digest("hex");
const need = (ok, c) => {
  if (!ok) throw Error("NATIVE_INDUSTRY_COMPACT_RELEASE_" + c);
};
const head = "BEGIN ISOLATION LEVEL READ COMMITTED;\n";
const sentinel =
  " DO $review_only$ BEGIN RAISE EXCEPTION 'INDUSTRY_COMPACT_REVIEW_ONLY_UNBOUND'; END $review_only$;\n";
export function sealCompactNativePlan(m, packet, catalog, now = Date.now()) {
  const p = sealCompactReview(m, packet, catalog, now);
  need(
    p.sql.startsWith(head + sentinel) && p.sql.split(sentinel).length === 2,
    "EXACT_ABORT_SENTINEL",
  );
  const sql = head + p.sql.slice((head + sentinel).length);
  need(
    !sql.includes("INDUSTRY_COMPACT_REVIEW_ONLY_UNBOUND") &&
      Buffer.byteLength(sql) === 416202 &&
      sha(sql) === m.boundSqlSha256,
    "EXACT_BOUND_SQL",
  );
  need(
    sha(p.readback) ===
      "6c0b0a1120bfc9d4a304b260985da104f0dd4cbbf74ec27f7ee56771b08f6080",
    "EXACT_READBACK",
  );
  return { sql, readback: p.readback };
}
async function localPlan(m) {
  const root = path.join(env.GITHUB_WORKSPACE, "world-native-industry-compact");
  need(
    (await realpath(root)) === path.resolve(root) &&
      execFileSync("git", ["-C", root, "rev-parse", "HEAD"], {
        encoding: "utf8",
      }).trim() === m.worldCommit &&
      !execFileSync(
        "git",
        ["-C", root, "status", "--porcelain=v1", "--untracked-files=all"],
        { encoding: "utf8" },
      ).trim(),
    "EXACT_CLEAN_WORLD_CHECKOUT",
  );
  const [packet, catalog] = await Promise.all([
    readFile(
      path.join(env.RUNNER_TEMP, "industry-compact-packet.json"),
      "utf8",
    ),
    readFile(
      path.join(
        root,
        "database/proposals/industry-chunked-opening/industry-fresh-catalog-readback-review.sql",
      ),
      "utf8",
    ),
  ]);
  return sealCompactNativePlan(m, packet, catalog);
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
    throw Error("NATIVE_INDUSTRY_COMPACT_REQUEST_FAILED_RECONCILE_READ_ONLY");
  }
  return r.json();
}
const fields = ["manifest_exact", "rows_exact", "secure_schema", "h0_no_start"];
export function validateCompactNativeReadback(rows) {
  need(
    Array.isArray(rows) &&
      rows.length === 1 &&
      fields.every((k) => rows[0]?.[k] === true),
    "POSTREADBACK",
  );
  return true;
}
async function run(mode) {
  const m = readCompactContext(
    env.SEASON1_NATIVE_INDUSTRY_COMPACT_MANIFEST,
    env.SEASON1_MANIFEST_SHA256,
  );
  const options = { env, execute: mode !== "preflight" };
  if (mode === "preflight") {
    need(!env.SUPABASE_ACCESS_TOKEN, "PREFLIGHT_NO_PRODUCTION_CREDENTIAL");
    const { protection } = await verifyCompactContext(m, options);
    await appendFile(
      env.GITHUB_OUTPUT,
      "environment=supabase-production\nprotection=" + protection + "\n",
    );
    console.log("NATIVE_INDUSTRY_COMPACT_PREFLIGHT_OK");
  } else if (mode === "render") {
    need(!env.SUPABASE_ACCESS_TOKEN, "RENDER_NO_PRODUCTION_CREDENTIAL");
    await verifyCompactContext(m, options);
    const p = await localPlan(m);
    await writeFile(
      path.join(env.RUNNER_TEMP, "industry-compact-bound.sql"),
      p.sql,
      { mode: 0o600, flag: "wx" },
    );
    console.log("NATIVE_INDUSTRY_COMPACT_EXACT_RENDER_OK");
  } else if (mode === "execute") {
    await verifyCompactContext(m, options);
    const p = await localPlan(m),
      sql = await readFile(
        path.join(env.RUNNER_TEMP, "industry-compact-bound.sql"),
        "utf8",
      );
    need(
      sql === p.sql &&
        sha(sql) === m.boundSqlSha256 &&
        Date.parse(m.expiresAt) > Date.now(),
      "EXACT_APPROVED_SQL",
    );
    // Single approved transaction. Never retry an ambiguous response.
    await management(sql);
    validateCompactNativeReadback(await management(p.readback, true));
    console.log("NATIVE_INDUSTRY_COMPACT_PUBLISHED_NO_READER_NO_START");
  } else throw Error("NATIVE_INDUSTRY_COMPACT_RELEASE_MODE");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  run(process.argv[2]).catch((e) => {
    console.error(String(e?.message ?? e));
    process.exitCode = 1;
  });
