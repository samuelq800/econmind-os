// Only in-memory fixtures. No network, persistent keys, SQL or native dispatch.
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import test from "node:test";
import { season1ReviewFixture } from "./fixtures/world-v2-season1-490-evidence.mjs";
import { runSeason1ReleaseCli } from "./run-world-v2-season1-490.mjs";
import { forward490Canonical as canonical } from "./season1-490-forward.mjs";
import { season1SimulationSource as fixed } from "./world-v2-season1-490-install-review.mjs";
import { observerManifestReviewComment } from "./season1-h0-observer-approval.mjs";
import { collectH0ObserverGitHubEvidence } from "./season1-h0-observer-github-evidence.mjs";
import { guardSeason1DualControl } from "./season1-dual-control.mjs";

const hash = (v) => createHash("sha256").update(canonical(v)).digest("hex");
const roles = [
  "registry",
  "provider",
  "catalog",
  "archive",
  "dispatcher",
  "owner",
];
const pairs = Object.fromEntries(
  roles.map((k) => [k, generateKeyPairSync("ed25519")]),
);
function signed(role, purpose, body) {
  return sign(
    null,
    Buffer.from(
      "EconMindOS/dual-control/v1/" + purpose + "\n" + canonical(body),
    ),
    pairs[role].privateKey,
  ).toString("base64url");
}
const h0 = "provision-h0-observer";
const eventId = [134145263, 258837680];
const stop = "SEASON1_DUAL_ATOMIC_HANDOFF_UNBOUND";
const hold = (stage) => "SEASON1_DUAL_" + stage + "_UNVERIFIED";

