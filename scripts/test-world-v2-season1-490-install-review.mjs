import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import {
  reviewSeason1SimulationInstall,
  verifySeason1SimulationInstallEvidence,
} from "./world-v2-season1-490-install-review.mjs";
import { season1ReviewFixture } from "./fixtures/world-v2-season1-490-evidence.mjs";

import {
  fetchSeason1ForwardReview,
  verifyRegisteredWorldSeason1Release,
} from "./world-v2-season1-forward-review.mjs";

const sourceRoot = process.env.WORLD_V2_RELEASE_SOURCE_ROOT;
const root = new URL("../", import.meta.url);
const renderer = "scripts/render-world-v2-release-query.mjs";
const orderedProposals = [
  "runtime-read-binding-storage",
  "runtime-admission-publication",
  "season1-opening-simulation-source",
];

test("existing release renderer reviews the exact World bytes in dependency order and emits metadata only", async () => {
  const inspected = await reviewSeason1SimulationInstall(sourceRoot);
  const report = JSON.parse(
    execFileSync(process.execPath, [renderer, "--review-season1-simulation"], {
      cwd: root,
    }),
  );
  assert.deepEqual(report, inspected);
  assert.equal(report.status, "REVIEW_ONLY");
  assert.equal(report.registerForProduction, false);
  assert.equal(report.transport, "UNAVAILABLE");
  assert.equal(
    report.candidate.sourceCommit,
    "2ffc365c161f0f30dd832b056ed1431ce10adf83",
  );
  assert.deepEqual(
    report.candidate.steps.map((step) => step.id),
    orderedProposals,
  );
  assert.deepEqual(
    report.candidate.steps.map((step) => step.sourceTransactionWrapper),
    [false, true, true],
  );
  assert.deepEqual(
    report.candidate.steps.map((step) => step.bodySha256),
    [
      "8bb715881ebbe78336d11460306421b136f215f451c0253817b14d3916e7c0fe",
      "0a82a9aa7e8659910f96ca73321f75133534f76c0ac4a7b4637b5df349c30eb0",
      "a4e59f8ea5b403e55b51a35218d524de3e8a610a33093d6dd18b608353e8954c",
    ],
  );
  assert.equal(
    report.candidate.steps[2].sourceSha256,
    "2b7b53b8438e07319f2318389aec76a6b9bbf72f09891aa48e956a3202477288",
  );
  assert(!Object.hasOwn(report, "query") && !Object.hasOwn(report, "sql"));
  assert(report.candidate.steps.every((step) => !Object.hasOwn(step, "sql")));
  assert.throws(
    () =>
      execFileSync(
        process.execPath,
        [
          renderer,
          "--review-season1-simulation",
          "--sql-output",
          "/tmp/unused",
        ],
        { cwd: root, stdio: "pipe" },
      ),
    /WORLD_V2_RELEASE_RENDER_ARGUMENTS_INVALID/u,
  );
  assert.throws(
    () =>
      execFileSync(
        process.execPath,
        [
          renderer,
          "--mode",
          "apply",
          "--output",
          "/tmp/unused",
          "--expectation-output",
          "/tmp/unused-expectation",
        ],
        { cwd: root, stdio: "pipe" },
      ),
    /WORLD_V2_RELEASE_SOURCE_COMMIT_MISMATCH/u,
  );
  await assert.rejects(
    reviewSeason1SimulationInstall(root.pathname),
    /SEASON1_WORLD_ORIGIN_MISMATCH/u,
  );
});

test("the actual unregistered production candidate stops before looking for transport or target evidence", async () => {
  await assert.rejects(
    verifySeason1SimulationInstallEvidence({ sourceRoot }),
    /FINAL_WORLD_INSTALL_REGISTRATION_MISSING/u,
  );
});

async function fixture() {
  return season1ReviewFixture(
    sourceRoot,
    await reviewSeason1SimulationInstall(sourceRoot),
  );
}

test("synthetic matching observations yield review evidence only, with independent post-install readback required", async () => {
  const result = await verifySeason1SimulationInstallEvidence(await fixture());
  assert.equal(result.status, "EVIDENCE_MATCHED_REVIEW_ONLY");
  assert.equal(result.install, false);
  assert.equal(result.transport, "UNAVAILABLE");
  assert.equal(result.independentPostInstallReadback, "REQUIRED");
});

