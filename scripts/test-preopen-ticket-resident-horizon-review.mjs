import test from "node:test";
import assert from "node:assert/strict";
import {
  fixed,
  reviewTicketManifest,
} from "./preopen-ticket-native-review.mjs";
import {
  reviewResident,
  renderResidentReviewOnly,
} from "./preopen-ticket-resident-horizon-review.mjs";
import { bindWriterObservation } from "./preopen-ticket-issuer-intent-review.mjs";
const now = Date.parse("2026-01-01T00:00:00.000Z"),
  at = (n) => new Date(now + n).toISOString(),
  x = "a".repeat(64),
  max = 86400000;
const intent = {
  purpose: "ISSUE_ONE_PREOPEN_TICKET_NO_START",
  worldId: fixed.worldId,
  registrationRef: "TEST_REG",
  holderId: "TEST_HOST",
  osCommit: "a".repeat(40),
  worldCommit: "b".repeat(40),
  imageSha256: x,
  nodeConfigSha256: x,
  hostAttestationSha256: x,
  capacityBindingSha256: x,
  instanceSha256: x,
  priorLoginRunId: "1234",
  priorLoginManifestSha256: x,
  expiresAt: at(300000),
};
const event = {
  event: "PREOPEN_SESSION_AWAITING_REGISTRATION",
  worldId: fixed.worldId,
  holder: intent.holderId,
  registrationRef: intent.registrationRef,
  writerSession: {
    login: fixed.login,
    effective_login: fixed.login,
    auth: "scram-sha-256:" + fixed.login,
    login_oid: "1234",
    session_pid: 4567,
    server_start: at(-600000),
    backend_start: at(-20000),
    read_only: "off",
  },
  clockStarted: false,
};
const raw = Buffer.from(JSON.stringify(event));
const v = {
  issuerIntent: intent,
  residentUntil: at(3600000),
  schema: "PREOPEN_RESIDENT_REVIEW_2",
};
test("review remains inert, one expiry substitution only and original short issue guard remains", () => {
  const r = renderResidentReviewOnly(v, raw, at(-1000), now, max);
  assert.equal(r.issueUntil, at(120000));
  assert.equal(r.residentUntil, at(3600000));
  for (const k of ["canIssue", "canRegister", "canStart", "canRecover"])
    assert.equal(r[k], false);
  assert.equal(
    (r.sql.match(/REVIEW_ONLY_UNBOUND_PREOPEN_TICKET/g) || []).length,
    1,
  );
  assert.equal(
    (r.sql.match(/REVIEW_ONLY_OWNER_REVOCATION_LOCKS_UNBOUND/g) || []).length,
    1,
  );
  assert.ok(r.sql.endsWith("rollback;\n"));
  assert.ok(!r.sql.includes("\ncommit;"));
  assert.equal((r.sql.match(/2026-01-01T01:00:00.000Z/g) || []).length, 1);
  assert.ok(
    r.sql.includes(
      "current_timepoint + interval '30 seconds' > '2026-01-01T00:02:00.000Z'",
    ),
  );
});
test("new approval digest binds horizon and identity, rejects expired and unauthorized bounds", () => {
  const r = reviewResident(v, now, max);
  assert.notEqual(
    r.reviewDigest,
    reviewResident({ ...v, residentUntil: at(7200000) }, now, max).reviewDigest,
  );
  assert.notEqual(
    r.reviewDigest,
    reviewResident(
      { ...v, issuerIntent: { ...intent, holderId: "OTHER_HOST" } },
      now,
      max,
    ).reviewDigest,
  );
  for (const bad of [
    { ...v, residentUntil: at(300000) },
    { ...v, residentUntil: at(max + 1) },
    { ...v, extra: true },
  ])
    assert.throws(() => reviewResident(bad, now, max));
  assert.throws(() => reviewResident(v, now + 300000, max));
});
test("freshness and identity remain exact original validation, native v1 manifest refuses longer validity", () => {
  const r = bindWriterObservation(intent, raw, at(-1000), now);
  assert.throws(
    () =>
      reviewTicketManifest({ ...r.manifest, validUntil: v.residentUntil }, now),
    /WINDOW/,
  );
  assert.throws(() => renderResidentReviewOnly(v, raw, at(-90001), now, max));
  assert.throws(() => renderResidentReviewOnly(v, raw, at(1), now, max));
  assert.throws(() =>
    renderResidentReviewOnly(
      { ...v, issuerIntent: { ...intent, holderId: "OTHER_HOST" } },
      raw,
      at(-1000),
      now,
      max,
    ),
  );
});