async function fixture(operation = h0, mode = "execute", change = () => {}) {
  const observer = operation === h0;
  let execute = mode === "execute";
  const challenges = [];
  const calls = [];
  const now = Date.now();
  const worldCommit = "e".repeat(40);
  const { os, manifest } = season1ReviewFixture(undefined, {
    candidate: { sourceCommit: worldCommit, steps: [] },
    candidateSha256: hash("fixture"),
  });
  const action = observer
    ? "PROVISION_FIXED_H0_OBSERVER"
    : "IMPORT_WORLD_SEASON1_490";
  const intent = hash("intent");
  const programSha256 = observer ? hash("program") : intent;
  const env = {
    GITHUB_REPOSITORY: "samuelq800/econmind-os",
    GITHUB_REF: "refs/heads/main",
    GITHUB_EVENT_NAME: "workflow_dispatch",
    GITHUB_RUN_ID: String(os.run.id),
    GITHUB_ACTOR_ID: String(eventId[0]),
    GITHUB_RUN_ATTEMPT: "1",
    GITHUB_SHA: os.mainCommit,
    GITHUB_WORKFLOW_REF:
      "samuelq800/econmind-os/" + os.run.path + "@refs/heads/main",
    GITHUB_JOB:
      (observer ? "observer" : "season1") +
      (execute ? "-protected" : "-preflight"),
    ...(observer
      ? {
          SEASON1_OBSERVER_ACTION: action,
          SEASON1_OBSERVER_INTENT_SHA256: intent,
        }
      : {
          SEASON1_OPERATION: "import",
          SEASON1_MANIFEST_SHA256: intent,
          SEASON1_PREFLIGHT_PROFILE: "existing",
          SEASON1_PREFLIGHT_PROTECTION: manifest.protection,
        }),
  };
  os.run.created_at = new Date(now - 120000).toISOString();
  os.run.actor.id = os.run.triggering_actor.id = eventId[0];
  os.run.display_title =
    (observer ? "Season 1 H0 observer installation " : "Season 1 490 import ") +
    intent;
  if (observer)
    os.approvals[0].comment = observerManifestReviewComment(programSha256);
  const base = "/repos/" + env.GITHUB_REPOSITORY;
  const runRoute = base + "/actions/runs/" + env.GITHUB_RUN_ID;
  const environmentRoute = base + "/environments/supabase-production";
  const responses = new Map([
    [base + "/branches/main", { name: "main", commit: { sha: os.mainCommit } }],
    [runRoute, os.run],
    [environmentRoute, os.environment],
    [
      environmentRoute + "/deployment-branch-policies?per_page=100",
      os.branchPolicies,
    ],
    [runRoute + "/approvals", os.approvals],
  ]);
  const get = async (path) => {
    calls.push(path);
    assert.ok(responses.has(path));
    return responses.get(path);
  };
  if (observer && execute) {
    const first = await collectH0ObserverGitHubEvidence({
      env: { ...env, GITHUB_JOB: "observer-preflight" },
      get,
    });
    env.SEASON1_STAGE0_PROTECTION = first.protection;
    calls.length = 0;
  }
  const policy = {
    verificationKeysSha256: hash(
      roles.map((k) =>
        hash(pairs[k].publicKey.export({ format: "pem", type: "spki" })),
      ),
    ),
    version: "season1-dual-control-v1",
    action,
    worldCommit,
    scopeSha256: hash("scope"),
    projectRef: fixed.projectRef,
    worldId: fixed.worldId,
    targetSha256: hash("target"),
    dispatcherId: eventId[0],
    ownerId: eventId[1],
    sixAclRlsSha256: hash("permissions"),
    before: hash("before"),
    blocked: hash("blocked"),
    archivePolicySha256: hash("archive"),
    validFromMs: now - 180000,
    expiresAtMs: now + 1800000,
    reviewers: eventId.map((githubId, i) => ({
      githubId,
      providerSha256: hash("provider"),
      accountSha256: hash("account" + i),
      principalSha256: hash("reader" + i),
      accessSha256: hash("scope" + i),
    })),
    publisherSha256: hash("writer"),
    issuerSha256: hash("issuer"),
    witnessSha256: hash("catalog"),
    sourceReaderSha256: hash("source"),
    receiptReaderSha256: hash("receipt"),
    ...(!observer
      ? {
          installationManifestSha256: hash("install-manifest"),
          installationReceiptSha256: hash("installed"),
          batchReferenceSha256: hash("batch"),
          importManifestSha256: hash("release"),
          closedStateSha256: hash("closed"),
        }
      : {}),
  };
  const registration = {
    dispatcherId: eventId[0],
    ...(observer
      ? {
          observerOwner: {
            reviewedWorldMerge: worldCommit,
            sourceScopeSha256: policy.scopeSha256,
            targetSha256: policy.targetSha256,
          },
        }
      : {
          mergedCommit: worldCommit,
          forwardCorrection: { scopeSha256: policy.scopeSha256 },
          installationManifestSha256: policy.installationManifestSha256,
          installationReceiptSha256: policy.installationReceiptSha256,
        }),
  };
  const expected = structuredClone(policy);
  change("policy", policy);
  const policySha256 = hash(policy);
  const registry = {
    policy,
    signature: signed("registry", "registry", policy),
    ownerSignature: signed("owner", "adopt", {
      policySha256,
      ownerId: eventId[1],
    }),
  };
  const binding = {
    policySha256,
    action,
    workflowPath: os.run.path,
    osCommit: os.mainCommit,
    runId: os.run.id,
    attempt: 1,
    manifestSha256: intent,
    protection: manifest.protection,
  };
  const snapshot = {
    binding,
    targetSha256: expected.targetSha256,
    ledgerCount: 23,
    ledger: "530cc4522fe42567d2308f7b514c62c40baf2c076b5171b68d0073cc0af9ed43",
    profileSha256: observer ? expected.before : expected.blocked,
    sixAclRlsSha256: expected.sixAclRlsSha256,
    admitted: false,
    programSha256,
    sourceCommit: worldCommit,
    expiresAtMs: now + 450000,
    originalWitnessSha256: hash("original"),
    ...(observer
      ? { assignmentSha256: hash("assignment"), conflicts: null }
      : {
          validatedLocalHold: true,
          batchReferenceSha256: expected.batchReferenceSha256,
          importManifestSha256: expected.importManifestSha256,
          installationReceiptSha256: expected.installationReceiptSha256,
          closedStateSha256: expected.closedStateSha256,
        }),
  };
  change("snapshot", snapshot);
  const witnessSignature = signed("catalog", "catalog", snapshot);
  const reviews = policy.reviewers.map((reviewer, i) => {
    const sessionSha256 = hash("session" + i),
      eventSha256 = hash("event" + i);
    return {
      sessionSha256,
      eventSha256,
      signature: signed(i ? "owner" : "dispatcher", "review", {
        snapshotSha256: hash(snapshot),
        reviewer,
        sessionSha256,
        eventSha256,
      }),
    };
  });
  const root = hash({ snapshot, witnessSignature, reviews });
  const record = {
    snapshot,
    witnessSignature,
    reviews,
    appendSignature: signed("archive", "append", { binding, root }),
  };
  const access = {
    isolation: "repeatable read",
    readOnly: true,
    elevated: false,
    canElevate: false,
    canWrite: false,
  };
  registration.dualControl = {
    policySha256,
    registry,
    keys: Object.fromEntries(roles.map((k) => [k, pairs[k].publicKey])),
    async readOriginal(expected) {
      calls.push("original");
      assert.deepEqual(expected, binding);
      return record;
    },
    async readCurrent(request) {
      calls.push("current");
      assert.deepEqual(Object.keys(request).sort(), [
        "binding",
        "mode",
        "nonce",
      ]);
      assert.match(request.nonce, /^[a-f0-9]{64}$/u);
      assert.equal(request.mode, mode);
      challenges.push(request.nonce);
      const stamp = {
        ...request,
        root,
        observedAtMs: Date.now(),
        revocationSha256: hash("revocation"),
      };
      change("stamp", stamp);
      const readback = {
        ...stamp,
        revoked: false,
        preflightRoot: execute ? root : null,
      };
      change("readback", readback);
      const status = {
        observedAtMs: stamp.observedAtMs,
        revocationSha256: stamp.revocationSha256,
        readbackSignature: signed("archive", "readback", readback),
        catalogSignature: signed("catalog", "recheck", {
          ...stamp,
          originalWitnessSha256: snapshot.originalWitnessSha256,
          witnessSha256: policy.witnessSha256,
          ...access,
        }),
        sessions: policy.reviewers.map((reviewer, i) => {
          const { sessionSha256, eventSha256 } = reviews[i];
          const statement = {
            ...stamp,
            reviewer,
            sessionSha256,
            eventSha256,
            ...access,
            revoked: false,
          };
          change("user" + i, statement);
          return signed("provider", "effective-access", statement);
        }),
      };
      change("status", status);
      return status;
    },
  };
  const context = { registration, env, os, record, registry };
  change("context", context);
  const forbidden = () => {
    calls.push("unexpected side effect");
    throw Error("SYNTHETIC_ONLY");
  };
  const createProvider = () => get;
  const invoke = () =>
    observer
      ? runSeason1ReleaseCli({
          args: [mode, operation],
          env,
          observerStage0: { registration },
          createProvider,
          appendOutput: forbidden,
          writeReceipt: forbidden,
          managedRequest: forbidden,
          openConnection: forbidden,
        })
      : guardSeason1DualControl({
          registration,
          operation,
          mode,
          env,
          createProvider,
        });
  async function nextPhase() {
    assert.equal(mode, "preflight");
    if (observer) {
      const pre = await collectH0ObserverGitHubEvidence({ env, get });
      env.SEASON1_STAGE0_PROTECTION = pre.protection;
    }
    mode = "execute";
    execute = true;
    env.GITHUB_JOB = observer ? "observer-protected" : "season1-protected";
  }
  return { invoke, calls, runRoute, challenges, nextPhase };
}

