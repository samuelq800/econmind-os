import assert from "node:assert/strict";
import { test } from "node:test";
import { checkH0NativeIntake } from "./check-season1-h0-observer-native-intake.mjs";
import {
  collectH0ObserverGitHubEvidence,
  submitH0ObserverFromProtectedGitHubRun,
} from "./season1-h0-observer-github-evidence.mjs";

const workflowPath = ".github/workflows/release-world-v2-schema.yml";
const commit = "a".repeat(40);
const intent = "b".repeat(64);
const repository = { id: 1308370230 };
const user = { id: 134145263 };
function fixture() {
  return {
    mainCommit: commit,
    run: {
      id: 10001,
      status: "in_progress",
      run_attempt: 1,
      repository,
      head_repository: repository,
      head_sha: commit,
      head_branch: "main",
      event: "workflow_dispatch",
      path: workflowPath,
      actor: user,
      triggering_actor: user,
      display_title: "Season 1 H0 observer installation " + intent,
    },
    env: {
      GITHUB_REPOSITORY: "samuelq800/econmind-os",
      GITHUB_REF: "refs/heads/main",
      GITHUB_WORKFLOW_REF:
        "samuelq800/econmind-os/" + workflowPath + "@refs/heads/main",
      GITHUB_EVENT_NAME: "workflow_dispatch",
      GITHUB_RUN_ATTEMPT: "1",
      GITHUB_RUN_ID: "10001",
      GITHUB_ACTOR_ID: String(user.id),
      GITHUB_SHA: commit,
      SEASON1_OBSERVER_INTENT_SHA256: intent,
    },
  };
}
test("matching native intake is not approval or installation", () => {
  assert.deepEqual(checkH0NativeIntake(fixture()), {
    status: "NATIVE_INTENT_METADATA_MATCHED",
    runId: 10001,
    intentSha256: intent,
    productionAuthorized: false,
    installationOutcome: "NOT_RUN",
  });
});
for (const [name, change] of [
  ["replayed attempt", (x) => (x.env.GITHUB_RUN_ATTEMPT = "2")],
  ["wrong GitHub run", (x) => (x.run.id = 55)],
  [
    "mismatched intent",
    (x) => (x.env.SEASON1_OBSERVER_INTENT_SHA256 = "c".repeat(64)),
  ],
  ["stale main", (x) => (x.mainCommit = "f".repeat(40))],
  ["different actor", (x) => (x.run.actor = { id: 456 })],
  [
    "approver as dispatcher",
    (x) => {
      x.env.GITHUB_ACTOR_ID = "258837680";
      x.run.actor = x.run.triggering_actor = { id: 258837680 };
    },
  ],
]) {
  test(`rejects ${name}`, () => {
    const data = fixture();
    change(data);
    assert.throws(() => checkH0NativeIntake(data), /UNVERIFIED/u);
  });
}

const repo = "/repos/samuelq800/econmind-os";
const environmentRoute = repo + "/environments/supabase-production";
const approvalRoute = repo + "/actions/runs/10001/approvals";
function protectedFixture() {
  const { env, run, mainCommit } = fixture();
  env.SEASON1_OBSERVER_ACTION = "PROVISION_FIXED_H0_OBSERVER";
  env.GITHUB_JOB = "observer-preflight";
  const protection = {
    id: 29683682828,
    name: "supabase-production",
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
          { type: "User", reviewer: { id: 258837680, login: "samuelq800" } },
        ],
      },
      { id: 2, type: "branch_policy" },
    ],
  };
  const calls = [];
  const responses = new Map([
    [repo + "/branches/main", { name: "main", commit: { sha: mainCommit } }],
    [repo + "/actions/runs/10001", run],
    [environmentRoute, protection],
    [
      environmentRoute + "/deployment-branch-policies?per_page=100",
      {
        total_count: 1,
        branch_policies: [{ id: 3, name: "main", type: "branch" }],
      },
    ],
    [approvalRoute, []],
  ]);
  return {
    env,
    calls,
    responses,
    protection,
    async get(route) {
      calls.push(route);
      assert.ok(responses.has(route), route);
      return responses.get(route);
    },
  };
}

