// Synthetic source contract review only. Deliberately no SQL, network, native approval or authority.
import { createHash } from "node:crypto";
const hex = /^[a-f0-9]{64}$/u,
  ref = /^[A-Z][A-Z0-9_-]{0,127}$/u,
  id = /^[1-9][0-9]{0,15}$/u;
const fail = (x) => {
  throw Error("EPOCH_ATTEMPT_SOURCE_REVIEW_" + x);
};
const exact = (o, k) =>
  o &&
  Object.getPrototypeOf(o) === Object.prototype &&
  Object.keys(o).sort().join(",") === k.slice().sort().join(",");
const time = (s) =>
  typeof s === "string" &&
  Number.isFinite(Date.parse(s)) &&
  new Date(Date.parse(s)).toISOString() === s
    ? Date.parse(s)
    : fail("TIME");
const hash = (o) =>
  createHash("sha256").update(JSON.stringify(o)).digest("hex");
const keys = [
  "schema",
  "nativeRunId",
  "nativeAttempt",
  "residentIntentDigest",
  "expectedFence",
  "registrationRef",
  "issueFrom",
  "issueUntil",
  "authorityUntil",
  "priorCommitted",
  "priorUnused",
];
const priorKeys = [
  "fence",
  "registrationRef",
  "permitDigest",
  "factDigest",
  "leaseExpiry",
];
const unusedKeys = [
  "nativeRunId",
  "nativeAttempt",
  "permitDigest",
  "registrationRef",
  "issueUntil",
];
const validRun = (s) =>
  typeof s === "string" && id.test(s) && Number.isSafeInteger(Number(s));
const validFence = (x) => Number.isSafeInteger(x) && x > 0;
const isHex = (x) => typeof x === "string" && hex.test(x);
const isRef = (x) => typeof x === "string" && ref.test(x);
export function reviewEpochAttempt(x, now) {
  if (
    !exact(x, keys) ||
    x.schema !== "SYNTHETIC_EPOCH_ATTEMPT_REVIEW_V1" ||
    !validRun(x.nativeRunId) ||
    !validFence(x.nativeAttempt) ||
    !isHex(x.residentIntentDigest) ||
    !validFence(x.expectedFence) ||
    !isRef(x.registrationRef)
  )
    fail("SHAPE");
  const from = time(x.issueFrom),
    until = time(x.issueUntil),
    authority = time(x.authorityUntil);
  if (!(
    from <= now &&
    now < until &&
    until - from <= 300000 &&
    authority >= until &&
    authority - from <= 86400000
  ))
    fail("WINDOW");
  const p = x.priorCommitted,
    u = x.priorUnused;
  if (x.expectedFence === 1) {
    if (p !== null) fail("GENESIS");
  } else if (
    !exact(p, priorKeys) ||
    p.fence !== x.expectedFence - 1 ||
    !isRef(p.registrationRef) ||
    !isHex(p.permitDigest) ||
    !isHex(p.factDigest) ||
    time(p.leaseExpiry) > now ||
    p.registrationRef === x.registrationRef
  )
    fail("PREDECESSOR");
  if (
    u !== null &&
    (!exact(u, unusedKeys) ||
      !validRun(u.nativeRunId) ||
      !validFence(u.nativeAttempt) ||
      !isHex(u.permitDigest) ||
      !isRef(u.registrationRef) ||
      time(u.issueUntil) > now ||
      u.registrationRef === x.registrationRef ||
      u.nativeRunId === x.nativeRunId)
  )
    fail("UNUSED_ATTEMPT");
  const canonical = Object.fromEntries(
    keys.map((k) => [
      k,
      k === "priorCommitted" && p
        ? Object.fromEntries(priorKeys.map((j) => [j, p[j]]))
        : k === "priorUnused" && u
          ? Object.fromEntries(unusedKeys.map((j) => [j, u[j]]))
          : x[k],
    ]),
  );
  return Object.freeze({
    digest: hash(canonical),
    canIssue: false,
    canRegister: false,
    canStart: false,
  });
}
export function compareSyntheticAttemptReadback(
  intent,
  expectedDigest,
  actual,
  now,
) {
  const r = reviewEpochAttempt(intent, now);
  if (
    r.digest !== expectedDigest ||
    !exact(actual, [
      "intentDigest",
      "nativeRunId",
      "nativeAttempt",
      "expectedFence",
      "registrationRef",
      "issueFrom",
      "issueUntil",
      "authorityUntil",
      "state",
    ]) ||
    actual.intentDigest !== expectedDigest ||
    actual.state !== "ISSUED_NOT_REGISTERED"
  )
    fail("READBACK");
  for (const k of [
    "nativeRunId",
    "nativeAttempt",
    "expectedFence",
    "registrationRef",
    "issueFrom",
    "issueUntil",
    "authorityUntil",
  ])
    if (actual[k] !== intent[k]) fail("READBACK");
  return Object.freeze({
    matches: true,
    canIssue: false,
    canRegister: false,
    canStart: false,
    nativeApprovalVerified: false,
  });
}