for (const operation of [h0, "import"])
  for (const mode of ["preflight", "execute"]) {
    test(
      operation + " " + mode + " reaches only the unbound atomic boundary",
      async () => {
        const { invoke, calls, runRoute } = await fixture(operation, mode);
        await assert.rejects(invoke, { message: stop });
        assert.equal(
          calls.includes(runRoute + "/approvals"),
          mode === "execute",
        );
        assert.deepEqual(calls.slice(-2), ["original", "current"]);
        assert.equal(calls.length, mode === "execute" ? 7 : 6);
      },
    );
  }

// Test the two would-be job invocations against the very same retained record.
// This does not dispatch the second job, even when the first proof is valid.
for (const operation of [h0, "import"]) {
  test(
    operation +
      " requires a fresh status over the retained original in each phase",
    async () => {
      let prior;
      const f = await fixture(operation, "preflight", (where, readback) => {
        if (where !== "readback") return;
        if (prior === undefined) prior = readback.root;
        else assert.equal(readback.preflightRoot, prior);
      });
      await assert.rejects(f.invoke, { message: stop });
      await f.nextPhase();
      await assert.rejects(f.invoke, { message: stop });
      assert.equal(new Set(f.challenges).size, 2);
      assert.equal(f.calls.filter((x) => x === "original").length, 2);
      assert.equal(
        f.calls.filter((x) => x === f.runRoute + "/approvals").length,
        1,
      );
    },
  );
  test(
    operation +
      " no prior approval is required or fetched to reject a revoked preflight",
    async () => {
      const f = await fixture(operation, "preflight", (where, statement) => {
        if (where === "user0") statement.revoked = true;
      });
      await assert.rejects(f.invoke, { message: hold("CURRENT") });
      assert.equal(f.calls.includes(f.runRoute + "/approvals"), false);
    },
  );
}

