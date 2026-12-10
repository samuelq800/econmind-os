/** Local contract and proposed credential-free PR CI. No external transport. */
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { observerOwnerFixture } from "./fixtures/world-v2-season1-h0-scoped-owner.mjs";
import {
  describeObserverInstall,
  deriveObserverInstallBinding,
  observerInstallSigningBytes,
} from "./season1-h0-observer.mjs";
import { runScopedH0ObserverOwner } from "./run-world-v2-season1-h0-observer-owner.mjs";
import { runSeason1ReleaseCli } from "./run-world-v2-season1-490.mjs";
import {
  observerPrerequisiteIntent,
  describeAllocatedObserverRun,
  verifyObserverApproval,
  observerOwnerRunSha256,
} from "./season1-h0-observer-approval.mjs";
import { createH0Observer } from "./season1-h0-observer-transport.mjs";
import {
  observerPlanArchive,
  observerPlanCli,
} from "./fixtures/season1-observer-plan-cli.mjs";
const world = path.resolve(process.argv[2]);
const fixture = observerOwnerFixture(world);
const template = readFileSync(
  path.join(world, "database/proposals/season1-h0-observer/install.sql"),
);
const issuer = generateKeyPairSync("ed25519");
const hash = (v) => createHash("sha256").update(v).digest("hex");
const deadline = new Date(Date.now() + 120000).toISOString();
const scoped = {
  targetSha256: hash("fixture target"),
  registrarOid: 100,
  installTicketId: "4134f926-6579-4aea-8218-199f70e28507",
  issuerPublicKeyPem: issuer.publicKey.export({ type: "spki", format: "pem" }),
  reviewedWorldMerge: fixture.reviewedWorldMerge,
  sourceScopeSha256: fixture.sourceScopeSha256,
  approvedInstallerRunSha256: fixture.approvedInstallerRunSha256,
};
scoped.observerBindingSha256 = deriveObserverInstallBinding(scoped);
function envelope(s) {
  const manifest = describeObserverInstall(template, s, deadline);
  return {
    manifest,
    signature: sign(
      null,
      observerInstallSigningBytes(manifest),
      issuer.privateKey,
    ).toString("base64url"),
  };
}
let calls = 0;
const forbidden = () => {
  calls++;
  throw Error("unexpected external operation");
};
const signed = envelope(scoped);
const ownerOptions = fixture.options(scoped, signed, forbidden);
const { registration, os } = ownerOptions;
const stable = observerPrerequisiteIntent(
  registration,
  deadline,
  fixture.protection,
);
assert.equal(registration.authorizedManifestSha256, stable);
assert.equal(
  os.run.display_title,
  "Season 1 H0 observer installation " + stable,
);
const final = hash(observerInstallSigningBytes(signed.manifest));
const approval = os.approvals.find((a) =>
  a.environments.some((e) => e.name === "supabase-production"),
);
const marker = "Season1-H0-Observer-Manifest-SHA256: ";
assert.equal(approval.comment, marker + final);
const check = (r = registration, o = os, s = signed) =>
  verifyObserverApproval(r, o, template, s);
