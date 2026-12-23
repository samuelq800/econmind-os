/** Source-only candidate for the existing protected native release workflow.
 * One fixed NOLOGIN projection-query identity. No password, login, ticket,
 * lease, human membership, player entry, or season clock. */
import { readFile, writeFile, appendFile, realpath } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { FIXED, canonical } from "./season1-dual-admin-atomic-import.mjs";
import { safeManagementDiagnostic } from "./season1-dual-admin-recovery.mjs";
import {
  githubReadOnly,
  validateProtection,
} from "./check-world-v2-season1-install-protection.mjs";
import {
  verifySeason1NativeRun,
  verifySeason1NativeApproval,
} from "./world-v2-season1-490-install-review.mjs";
export const purpose = "INSTALL_WORLD_SEASON1_NATIVE_PREOPEN_QUERY";
export const sourceSha =
  "67ac58684e6fdf6fb56b882ba08d7d3397bcb60d78fec14695e0ad20be166991";
const source =
  "database/proposals/preopen-owner/preopen-query-identity-review.sql";
const queryHead = "134b9b36814061be4d9441c9310aef0213b9fba0";
const readerHead = "3c217d07e7a756212059080e96b2fd43bd6a0393";
const previousRun = "51380259424",
  previousManifest =
    "5ede20d8149f63cdc6d6bdf7953af41a1bd83517dd273a3efb5ca86744710aba";
const world = "samuelq800/econmind-os-world-simulation",
  wf = ".github/workflows/release-world-v2-schema.yml",
  prefix = "/repos/" + FIXED.repo;
const env = process.env,
  sha = (x) => createHash("sha256").update(x).digest("hex");
const hex = /^[a-f0-9]{64}$/u,
  commit = /^[a-f0-9]{40}$/u,
  runId = (x) =>
    /^[1-9][0-9]{0,15}$/u.test(x ?? "") && Number.isSafeInteger(Number(x));
const need = (ok, c) => {
  if (!ok) throw Error("NATIVE_PREOPEN_QUERY_" + c);
};
const title = (digest) =>
  "Season 1 native PREOPEN query identity installation " + digest;
export function validatePreopenQueryManifest(m, now = Date.now()) {
  const keys = [
    "schemaVersion",
    "purpose",
    "osCommit",
    "worldCommit",
    "worldReaderHead",
    "worldQueryHead",
    "priorNativeRunId",
    "priorManifestSha256",
    "sourceSqlSha256",
    "planSha256",
    "protection",
    "expiresAt",
  ].sort();
  need(
    m &&
      Object.keys(m).sort().join(",") === keys.join(",") &&
      m.schemaVersion === "season1-native-preopen-query-install-v1" &&
      m.purpose === purpose &&
      [m.osCommit, m.worldCommit].every((x) => commit.test(x ?? "")) &&
      m.worldReaderHead === readerHead &&
      m.worldQueryHead === queryHead &&
      m.priorNativeRunId === previousRun &&
      m.priorManifestSha256 === previousManifest &&
      m.sourceSqlSha256 === sourceSha &&
      [m.planSha256, m.protection].every((x) => hex.test(x ?? "")) &&
      typeof m.expiresAt === "string" &&
      Number.isFinite(Date.parse(m.expiresAt)) &&
      new Date(Date.parse(m.expiresAt)).toISOString() === m.expiresAt &&
      Date.parse(m.expiresAt) > now &&
      Date.parse(m.expiresAt) <= now + 3600000,
    "MANIFEST",
  );
  return m;
}
const sentinel =
  "DO $review_only$ BEGIN RAISE EXCEPTION 'PREOPEN_QUERY_IDENTITY_REVIEW_ONLY_UNBOUND'; END $review_only$;\n";