for (const [name, change, code] of [
  [
    "GitHub preview merge SHA",
    (f) => {
      f.world.pull.merged = false;
    },
    /FINAL_WORLD_MERGE_OR_REVIEW_UNVERIFIED/u,
  ],
  [
    "World approval on the previous review pin",
    (f) => {
      f.world.reviews[0].commit_id = "bf5592f770963d647675432d62cc20b21b94846b";
    },
    /FINAL_WORLD_MERGE_OR_REVIEW_UNVERIFIED/u,
  ],
  [
    "another World writer registered in place of the delegated reviewer",
    (f) => {
      const user = { id: 261177, login: "other-reviewer" };
      f.registration.worldReviewerId = user.id;
      f.world.reviews[0].user = user;
      f.world.reviewerPermission.user = user;
    },
    /FINAL_WORLD_REVIEWER_UNVERIFIED/u,
  ],
  [
    "World approval submitted after merge",
    (f) => {
      f.world.reviews[0].submitted_at = "2026-12-06T12:00:27.000Z";
    },
    /FINAL_WORLD_MERGE_OR_REVIEW_UNVERIFIED/u,
  ],
  [
    "later World changes requested",
    (f) => {
      f.world.reviews.push({
        ...f.world.reviews[0],
        state: "CHANGES_REQUESTED",
      });
    },
    /FINAL_WORLD_MERGE_OR_REVIEW_UNVERIFIED/u,
  ],
  [
    "World merge outside main",
    (f) => {
      f.world.main.commit.sha = "0".repeat(40);
    },
    /FINAL_WORLD_MERGE_OR_REVIEW_UNVERIFIED/u,
  ],
  [
    "registration pointing to historical World PR #222",
    (f) => {
      f.registration.forwardCorrection.pullRequest = 222;
    },
    /FINAL_WORLD_INSTALL_REGISTRATION_MISSING/u,
  ],
  [
    "a forward correction with a different final Git tree",
    (f) => {
      f.world.finalCommit.tree.sha = "9".repeat(40);
    },
    /FINAL_WORLD_MERGE_OR_REVIEW_UNVERIFIED/u,
  ],
  [
    "missing GitHub nomination by the repository owner",
    (f) => {
      f.world.timeline[0].actor = { id: 134145263 };
    },
    /FINAL_WORLD_REVIEWER_UNVERIFIED/u,
  ],
  [
    "missing qualified approval over the exact numbered scope",
    (f) => {
      f.world.reviews[0].body = "approved";
    },
    /FINAL_WORLD_FORWARD_SCOPE_UNVERIFIED/u,
  ],
  [
    "an omitted mandatory check",
    (f) => {
      f.world.checks.pop();
    },
    /FINAL_WORLD_FORWARD_CHECKS_UNVERIFIED/u,
  ],
  [
    "a skipped mandatory check",
    (f) => {
      f.world.checks[0].conclusion = "skipped";
    },
    /FINAL_WORLD_FORWARD_CHECKS_UNVERIFIED/u,
  ],
  [
    "a mandatory check completed after the approval",
    (f) => {
      f.world.checks[0].completed_at = "2026-12-06T11:59:20.000Z";
    },
    /FINAL_WORLD_FORWARD_CHECKS_UNVERIFIED/u,
  ],
  [
    "a missing historical approval record",
    (f) => {
      f.world.historicalReviews = [];
    },
    /FINAL_WORLD_FORWARD_SCOPE_UNVERIFIED/u,
  ],
  [
    "administrator bypass",
    (f) => {
      f.os.environment.can_admins_bypass = true;
    },
    /ENVIRONMENT_PROTECTION_UNVERIFIED/u,
  ],
  [
    "unregistered run path",
    (f) => {
      f.os.run.path = ".github/workflows/ci.yml";
    },
    /OS_PROTECTED_INSTALL_RUN_UNVERIFIED/u,
  ],
  [
    "self-triggering reviewer",
    (f) => {
      f.os.run.triggering_actor.id = 258837680;
    },
    /OS_PROTECTED_INSTALL_RUN_UNVERIFIED/u,
  ],
  [
    "missing native approval",
    (f) => {
      f.os.approvals = [];
    },
    /SEASON1_EXACT_NATIVE_APPROVAL_UNVERIFIED/u,
  ],
  [
    "changed release checksum",
    (f) => {
      f.manifest.renderedTransactionSha256 = "2".repeat(64);
    },
    /SEASON1_EXACT_NATIVE_APPROVAL_UNVERIFIED/u,
  ],
  [
    "expired manifest",
    (f) => {
      f.now = Date.parse("2026-12-07T00:00:00Z");
    },
    /SEASON1_INSTALL_MANIFEST_INVALID_OR_EXPIRED/u,
  ],
  [
    "privileged audit login",
    (f) => {
      f.target.reader.canWrite = true;
    },
    /SEASON1_INSTALLER_OR_INDEPENDENT_READER_UNVERIFIED/u,
  ],
  [
    "shared installer and auditor",
    (f) => {
      f.target.reader.name = f.target.installer.name;
    },
    /SEASON1_INSTALLER_OR_INDEPENDENT_READER_UNVERIFIED/u,
  ],
  [
    "advanced H0",
    (f) => {
      f.target.eventSequence = "1";
    },
    /SEASON1_TARGET_H0_OR_TRANSACTION_EVIDENCE_UNVERIFIED/u,
  ],
  [
    "unverified TLS",
    (f) => {
      f.target.tlsVerified = false;
    },
    /SEASON1_TARGET_H0_OR_TRANSACTION_EVIDENCE_UNVERIFIED/u,
  ],
  [
    "unbound transaction",
    (f) => {
      f.target.transaction.lockAndLedgerAtomic = false;
    },
    /SEASON1_TARGET_H0_OR_TRANSACTION_EVIDENCE_UNVERIFIED/u,
  ],
]) {
  test(`rejects ${name}`, async () => {
    const evidence = await fixture();
    change(evidence);
    await assert.rejects(
      verifySeason1SimulationInstallEvidence(evidence),
      code,
    );
  });
}

