/** Verify public source bytes and local fail-closed registration, without a database. */
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  bindVerifiedWorldSource,
  bindH0EnrollmentWorldSources,
  season1H0ObserverWorldSource as observer,
  season1Forward490WorldSource as forward,
  season1H0CompanionWorldSource as h0,
} from "./season1-490-verified-world-source.mjs";
import {
  forward490Canonical as canonical,
  loadForward490Source,
} from "./season1-490-forward.mjs";

const root = process.argv[2];
assert(root, "A checkout of the two verified World commits is required");
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const read = (ref, file) =>
  execFileSync("git", ["-C", root, "show", `${ref}:${file}`], {
    maxBuffer: 8 * 1024 * 1024,
  });

assert.equal(bindVerifiedWorldSource(null, forward), null);
assert.equal(bindVerifiedWorldSource(null, h0), null);
assert.deepEqual(bindVerifiedWorldSource({}, forward), forward);
assert.deepEqual(bindVerifiedWorldSource({}, h0), h0);
assert.deepEqual(bindVerifiedWorldSource({ ...forward, ...h0 }, forward), {
  ...forward,
  ...h0,
});
for (const [source, conflicting] of [
  [forward, { mergedCommit: forward.forwardCorrection.reviewedHead }],
  [forward, { worldReviewId: 0 }],
  [
    forward,
    {
      forwardCorrection: {
        ...forward.forwardCorrection,
        scopeSha256: "0".repeat(64),
      },
    },
  ],
  [h0, { companion: { ...h0.companion, merge: h0.companion.head } }],
  [h0, { companion: { ...h0.companion, reviewId: 6257525946 } }],
]) {
  assert.throws(
    () => bindVerifiedWorldSource(conflicting, source),
    /SEASON1_WORLD_SOURCE_BINDING_UNVERIFIED/u,
  );
}

const loaded = await loadForward490Source(root);
const conversion =
  "docs/reports/world-connection/season1-adr21-conversion/review-package/";
const data = read(
  forward.mergedCommit,
  conversion + "season1-production-simulation.jsonl",
);
const manifest = read(
  forward.mergedCommit,
  conversion + "conversion-manifest.json",
);
assert.equal(data.length, 2255861);
assert.equal(data.toString("utf8").trimEnd().split("\n").length, 490);
assert.equal(hash(data), hash(loaded.simulationJsonl));
assert.equal(hash(manifest), hash(loaded.conversionManifest));
assert.equal(
  hash(
    read(
      forward.mergedCommit,
      "docs/reports/world-connection/season1-opening-data-490/manifest.json",
    ),
  ),
  "dddb1085a53bf0879f3db883153e51324cbc90f209820a70b788a8ded5aae2f6",
);
assert.equal(
  hash(
    read(forward.mergedCommit, "docs/governance/forward-corrections/234.json"),
  ),
  forward.forwardCorrection.scopeSha256,
);
const companionPaths = [
  "database/proposals/season1-fixed-h0-enrollment-companion.sql",
  "scripts/season1-fixed-h0-enrollment.mjs",
];
const companionPins = [
  "111e68b61e1f9a9caf43b28f9f14523f632bed0c43f1174d6ec4bb7afb8e29a9",
  "a2911a45cac0e421ff15b0961101983e0d73b05c256f9a35270ded46e467e3ff",
];
for (const [index, file] of companionPaths.entries())
  assert.equal(hash(read(h0.companion.merge, file)), companionPins[index]);

// Inspect the actual merge object even when CI fetched only shallow revisions.
const commitHeaders = execFileSync(
  "git",
  ["-C", root, "cat-file", "commit", observer.merge],
  { encoding: "utf8" },
)
  .split("\n\n", 1)[0]
  .split("\n");
assert.deepEqual(
  commitHeaders.filter((line) => line.startsWith("parent ")),
  ["parent " + h0.companion.merge, "parent " + observer.head],
);
assert.ok(commitHeaders.includes("tree " + observer.tree));
assert.equal(bindH0EnrollmentWorldSources(null), null);
assert.throws(
  () => bindH0EnrollmentWorldSources({}),
  /WORLD_SOURCE_BINDING_UNVERIFIED/u,
);
const observerRoleSettings = { name: "fixture-observer" };
const bound = bindH0EnrollmentWorldSources({ observer: observerRoleSettings });
assert.deepEqual(bound.observer, { ...observerRoleSettings, source: observer });
assert.equal(bound.companion, h0.companion);
for (const override of [
  { merge: observer.head },
  { merge: h0.companion.merge },
  { reviewId: h0.companion.reviewId },
  { checks: observer.checks.slice(1) },
  { scopeSha256: "0".repeat(64) },
]) {
  assert.throws(
    () =>
      bindH0EnrollmentWorldSources({
        observer: { source: { ...observer, ...override } },
      }),
    /WORLD_SOURCE_BINDING_UNVERIFIED/u,
  );
}
const observerFiles = [
  ".github/workflows/season1-fixed-h0-review.yml",
  "database/proposals/season1-h0-observer/install.sql",
  "tests/support/season1-fixed-h0-companion-fixture.mjs",
  "tests/support/season1-fixed-h0-observer-fixture.mjs",
  "tests/support/season1-fixed-h0-postgres.mjs",
];
const files = Object.fromEntries(
  observerFiles.map((file) => [file, hash(read(observer.merge, file))]),
);
assert.equal(
  hash(canonical({ head: observer.head, files, checks: observer.checks })),
  observer.scopeSha256,
);

const env = {
  PATH: process.env.PATH,
  GITHUB_REPOSITORY: "samuelq800/econmind-os",
  GITHUB_REF: "refs/heads/main",
  GITHUB_EVENT_NAME: "workflow_dispatch",
  GITHUB_RUN_ATTEMPT: "1",
  GITHUB_WORKFLOW_REF:
    "samuelq800/econmind-os/.github/workflows/release-world-v2-schema.yml@refs/heads/main",
  GITHUB_RUN_ID: "1",
  SEASON1_MANIFEST_SHA256: "0".repeat(64),
};
const networkGuard =
  'globalThis.fetch = () => { throw Error("Unexpected outbound request"); };';
for (const operation of ["enroll-h0", "initialize-h0", "install", "import"]) {
  const result = spawnSync(
    process.execPath,
    [
      "--import",
      "data:text/javascript," + encodeURIComponent(networkGuard),
      "scripts/run-world-v2-season1-490.mjs",
      "preflight",
      operation,
    ],
    { env, encoding: "utf8" },
  );
  assert.equal(result.status, 1);
  assert.equal(
    result.stderr.trim(),
    "SEASON1_PROTECTED_RELEASE_NOT_REGISTERED",
  );
  assert.equal(result.stdout, "");
}
console.log(
  JSON.stringify({
    verifiedWorldSources: 3,
    verifiedRows: 490,
    rejectedMismatchedSourceBindings: 10,
    unregisteredModesStoppedBeforeNetwork: 4,
  }),
);