export function renderPreopenQueryInstall(raw, m, now = Date.now()) {
  validatePreopenQueryManifest(m, now);
  need(
    sha(raw) === sourceSha &&
      raw.split(sentinel).length === 2 &&
      raw.trimEnd().endsWith("COMMIT;"),
    "SOURCE_BYTES",
  );
  const sql = raw.replace(sentinel, "");
  need(
    Buffer.byteLength(sql) < 10000 &&
      sql.includes("CREATE ROLE world_v2_preopen_query NOLOGIN") &&
      !/\bLOGIN\s+PASSWORD\b|(?:^|\n)\s*(?:CREATE USER|INSERT INTO|UPDATE world_v2|DELETE FROM|TRUNCATE|SELECT\s+world_v2\.start_season)\b/i.test(
        sql,
      ),
    "ROLE_ONLY",
  );
  return sql;
}
const readback =
  "select (select count(*) from pg_roles where rolname='world_v2_preopen_query' and rolinherit and not(rolcanlogin or rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication))=1 as query_nologin,(select count(*) from pg_auth_members where member='world_v2_preopen_query'::regrole)=1 and exists(select from pg_auth_members where member='world_v2_preopen_query'::regrole and roleid='world_v2_postwar_projection_reader'::regrole and grantor='postgres'::regrole and not admin_option and inherit_option and not set_option) as exact_projection_edge,(select count(*) from pg_auth_members where roleid='world_v2_preopen_query'::regrole)=1 and exists(select from pg_auth_members where roleid='world_v2_preopen_query'::regrole and member='postgres'::regrole and grantor='supabase_admin'::regrole and admin_option and not inherit_option and not set_option) as installer_admin_only,exists(select from pg_db_role_setting where setrole='world_v2_preopen_query'::regrole and setdatabase=0 and setconfig=ARRAY['default_transaction_read_only=on']) and not pg_has_role('world_v2_preopen_query','world_v2_postwar_projection_reader','SET') as reader_only,not exists(select from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='world_v2' and c.relkind in('r','p','v','m','f') and (has_table_privilege('world_v2_preopen_query',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') or has_any_column_privilege('world_v2_preopen_query',c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))) as no_raw,not exists(select from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='world_v2' and has_function_privilege('world_v2_preopen_query',p.oid,'EXECUTE') is distinct from has_function_privilege('world_v2_postwar_projection_reader',p.oid,'EXECUTE')) as exact_functions,(select count(*) from world_v2.preopen_ticket)=0 and (select count(*) from world_v2.preopen_registration)=0 and (select count(*) from world_v2.preopen_lease_fact)=0 and (select count(*) from world_v2.world_writer_lease)=0 as no_runtime";