test("the manual preflight with realistic GitHub metadata still cannot enable the environment", () => {
  assert.throws(
    () =>
      execFileSync(
        process.execPath,
        ["scripts/run-world-v2-season1-490.mjs", "preflight", "install"],
        {
          cwd: root,
          env: {
            GITHUB_REPOSITORY: "samuelq800/econmind-os",
            GITHUB_REF: "refs/heads/main",
            GITHUB_EVENT_NAME: "workflow_dispatch",
            GITHUB_RUN_ATTEMPT: "1",
            GITHUB_RUN_ID: "261222",
            GITHUB_WORKFLOW_REF:
              "samuelq800/econmind-os/.github/workflows/release-world-v2-schema.yml@refs/heads/main",
            SEASON1_MANIFEST_SHA256: "a".repeat(64),
          },
          stdio: "pipe",
          encoding: "utf8",
        },
      ),
    {
      status: 1,
      stderr: /SEASON1_PROTECTED_RELEASE_NOT_REGISTERED/u,
      stdout: /^$/u,
    },
  );
});

test("preflight fetches only the registered successor for approval, and #222 for archived history", async () => {
  const { registration, world } = await fixture();
  const repo = "/repos/samuelq800/econmind-os-world-simulation";
  const { pullRequest, reviewedHead } = registration.forwardCorrection;
  const routes = new Map([
    [`${repo}/pulls/${pullRequest}`, world.pull],
    [`${repo}/pulls/${pullRequest}/reviews?per_page=100`, world.reviews],
    [`${repo}/collaborators/Lagesan/permission`, world.reviewerPermission],
    [`${repo}/branches/main`, world.main],
    [`${repo}/compare/${registration.mergedCommit}...main`, world.mergeOnMain],
    [`${repo}/issues/${pullRequest}/timeline?per_page=100`, world.timeline],
    [
      `${repo}/contents/docs/governance/forward-corrections/${pullRequest}.json?ref=${reviewedHead}`,
      world.scope,
    ],
    [
      `${repo}/commits/${reviewedHead}/check-runs?per_page=100`,
      { check_runs: world.checks },
    ],
    [`${repo}/git/commits/${reviewedHead}`, world.headCommit],
    [`${repo}/git/commits/${registration.mergedCommit}`, world.finalCommit],
    [
      `${repo}/compare/6769c1e00e8afb58825cff0c5e5a447e40091aa9...${reviewedHead}`,
      world.governance,
    ],
    [`${repo}/pulls/222`, world.history],
    [`${repo}/pulls/222/reviews?per_page=100`, world.historicalReviews],
  ]);
  const observed = await fetchSeason1ForwardReview(async (route) => {
    assert(routes.has(route), route);
    const result = routes.get(route);
    routes.delete(route);
    return result;
  }, registration);
  assert.equal(routes.size, 0);
  assert.doesNotThrow(() =>
    verifyRegisteredWorldSeason1Release(registration, observed),
  );
  await assert.rejects(
    fetchSeason1ForwardReview(() => assert.fail("unregistered lookup"), null),
    /FINAL_WORLD_INSTALL_REGISTRATION_MISSING/u,
  );
});

test("Samuel can independently review a World PR authored by Lagesan without self-nomination", async () => {
  const { registration, world } = await fixture();
  const owner = { id: 258837680, login: "samuelq800" };
  registration.worldReviewerId = owner.id;
  world.pull.user = { id: 134145263, login: "Lagesan" };
  world.reviews[0].user = owner;
  world.reviewerPermission = { permission: "admin", user: owner };
  world.timeline = [];
  assert.doesNotThrow(() =>
    verifyRegisteredWorldSeason1Release(registration, world),
  );
  world.pull.user = owner;
  assert.throws(
    () => verifyRegisteredWorldSeason1Release(registration, world),
    /FINAL_WORLD_MERGE_OR_REVIEW_UNVERIFIED/u,
  );
});