const cases = [
  [
    "empty source declaration",
    "REGISTRY",
    "context",
    (c) => (c.registration.dualControl = null),
  ],
  [
    "missing registry",
    "REGISTRY",
    "context",
    (c) => delete c.registration.dualControl.registry,
  ],
  [
    "unexpected write capability",
    "REGISTRY",
    "context",
    (c) => (c.registration.dualControl.append = () => assert.fail()),
  ],
  [
    "unapproved key set",
    "REGISTRY",
    "policy",
    (p) => (p.verificationKeysSha256 = hash("other")),
  ],
  [
    "policy adopted after dispatch",
    "ORIGINAL",
    "policy",
    (p) => (p.validFromMs = Date.now() - 5000),
  ],
  [
    "unapproved policy version",
    "REGISTRY",
    "policy",
    (p) => (p.version = "unknown"),
  ],
  [
    "unapproved registry digest",
    "REGISTRY",
    "context",
    (c) => (c.registration.dualControl.policySha256 = hash("other")),
  ],
  [
    "missing owner adoption",
    "REGISTRY",
    "context",
    (c) => delete c.registry.ownerSignature,
  ],
  [
    "owner cannot sign as registrar",
    "REGISTRY",
    "context",
    (c) => (c.registry.signature = c.registry.ownerSignature),
  ],
  [
    "same key for both reviewers",
    "REGISTRY",
    "context",
    (c) => (c.registration.dualControl.keys.owner = pairs.dispatcher.publicKey),
  ],
  [
    "expired policy",
    "REGISTRY",
    "policy",
    (p) => (p.expiresAtMs = Date.now() - 1),
  ],
  [
    "different project",
    "REGISTRY",
    "policy",
    (p) => (p.projectRef = "synthetic-other"),
  ],
  [
    "source scope mismatch",
    "REGISTRY",
    "policy",
    (p) => (p.scopeSha256 = hash("other")),
  ],
  [
    "same human account",
    "REGISTRY",
    "policy",
    (p) => (p.reviewers[1].accountSha256 = p.reviewers[0].accountSha256),
  ],
  [
    "publisher as reader",
    "REGISTRY",
    "policy",
    (p) => (p.reviewers[0].principalSha256 = p.publisherSha256),
  ],
  [
    "no audited effective scope",
    "REGISTRY",
    "policy",
    (p) => delete p.reviewers[0].accessSha256,
  ],
  [
    "combined readback roles",
    "REGISTRY",
    "policy",
    (p) => (p.receiptReaderSha256 = p.sourceReaderSha256),
  ],
  [
    "missing retention policy",
    "REGISTRY",
    "policy",
    (p) => delete p.archivePolicySha256,
  ],
  [
    "no exact installation receipt",
    "REGISTRY",
    "policy",
    (p) => delete p.installationReceiptSha256,
    "import",
  ],
  [
    "missing approved batch",
    "REGISTRY",
    "policy",
    (p) => delete p.batchReferenceSha256,
    "import",
  ],
  [
    "same title plan",
    "NATIVE",
    "context",
    (c) => (c.env.SEASON1_OBSERVER_ACTION = "PLAN_WORLD_SEASON1_H0_OBSERVER"),
  ],
  [
    "another GitHub actor",
    "NATIVE",
    "context",
    (c) => (c.os.run.actor.id = eventId[1]),
  ],
  [
    "another job",
    "NATIVE",
    "context",
    (c) => (c.env.GITHUB_JOB = "observer-preflight"),
  ],
  [
    "changed protected output",
    "NATIVE",
    "context",
    (c) => (c.env.SEASON1_STAGE0_PROTECTION = hash("other")),
  ],
  [
    "owner approval absent",
    "NATIVE",
    "context",
    (c) => (c.os.approvals.length = 0),
  ],
  [
    "approver is dispatcher",
    "NATIVE",
    "context",
    (c) => (c.os.approvals[0].user.id = eventId[0]),
    "import",
  ],
  ["another run", "NATIVE", "context", (c) => c.os.run.id++, "import"],
  ["rerun", "NATIVE", "context", (c) => (c.env.GITHUB_RUN_ATTEMPT = "2")],
  [
    "branch drift",
    "NATIVE",
    "context",
    (c) => (c.os.run.head_sha = "f".repeat(40)),
  ],
  [
    "different environment policy",
    "NATIVE",
    "context",
    (c) => (c.os.environment.can_admins_bypass = true),
  ],
  [
    "substituted import profile",
    "NATIVE",
    "context",
    (c) => (c.env.SEASON1_PREFLIGHT_PROFILE = "other"),
    "import",
  ],
  [
    "authorization for a different program",
    "ORIGINAL",
    "context",
    (c) => (c.os.approvals[0].comment = "other"),
  ],
  [
    "changed ACL/RLS",
    "ORIGINAL",
    "snapshot",
    (r) => (r.sixAclRlsSha256 = hash("drift")),
  ],
  ["ledger drift", "ORIGINAL", "snapshot", (r) => r.ledgerCount--],
  [
    "late expiry",
    "ORIGINAL",
    "snapshot",
    (r) => (r.expiresAtMs = Date.now() + 950000),
  ],
  [
    "wrong reviewed source",
    "ORIGINAL",
    "snapshot",
    (r) => (r.sourceCommit = "b".repeat(40)),
  ],
  [
    "another target",
    "ORIGINAL",
    "snapshot",
    (r) => (r.targetSha256 = hash("other")),
  ],
  [
    "missing original witness",
    "ORIGINAL",
    "snapshot",
    (r) => delete r.originalWitnessSha256,
  ],
  [
    "missing independent catalog signature",
    "ORIGINAL",
    "context",
    (c) => delete c.record.witnessSignature,
  ],
  [
    "missing assignment",
    "ORIGINAL",
    "snapshot",
    (r) => delete r.assignmentSha256,
  ],
  [
    "different import batch",
    "ORIGINAL",
    "snapshot",
    (r) => (r.batchReferenceSha256 = hash("other")),
    "import",
  ],
  [
    "wrong blocked profile",
    "ORIGINAL",
    "snapshot",
    (r) => (r.profileSha256 = hash("before")),
    "import",
  ],
  [
    "no physical closure proof",
    "ORIGINAL",
    "snapshot",
    (r) => delete r.closedStateSha256,
    "import",
  ],
  [
    "no local hold",
    "ORIGINAL",
    "snapshot",
    (r) => (r.validatedLocalHold = false),
    "import",
  ],
  ["missing review", "ORIGINAL", "context", (c) => c.record.reviews.pop()],
  [
    "review signatures switched",
    "ORIGINAL",
    "context",
    (c) => c.record.reviews.reverse(),
  ],
  [
    "no protected append receipt",
    "ORIGINAL",
    "context",
    (c) => delete c.record.appendSignature,
  ],
  [
    "expired current status",
    "CURRENT",
    "stamp",
    (s) => (s.observedAtMs -= 61000),
  ],
  ["stale challenge", "CURRENT", "stamp", (s) => (s.nonce = hash("stale"))],
  [
    "no protected readback",
    "CURRENT",
    "status",
    (s) => delete s.readbackSignature,
  ],
  [
    "different first read",
    "CURRENT",
    "readback",
    (s) => (s.preflightRoot = hash("other")),
  ],
  ["evidence revoked", "CURRENT", "readback", (s) => (s.revoked = true)],
  [
    "missing revocation evidence",
    "CURRENT",
    "stamp",
    (s) => (s.revocationSha256 = null),
  ],
  [
    "no fresh restricted witness",
    "CURRENT",
    "status",
    (s) => delete s.catalogSignature,
  ],
  [
    "missing original immutable store",
    "REGISTRY",
    "context",
    (c) => delete c.registration.dualControl.readOriginal,
  ],
  [
    "missing live authorization service",
    "REGISTRY",
    "context",
    (c) => delete c.registration.dualControl.readCurrent,
  ],
  [
    "provider for different account",
    "CURRENT",
    "user0",
    (s) =>
      (s.reviewer = { ...s.reviewer, accountSha256: hash("wrong account") }),
  ],
  [
    "provider for different permission scope",
    "CURRENT",
    "user1",
    (s) => (s.reviewer = { ...s.reviewer, accessSha256: hash("other scope") }),
  ],
  [
    "different authenticated principal",
    "CURRENT",
    "user1",
    (s) =>
      (s.reviewer = {
        ...s.reviewer,
        principalSha256: hash("other principal"),
      }),
  ],
  ["no account provider", "CURRENT", "status", (s) => (s.sessions = [])],
  [
    "same authenticated session",
    "CURRENT",
    "user1",
    (s) => (s.sessionSha256 = hash("session0")),
  ],
  ["first account revoked", "CURRENT", "user0", (s) => (s.revoked = true)],
  ["second account revoked", "CURRENT", "user1", (s) => (s.revoked = true)],
  [
    "still privileged in read-only transaction",
    "CURRENT",
    "user0",
    (s) => (s.elevated = true),
  ],
  [
    "account can change effective role",
    "CURRENT",
    "user0",
    (s) => (s.canElevate = true),
  ],
  ["write authority retained", "CURRENT", "user1", (s) => (s.canWrite = true)],
  [
    "readback status from another job",
    "CURRENT",
    "stamp",
    (s) => (s.mode = "preflight"),
    "import",
  ],
  [
    "read service unavailable",
    "CURRENT",
    "context",
    (c) =>
      (c.registration.dualControl.readCurrent = async () => {
        throw Error("fixture-private-error");
      }),
  ],
];
for (const [name, stage, where, edit, operation = h0] of cases) {
  test("stop on " + name, async () => {
    const { invoke, calls } = await fixture(
      operation,
      "execute",
      (target, data) => {
        if (target === where) edit(data);
      },
    );
    await assert.rejects(invoke, { message: hold(stage) });
    assert.ok(!calls.includes("unexpected side effect"));
    if (stage === "REGISTRY") assert.equal(calls.length, 0);
    if (stage === "NATIVE") assert.ok(!calls.includes("original"));
    if (stage === "ORIGINAL") assert.ok(!calls.includes("current"));
  });
}

test("unconfigured CLI preserves original refusals and ignores environment selectors", async () => {
  const calls = [];
  const forbidden = () => {
    calls.push("unexpected");
    throw Error("SYNTHETIC_ONLY");
  };
  for (const mode of ["preflight", "execute"])
    for (const operation of [
      h0,
      "import",
      "install",
      "initialize-h0",
      "enroll-h0",
    ]) {
      await assert.rejects(
        runSeason1ReleaseCli({
          args: [mode, operation],
          env: { SEASON1_OPERATION: "import", SEASON1_DUAL_CONTROL: "fixture" },
          createProvider: forbidden,
          openConnection: forbidden,
          managedRequest: forbidden,
          appendOutput: forbidden,
          writeReceipt: forbidden,
        }),
        {
          message:
            operation === h0
              ? "SEASON1_OBSERVER_PREREQUISITE_NOT_REGISTERED"
              : "SEASON1_PROTECTED_RELEASE_NOT_REGISTERED",
        },
      );
    }
  assert.deepEqual(calls, []);
});
