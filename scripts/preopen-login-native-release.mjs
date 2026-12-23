/** Existing protected native workflow only, not a standalone credential tool.
 * Real secret is loaded only after exact prior query release and independent
 * current deployment approval. No plaintext password or raw SQL is logged. */
import { createHash } from "node:crypto";
import { readFile, writeFile, appendFile, realpath } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { FIXED, canonical } from "./season1-dual-admin-atomic-import.mjs";
import {
  githubReadOnly,
  validateProtection,
} from "./check-world-v2-season1-install-protection.mjs";
import {
  verifySeason1NativeRun,
  verifySeason1NativeApproval,
} from "./world-v2-season1-490-install-review.mjs";
import {
  validatePreopenLoginManifest,
  renderPreopenLoginProtectedMetadata,
  renderPreopenLoginProtectedSql,
  purpose,
  sourceHead,
  sourceSha,
  queryHead,
} from "./preopen-login-native-protected-review.mjs";
const H = (x) => createHash("sha256").update(x).digest("hex"),
  env = process.env;
const wf = ".github/workflows/release-world-v2-schema.yml",
  prefix = "/repos/" + FIXED.repo,
  world = "samuelq800/econmind-os-world-simulation";
const readerHead = "3c217d07e7a756212059080e96b2fd43bd6a0393";
const source =
  "database/proposals/helpers/render-preopen-login-enrollment-review.mjs";
const title = (digest) =>
  "Season 1 native PREOPEN machine login enrollment " + digest;
const need = (ok, c) => {
  if (!ok) throw Error("NATIVE_PREOPEN_LOGIN_" + c);
};
const runId = (x) =>
  /^[1-9][0-9]{0,15}$/u.test(x ?? "") && Number.isSafeInteger(Number(x));
