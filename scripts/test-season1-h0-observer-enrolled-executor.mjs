import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  describeH0ObserverLedgerEnrollment,
  executeEnrolledH0Observer,
} from "./season1-h0-observer-enrolled-executor.mjs";
import { observerPrerequisiteIntent } from "./season1-h0-observer-approval.mjs";
import { season1H0ObserverWorldSource } from "./season1-490-verified-world-source.mjs";
import { season1SimulationSource } from "./world-v2-season1-490-install-review.mjs";

const rootCa = readFileSync(
  new URL("./fixtures/supabase-release-root-ca.pem", import.meta.url),
  "utf8",
);
const enrollment = () => ({
  transport: {
    mode: "supavisor-session",
    projectRef: season1SimulationSource.projectRef,
    database: "postgres",
    host: "aws-0-ap-northeast-1.pooler.supabase.com",
    port: "5432",
  },
  binding: {
    database: "postgres",
    claimant: { name: "h0_test_claim", oid: 101 },
    witness: { name: "h0_test_witness", oid: 102 },
    claimDefinitionSha256: "a".repeat(64),
  },
  rootCa,
});
const registration = () => ({
  companion: { merge: season1H0ObserverWorldSource.base },
  observer: { source: season1H0ObserverWorldSource },
  osCommit: "1".repeat(40),
  dispatcherId: 134145263,
  executorPolicySha256: "e".repeat(64),
  observerOwner: {
    reviewedWorldMerge: season1H0ObserverWorldSource.merge,
    sourceScopeSha256: season1H0ObserverWorldSource.scopeSha256,
    registrarOid: 10,
    targetSha256: "f".repeat(64),
    installTicketId: "00000000-0000-4000-8000-000000000001",
    issuerPublicKeyPem: "fixture intent only",
  },
});

test("native intent commits to the precise ticket identity and transport", () => {
  const first = enrollment();
  const other = enrollment();
  other.binding.witness.oid++;
  const a = describeH0ObserverLedgerEnrollment(first);
  const b = describeH0ObserverLedgerEnrollment(other);
  assert.notEqual(a.sha256, b.sha256);
  const reg = registration();
  const expires = "2026-12-10T15:35:00.000Z";
  const rules = "9".repeat(64);
  const unbound = observerPrerequisiteIntent(reg, expires, rules);
  reg.observerOwner.ticketLedgerBindingSha256 = a.sha256;
  const bound = observerPrerequisiteIntent(reg, expires, rules);
  assert.notEqual(bound, unbound);
  reg.observerOwner.ticketLedgerBindingSha256 = b.sha256;
  assert.notEqual(observerPrerequisiteIntent(reg, expires, rules), bound);
});

test("mismatched or missing binding cannot load credentials or GitHub evidence", async () => {
  const forbidden = () => assert.fail("external callback invoked");
  const reg = registration();
  for (const binding of [undefined, "1".repeat(64)]) {
    reg.observerOwner.ticketLedgerBindingSha256 = binding;
    await assert.rejects(
      executeEnrolledH0Observer({
        enrollment: enrollment(),
        registration: reg,
        acquireTicketPassword: forbidden,
        acquireCredential: forbidden,
        openConnection: forbidden,
        githubGet: forbidden,
      }),
      /LEDGER_ENROLLMENT_UNVERIFIED/u,
    );
  }
});
test("a pinned descriptor still requires native evidence before opening Postgres", async () => {
  const descriptor = enrollment();
  const reg = registration();
  reg.observerOwner.ticketLedgerBindingSha256 =
    describeH0ObserverLedgerEnrollment(descriptor).sha256;
  const forbidden = () => assert.fail("external callback invoked");
  await assert.rejects(
    executeEnrolledH0Observer({
      enrollment: descriptor,
      registration: reg,
      env: {},
      acquireTicketPassword: forbidden,
      acquireCredential: forbidden,
      openConnection: forbidden,
      githubGet: forbidden,
    }),
    /GITHUB_CONTEXT_UNVERIFIED/u,
  );
});