assert.equal(check().intent, stable);
assert.equal(check().manifestSha256, final);
const nativeRecord = JSON.stringify({ os, registration, signed });
const archive = await observerPlanArchive(ownerOptions);
const cli = observerPlanCli(archive);
assert.equal(cli.status, 0, cli.stderr);
const planned = JSON.parse(cli.stdout);
let submissions = 0;
const positive = await runScopedH0ObserverOwner({
  ...ownerOptions,
  template,
  consumeTicket: async (claim) => {
    assert.equal(claim.nativeApprovalSha256, check().nativeApprovalSha256);
    assert.equal(claim.manifestSha256, planned.manifestSha256);
    return true;
  },
  request: async (_url, options) => {
    assert.equal(hash(JSON.parse(options.body).query), planned.programSha256);
    submissions++;
    return { status: 201 };
  },
});
assert.equal(positive.status, "SUBMITTED_AWAIT_INDEPENDENT_READBACK");
assert.equal(submissions, 1);
assert.equal(JSON.stringify({ os, registration, signed }), nativeRecord);
for (const consumeTicket of [
  undefined,
  async () => false,
  async () => {
    throw Error("lost claim response");
  },
]) {
  const attempt = runScopedH0ObserverOwner({
    ...ownerOptions,
    template,
    consumeTicket,
    request: forbidden,
  });
  if (!consumeTicket) await assert.rejects(attempt);
  else
    assert.equal(
      (await attempt).status,
      "OUTCOME_UNKNOWN_INDEPENDENT_READBACK_REQUIRED",
    );
}
for (const created_at of [
  undefined,
  new Date(Date.now() + 60000).toISOString(),
  new Date(Date.parse(deadline) - 900001).toISOString(),
]) {
  assert.throws(() =>
    check(registration, { ...os, run: { ...os.run, created_at } }),
  );
}
for (const alter of [
  (o) => {
    o.run.display_title = "Season 1 H0 scoped owner prerequisite " + final;
  },
  (o) => {
    o.approvals[0].comment = marker + stable;
  },
  (o) => {
    o.approvals[0].user = o.run.actor;
  },
]) {
  const invalid = structuredClone(os);
  alter(invalid);
  await assert.rejects(
    runScopedH0ObserverOwner({
      ...ownerOptions,
      template,
      os: invalid,
      consumeTicket: forbidden,
      acquireCredential: forbidden,
    }),
  );
}
const rerun = structuredClone(os);
rerun.run.run_attempt = 2;
assert.throws(
  () => check(registration, rerun),
  /OS_PROTECTED_INSTALL_RUN_UNVERIFIED/u,
);
const differentOs = structuredClone(os);
differentOs.run.id++;
const differentRegistration = structuredClone(registration);
differentRegistration.observerOwner.approvedInstallerRunSha256 =
  observerOwnerRunSha256(
    differentRegistration,
    differentOs,
    fixture.protection,
  );
assert.throws(() => envelope(differentRegistration.observerOwner));
const presign = structuredClone(differentRegistration);
delete presign.observerOwner.approvedInstallerRunSha256;
delete presign.observerOwner.observerBindingSha256;
const assignmentA = {
  installTicketId: scoped.installTicketId,
  runSha256: scoped.approvedInstallerRunSha256,
  intentSha256: stable,
};
await assert.rejects(
  describeAllocatedObserverRun(
    template,
    presign,
    differentOs,
    deadline,
    async () => assignmentA,
  ),
);
presign.observerOwner.installTicketId = "381c8bb7-a908-4cf1-be9b-938f03dfe88d";
presign.authorizedManifestSha256 = observerPrerequisiteIntent(
  presign,
  deadline,
  fixture.protection,
);
differentOs.run.display_title =
  "Season 1 H0 observer installation " + presign.authorizedManifestSha256;
differentRegistration.authorizedManifestSha256 =
  presign.authorizedManifestSha256;
const allocated = await describeAllocatedObserverRun(
  template,
  presign,
  differentOs,
  deadline,
  async (id) => ({
    installTicketId: id,
    runSha256: differentRegistration.observerOwner.approvedInstallerRunSha256,
    intentSha256: presign.authorizedManifestSha256,
  }),
);
differentRegistration.observerOwner = allocated.scoped;
assert.notEqual(
  allocated.scoped.observerBindingSha256,
  scoped.observerBindingSha256,
);
assert.deepEqual(
  allocated.manifest,
  describeObserverInstall(template, allocated.scoped, deadline),
);
const ticketChange = {
  ...scoped,
  installTicketId: "381c8bb7-a908-4cf1-be9b-938f03dfe88d",
};
assert.notEqual(
  deriveObserverInstallBinding(ticketChange),
  scoped.observerBindingSha256,
);
assert.throws(() => envelope(ticketChange));
assert.throws(() =>
  deriveObserverInstallBinding({ ...scoped, installTicketId: null }),
);
assert.throws(() =>
  deriveObserverInstallBinding({
    ...scoped,
    reviewedWorldMerge: "0".repeat(40),
  }),
);
assert.throws(() =>
  deriveObserverInstallBinding({
    ...scoped,
    sourceScopeSha256: "0".repeat(64),
  }),
);
assert.notEqual(
  deriveObserverInstallBinding({
    ...scoped,
    targetSha256: hash("other target"),
  }),
  scoped.observerBindingSha256,
);
const second = envelope(differentRegistration.observerOwner),
  secondHash = hash(observerInstallSigningBytes(second.manifest));
