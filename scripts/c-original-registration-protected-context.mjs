/** Exact protected C original registration v2 context. Separate from immutable review-only verifier. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { FIXED, canonical } from "./season1-dual-admin-atomic-import.mjs";
import {
  githubReadOnly,
  validateProtection,
} from "./check-world-v2-season1-install-protection.mjs";
import {
  verifySeason1NativeRun,
  verifySeason1NativeApproval,
} from "./world-v2-season1-490-install-review.mjs";
import { priorExactCNative } from "./season1-native-c-source-release.mjs";
import { industryWorldGet } from "./season1-native-industry-context-review.mjs";
const sha = (x) => createHash("sha256").update(x).digest("hex");
const H = /^[a-f0-9]{64}$/,
  G = /^[a-f0-9]{40}$/,
  ID = /^[1-9][0-9]{0,15}$/;
const op = "/repos/" + FIXED.repo,
  wp = "/repos/samuelq800/econmind-os-world-simulation",
  workflow = ".github/workflows/release-world-v2-schema.yml";
const source = Object.freeze({
  pairBinding:
    "b025544c9e84bdffc8a0eda500b6be60c6c0f5d622df227bbccf39453ff9326b",
  parameterBinding:
    "5103349ddb504fabf0e1b8970b059187cdcef59699da52c7d6aaa19e7fcb737d",
  zeroHistoryReadOnly:
    "709cc8a9c5a6c24b6d89db8cd0ddd381a68784b0268be9bebcc753db4c248543",
});
const priors = Object.freeze([
  [
    "51782311252",
    "d53c1ead6daf417718d93506ce22f650d7d4b8bdc9d2c5f4d929c86907b10219",
    "Season 1 native PREOPEN epoch installation ",
  ],
  [
    "51784938569",
    "74ee3ca197fba882a99c2edd1216ca9db97a2752cec7fa3cdd12a06213fce27e",
    "Season 1 native continuous foundation installation ",
  ],
  [
    "51789274433",
    "5ea45fea95e58741c93dd3f46cb24222e8c7be9836f18873577e01030084f507",
    "Season 1 native Captain custody installation ",
  ],
]);
const need = (x, s) => {
  if (!x) throw Error("C_REGISTRAR_PROTECTED_CONTEXT_" + s);
};
const title = (scope, d) =>
  "Season 1 native C " + scope + " original registration " + d;
const keys = [
  "schemaVersion",
  "purpose",
  "scope",
  "osCommit",
  "worldCommit",
  "protection",
  "pairBinding",
  "parameterBinding",
  "zeroHistoryReadOnly",
  "expiresAt",
  "boundSqlSha256",
];
export function parseCOriginalManifest(raw, digest, now = Date.now()) {
  need(
    typeof raw === "string" &&
      raw.length < 4096 &&
      H.test(digest) &&
      sha(raw) === digest,
    "MANIFEST_DIGEST",
  );
  const m = JSON.parse(raw);
  need(
    raw === canonical(m) &&
      Object.keys(m).sort().join(",") === keys.slice().sort().join(","),
    "EXACT_MANIFEST",
  );
  need(
    m.schemaVersion === "season1-native-c-registrar-v2" &&
      m.purpose === "REGISTER_ORIGINAL_C_SOURCE_NO_START" &&
      ["industry", "rent"].includes(m.scope),
    "PURPOSE",
  );
  need(
    G.test(m.osCommit) && G.test(m.worldCommit) && H.test(m.protection) && H.test(m.boundSqlSha256),
    "PINS",
  );
  for (const k of Object.keys(source))
    need(m[k] === source[k], "SOURCE_BINDING");
  const expiry = Date.parse(m.expiresAt);
  need(
    Number.isFinite(expiry) &&
      new Date(expiry).toISOString() === m.expiresAt &&
      expiry > now &&
      expiry <= now + 55 * 60000,
    "EXPIRY",
  );
  return Object.freeze(m);
}
export async function verifyCOriginalProtectedContext(
  raw,
  digest,
  {
    env: e = process.env,
    get = githubReadOnly(e.GITHUB_TOKEN),
    getWorld = (route) => industryWorldGet(route, e.GITHUB_TOKEN),
    protectedStage = false,
    now = Date.now(),
  } = {},
) {
  const m = parseCOriginalManifest(raw, digest, now);
  const job = protectedStage
    ? "season1-native-c-registrar-protected"
    : "season1-native-c-registrar-preflight";
  need(
    e.GITHUB_ACTIONS === "true" &&
      e.GITHUB_REPOSITORY === FIXED.repo &&
      e.GITHUB_REF === "refs/heads/main" &&
      e.GITHUB_EVENT_NAME === "workflow_dispatch" &&
      e.GITHUB_RUN_ATTEMPT === "1" &&
      e.GITHUB_ACTOR_ID === String(FIXED.dispatcherId) &&
      e.GITHUB_SHA === m.osCommit &&
      e.GITHUB_WORKFLOW_SHA === m.osCommit &&
      e.GITHUB_WORKFLOW_REF ===
        FIXED.repo + "/" + workflow + "@refs/heads/main" &&
      e.GITHUB_JOB === job &&
      ID.test(e.GITHUB_RUN_ID ?? ""),
    "CONTEXT",
  );
  need(
    protectedStage || !e.SUPABASE_ACCESS_TOKEN,
    "PREFLIGHT_NO_DB_CREDENTIAL",
  );
  const path = op + "/actions/runs/" + e.GITHUB_RUN_ID;
  const [run, main, w, environment, policies] = await Promise.all([
    get(path),
    get(op + "/branches/main"),
    getWorld(wp + "/branches/main"),
    get(op + "/environments/supabase-production"),
    get(
      op +
        "/environments/supabase-production/deployment-branch-policies?per_page=100",
    ),
  ]);
  need(
    main?.name === "main" &&
      main.commit?.sha === m.osCommit &&
      w?.name === "main" &&
      w.commit?.sha === m.worldCommit &&
      String(run.id) === e.GITHUB_RUN_ID &&
      run.display_title === title(m.scope, digest),
    "CURRENT_RUN_AND_MAIN",
  );
  const protection = validateProtection(environment, policies, {
    environmentId: FIXED.envId,
  });
  need(protection === m.protection, "PROTECTION");
  verifySeason1NativeRun(
    {
      osCommit: m.osCommit,
      dispatcherId: FIXED.dispatcherId,
      workflowPath: workflow,
    },
    { run, mainCommit: main.commit.sha },
  );
  for (const [id, h, p] of priors) await priorExactCNative(get, id, h, p + h);
  if (protectedStage) {
    need(
      e.SEASON1_C_REGISTRAR_PREFLIGHT_PROTECTION === protection,
      "PREFLIGHT_DRIFT",
    );
    const approvals = await get(path + "/approvals");
    verifySeason1NativeApproval(
      { authorizedManifestSha256: digest },
      { run, approvals },
      digest,
      title(m.scope, digest),
    );
  }
  return Object.freeze({
    classification: "EXACT_C_ORIGINAL_PROTECTED_CONTEXT",
    scope: m.scope,
    manifestSha256: digest,
    protection,
    requiresFreshProductionReadOnly: true,
    requiresLockedZeroHistory: true,
    requiresExactRestoredRoleGraph: true,
    canRegister: protectedStage,
    canIssue: false,
    canStart: false,
  });
}
