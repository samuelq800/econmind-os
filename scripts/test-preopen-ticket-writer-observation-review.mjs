import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizePgTimestamp,
  normalizeWriterObservation,
  normalizeWriterJournal,
} from "./preopen-ticket-writer-observation-review.mjs";
import {
  fixed,
  reviewTicketManifest,
} from "./preopen-ticket-native-review.mjs";
const expected = {
  worldId: fixed.worldId,
  holderId: "SEOUL_HOST",
  registrationRef: "PREOPEN_TEST",
};
const row = {
  login: fixed.login,
  effective_login: fixed.login,
  auth: "scram-sha-256:" + fixed.login,
  login_oid: "13",
  session_pid: 22,
  server_start: "2026-12-24 09:00:00.000001+09",
  backend_start: "2026-12-24 10:59:20.123456+09",
  read_only: "off",
};
const event = {
  event: "PREOPEN_SESSION_AWAITING_REGISTRATION",
  worldId: fixed.worldId,
  holder: expected.holderId,
  registrationRef: expected.registrationRef,
  writerSession: row,
  clockStarted: false,
};
test("preserves all six PG fractional digits with UTC and offset", () => {
  assert.equal(
    normalizePgTimestamp("2026-12-24 10:59:20.123456+09"),
    "2026-12-24T01:59:20.123456Z",
  );
  assert.equal(
    normalizePgTimestamp("2026-12-24 01:59:20+00"),
    "2026-12-24T01:59:20.000000Z",
  );
  assert.equal(
    normalizePgTimestamp("2026-12-24 00:15:00.0001+05:30"),
    "2026-12-23T18:45:00.000100Z",
  );
  assert.equal(
    normalizePgTimestamp("2026-12-24T01:59:20.001Z"),
    "2026-12-24T01:59:20.001000Z",
  );
});
for (const bad of [
  "2026-02-29 00:00:00+00",
  "2026-12-24 24:01:00+00",
  "2026-12-24 00:00:00.1234567+00",
  "2026-12-24 00:00:00 UTC",
  "2026-12-24 00:00:00+99",
  "2026-12-24 00:00:00+09:60",
])
  test("invalid timestamp " + bad, () =>
    assert.throws(() => normalizePgTimestamp(bad)),
  );
test("strict formatted identity is compatible with the merged review-only ticket", () => {
  const o = normalizeWriterObservation(event, expected);
  assert.equal(o.serverStart, "2026-12-24T00:00:00.000001Z");
  assert.equal(o.backendStart, "2026-12-24T01:59:20.123456Z");
  assert.equal(o.canIssue, false);
  const h = "a".repeat(64);
  const manifest = {
    ...fixed,
    registrationRef: o.registrationRef,
    holderId: o.holderId,
    loginOid: o.loginOid,
    sessionPid: o.sessionPid,
    serverStart: o.serverStart,
    backendStart: o.backendStart,
    capacityBindingSha256: h,
    instanceSha256: h,
    hostAttestationSha256: h,
    observedAt: "2026-12-24T01:59:50.000000Z",
    validFrom: "2026-12-24T01:59:51.000000Z",
    validUntil: "2026-12-24T02:01:30.000000Z",
    osCommit: "b".repeat(40),
    worldCommit: "c".repeat(40),
    priorLoginRunId: "123",
    priorLoginManifestSha256: h,
    approvalManifestSha256: h,
  };
  assert.equal(
    reviewTicketManifest(manifest, Date.parse("2026-12-24T02:00:00Z")).canIssue,
    false,
  );
});
for (const bad of [
  { login: "postgres" },
  { effective_login: "postgres" },
  { auth: "trust" },
  { read_only: "on" },
  { session_pid: 0 },
  { login_oid: "013" },
  { login_oid: "4294967296" },
  { backend_start: "2026-12-24 00:00:00+09" },
  { secret: "not expected" },
])
  test("reject invalid writer " + Object.keys(bad)[0], () =>
    assert.throws(() =>
      normalizeWriterObservation(
        { ...event, writerSession: { ...row, ...bad } },
        expected,
      ),
    ),
  );
test("reject wrong event or mismatched expected scope", () => {
  for (const patch of [
    { clockStarted: true },
    { holder: ["SEOUL_HOST"] },
    { registrationRef: "WRONG" },
    { worldId: "WRONG" },
    { event: "OTHER" },
  ])
    assert.throws(() =>
      normalizeWriterObservation({ ...event, ...patch }, expected),
    );
});

import { createHash } from "node:crypto";
test("hash exact original journal bytes without claiming provenance", () => {
  const raw = Buffer.from(JSON.stringify(event) + "\n");
  const result = normalizeWriterJournal(raw, expected);
  assert.equal(
    result.journalSha256,
    createHash("sha256").update(raw).digest("hex"),
  );
  assert.equal(result.journalBytes, raw.length);
  assert.equal(result.provenanceVerified, false);
  assert.equal(result.source, "PREOPEN_SESSION_AWAITING_REGISTRATION");
  assert.notEqual(
    result.journalSha256,
    normalizeWriterJournal(Buffer.from(JSON.stringify(event)), expected)
      .journalSha256,
  );
});
test("reject duplicate keys, whitespace, multi-line, BOM and noncanonical time", () => {
  const line = JSON.stringify(event);
  for (const bytes of [
    Buffer.from(
      line.replace(
        '"clockStarted":false',
        '"clockStarted":true,"clockStarted":false',
      ),
    ),
    Buffer.from(" " + line),
    Buffer.from(line + "\n\n"),
    Buffer.from("\ufeff" + line),
    Buffer.from([0xff]),
    Buffer.from(
      line.replace(
        "2026-12-24 09:00:00.000001+09",
        "2026-12-24T09:00:00.000001+09",
      ),
    ),
    Buffer.from(
      line.replace("2026-12-24 09:00:00.000001+09", "2026-12-24T09:00:00Z"),
    ),
  ])
    assert.throws(() => normalizeWriterJournal(bytes, expected));
});
