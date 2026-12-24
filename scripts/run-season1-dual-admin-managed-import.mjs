/** Native protected job runner for the direct dual-admin Season 1 alternative.
 * Only the existing Supabase Management API credential is used. No database
 * password or newly created external storage/provider is required. */
import { readFile, appendFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  RECOVERY,
  verifyRecoveryHistory,
  safeManagementDiagnostic,
} from "./season1-dual-admin-recovery.mjs";
import {
  FIXED,
  canonical,
  buildManifest,
  packageEvidence,
  createManagedStagePlan,
  managedReadbackSql,
  verifyManagedReadback,
} from "./season1-dual-admin-atomic-import.mjs";
import {
  validateProtection,
  githubReadOnly,
} from "./check-world-v2-season1-install-protection.mjs";
import { verifySeason1NativeRun } from "./world-v2-season1-490-install-review.mjs";
const env = process.env;
const sha = (x) => createHash("sha256").update(x).digest("hex");
const need = (x, c) => {
  if (!x) throw Error("SEASON1_DUAL_ADMIN_" + c);
};
const wf = ".github/workflows/release-world-v2-schema.yml";
const prefix = "/repos/" + FIXED.repo;
const profilePath = () => env.WORLD_SEASON1_PROFILE_FILE;
async function nativeContext(execute, recover) {
  need(
    env.GITHUB_REPOSITORY === FIXED.repo &&
      env.GITHUB_REF === "refs/heads/main" &&
      env.GITHUB_EVENT_NAME === "workflow_dispatch" &&
      env.GITHUB_RUN_ATTEMPT === "1" &&
      env.GITHUB_WORKFLOW_REF === FIXED.repo + "/" + wf + "@refs/heads/main" &&
      env.GITHUB_ACTOR_ID === String(FIXED.dispatcherId) &&
      env.GITHUB_JOB ===
        (execute
          ? "season1-dual-admin-protected"
          : "season1-dual-admin-preflight") &&
      /^[1-9][0-9]*$/.test(env.GITHUB_RUN_ID ?? ""),
    "NATIVE_CONTEXT",
  );
  const get = githubReadOnly(env.GITHUB_TOKEN),
    route = prefix + "/actions/runs/" + env.GITHUB_RUN_ID;
  const [run, main, environment, branchPolicies] = await Promise.all([
    get(route),
    get(prefix + "/branches/main"),
    get(prefix + "/environments/supabase-production"),
    get(
      prefix +
        "/environments/supabase-production/deployment-branch-policies?per_page=100",
    ),
  ]);
  need(
    main?.name === "main" &&
      main.commit.sha === env.GITHUB_SHA &&
      String(run.id) === env.GITHUB_RUN_ID,
    "NATIVE_SHA",
  );
  const context = {
    run,
    mainCommit: main.commit.sha,
    environment,
    branchPolicies,
  };
  if (execute) context.approvals = await get(route + "/approvals");
  if (recover) {
    const oldRoute = prefix + "/actions/runs/" + RECOVERY.oldRunId;
    const [run, approvals, jobs] = await Promise.all([
      get(oldRoute),
      get(oldRoute + "/approvals"),
      get(oldRoute + "/attempts/1/jobs?per_page=100"),
    ]);
    context.history = { run, approvals, jobs };
    verifyRecoveryHistory(context.history);
    const priorRoute =
      prefix + "/actions/runs/" + RECOVERY.failedLeanPredecessorRunId;
    const [priorRun, priorApprovals, priorJobs] = await Promise.all([
      get(priorRoute),
      get(priorRoute + "/approvals"),
      get(priorRoute + "/attempts/1/jobs?per_page=100"),
    ]);
    context.history.predecessor = {
      run: priorRun,
      approvals: priorApprovals,
      jobs: priorJobs,
    };
    verifyRecoveryHistory(context.history.predecessor, true);
  }
  return context;
}
function manifestInput() {
  const manifest = JSON.parse(env.SEASON1_DUAL_ADMIN_MANIFEST ?? "null");
  const releaseManifest = env.SEASON1_DUAL_ADMIN_RELEASE;
  need(
    manifest &&
      typeof releaseManifest === "string" &&
      sha(canonical(manifest)) === env.SEASON1_MANIFEST_SHA256,
    "MANIFEST_INPUT",
  );
  return { manifest, releaseManifest };
}
async function packInput() {
  const [profileSql, seedArchive, sourceArchive] = await Promise.all([
    readFile(profilePath(), "utf8"),
    readFile(env.WORLD_SEASON1_SEED_ARCHIVE),
    readFile(env.WORLD_SEASON1_SOURCE_ARCHIVE),
  ]);
  need(
    sha(profileSql) === FIXED.profile &&
      sha(seedArchive) ===
        "2101f72431484957742d087070dd434b8c78c09ff994e723ca7e61e6ec52ad72" &&
      sha(sourceArchive) ===
        "8487d82da2ac02099e6e4c7d639bb9bce2d8e1d42b61a96afdd1dd3764aaefed",
    "ARCHIVES",
  );
  const unzip = (p, f, maxBuffer) =>
    execFileSync("unzip", ["-p", p, f], { maxBuffer });
  return {
    profileSql,
    rawSeed: unzip(
      env.WORLD_SEASON1_SEED_ARCHIVE,
      "child/candidate-seed.json",
      140000000,
    ),
    conversion: unzip(
      env.WORLD_SEASON1_SOURCE_ARCHIVE,
      "conversion-manifest.json",
      50000,
    ),
    data: unzip(
      env.WORLD_SEASON1_SOURCE_ARCHIVE,
      "season1-production-simulation.jsonl",
      3000000,
    ),
  };
}
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
async function management(
  sql,
  { phase = "READBACK", repeatChunk = false, final = false } = {},
) {
  need(
    typeof env.SUPABASE_ACCESS_TOKEN === "string" &&
      env.SUPABASE_ACCESS_TOKEN.length > 0,
    "MANAGEMENT_CREDENTIAL_ABSENT",
  );
  // Fixed target only. Explicit BEGIN READ ONLY on readback uses the existing
  // administrator's own token; the alternate service read-only identity is
  // deliberately not created. Never print the token, SQL data or response errors.
  const attempts = repeatChunk ? 4 : 1;
  let status;
  for (let i = 0; i < attempts; i++) {
    try {
      const response = await fetch(
        "https://api.supabase.com/v1/projects/" +
          FIXED.projectRef +
          "/database/query",
        {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(180000),
          headers: {
            Authorization: "Bearer " + env.SUPABASE_ACCESS_TOKEN,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            query: sql,
            read_only: false,
            disable_statement_timeout: final,
          }),
        },
      );
      status = response.status;
      if (response.ok) {
        const result = await response.json();
        need(
          !(
            result &&
            typeof result === "object" &&
            ("error" in result || "message" in result)
          ),
          "MANAGEMENT_RESPONSE_UNVERIFIED",
        );
        return result;
      }
      // Never emit the body: it may contain the SQL or bytes. Extract only
      // bounded SQLSTATE/known guard/category and label the exact phase.
      const diagnostic = safeManagementDiagnostic(await response.text());
      console.error(
        JSON.stringify({ phase, httpStatus: status, ...diagnostic }),
      );
      if (!repeatChunk || ![403, 429, 500, 502, 503, 504].includes(status))
        break;
    } catch {
      console.error(
        JSON.stringify({ phase, category: "TRANSPORT_OR_RESPONSE_UNKNOWN" }),
      );
      if (!repeatChunk)
        throw Error(
          "SEASON1_DUAL_ADMIN_SUBMISSION_UNKNOWN_RECONCILE_READ_ONLY",
        );
    }
    if (i + 1 < attempts) await delay(status === 429 ? 30000 : 1000 * (i + 1));
  }
  throw Error(
    "SEASON1_DUAL_ADMIN_" + phase + "_MANAGEMENT_HTTP_" + (status ?? "UNKNOWN"),
  );
}
async function main(mode) {
  if (mode === "prepare") {
    const get = githubReadOnly(env.GITHUB_TOKEN);
    const [main, environment, policies] = await Promise.all([
      get(prefix + "/branches/main"),
      get(prefix + "/environments/supabase-production"),
      get(
        prefix +
          "/environments/supabase-production/deployment-branch-policies?per_page=100",
      ),
    ]);
    const protection = validateProtection(environment, policies, {
      environmentId: FIXED.envId,
    });
    const manifest = buildManifest({
      osCommit: main.commit.sha,
      protection,
      target: env.SEASON1_DUAL_ADMIN_TARGET,
      beforeProfile: env.SEASON1_DUAL_ADMIN_BEFORE_PROFILE,
      releaseManifest: env.SEASON1_DUAL_ADMIN_RELEASE,
      expiresAt: env.SEASON1_DUAL_ADMIN_EXPIRES,
      recover: env.SEASON1_DUAL_ADMIN_CONFIRMATION === RECOVERY.action,
    });
    return {
      manifest: canonical(manifest),
      manifestSha256: sha(canonical(manifest)),
    };
  }
  const { manifest, releaseManifest } = manifestInput();
  if (mode === "preflight" || mode === "execute") {
    const execute = mode === "execute",
      recover = Object.hasOwn(manifest, "recoveryStageManifestSha256");
    need(
      env.SEASON1_DUAL_ADMIN_CONFIRMATION ===
        (recover ? RECOVERY.action : "IMPORT_WORLD_SEASON1_DUAL_ADMIN"),
      "RECOVERY_ACTION_MISMATCH",
    );
    const os = await nativeContext(execute, recover);
    const protection = validateProtection(os.environment, os.branchPolicies, {
      environmentId: FIXED.envId,
    });
    const expected = buildManifest({
      osCommit: os.mainCommit,
      protection,
      target: manifest.target,
      beforeProfile: manifest.beforeProfile,
      releaseManifest,
      expiresAt: manifest.expiresAt,
      recover,
    });
    need(
      canonical(expected) === canonical(manifest) &&
        Date.parse(manifest.expiresAt) > Date.now(),
      "NATIVE_MANIFEST",
    );
    verifySeason1NativeRun(
      {
        osCommit: os.mainCommit,
        dispatcherId: FIXED.dispatcherId,
        workflowPath: wf,
      },
      os,
    );
    if (!execute) {
      need(env.GITHUB_OUTPUT, "GITHUB_OUTPUT");
      await appendFile(
        env.GITHUB_OUTPUT,
        "environment=supabase-production\nprotection=" + protection + "\n",
      );
      return { status: "PROTECTED_PREFLIGHT_OK" };
    }
    need(env.SEASON1_PREFLIGHT_PROTECTION === protection, "PREFLIGHT_DRIFT");
    const plan = createManagedStagePlan({
      ...(await packInput()),
      manifest,
      releaseManifest,
      os,
      history: os.history,
    });
    // The create and the final are not retried. An unknown response requires a
    // read-only reconciliation. Chunks are idempotent and assert exact digest.
    let count = 0;
    if (plan.recovery) {
      need(
        plan.create === null &&
          plan.table === RECOVERY.stage &&
          plan.counts.seed === RECOVERY.seedChunks &&
          plan.counts.jsonl === RECOVERY.jsonlChunks,
        "RECOVERY_PLAN",
      );
      console.error(
        JSON.stringify({
          phase: "RECOVERY_FINAL",
          reusedStage: RECOVERY.stage,
          reusedChunks: 62,
          noRetransmission: true,
        }),
      );
    } else {
      await management(plan.create, { phase: "CREATE" });
      console.error(JSON.stringify({ phase: "CREATE", status: "ACCEPTED" }));
      for (const part of plan.chunks()) {
        await management(part.sql, {
          repeatChunk: true,
          phase: "CHUNK_" + part.kind.toUpperCase() + "_" + part.ordinal,
        });
        count++;
      }
      need(count === plan.counts.seed + plan.counts.jsonl, "STAGE_INCOMPLETE");
      console.error(JSON.stringify({ phase: "CHUNKS", accepted: count }));
    }
    need(Date.parse(manifest.expiresAt) > Date.now(), "STAGE_INCOMPLETE");
    await management(plan.final, {
      final: true,
      phase: plan.recovery ? "RECOVERY_FINAL" : "FINAL",
    });
    return {
      status: "COMMITTED_AWAIT_INDEPENDENT_READBACK",
      target: manifest.target,
      batch: plan.batch,
      stagedChunks: count,
      reusedChunks: plan.recovery ? 62 : 0,
      records: 490,
      clockStarted: false,
    };
  }
  if (mode === "render-verify") {
    process.stdout.write(
      managedReadbackSql({
        manifest,
        profileSql: await readFile(profilePath(), "utf8"),
      }),
    );
    return;
  }
  if (mode === "verify") {
    const inputs = await packInput(),
      pack = packageEvidence(inputs.rawSeed, inputs.conversion, inputs.data);
    const result = await management(
      managedReadbackSql({ manifest, profileSql: inputs.profileSql }),
    );
    const rows = Array.isArray(result) ? result : result?.rows;
    need(Array.isArray(rows) && rows.length === 1, "READBACK_RESPONSE");
    let evidence = rows[0].evidence;
    if (typeof evidence === "string") evidence = JSON.parse(evidence);
    return verifyManagedReadback(evidence, { manifest, records: pack.records });
  }
  throw Error("SEASON1_DUAL_ADMIN_MODE");
}
main(process.argv[2])
  .then((x) => {
    if (x) console.log(JSON.stringify(x));
  })
  .catch((e) => {
    console.error(
      /^SEASON1_DUAL_ADMIN_[A-Z0-9_]+$/.test(e.message)
        ? e.message
        : "SEASON1_DUAL_ADMIN_STOPPED_RECONCILE",
    );
    process.exitCode = 1;
  });
