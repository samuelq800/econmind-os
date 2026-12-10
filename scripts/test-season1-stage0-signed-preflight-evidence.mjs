import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { test } from "node:test";
import {
  observerPrerequisiteIntent,
  observerOwnerRunSha256,
} from "./season1-h0-observer-approval.mjs";
import { season1H0ObserverWorldSource as source } from "./season1-490-verified-world-source.mjs";
import {
  stage0BrokerEvidenceBytes,
  verifyStage0BrokerEvidence,
} from "./season1-stage0-signed-preflight-evidence.mjs";

const broker = generateKeyPairSync("ed25519");
const issuer = generateKeyPairSync("ed25519");
const alternate = generateKeyPairSync("ed25519");
const pem = (key) => key.export({ type: "spki", format: "pem" });
const protection = "a".repeat(64);
const installTicketId = "00000000-0000-4000-8000-000000000001";
const iso = (t) => new Date(t).toISOString();
const now = Date.parse("2026-12-10T15:45:00.000Z");
const fail = /PREFLIGHT_EVIDENCE_UNVERIFIED/u;
function signed(body, key = broker.privateKey) {
  return {
    body,
    signature: sign(null, stage0BrokerEvidenceBytes(body), key).toString(
      "base64url",
    ),
  };
}
function fixture() {
  const registration = {
    companion: { merge: source.base },
    observer: { source },
    osCommit: "1".repeat(40),
    workflowPath: ".github/workflows/release-world-v2-schema.yml",
    dispatcherId: 134145263,
    executorPolicySha256: "2".repeat(64),
    observerOwner: {
      registrarOid: 123,
      targetSha256: "3".repeat(64),
      installTicketId,
      reviewedWorldMerge: source.merge,
      sourceScopeSha256: source.scopeSha256,
      issuerPublicKeyPem: pem(issuer.publicKey),
    },
  };
  const repo = { id: 1308370230 };
  const actor = { id: registration.dispatcherId };
  const expiresAt = iso(now + 60_000);
  const intentSha256 = observerPrerequisiteIntent(
    registration,
    expiresAt,
    protection,
  );
  registration.authorizedManifestSha256 = intentSha256;
  const os = {
    mainCommit: registration.osCommit,
    run: {
      id: 55771,
      status: "in_progress",
      path: registration.workflowPath,
      run_attempt: 1,
      event: "workflow_dispatch",
      repository: repo,
      head_repository: repo,
      head_branch: "main",
      head_sha: registration.osCommit,
      actor,
      triggering_actor: actor,
      created_at: iso(now - 60_000),
      display_title: "Season 1 H0 observer installation " + intentSha256,
    },
  };
  const brokerPolicySha256 = "4".repeat(64);
  const body = {
    operation: "PROVISION_FIXED_H0_OBSERVER",
    repositoryId: repo.id,
    workflowPath: registration.workflowPath,
    environmentId: 29683682828,
    runId: os.run.id,
    runAttempt: 1,
    dispatcherId: actor.id,
    osCommit: registration.osCommit,
    brokerPolicySha256,
    installTicketId,
    intentSha256,
    runSha256: observerOwnerRunSha256(registration, os, protection),
    issuedAt: iso(now - 30_000),
    expiresAt,
  };
  return {
    envelope: signed(body),
    brokerPublicKeyPem: pem(broker.publicKey),
    brokerPolicySha256,
    registration,
    os,
    protection,
    now,
  };
}
test("matching private broker proof yields only dispatch and assignment", () => {
  const x = fixture();
  const v = verifyStage0BrokerEvidence(x);
  assert.equal(v.dispatch.installTicketId, installTicketId);
  assert.equal(v.assignment.runSha256, x.envelope.body.runSha256);
  assert.deepEqual(Object.keys(v).sort(), ["assignment", "dispatch"]);
});
for (const [name, change] of [
  [
    "wrong broker key",
    (x) => {
      x.brokerPublicKeyPem = pem(alternate.publicKey);
    },
  ],
  [
    "issuer reuse",
    (x) => {
      x.brokerPublicKeyPem = pem(issuer.publicKey);
      x.envelope = signed(x.envelope.body, issuer.privateKey);
    },
  ],
  [
    "same title on another run",
    (x) => {
      x.os.run.id++;
    },
  ],
  [
    "unapproved rerun attempt",
    (x) => {
      x.os.run.run_attempt = 2;
    },
  ],
  [
    "stale main",
    (x) => {
      x.os.mainCommit = "f".repeat(40);
    },
  ],
  [
    "changed protection",
    (x) => {
      x.protection = "b".repeat(64);
    },
  ],
  [
    "expired",
    (x) => {
      x.now += 60_000;
    },
  ],
  [
    "unreviewed broker policy",
    (x) => {
      x.brokerPolicySha256 = "f".repeat(64);
    },
  ],
  [
    "wrong ticket even with broker signature",
    (x) => {
      x.envelope = signed({
        ...x.envelope.body,
        installTicketId: "00000000-0000-4000-8000-000000000002",
      });
    },
  ],
])
  test("rejects " + name, () => {
    const x = fixture();
    change(x);
    assert.throws(() => verifyStage0BrokerEvidence(x), fail);
  });
