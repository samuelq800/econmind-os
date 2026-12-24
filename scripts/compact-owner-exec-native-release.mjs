/** Scope-specific protected release candidate. Original review artifact remains
 * abort-first/ROLLBACK; never invoke this source directly against production.
 * Only an exact existing protected workflow approval can enable the native run. */
import { readFile, writeFile, appendFile, realpath } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { FIXED, canonical } from "./season1-dual-admin-atomic-import.mjs";
import { renderCompactOwnerExecReview } from "./compact-owner-exec-review.mjs";
import { safeManagementDiagnostic } from "./season1-dual-admin-recovery.mjs";
import {
  githubReadOnly,
  validateProtection,
} from "./check-world-v2-season1-install-protection.mjs";
import {
  verifySeason1NativeRun,
  verifySeason1NativeApproval,
} from "./world-v2-season1-490-install-review.mjs";
import { worldGet } from "./preopen-query-native-release.mjs";
const sha = (s) => createHash("sha256").update(s).digest("hex");
const env = process.env;
const wf = ".github/workflows/release-world-v2-schema.yml";
const prefix = "/repos/" + FIXED.repo;
const world = "/repos/samuelq800/econmind-os-world-simulation";
const hex = /^[a-f0-9]{64}$/u,
  commit = /^[a-f0-9]{40}$/u;
const runId = (x) =>
  typeof x === "string" &&
  /^[1-9][0-9]{0,15}$/u.test(x) &&
  Number.isSafeInteger(Number(x));
const need = (ok, code) => {
  if (!ok) throw Error("NATIVE_COMPACT_OWNER_EXEC_" + code);
};
const reviewHead = "BEGIN ISOLATION LEVEL READ COMMITTED;\n";
const sentinel =
  "DO $review_only$ BEGIN RAISE EXCEPTION 'COMPACT_OWNER_EXEC_REVIEW_ONLY_UNBOUND'; END $review_only$;\n";
