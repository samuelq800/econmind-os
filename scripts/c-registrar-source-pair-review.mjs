/** Exact C registrar plan binding. No database client, credentials or approval authority. */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const H = (x) => createHash("sha256").update(x).digest("hex");
const PINS = Object.freeze({
  industry: "814dee6a139bbe1c102e60e35509cf4c0e1da5fdf2746d3be7d9915984ddb867",
  rent: "6ddc350b45b3b56ad515ace9779f3b3e51caa6c92726e1f67352b4f6b227044a",
  sharedReadOnly:
    "709cc8a9c5a6c24b6d89db8cd0ddd381a68784b0268be9bebcc753db4c248543",
  industryHead: "613a976133987cb1d956b42430ce8d1a032b9444",
  rentHead: "0ae4956fa28202c2c2d97d502ca07ed306c3eaba",
});
const WORLD = "WORLD_POSTWAR_GCU_OPENING_20261029_V1";
const digest = (bytes, expected) => {
  assert.ok(Buffer.isBuffer(bytes));
  assert.equal(H(bytes), expected, "EXACT_SOURCE_PLAN");
  return JSON.parse(bytes.toString("utf8"));
};
const exact = (p, c) => {
  assert.equal(p.classification, c);
  assert.equal(p.executionDisabled, true);
  assert.equal(p.authority, "NONE");
  assert.equal(p.requiresIndependentProtectedNativeApproval, true);
};
const hist = [
  "preopen_ticket",
  "preopen_registration",
  "preopen_lease_fact",
  "preopen_epoch_ticket",
  "preopen_epoch_registration",
  "preopen_epoch_revocation",
  "preopen_epoch_lease_fact",
  "world_writer_lease",
];
export function bindCRegistrarSourcePair(industryBytes, rentBytes) {
  const i = digest(industryBytes, PINS.industry);
  const r = digest(rentBytes, PINS.rent);
  exact(i, "REVIEW_ONLY_ABORT_BEFORE_ANY_EXECUTION");
  exact(r, "SOURCE_REVIEW_ONLY_ABORT_BEFORE_EXECUTION");
  assert.equal(i.worldId, WORLD);
  assert.deepEqual(i.counts, {
    countries: 70,
    facilities: 238,
    deposits: 140,
    batches: 14,
    firstDayEligible: 21,
    firstDayIsSeparate: true,
  });
  assert.deepEqual(r.counts, {
    countries: 70,
    leases: 244,
    groups: 488,
    subaccounts: 488,
  });
  const gate = i.reviewSteps.find((x) => x.id === "read-only-preflight").query;
  const locked = i.reviewSteps.find(
    (x) => x.id === "review-only-native-txn",
  ).query;
  assert.equal(gate, r.reviewQueries.readOnlyGate);
  assert.equal(locked, r.reviewQueries.lockedGate);
  assert.match(gate, /^SELECT current_setting\('transaction_read_only'\)='on'/);
  for (const rel of hist) {
    const condition = "NOT EXISTS(SELECT FROM world_v2." + rel + ")";
    assert.ok(gate.includes(condition) && locked.includes(condition));
  }
  assert.equal(gate.split("$1").length, 2);
  assert.doesNotMatch(
    gate,
    /;|\b(insert|update|delete|grant|revoke|commit|alter|create|drop|truncate)\b/i,
  );
  const scopedReadOnly =
    "BEGIN READ ONLY;\n" +
    gate.replace("$1", "'" + WORLD + "'") +
    ";\nROLLBACK;\n";
  assert.equal(H(scopedReadOnly), PINS.sharedReadOnly);
  const binding = {
    schema: "C_REGISTRAR_SOURCE_PAIR_REVIEW_V1",
    worldId: WORLD,
    source: PINS,
    approvedSourceReviewHeads: [PINS.industryHead, PINS.rentHead],
    industryCounts: i.counts,
    rentCounts: r.counts,
    sharedLockedGateSha256: H(locked),
    orderedGates: [
      "FRESH_INDEPENDENT_PRODUCTION_READ_ONLY",
      "INDEPENDENT_PROTECTED_INDUSTRY_REGISTRATION_APPROVAL_AND_READBACK",
      "INDEPENDENT_PROTECTED_RENT_REGISTRATION_APPROVAL_AND_READBACK",
      "SEPARATE_B_FIRST_EPOCH_APPROVAL_ONLY_AFTER_BOTH_EXACT_READBACKS",
    ],
    requiresBothRegistrationsBeforeFirstPermit: true,
    firstDayIndustryAndRentRuntimeBindingSeparate: true,
    classification: "SOURCE_PAIR_REVIEW_ONLY_NOT_A_RELEASE",
    authority: "NONE",
    canRegister: false,
    canIssue: false,
    canStart: false,
  };
  return Object.freeze({ binding, bindingSha256: H(JSON.stringify(binding)) });
}
if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  const [industry, rent, out] = process.argv.slice(2);
  assert.ok(industry && rent && out);
  const a = readFileSync(industry),
    b = readFileSync(rent);
  const x = bindCRegistrarSourcePair(a, b);
  assert.throws(
    () => bindCRegistrarSourcePair(Buffer.concat([a, Buffer.from(" ")]), b),
    /EXACT_SOURCE_PLAN/,
  );
  assert.throws(
    () => bindCRegistrarSourcePair(a, Buffer.concat([b, Buffer.from(" ")])),
    /EXACT_SOURCE_PLAN/,
  );
  assert.throws(() => bindCRegistrarSourcePair(b, a), /EXACT_SOURCE_PLAN/);
  assert.equal(x.binding.canRegister, false);
  assert.equal(x.binding.canIssue, false);
  assert.equal(x.binding.canStart, false);
  writeFileSync(out, JSON.stringify(x), { flag: "wx" });
  console.log(
    JSON.stringify({
      classification: x.binding.classification,
      pass: true,
      negative: 3,
      bindingSha256: x.bindingSha256,
      authority: "NONE",
    }),
  );
}
