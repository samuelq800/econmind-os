import assert from "node:assert/strict";
import { test } from "node:test";
import {
  readEnrolledH0Observer,
  requireObserverTicketAssignment,
  submitEnrolledH0Observer,
} from "./season1-h0-observer-protected-handoff.mjs";

const scoped = {
  installTicketId: "00000000-0000-4000-8000-000000000001",
  approvedInstallerRunSha256: "a".repeat(64),
};
const intent = "b".repeat(64);
const assignment = {
  installTicketId: scoped.installTicketId,
  runSha256: scoped.approvedInstallerRunSha256,
  intentSha256: intent,
};
test("assignment must match ticket, signed intent and native run", () => {
  assert.deepEqual(
    requireObserverTicketAssignment(assignment, scoped, intent),
    assignment,
  );
  for (const invalid of [
    null,
    { ...assignment, installTicketId: "00000000-0000-4000-8000-000000000002" },
    { ...assignment, runSha256: "c".repeat(64) },
    { ...assignment, intentSha256: "c".repeat(64) },
    { ...assignment, extra: true },
  ]) {
    assert.throws(
      () => requireObserverTicketAssignment(invalid, scoped, intent),
      /UNVERIFIED/u,
    );
  }
});

test("invalid native evidence never reads the ledger, acquires credentials, claims or submits", async () => {
  const calls = [];
  const record = (name) => async () => void calls.push(name);
  await assert.rejects(
    () =>
      submitEnrolledH0Observer({
        template: Buffer.from("synthetic invalid program"),
        signed: {},
        registration: { observerOwner: scoped },
        os: {},
        get: record("github"),
        acquireCredential: record("token"),
        request: record("submit"),
        ledger: {
          readAssignment: record("assignment"),
          consumeTicket: record("claim"),
        },
      }),
    /UNVERIFIED/u,
  );
  assert.deepEqual(calls, []);
});
test("reconciliation requires only the independent witness and fails closed on missing evidence", async () => {
  const calls = [];
  const result = await readEnrolledH0Observer({
    template: Buffer.from("synthetic invalid program"),
    registration: { observerOwner: scoped },
    witness: { readConsumed: async () => void calls.push("read") },
    connection: {},
  });
  assert.deepEqual(result, { installation: "UNKNOWN" });
  assert.deepEqual(calls, []);
});