const tail = "ROLLBACK;\n";
const def = Object.freeze({
  industry: Object.freeze({
    purpose: "GRANT_WORLD_SEASON1_NATIVE_INDUSTRY_COMPACT_OWNER_EXEC",
    title: "Season 1 native Industry compact owner EXEC grant",
    priorTitle: "Season 1 native Industry compact publication ",
    priorConclusion: "success",
    priorRun: "51465236268",
    priorHead: "7f76d0496fdb76d58f302c55fc55b2cb707b948b",
    priorManifest:
      "326900e0bb0742a507d0c9901a1d25b93c4f6ad2e5ba60270e2ea200ba527425",
    priorEvidence: "NATIVE_SUCCESS_AND_INDEPENDENT_READBACK",
    priorIndependentReadbackSha256: null,
    source:
      "database/proposals/industry-chunked-opening/industry-compact-opening-custody.sql",
    sourceSha:
      "8b692226fdb7c2e288fe8d28b3eec4f3dc8a68acead5691c8e3dcb5f0db448e4",
    reviewSha:
      "f067da4f256a3ed0fd1f0544a04f7a624ef345b569939d9fcd4b8678636d57f2",
    grants: [
      "GRANT EXECUTE ON FUNCTION world_v2.read_industry_compact_opening_country(text,text,text,text,text) TO world_v2_industry_source_owner;",
    ],
  }),
  rent: Object.freeze({
    purpose: "GRANT_WORLD_SEASON1_NATIVE_RENT_COMPACT_OWNER_EXEC",
    title: "Season 1 native beneficial rent compact owner EXEC grant",
    priorTitle: "Season 1 native beneficial rent compact publication ",
    priorConclusion: "failure",
    priorRun: "51478443423",
    priorHead: "bb8540c72a8a09a8b6a12f1adef03de4cc36868b",
    priorManifest:
      "3964e54b6bdbccd929195e9aa3c83f982c82cee15fcb7bdbd33e308e9871f536",
    priorEvidence:
      "TERMINAL_FAILURE_WITH_AUTHENTIC_APPROVAL_AND_INDEPENDENT_PERSISTED_READBACK_NOT_NATIVE_SUCCESS",
    priorIndependentReadbackSha256:
      "d88c9c6c0aded921f04502ef52bd1cd193fba78ddc26349bf096912303342dda",
    source:
      "database/proposals/beneficial-rent-chunked-opening/beneficial-rent-compact-scope.sql",
    sourceSha:
      "f70c4f80253990d5e41421b4aac0c48410d8a2fe0878a3696006f65a4ce2bd3c",
    reviewSha:
      "3780a8da0dfd6775f7377395bc5ea08d11fb5d1c4c9befee3fc5cefd5f069c93",
    grants: [
      "GRANT EXECUTE ON FUNCTION world_v2.read_beneficial_rent_compact_scope(text,text,text,text,text,integer) TO world_v2_beneficial_rent_source_owner;",
      "GRANT EXECUTE ON FUNCTION world_v2.beneficial_rent_compact_canonical_json(jsonb) TO world_v2_beneficial_rent_source_owner;",
    ],
  }),
});
const exactScope = (scope) => {
  need(typeof scope === "string" && Object.hasOwn(def, scope), "SCOPE");
  return def[scope];
};
const title = (m, h) => exactScope(m.scope).title + " " + h;
// Original raw opening chunks are outside the three routine grants; keep the
// independent production invariant inside this protected transaction as well.
const rawChunkGuard = `EXISTS(SELECT FROM pg_class c WHERE c.oid=to_regclass('world_v2.opening_seed_payload_chunk') AND c.relowner='postgres'::regrole AND c.relkind='r' AND c.relrowsecurity AND c.relforcerowsecurity) AND NOT EXISTS(SELECT FROM pg_class c CROSS JOIN (VALUES ('world_v2_industry_source_owner'),('world_v2_industry_source_reader'),('world_v2_industry_source_publisher'),('world_v2_beneficial_rent_source_owner'),('world_v2_beneficial_rent_source_reader'),('world_v2_beneficial_rent_source_publisher'),('anon'),('authenticated'),('service_role')) d(role_name) WHERE c.oid=to_regclass('world_v2.opening_seed_payload_chunk') AND (has_table_privilege(d.role_name,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') OR has_any_column_privilege(d.role_name,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))`;
const rawCheck = `DO $raw_chunk_scope$ BEGIN IF (${rawChunkGuard}) IS NOT TRUE THEN RAISE EXCEPTION 'COMPACT_OWNER_EXEC_RAW_CHUNK_SCOPE_FAILED'; END IF; END $raw_chunk_scope$;
`;
// New candidate program, never mutates the original review module or its SQL.
function plan(scope, source) {
  const d = exactScope(scope);
  const r = renderCompactOwnerExecReview(scope, source);
  need(
    r.classification === "SOURCE_ONLY_REVIEW_NOT_AUTHORITY" &&
      r.canExecute === false &&
      r.requiresExistingProtectedNativeApproval === true &&
      r.requiresIndependentReadback === true &&
      r.sourceSha256 === d.sourceSha &&
      r.reviewSqlSha256 === d.reviewSha &&
      sha(r.sql) === d.reviewSha &&
      r.sql.startsWith(reviewHead + sentinel) &&
      r.sql.endsWith(tail) &&
      r.sql.split(sentinel).length === 2 &&
      r.sql.split(tail).length === 2,
    "EXACT_REVIEW",
  );
  const body = r.sql.slice((reviewHead + sentinel).length, -tail.length);
  const grants = body.split("\n").filter((line) => /^GRANT /.test(line));
  need(
    JSON.stringify(grants) === JSON.stringify(d.grants) &&
      !/^\s*(?:ALTER ROLE|CREATE ROLE|INSERT INTO|DELETE FROM|TRUNCATE)\b/im.test(
        body,
      ) &&
      !/WITH GRANT OPTION/i.test(grants.join("\n")),
    "EXACT_NARROW_GRANTS",
  );
  const match = body.match(
    /DO \$scope_after\$ BEGIN IF \(([\s\S]+?)\) IS NOT TRUE THEN RAISE EXCEPTION 'COMPACT_OWNER_EXEC_SCOPE_AFTER_FAILED'; END IF; END \$scope_after\$;/,
  );
  need(match && body.split("DO $scope_after$").length === 2, "AFTER_GUARD");
  // The newly bound transaction is separate. It retains the same locks, pre and post predicates.
  const sql =
    reviewHead +
    body.replace(grants[0], rawCheck + grants[0]) +
    rawCheck +
    "COMMIT;\n";
  // Management API's read_only flag owns the transaction. Return exactly one
  // SELECT result, not a BEGIN/SELECT/ROLLBACK sequence. Retain both the actual
  // read-only and original READ COMMITTED/target/post-scope predicates.
  const readback =
    "SELECT current_setting('transaction_read_only')='on' AS read_only, (" +
    match[1] +
    ") AND (" +
    rawChunkGuard +
    ") AS exact_scope_post;";
  return { sql, readback };
}
// Only non-secret hashes for dispatch construction; no executable SQL returned.
export function compactOwnerExecPlanDigest(scope, source) {
  const d = exactScope(scope),
    p = plan(scope, source);
  return Object.freeze({
    scope,
    purpose: d.purpose,
    sourceSqlSha256: d.sourceSha,
    reviewSqlSha256: d.reviewSha,
    boundSqlSha256: sha(p.sql),
    readbackSha256: sha(p.readback),
    priorNativeRunId: d.priorRun,
    priorManifestSha256: d.priorManifest,
    priorEvidence: d.priorEvidence,
    priorIndependentReadbackSha256: d.priorIndependentReadbackSha256,
  });
}
export function validateCompactOwnerExecManifest(m, now = Date.now()) {
  need(m && typeof m === "object" && !Array.isArray(m), "MANIFEST");
  const d = exactScope(m.scope);
  const keys = [
    "schemaVersion",
    "scope",
    "purpose",
    "osCommit",
    "worldCommit",
    "sourceSqlSha256",
    "reviewSqlSha256",
    "boundSqlSha256",
    "readbackSha256",
    "priorNativeRunId",
    "priorManifestSha256",
    "priorEvidence",
    "priorIndependentReadbackSha256",
    "protection",
    "expiresAt",
  ];
  need(
    Object.keys(m).sort().join(",") === keys.sort().join(",") &&
      m.schemaVersion === "season1-native-compact-owner-exec-v1" &&
      m.purpose === d.purpose &&
      [m.osCommit, m.worldCommit].every(
        (x) => typeof x === "string" && commit.test(x),
      ) &&
      m.sourceSqlSha256 === d.sourceSha &&
      m.reviewSqlSha256 === d.reviewSha &&
      m.priorNativeRunId === d.priorRun &&
      m.priorManifestSha256 === d.priorManifest &&
      m.priorEvidence === d.priorEvidence &&
      m.priorIndependentReadbackSha256 === d.priorIndependentReadbackSha256 &&
      [m.boundSqlSha256, m.readbackSha256, m.protection].every(
        (x) => typeof x === "string" && hex.test(x) && x !== "0".repeat(64),
      ) &&
      typeof m.expiresAt === "string" &&
      Number.isFinite(Date.parse(m.expiresAt)) &&
      new Date(Date.parse(m.expiresAt)).toISOString() === m.expiresAt &&
      Date.parse(m.expiresAt) > now &&
      Date.parse(m.expiresAt) <= now + 3600000,
    "MANIFEST",
  );
  return m;
}
function manifest() {
  const raw = env.SEASON1_NATIVE_COMPACT_OWNER_EXEC_MANIFEST,
    m = validateCompactOwnerExecManifest(JSON.parse(raw ?? "null"));
  need(
    raw === canonical(m) && sha(raw) === env.SEASON1_MANIFEST_SHA256,
    "MANIFEST_DIGEST",
  );
  return m;
}
export function verifyCompactOwnerExecPrior(m, prior, approvals) {
  const d = exactScope(m.scope);
  need(
    String(prior.id) === d.priorRun &&
      prior.status === "completed" &&
      prior.conclusion === d.priorConclusion &&
      prior.run_attempt === 1 &&
      prior.repository?.id === 1308370230 &&
      prior.head_repository?.id === 1308370230 &&
      prior.repository?.full_name === FIXED.repo &&
      prior.head_sha === d.priorHead &&
      prior.path === wf &&
      prior.head_branch === "main" &&
      prior.event === "workflow_dispatch" &&
      prior.actor?.id === FIXED.dispatcherId &&
      prior.triggering_actor?.id === FIXED.dispatcherId,
    "PRIOR_NATIVE_RUN",
  );
  // Rent deliberately retains its terminal native failure + independently reconciled persisted readback.
  verifySeason1NativeApproval(
    { authorizedManifestSha256: d.priorManifest },
    { run: prior, approvals },
    d.priorManifest,
    d.priorTitle + d.priorManifest,
  );
  return true;
}
async function native(m, execute) {
  const d = exactScope(m.scope);
  need(
    env.SEASON1_COMPACT_OWNER_EXEC_CONFIRMATION === d.purpose &&
      env.GITHUB_REPOSITORY === FIXED.repo &&
      env.GITHUB_REF === "refs/heads/main" &&
      env.GITHUB_EVENT_NAME === "workflow_dispatch" &&
      env.GITHUB_RUN_ATTEMPT === "1" &&
      env.GITHUB_ACTOR_ID === String(FIXED.dispatcherId) &&
      env.GITHUB_SHA === m.osCommit &&
      env.GITHUB_WORKFLOW_REF === FIXED.repo + "/" + wf + "@refs/heads/main" &&
      env.GITHUB_JOB ===
        (execute
          ? "season1-native-compact-owner-exec-protected"
          : "season1-native-compact-owner-exec-preflight") &&
      runId(env.GITHUB_RUN_ID),
    "CONTEXT",
  );
  const get = githubReadOnly(env.GITHUB_TOKEN),
    route = prefix + "/actions/runs/" + env.GITHUB_RUN_ID,
    priorRoute = prefix + "/actions/runs/" + d.priorRun;
  const [run, main, environment, branchPolicies, wm, prior, priorApproval] =
    await Promise.all([
      get(route),
      get(prefix + "/branches/main"),
      get(prefix + "/environments/supabase-production"),
      get(
        prefix +
          "/environments/supabase-production/deployment-branch-policies?per_page=100",
      ),
      worldGet(world + "/branches/main"),
      get(priorRoute),
      get(priorRoute + "/approvals"),
    ]);
  need(
    main.name === "main" &&
      main.commit.sha === m.osCommit &&
      wm.name === "main" &&
      wm.commit.sha === m.worldCommit &&
      String(run.id) === env.GITHUB_RUN_ID &&
      run.display_title === title(m, env.SEASON1_MANIFEST_SHA256),
    "RUN_MAIN",
  );
  const protection = validateProtection(environment, branchPolicies, {
    environmentId: FIXED.envId,
  });
  need(protection === m.protection, "PROTECTION");
  const os = { run, mainCommit: main.commit.sha, environment, branchPolicies };
  verifySeason1NativeRun(
    {
      osCommit: m.osCommit,
      dispatcherId: FIXED.dispatcherId,
      workflowPath: wf,
    },
    os,
  );
  verifyCompactOwnerExecPrior(m, prior, priorApproval);
  if (execute) {
    need(
      env.SEASON1_COMPACT_OWNER_EXEC_PREFLIGHT_PROTECTION === protection,
      "PREFLIGHT_DRIFT",
    );
    os.approvals = await get(route + "/approvals");
    verifySeason1NativeApproval(
      { authorizedManifestSha256: env.SEASON1_MANIFEST_SHA256 },
      os,
      env.SEASON1_MANIFEST_SHA256,
      title(m, env.SEASON1_MANIFEST_SHA256),
    );
  }
  return protection;
}
async function localPlan(m) {
  const d = exactScope(m.scope),
    root = path.join(env.RUNNER_TEMP, "world-native-compact-owner-exec");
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
    "WORLD_SOURCE",
  );
  const source = await readFile(path.join(root, d.source), "utf8"),
    p = plan(m.scope, source);
  need(
    sha(p.sql) === m.boundSqlSha256 && sha(p.readback) === m.readbackSha256,
    "PLAN_DIGEST",
  );
  return p;
}
async function management(sql, ro = false) {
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
      body: JSON.stringify({ query: sql, read_only: ro }),
    },
  );
  if (!r.ok) {
    console.error(
      JSON.stringify({
        httpStatus: r.status,
        ...safeManagementDiagnostic(await r.text()),
      }),
    );
    throw Error("NATIVE_COMPACT_OWNER_EXEC_UNKNOWN_RECONCILE_READ_ONLY");
  }
  return r.json();
}
export function validateCompactOwnerExecReadback(rows) {
  need(
    Array.isArray(rows) &&
      rows.length === 1 &&
      rows[0]?.read_only === true &&
      rows[0]?.exact_scope_post === true,
    "POSTREADBACK",
  );
  return true;
}
async function run(mode) {
  const m = manifest();
  if (mode === "preflight") {
    need(!env.SUPABASE_ACCESS_TOKEN, "PREFLIGHT_NO_PRODUCTION_CREDENTIAL");
    const protection = await native(m, false);
    await appendFile(
      env.GITHUB_OUTPUT,
      "environment=supabase-production\nprotection=" + protection + "\n",
    );
    console.log("NATIVE_COMPACT_OWNER_EXEC_PREFLIGHT_OK");
  } else if (mode === "render") {
    need(!env.SUPABASE_ACCESS_TOKEN, "RENDER_NO_PRODUCTION_CREDENTIAL");
    await native(m, true);
    const p = await localPlan(m);
    await writeFile(
      path.join(env.RUNNER_TEMP, "compact-owner-exec-bound.sql"),
      p.sql,
      { mode: 0o600, flag: "wx" },
    );
    console.log("NATIVE_COMPACT_OWNER_EXEC_EXACT_RENDER_OK");
  } else if (mode === "execute") {
    await native(m, true);
    const p = await localPlan(m),
      sql = await readFile(
        path.join(env.RUNNER_TEMP, "compact-owner-exec-bound.sql"),
        "utf8",
      );
    need(
      sql === p.sql &&
        sha(sql) === m.boundSqlSha256 &&
        Date.parse(m.expiresAt) > Date.now(),
      "EXACT_APPROVED_SQL",
    );
    // Once only. Any lost response or failed readback requires independent reconciliation; no automatic retry.
    await management(sql);
    validateCompactOwnerExecReadback(await management(p.readback, true));
    console.log("NATIVE_COMPACT_OWNER_EXEC_INSTALLED_NO_RUNTIME");
  } else throw Error("NATIVE_COMPACT_OWNER_EXEC_MODE");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  run(process.argv[2]).catch((e) => {
    console.error(String(e?.message ?? e));
    process.exitCode = 1;
  });
