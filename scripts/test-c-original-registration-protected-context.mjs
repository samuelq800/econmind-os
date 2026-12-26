import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { FIXED, canonical } from "./season1-dual-admin-atomic-import.mjs";
import { validateProtection } from "./check-world-v2-season1-install-protection.mjs";
import {
  parseCOriginalManifest,
  verifyCOriginalProtectedContext,
} from "./c-original-registration-protected-context.mjs";
const H = (x) => createHash("sha256").update(x).digest("hex"),
  now = Date.parse("2026-12-25T14:00:00.000Z"),
  op = "/repos/" + FIXED.repo,
  wf = ".github/workflows/release-world-v2-schema.yml";
const environment = {
  name: "supabase-production",
  id: FIXED.envId,
  can_admins_bypass: false,
  deployment_branch_policy: {
    protected_branches: false,
    custom_branch_policies: true,
  },
  protection_rules: [
    {
      id: 1,
      type: "required_reviewers",
      prevent_self_review: true,
      reviewers: [
        {
          type: "User",
          reviewer: { id: FIXED.reviewerId, login: "samuelq800" },
        },
      ],
    },
    { id: 2, type: "branch_policy" },
  ],
};
const policies = {
  total_count: 1,
  branch_policies: [{ id: 3, name: "main", type: "branch" }],
};
const protection = validateProtection(environment, policies, {
  environmentId: FIXED.envId,
});
const m = {
  schemaVersion: "season1-native-c-registrar-v2",
  purpose: "REGISTER_ORIGINAL_C_SOURCE_NO_START",
  scope: "industry",
  osCommit: "a".repeat(40),
  worldCommit: "b".repeat(40),
  protection,
  pairBinding:
    "b025544c9e84bdffc8a0eda500b6be60c6c0f5d622df227bbccf39453ff9326b",
  parameterBinding:
    "5103349ddb504fabf0e1b8970b059187cdcef59699da52c7d6aaa19e7fcb737d",
  zeroHistoryReadOnly:
    "709cc8a9c5a6c24b6d89db8cd0ddd381a68784b0268be9bebcc753db4c248543",
  boundSqlSha256: "c".repeat(64),
  expiresAt: new Date(now + 60000).toISOString(),
};
const raw = canonical(m),
  digest = H(raw);