export function renderPreopenQueryPlan(raw, m, now = Date.now()) {
  const sql = renderPreopenQueryInstall(raw, m, now);
  return canonical({ purpose, sql, sha256: sha(sql), readback });
}
function manifest() {
  const raw = env.SEASON1_NATIVE_PREOPEN_QUERY_MANIFEST;
  const m = validatePreopenQueryManifest(JSON.parse(raw ?? "null"));
  need(
    raw === canonical(m) && sha(raw) === env.SEASON1_MANIFEST_SHA256,
    "MANIFEST_DIGEST",
  );
  return m;
}
export async function worldGet(
  route,
  token = env.GITHUB_TOKEN,
  request = fetch,
  pause = (ms) => new Promise((r) => setTimeout(r, ms)),
) {
  need(
    /^\/repos\/samuelq800\/econmind-os-world-simulation\/(?:pulls\/(?:285|293)|branches\/main|compare\/[a-f0-9]{40}\.\.\.[a-f0-9]{40})$/u.test(
      route,
    ) &&
      typeof token === "string" &&
      token.length > 0 &&
      !/\s/u.test(token),
    "WORLD_ROUTE",
  );
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await request("https://api.github.com" + route, {
      method: "GET",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        Authorization: "Bearer " + token,
      },
    });
    if (r.ok) return r.json();
    if (
      r.status !== 403 ||
      attempt === 3 ||
      r.headers?.get("x-ratelimit-remaining") === "0"
    )
      throw Error("NATIVE_PREOPEN_QUERY_WORLD_EVIDENCE_" + r.status);
    const hint = r.headers?.get("retry-after");
    let delay = 0;
    if (hint !== null && hint !== undefined) {
      delay = /^\d+$/u.test(hint)
        ? Number(hint) * 1000
        : Date.parse(hint) - Date.now();
      need(Number.isFinite(delay) && delay <= 2000, "RETRY_AFTER");
    }
    await pause(Math.max([250, 500, 1000][attempt], delay, 0));
  }
  throw Error("NATIVE_PREOPEN_QUERY_WORLD_EVIDENCE_403");
}
async function native(m, execute) {
  need(
    env.GITHUB_REPOSITORY === FIXED.repo &&
      env.GITHUB_REF === "refs/heads/main" &&
      env.GITHUB_EVENT_NAME === "workflow_dispatch" &&
      env.GITHUB_RUN_ATTEMPT === "1" &&
      env.GITHUB_ACTOR_ID === String(FIXED.dispatcherId) &&
      env.GITHUB_SHA === m.osCommit &&
      env.GITHUB_WORKFLOW_REF === FIXED.repo + "/" + wf + "@refs/heads/main" &&
      env.GITHUB_JOB ===
        (execute
          ? "season1-native-preopen-query-protected"
          : "season1-native-preopen-query-preflight") &&
      runId(env.GITHUB_RUN_ID),
    "CONTEXT",
  );
  const get = githubReadOnly(env.GITHUB_TOKEN),
    route = prefix + "/actions/runs/" + env.GITHUB_RUN_ID,
    wp = "/repos/" + world,
    prior = prefix + "/actions/runs/" + previousRun;
  const [
    run,
    main,
    environment,
    branchPolicies,
    wm,
    p285,
    p293,
    previous,
    previousApproval,
  ] = await Promise.all([
    get(route),
    get(prefix + "/branches/main"),
    get(prefix + "/environments/supabase-production"),
    get(
      prefix +
        "/environments/supabase-production/deployment-branch-policies?per_page=100",
    ),
    worldGet(wp + "/branches/main"),
    worldGet(wp + "/pulls/285"),
    worldGet(wp + "/pulls/293"),
    get(prior),
    get(prior + "/approvals"),
  ]);
  need(
    main.name === "main" &&
      main.commit.sha === m.osCommit &&
      wm.name === "main" &&
      wm.commit.sha === m.worldCommit &&
      String(run.id) === env.GITHUB_RUN_ID &&
      run.display_title === title(env.SEASON1_MANIFEST_SHA256),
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
  need(
    p285.head?.sha === readerHead && p293.head?.sha === queryHead,
    "EXACT_WORLD_HEADS",
  );
  for (const p of [p285, p293]) {
    need(
      p.merged === true &&
        p.base?.ref === "main" &&
        commit.test(p.merge_commit_sha ?? ""),
      "WORLD_PRS",
    );
    const c = await worldGet(
      wp + "/compare/" + p.merge_commit_sha + "..." + m.worldCommit,
    );
    need(
      c.behind_by === 0 && ["ahead", "identical"].includes(c.status),
      "WORLD_DEPENDENCY",
    );
  }
  need(
    String(previous.id) === previousRun &&
      previous.status === "completed" &&
      previous.conclusion === "success" &&
      previous.run_attempt === 1 &&
      previous.path === wf &&
      previous.head_branch === "main" &&
      previous.event === "workflow_dispatch" &&
      previous.actor?.id === FIXED.dispatcherId &&
      previous.triggering_actor?.id === FIXED.dispatcherId,
    "PRIOR_NATIVE_RUN",
  );
  verifySeason1NativeApproval(
    { authorizedManifestSha256: previousManifest },
    { run: previous, approvals: previousApproval },
    previousManifest,
    "Season 1 native PREOPEN schema installation " + previousManifest,
  );
  if (execute) {
    need(
      env.SEASON1_PREOPEN_QUERY_PREFLIGHT_PROTECTION === protection,
      "PREFLIGHT_DRIFT",
    );
    os.approvals = await get(route + "/approvals");
    verifySeason1NativeApproval(
      { authorizedManifestSha256: env.SEASON1_MANIFEST_SHA256 },
      os,
      env.SEASON1_MANIFEST_SHA256,
      title(env.SEASON1_MANIFEST_SHA256),
    );
  }
  return protection;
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
    throw Error("NATIVE_PREOPEN_QUERY_UNKNOWN_RECONCILE_READ_ONLY");
  }
  return r.json();
}
async function run(mode) {
  const m = manifest();
  if (mode === "preflight") {
    const protection = await native(m, false);
    await appendFile(
      env.GITHUB_OUTPUT,
      "environment=supabase-production\nprotection=" + protection + "\n",
    );
    console.log("NATIVE_PREOPEN_QUERY_PREFLIGHT_OK");
  } else if (mode === "render") {
    await native(m, true);
    need(!env.SUPABASE_ACCESS_TOKEN, "RENDER_NO_PRODUCTION_CREDENTIAL");
    const root = await realpath(
      path.join(env.RUNNER_TEMP, "world-native-preopen-query"),
    );
    need(
      root === path.resolve(env.RUNNER_TEMP, "world-native-preopen-query") &&
        execFileSync("git", ["-C", root, "rev-parse", "HEAD"], {
          encoding: "utf8",
        }).trim() === m.worldCommit &&
        !execFileSync(
          "git",
          ["-C", root, "status", "--porcelain=v1", "--untracked-files=all"],
          { encoding: "utf8" },
        ).trim(),
      "SOURCE",
    );
    const bytes = renderPreopenQueryPlan(
      await readFile(path.join(root, source), "utf8"),
      m,
    );
    need(sha(bytes) === m.planSha256, "PLAN_DIGEST");
    await writeFile(
      path.join(env.RUNNER_TEMP, "native-preopen-query-plan.json"),
      bytes,
      { mode: 0o600, flag: "wx" },
    );
    console.log("NATIVE_PREOPEN_QUERY_RENDER_OK");
  } else if (mode === "execute") {
    await native(m, true);
    const raw = await readFile(
        path.join(env.RUNNER_TEMP, "native-preopen-query-plan.json"),
        "utf8",
      ),
      p = JSON.parse(raw);
    need(
      sha(raw) === m.planSha256 &&
        p.purpose === purpose &&
        sha(p.sql) === p.sha256 &&
        p.readback === readback &&
        Buffer.byteLength(p.sql) < 10000 &&
        Date.parse(m.expiresAt) > Date.now(),
      "PLAN_DIGEST",
    );
    await management(p.sql);
    const actual = await management(p.readback, true);
    need(
      actual?.length === 1 &&
        [
          "query_nologin",
          "exact_projection_edge",
          "installer_admin_only",
          "reader_only",
          "no_raw",
          "exact_functions",
          "no_runtime",
        ].every((k) => actual[0]?.[k] === true),
      "READBACK",
    );
    console.log("NATIVE_PREOPEN_QUERY_NOLOGIN_ONLY_INSTALLED_NO_RUNTIME");
  } else throw Error("NATIVE_PREOPEN_QUERY_MODE");
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  run(process.argv[2]).catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
