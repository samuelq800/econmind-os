/** Exact business-source binding for a future independently approved native transaction.
 * No database client, role changes, dispatch or execution. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const H = (x) => createHash("sha256").update(x).digest("hex");
const I = "53f233e12a9398bd6b54fb85b0c19046ed76a864fcc369d1ea42b4a9fb06af9b";
const R = "2bb1999d9c2f67277d0252237887a73227fc60909d2883d2eb642e6811c7bf02";
const W = "WORLD_POSTWAR_GCU_OPENING_20261029_V1";
const input = (b, h) => {
  assert.ok(Buffer.isBuffer(b));
  assert.equal(H(b), h, "SOURCE_DIGEST");
  return JSON.parse(b.toString("utf8"));
};
const freeze = (x) => {
  if (x && typeof x === "object") {
    Object.values(x).forEach(freeze);
    Object.freeze(x);
  }
  return x;
};
const pair = (x) => JSON.stringify([x.country_id, x.facility_id]);
export function prepareNativeRegistrarParameters(iBytes, rBytes) {
  const i = input(iBytes, I),
    r = input(rBytes, R);
  assert.equal(i.worldId, W);
  assert.equal(r.worldId, W);
  assert.equal(i.countries.length, 70);
  assert.equal(r.receipts.length, 70);
  assert.equal(
    H(JSON.stringify(i.originals)),
    "af6c9e705ff49db080c3db89d977cdfb75f57eb60357c8393ad3152022bf7d6c",
  );
  let facilities = 0;
  const seen = new Set();
  const groups = [];
  for (let n = 0; n < 14; n++) {
    const c = i.countries.slice(n * 5, n * 5 + 5),
      expected = [];
    for (let k = 0; k < 5; k++) {
      const row = c[k],
        id = "COUNTRY_" + String(n * 5 + k + 1).padStart(2, "0");
      assert.equal(row.countryId, id);
      for (const facility_id of row.expectedFacilityIds) {
        assert.ok(!seen.has(facility_id));
        seen.add(facility_id);
        expected.push({ country_id: id, facility_id });
        facilities++;
      }
    }
    groups.push({ countries: c.map((x) => x.countryId), expected });
  }
  assert.equal(facilities, 238);
  const totals = r.receipts.reduce(
    (t, x, k) => {
      assert.equal(x.countryId, "COUNTRY_" + String(k + 1).padStart(2, "0"));
      assert.equal(x.rentPaidAtOpening, "0");
      assert.equal(x.rentAccruedAtOpening, "0");
      return [
        t[0] + x.leases.length,
        t[1] + x.groups.length,
        t[2] + x.subaccounts.length,
      ];
    },
    [0, 0, 0],
  );
  assert.deepEqual(totals, [244, 488, 488]);
  return freeze({
    classification: "REVIEW_ONLY_PARAMETER_BINDING",
    authority: "NONE",
    canRegister: false,
    canStart: false,
    requiresProtectedApproval: true,
    requiresFreshLockedZeroHistory: true,
    requiresExistingApprovedPublisherContext: true,
    industry: {
      parameterDigest: I,
      temporaryInputValues: [W, i.checksumsText, JSON.stringify(i.originals)],
      groups,
    },
    rent: {
      parameterDigest: R,
      values: [W, rBytes.toString("utf8"), R],
      expected: 70,
    },
  });
}
// Validate only rows returned by the future authenticated transaction. This is not authorization.
export function validateIndustryBatch(group, rows) {
  assert.ok(Array.isArray(rows));
  assert.equal(rows.length, group.expected.length, "FACILITY_COUNT");
  assert.deepEqual(
    rows.map(pair).sort(),
    group.expected.map(pair).sort(),
    "FACILITY_ROSTER",
  );
  return true;
}
export function validateRentCount(rows) {
  assert.ok(Array.isArray(rows) && rows.length === 1);
  assert.equal(rows[0].n, 70);
  return true;
}
if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  const [ip, rp] = process.argv.slice(2);
  assert.ok(ip && rp);
  const i = readFileSync(ip),
    r = readFileSync(rp),
    p = prepareNativeRegistrarParameters(i, r);
  assert.equal(p.industry.groups.length, 14);
  for (const g of p.industry.groups) validateIndustryBatch(g, g.expected);
  const g = p.industry.groups.find((x) => x.expected.length > 1);
  assert.ok(g);
  assert.throws(() => validateIndustryBatch(g, g.expected.slice(1)));
  assert.throws(() =>
    validateIndustryBatch(g, [...g.expected.slice(0, -1), g.expected[0]]),
  );
  assert.throws(() =>
    validateIndustryBatch(g, [
      ...g.expected.slice(0, -1),
      { ...g.expected.at(-1), country_id: "COUNTRY_99" },
    ]),
  );
  validateRentCount([{ n: 70 }]);
  assert.throws(() => validateRentCount([{ n: 69 }]));
  assert.throws(() =>
    prepareNativeRegistrarParameters(Buffer.concat([i, Buffer.from(" ")]), r),
  );
  assert.throws(() =>
    prepareNativeRegistrarParameters(i, Buffer.concat([r, Buffer.from(" ")])),
  );
  assert.equal(p.canRegister, false);
  console.log(
    JSON.stringify({
      pass: true,
      syntheticNegative: 6,
      groups: 14,
      facilities: 238,
      rentCountries: 70,
      authority: p.authority,
      parameterBindingSha256: H(JSON.stringify(p)),
    }),
  );
}
