import assert from "node:assert/strict";
import { test } from "node:test";
import { checkH0NativeIntake } from "./check-season1-h0-observer-native-intake.mjs";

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