test("preflight and post-gate evidence read the same native run", async () => {
  const data = protectedFixture();
  const preflight = await collectH0ObserverGitHubEvidence(data);
  assert.equal(preflight.environment, "supabase-production");
  assert.match(preflight.protection, /^[a-f0-9]{64}$/u);
  assert.equal(data.calls.includes(approvalRoute), false);
  data.env.GITHUB_JOB = "observer-protected";
  const result = await collectH0ObserverGitHubEvidence({
    ...data,
    priorProtection: preflight.protection,
  });
  assert.deepEqual(result.approvals, []);
  assert.equal(result.run.id, 10001);
  assert.equal(data.calls.at(-1), approvalRoute);
});

test("changed protection stops before reading approval", async () => {
  const data = protectedFixture();
  const preflight = await collectH0ObserverGitHubEvidence(data);
  data.env.GITHUB_JOB = "observer-protected";
  data.protection.protection_rules[1].id = 4;
  await assert.rejects(
    collectH0ObserverGitHubEvidence({
      ...data,
      priorProtection: preflight.protection,
    }),
    /PROTECTION_CHANGED/u,
  );
  assert.equal(data.calls.includes(approvalRoute), false);
});

test("a route-like run ID is refused before any request", async () => {
  const data = protectedFixture();
  data.env.GITHUB_RUN_ID = "10001/approvals";
  await assert.rejects(collectH0ObserverGitHubEvidence(data), /UNVERIFIED/u);
  assert.deepEqual(data.calls, []);
});

test("missing preflight or stale main never reaches the protected handoff", async () => {
  const data = protectedFixture();
  const preflight = await collectH0ObserverGitHubEvidence(data);
  data.env.GITHUB_JOB = "observer-protected";
  const never = async () => assert.fail("credential callback was invoked");
  await assert.rejects(
    submitH0ObserverFromProtectedGitHubRun({
      env: data.env,
      githubGet: never,
      acquireCredential: never,
    }),
    /UNVERIFIED/u,
  );
  data.responses.set(repo + "/branches/main", {
    name: "main",
    commit: { sha: "f".repeat(40) },
  });
  await assert.rejects(
    submitH0ObserverFromProtectedGitHubRun({
      env: data.env,
      priorProtection: preflight.protection,
      githubGet: data.get,
      acquireCredential: never,
    }),
    /UNVERIFIED/u,
  );
  assert.equal(data.calls.includes(approvalRoute), false);
});

test("a different valid intent cannot reuse a preflight hash", async () => {
  const data = protectedFixture();
  const preflight = await collectH0ObserverGitHubEvidence(data);
  data.env.GITHUB_JOB = "observer-protected";
  const changed = "c".repeat(64);
  data.env.SEASON1_OBSERVER_INTENT_SHA256 = changed;
  data.responses.get(repo + "/actions/runs/10001").display_title =
    "Season 1 H0 observer installation " + changed;
  await assert.rejects(
    collectH0ObserverGitHubEvidence({
      ...data,
      priorProtection: preflight.protection,
    }),
    /PROTECTION_CHANGED/u,
  );
  assert.equal(data.calls.includes(approvalRoute), false);
});

test("the same title and intent from a different native run cannot reuse the preflight", async () => {
  const data = protectedFixture();
  const pre = await collectH0ObserverGitHubEvidence(data);
  const runRoute = repo + "/actions/runs/";
  const next = { ...data.responses.get(runRoute + "10001"), id: 10002 };
  data.env.GITHUB_RUN_ID = String(next.id);
  data.env.GITHUB_JOB = "observer-protected";
  data.responses.set(runRoute + next.id, next);
  await assert.rejects(
    collectH0ObserverGitHubEvidence({ ...data, priorProtection: pre.protection }),
    /PROTECTION_CHANGED/u,
  );
  assert.ok(!data.calls.some((route) => route.endsWith("/approvals")));
});