const commit = /^[a-f0-9]{40}$/u;
function manifest() {
  const raw = env.SEASON1_NATIVE_PREOPEN_LOGIN_MANIFEST,
    m = validatePreopenLoginManifest(JSON.parse(raw ?? "null"));
  need(
    raw === canonical(m) && H(raw) === env.SEASON1_MANIFEST_SHA256,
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
    /^\/repos\/samuelq800\/econmind-os-world-simulation\/(?:pulls\/(?:285|293|298)|branches\/main|compare\/[a-f0-9]{40}\.\.\.[a-f0-9]{40})$/u.test(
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
      throw Error("NATIVE_PREOPEN_LOGIN_WORLD_EVIDENCE_" + r.status);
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
  throw Error("NATIVE_PREOPEN_LOGIN_WORLD_EVIDENCE_403");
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
          ? "season1-native-preopen-login-protected"
          : "season1-native-preopen-login-preflight") &&
      runId(env.GITHUB_RUN_ID),
    "CONTEXT",
  );
  const get = githubReadOnly(env.GITHUB_TOKEN),
    route = prefix + "/actions/runs/" + env.GITHUB_RUN_ID,
    wp = "/repos/" + world,
    prior = prefix + "/actions/runs/" + m.queryNativeRunId;
  const [
    run,
    main,
    environment,
    branchPolicies,
    wm,
    p285,
    p293,
    p298,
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
    worldGet(wp + "/pulls/298"),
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
    p285.head?.sha === readerHead &&
      p293.head?.sha === queryHead &&
      p298.head?.sha === sourceHead,
    "EXACT_WORLD_HEADS",
  );
  for (const p of [p285, p293, p298]) {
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
    String(previous.id) === m.queryNativeRunId &&
      previous.status === "completed" &&
      previous.conclusion === "success" &&
      previous.run_attempt === 1 &&
      previous.path === wf &&
      previous.head_branch === "main" &&
      previous.event === "workflow_dispatch" &&
      previous.actor?.id === FIXED.dispatcherId &&
      previous.triggering_actor?.id === FIXED.dispatcherId,
    "PRIOR_QUERY_NATIVE_RUN",
  );
  verifySeason1NativeApproval(
    { authorizedManifestSha256: m.queryNativeManifestSha256 },
    { run: previous, approvals: previousApproval },
    m.queryNativeManifestSha256,
    "Season 1 native PREOPEN query identity installation " +
      m.queryNativeManifestSha256,
  );
  if (execute) {
    need(
      env.SEASON1_PREOPEN_LOGIN_PREFLIGHT_PROTECTION === protection,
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
async function sourceRoot(m) {
  const root = await realpath(
    path.join(env.RUNNER_TEMP, "world-native-preopen-login"),
  );
  need(
    root === path.resolve(env.RUNNER_TEMP, "world-native-preopen-login") &&
      execFileSync("git", ["-C", root, "rev-parse", "HEAD"], {
        encoding: "utf8",
      }).trim() === m.worldCommit &&
      !execFileSync(
        "git",
        ["-C", root, "status", "--porcelain=v1", "--untracked-files=all"],
        { encoding: "utf8" },
      ).trim() &&
      H(await readFile(path.join(root, source))) === sourceSha,
    "SOURCE",
  );
  return root;
}
const readback =
  "with fixed as(select oid,rolname from pg_roles where rolname in ('world_v2_preopen_release','world_v2_preopen_writer','world_v2_preopen_fact','world_v2_preopen_state','world_v2_preopen_query') and rolcanlogin and not(rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication)) select (select count(*) from fixed)=5 as exact_login,not exists(select from fixed f where (select count(*) from pg_auth_members m where m.roleid=f.oid)<>1 or not exists(select from pg_auth_members m where m.roleid=f.oid and m.member='postgres'::regrole and m.grantor='supabase_admin'::regrole and m.admin_option and not m.inherit_option and not m.set_option)) as admin_only,not exists(select from fixed f join pg_class c on true join pg_namespace n on n.oid=c.relnamespace where n.nspname='world_v2' and c.relkind in('r','p','v','m','f') and (has_table_privilege(f.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') or has_any_column_privilege(f.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))) as no_raw,(select count(*) from fixed f join pg_db_role_setting s on s.setrole=f.oid and s.setdatabase=0 where f.rolname in('world_v2_preopen_fact','world_v2_preopen_state','world_v2_preopen_query') and s.setconfig=ARRAY['default_transaction_read_only=on'])=3 as readonly_roles,(select count(*) from world_v2.preopen_ticket)=0 and (select count(*) from world_v2.preopen_registration)=0 and (select count(*) from world_v2.preopen_lease_fact)=0 and (select count(*) from world_v2.world_writer_lease)=0 as no_runtime";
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
  // The body can contain SCRAM verifier material; do not echo even a sanitized
  // diagnostic. An unknown outcome must reconcile with read-only catalog.
  if (!r.ok) {
    console.error(JSON.stringify({ httpStatus: r.status }));
    throw Error("NATIVE_PREOPEN_LOGIN_UNKNOWN_RECONCILE_READ_ONLY");
  }
  return r.json();
}
async function run(mode) {
  const m = manifest();
  if (mode === "preflight") {
    need(
      !env.SUPABASE_ACCESS_TOKEN && !env.SEASON1_PREOPEN_LOGIN_SCRAM_VERIFIERS,
      "PREFLIGHT_NO_SECRET",
    );
    const p = await native(m, false);
    await appendFile(
      env.GITHUB_OUTPUT,
      "environment=supabase-production\nprotection=" + p + "\n",
    );
    console.log("NATIVE_PREOPEN_LOGIN_PREFLIGHT_OK");
  } else if (mode === "render") {
    await native(m, true);
    need(
      !env.SUPABASE_ACCESS_TOKEN && !env.SEASON1_PREOPEN_LOGIN_SCRAM_VERIFIERS,
      "RENDER_NO_SECRET",
    );
    await sourceRoot(m);
    const bytes = renderPreopenLoginProtectedMetadata(m);
    need(H(bytes) === m.planSha256, "PLAN_DIGEST");
    await writeFile(
      path.join(env.RUNNER_TEMP, "native-preopen-login-metadata.json"),
      bytes,
      { mode: 0o600, flag: "wx" },
    );
    console.log("NATIVE_PREOPEN_LOGIN_METADATA_OK");
  } else if (mode === "execute") {
    // Approval and prior real query identity are checked before reading secret.
    await native(m, true);
    const root = await sourceRoot(m);
    const metadata = await readFile(
      path.join(env.RUNNER_TEMP, "native-preopen-login-metadata.json"),
      "utf8",
    );
    need(
      H(metadata) === m.planSha256 &&
        metadata === renderPreopenLoginProtectedMetadata(m),
      "PLAN_DIGEST",
    );
    const sql = await renderPreopenLoginProtectedSql({
      m,
      sourcePath: path.join(root, source),
      expectedRoot: root,
      verifierSecret: env.SEASON1_PREOPEN_LOGIN_SCRAM_VERIFIERS,
    });
    need(Date.parse(m.expiresAt) > Date.now(), "EXPIRED");
    await management(sql);
    const actual = await management(readback, true);
    need(
      actual?.length === 1 &&
        [
          "exact_login",
          "admin_only",
          "no_raw",
          "readonly_roles",
          "no_runtime",
        ].every((k) => actual[0]?.[k] === true),
      "READBACK",
    );
    console.log(
      "NATIVE_PREOPEN_LOGIN_FIVE_FIXED_IDENTITIES_ENABLED_NO_RUNTIME",
    );
  } else throw Error("NATIVE_PREOPEN_LOGIN_MODE");
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  run(process.argv[2]).catch((e) => {
    // No untrusted exception message can contain SQL/verifier text.
    const msg = String(e?.message ?? "");
    console.error(
      /^NATIVE_PREOPEN_LOGIN_[A-Z0-9_]+$/.test(msg)
        ? msg
        : "NATIVE_PREOPEN_LOGIN_FAILED_CLOSED_READ_ONLY_RECONCILE",
    );
    process.exitCode = 1;
  });
