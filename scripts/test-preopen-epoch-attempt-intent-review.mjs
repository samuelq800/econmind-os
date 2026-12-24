import test from "node:test";
import assert from "node:assert/strict";
import {
  reviewEpochAttempt,
  compareSyntheticAttemptReadback,
} from "./preopen-epoch-attempt-intent-review.mjs";
const now = Date.parse("2026-01-01T00:00:00.000Z"),
  at = (x) => new Date(now + x).toISOString(),
  h = "a".repeat(64);
const genesis = {
  schema: "SYNTHETIC_EPOCH_ATTEMPT_REVIEW_V1",
  nativeRunId: "100",
  nativeAttempt: 1,
  residentIntentDigest: h,
  expectedFence: 1,
  registrationRef: "FIXTURE_GENESIS",
  issueFrom: at(-1000),
  issueUntil: at(120000),
  authorityUntil: at(3600000),
  priorCommitted: null,
  priorUnused: null,
};
const prior = {
  fence: 1,
  registrationRef: "FIXTURE_GENESIS",
  permitDigest: h,
  factDigest: h,
  leaseExpiry: at(-1000),
};
const next = {
  ...genesis,
  nativeRunId: "200",
  expectedFence: 2,
  registrationRef: "FIXTURE_NEXT",
  priorCommitted: prior,
};
const unused = {
  nativeRunId: "99",
  nativeAttempt: 1,
  permitDigest: h,
  registrationRef: "FIXTURE_UNUSED",
  issueUntil: at(-1000),
};
test("genesis, expired unregistered retry and successor are unique inert intents", () => {
  const a = reviewEpochAttempt(genesis, now),
    b = reviewEpochAttempt({ ...genesis, priorUnused: unused }, now),
    c = reviewEpochAttempt(next, now);
  assert.equal(new Set([a.digest, b.digest, c.digest]).size, 3);
  assert.ok(
    [a, b, c].every((x) => !x.canIssue && !x.canRegister && !x.canStart),
  );
});
test("wrong predecessor, active lease, skipped fence and original reference rejected", () => {
  for (const x of [
    { ...next, priorCommitted: null },
    { ...next, expectedFence: 3 },
    { ...next, registrationRef: prior.registrationRef },
    { ...next, priorCommitted: { ...prior, leaseExpiry: at(1) } },
  ])
    assert.throws(() => reviewEpochAttempt(x, now), /PREDECESSOR/);
});
test("active unregistered attempt, reused run or registration denied", () => {
  for (const u of [
    { ...unused, issueUntil: at(1) },
    { ...unused, nativeRunId: genesis.nativeRunId },
    { ...unused, registrationRef: genesis.registrationRef },
  ])
    assert.throws(
      () => reviewEpochAttempt({ ...genesis, priorUnused: u }, now),
      /UNUSED_ATTEMPT/,
    );
});
test("expired issuance, excessive horizon, unknown fields denied", () => {
  for (const x of [
    { ...genesis, issueUntil: at(0) },
    { ...genesis, authorityUntil: at(86400001) },
    { ...genesis, issueUntil: at(300001) },
    { ...genesis, extra: true },
  ])
    assert.throws(() => reviewEpochAttempt(x, now), /WINDOW|SHAPE/);
});
test("exact issued-not-registered readback binds both deadlines, run, fence and reference", () => {
  const d = reviewEpochAttempt(next, now).digest;
  const actual = {
    intentDigest: d,
    nativeRunId: next.nativeRunId,
    nativeAttempt: next.nativeAttempt,
    expectedFence: next.expectedFence,
    registrationRef: next.registrationRef,
    issueFrom: next.issueFrom,
    issueUntil: next.issueUntil,
    authorityUntil: next.authorityUntil,
    state: "ISSUED_NOT_REGISTERED",
  };
  assert.deepEqual(compareSyntheticAttemptReadback(next, d, actual, now), {
    matches: true,
    canIssue: false,
    canRegister: false,
    canStart: false,
    nativeApprovalVerified: false,
  });
  for (const [k, v] of Object.entries({
    nativeRunId: "201",
    nativeAttempt: 2,
    expectedFence: 3,
    registrationRef: "OTHER_REF",
    issueUntil: at(119000),
    authorityUntil: at(3500000),
    state: "REGISTERED",
    intentDigest: "b".repeat(64),
  }))
    assert.throws(
      () =>
        compareSyntheticAttemptReadback(next, d, { ...actual, [k]: v }, now),
      /READBACK/,
    );
});

test("coercible nonstring digest/reference and duplicate predecessor identities refused", () => {
  for (const x of [
    { ...genesis, registrationRef: ["FIXTURE_GENESIS"] },
    { ...genesis, residentIntentDigest: [h] },
    { ...next, priorCommitted: { ...prior, factDigest: [h] } },
  ])
    assert.throws(() => reviewEpochAttempt(x, now), /SHAPE|PREDECESSOR/);
});
import { generateKeyPairSync } from "node:crypto";
import {
  createHandoffChallenge,
  sealWriterHandoff,
  openWriterHandoff,
  hostKeySha256,
} from "./preopen-ticket-encrypted-handoff-review.mjs";
test("existing actual signed encrypted handoff binds exact epoch attempt and cannot transplant", () => {
  const host = generateKeyPairSync("ed25519"),
    pub = host.publicKey
      .export({ type: "spki", format: "der" })
      .toString("base64");
  const d = reviewEpochAttempt(next, now).digest;
  const c = createHandoffChallenge(
    {
      runId: next.nativeRunId,
      intentSha256: d,
      hostKeySha256: hostKeySha256(pub),
      expiresAt: at(90000),
    },
    now,
  );
  const msg = Buffer.from("synthetic writer witness only");
  const enc = sealWriterHandoff(
    c.challenge,
    msg,
    at(-1000),
    host.privateKey,
    now,
  );
  const seen = new Set(),
    proof = openWriterHandoff(
      enc,
      c.challenge,
      c.recipientPrivateKey,
      pub,
      seen,
      now,
    );
  assert.deepEqual(proof.journal, msg);
  assert.throws(
    () =>
      openWriterHandoff(
        enc,
        c.challenge,
        c.recipientPrivateKey,
        pub,
        seen,
        now,
      ),
    /REPLAY/,
  );
  const d2 = reviewEpochAttempt(
    { ...next, authorityUntil: at(3600001) },
    now,
  ).digest;
  const changed = { ...c.challenge, intentSha256: d2 };
  assert.throws(() =>
    openWriterHandoff(enc, changed, c.recipientPrivateKey, pub, new Set(), now),
  );
});
