import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import {
  reviewSeason1SimulationInstall,
  verifySeason1SimulationInstallEvidence,
} from "./world-v2-season1-490-install-review.mjs";
import { season1ReviewFixture } from "./fixtures/world-v2-season1-490-evidence.mjs";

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