assert.notEqual(final, secondHash);
assert.notEqual(
  observerPrerequisiteIntent(
    differentRegistration,
    deadline,
    fixture.protection,
  ),
  stable,
);
assert.throws(() => check(differentRegistration, differentOs, second));
assert.throws(() => check(differentRegistration, differentOs, signed));
differentOs.approvals.find((a) =>
  a.environments.some((e) => e.name === "supabase-production"),
).comment = marker + secondHash;
assert.equal(
  check(differentRegistration, differentOs, second).manifestSha256,
  secondHash,
);
const firstArchive = await observerPlanArchive(ownerOptions);
const secondArchive = await observerPlanArchive({
  ...ownerOptions,
  os: differentOs,
  registration: differentRegistration,
  signed: second,
});
const plans = [firstArchive, secondArchive].map((input) => {
  const response = observerPlanCli(input);
  assert.equal(response.status, 0, response.stderr);
  const plan = JSON.parse(response.stdout);
  assert.equal(plan.productionAuthorized, false);
  assert.equal(plan.installationOutcome, "UNKNOWN");
  return plan;
});
assert.notEqual(plans[0].programSha256, plans[1].programSha256);
assert.notEqual(plans[0].manifestSha256, plans[1].manifestSha256);
assert.equal(observerPlanCli(firstArchive, "execute").status, 1);
for (const alter of [
  (input) => {
    input.signed.signature = "";
  },
  (input) => {
    input.os.run.run_attempt = 2;
  },
  (input) => {
    input.os.approvals = [];
  },
  (input) => {
    input.responses = {};
  },
  (input) => {
    input.os.run.actor.id = input.registration.dispatcherId = 258837680;
  },
]) {
  const bad = structuredClone(firstArchive);
  alter(bad);
  const result = observerPlanCli(bad);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
}
const self = structuredClone(os);
self.run.actor.id = self.run.triggering_actor.id = 258837680;
assert.throws(
  () => check({ ...registration, dispatcherId: 258837680 }, self),
  /OS_PROTECTED_INSTALL_RUN_UNVERIFIED/u,
);
assert.throws(
  () => check(registration, os, { ...signed, signature: "" }),
  /INSTALL_UNVERIFIED/u,
);
assert.throws(() =>
  check({
    ...registration,
    observerOwner: { ...scoped, targetSha256: hash("another fixture") },
  }),
);
approval.comment = "";
assert.throws(() => check());
for (const mode of ["preflight", "execute"]) {
  await assert.rejects(
    runSeason1ReleaseCli({
      args: [mode, "provision-h0-observer"],
      env: {},
      createProvider: forbidden,
      openConnection: forbidden,
      managedRequest: forbidden,
      appendOutput: forbidden,
      writeReceipt: forbidden,
    }),
    /SEASON1_OBSERVER_PREREQUISITE_NOT_REGISTERED/u,
  );
}
const queries = [];
const tx = {
  async query(q) {
    queries.push(q);
    if (q.startsWith("set transaction")) return {};
    if (q.includes("from pg_catalog.pg_roles")) return { rows: [{ oid: "8" }] };
    if (q.includes("pg_get_functiondef")) return { rows: [] };
    return forbidden();
  },
};
const reader = createH0Observer(
  { database: { transaction: (f) => f(tx) }, verifySession: async () => {} },
  { observer: { oid: 8 } },
);
await assert.rejects(reader.read(), /OBSERVER_UNVERIFIED/u);
assert.equal(
  queries[0],
  "set transaction isolation level repeatable read read only",
);
assert.equal(queries.length, 3);
assert.equal(calls, 0);
console.log(
  JSON.stringify({
    fixtureOnly: true,
    distinctNativeRuns: 2,
    cliApprovalArchives: 2,
    distinctSqlPrograms: 2,
    cliNegativeCases: 6,
    distinctFinalManifests: 2,
    dispatchDigests: 2,
    selfApprovalRejected: true,
    oldRunSignatureAndApprovalRejected: true,
    wrongTargetAndBadSignatureRejected: true,
    missingProbeInReadOnlySession: "UNKNOWN",
    rerunRejected: true,
    sameNativeApprovalAtCliAndOwner: true,
    ownerSubmissions: submissions,
    unregisteredCliRefusals: 2,
    externalCalls: calls,
  }),
);