const e = {
  GITHUB_ACTIONS: "true",
  GITHUB_REPOSITORY: FIXED.repo,
  GITHUB_REF: "refs/heads/main",
  GITHUB_EVENT_NAME: "workflow_dispatch",
  GITHUB_RUN_ATTEMPT: "1",
  GITHUB_ACTOR_ID: String(FIXED.dispatcherId),
  GITHUB_SHA: m.osCommit,
  GITHUB_WORKFLOW_SHA: m.osCommit,
  GITHUB_WORKFLOW_REF: FIXED.repo + "/" + wf + "@refs/heads/main",
  GITHUB_JOB: "season1-native-c-registrar-preflight",
  GITHUB_RUN_ID: "123456",
};
const base = {
  repository: { id: 1308370230 },
  head_repository: { id: 1308370230 },
  head_sha: m.osCommit,
  head_branch: "main",
  actor: { id: FIXED.dispatcherId },
  triggering_actor: { id: FIXED.dispatcherId },
  event: "workflow_dispatch",
  path: wf,
  run_attempt: 1,
};
const ok = [
  {
    state: "approved",
    user: { id: FIXED.reviewerId },
    environments: [{ id: FIXED.envId, name: "supabase-production" }],
  },
];
const priors = [
  [
    "51782311252",
    "Season 1 native PREOPEN epoch installation d53c1ead6daf417718d93506ce22f650d7d4b8bdc9d2c5f4d929c86907b10219",
  ],
  [
    "51784938569",
    "Season 1 native continuous foundation installation 74ee3ca197fba882a99c2edd1216ca9db97a2752cec7fa3cdd12a06213fce27e",
  ],
  [
    "51789274433",
    "Season 1 native Captain custody installation 5ea45fea95e58741c93dd3f46cb24222e8c7be9836f18873577e01030084f507",
  ],
];
function getFactory({
  badPrior = false,
  badApproval = false,
  badProtect = false,
} = {}) {
  return async (route) => {
    if (route === op + "/branches/main")
      return { name: "main", commit: { sha: m.osCommit } };
    if (route === op + "/environments/supabase-production")
      return { ...environment, can_admins_bypass: badProtect };
    if (route.endsWith("/deployment-branch-policies?per_page=100"))
      return policies;
    if (route === op + "/actions/runs/123456")
      return {
        ...base,
        id: 123456,
        status: "in_progress",
        display_title:
          "Season 1 native C industry original registration " + digest,
      };
    if (route === op + "/actions/runs/123456/approvals")
      return badApproval ? [] : ok;
    for (const [id, title] of priors) {
      if (route === op + "/actions/runs/" + id)
        return {
          ...base,
          id: Number(id),
          status: "completed",
          conclusion: badPrior ? "failure" : "success",
          display_title: title,
        };
      if (route === op + "/actions/runs/" + id + "/approvals") return ok;
    }
    throw Error("UNAUTHORIZED_ROUTE");
  };
}
const getWorld = async () => ({ name: "main", commit: { sha: m.worldCommit } });
test("canonical source manifest & expiry fail closed", () => {
  assert.deepEqual(parseCOriginalManifest(raw, digest, now), m);
  for (const x of [
    { ...m, scope: "START" },
    { ...m, boundSqlSha256: "bad" },
    { ...m, pairBinding: "0".repeat(64) },
    { ...m, expiresAt: new Date(now - 1000).toISOString() },
    { ...m, extra: true },
  ]) {
    const v = canonical(x);
    assert.throws(() => parseCOriginalManifest(v, H(v), now));
  }
});
test("mock exact protected workflow and historic approvals; only protected stage permits original registration", async () => {
  const pre = await verifyCOriginalProtectedContext(raw, digest, {
    env: e,
    get: getFactory(),
    getWorld,
    now,
  });
  assert.equal(pre.canRegister, false);
  assert.equal(pre.canIssue, false);
  assert.equal(pre.canStart, false);
  const pe = {
    ...e,
    GITHUB_JOB: "season1-native-c-registrar-protected",
    SEASON1_C_REGISTRAR_PREFLIGHT_PROTECTION: protection,
  };
  const p = await verifyCOriginalProtectedContext(raw, digest, {
    env: pe,
    get: getFactory(),
    getWorld,
    now,
    protectedStage: true,
  });
  assert.equal(p.requiresFreshProductionReadOnly, true);
  assert.equal(p.canRegister, true);
  assert.equal(p.canStart, false);
  for (const args of [
    { env: { ...e, GITHUB_ACTOR_ID: "1" } },
    { env: { ...e, SUPABASE_ACCESS_TOKEN: "synthetic" } },
    { get: getFactory({ badPrior: true }) },
    { get: getFactory({ badProtect: true }) },
    {
      getWorld: async () => ({ name: "main", commit: { sha: "0".repeat(40) } }),
    },
    { env: pe, protectedStage: true, get: getFactory({ badApproval: true }) },
  ])
    await assert.rejects(
      verifyCOriginalProtectedContext(raw, digest, {
        env: e,
        get: getFactory(),
        getWorld,
        now,
        ...args,
      }),
    );
});

import { readonlyCOriginalPreflight, verifyReadonlyCOriginalGate } from "./c-original-registration-protected-release.mjs";
test("C native read-only API requires its own exact observer identity, not the write installer",()=>{
 const gate="SELECT current_setting('transaction_read_only')='on' AS read_only, current_user='postgres' AND session_user='postgres' AND current_setting('role')='none' AS installer, world_id=$1 AS h0";
 const converted=readonlyCOriginalPreflight(gate);
 assert.equal(converted,"SELECT current_setting('transaction_read_only')='on' AS read_only, current_user='supabase_read_only_user' AND session_user='supabase_read_only_user' AND current_setting('role')='none' AS observer, world_id='"+FIXED.worldId+"' AS h0");
 assert.throws(()=>readonlyCOriginalPreflight(gate.replace("session_user='postgres'","session_user='other'")),/EXACT_READONLY_IDENTITY/);
 assert.throws(()=>readonlyCOriginalPreflight(gate+" AND other=$1"),/EXACT_READONLY_WORLD_BINDING/);
 const checks={read_only:true,observer:true,target:true,h0:true,post_b_history_empty:true,runtime_empty:true};
 assert.deepEqual(verifyReadonlyCOriginalGate([checks]),checks);
 for(const k of Object.keys(checks)){
  assert.throws(()=>verifyReadonlyCOriginalGate([{...checks,[k]:false}]),/FRESH_PRODUCTION_READONLY_GATE_FAILED/);
  assert.throws(()=>verifyReadonlyCOriginalGate([{...checks,[k]:"true"}]),/FRESH_PRODUCTION_READONLY_GATE_FAILED/);
 }
 assert.throws(()=>verifyReadonlyCOriginalGate([{...checks,observer:false,installer:true}]),/FRESH_PRODUCTION_READONLY_GATE_FAILED/);
 for(const malformed of [null,checks,[],[checks,checks],[null],[true]]) assert.throws(()=>verifyReadonlyCOriginalGate(malformed),/FRESH_PRODUCTION_READONLY_GATE_FAILED/);
});