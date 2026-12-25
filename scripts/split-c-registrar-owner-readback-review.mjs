// Review-only: exact source proof split into two separate already-authorized
// owner scopes. No role changes, production client or execution authority.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const sha = (x) => createHash("sha256").update(x).digest("hex");
const sourceSha =
  "48dc597289e269b162017b4ad0d5e560d2c4a86d62ab3c4b72059e2338245698";
const world = "WORLD_POSTWAR_GCU_OPENING_20261029_V1";
export function splitCOriginalReadbackReview(bytes) {
  assert.equal(sha(bytes), sourceSha, "EXACT_COMBINED_SOURCE_PROOF");
  const s = bytes.toString("utf8");
  const a = s.indexOf("WITH expected_f"),
    b = s.indexOf(",\nexpected_r"),
    c = s.indexOf(",\nf AS"),
    d = s.indexOf(",\nr AS"),
    e = s.indexOf("\nSELECT current_setting");
  assert.ok(a > 0 && a < b && b < c && c < d && d < e);
  const ie = s.slice(a, b),
    re = "WITH " + s.slice(b + 2, c),
    ia = s.slice(c, d),
    ra = s.slice(d, e);
  const industryGuard =
    "current_user='world_v2_industry_source_owner' AND current_setting('econmind.industry_source_world',true)='" +
    world +
    "'";
  const rentGuard =
    "current_user='world_v2_beneficial_rent_source_owner' AND current_setting('econmind.beneficial_rent_world',true)='" +
    world +
    "'";
  const i =
    ie +
    ia +
    `
SELECT coalesce(${industryGuard},false) AS valid_owner_context,
 (SELECT count(*) FROM f) AS facility_count,(SELECT count(*) FROM d) AS deposit_count,
 NOT EXISTS((SELECT country,id,digest FROM expected_f EXCEPT ALL SELECT country,id,digest FROM f) UNION ALL (SELECT country,id,digest FROM f EXCEPT ALL SELECT country,id,digest FROM expected_f)) AND coalesce((SELECT bool_and(self_hash) FROM f),false) AS industry_exact,
 NOT EXISTS((SELECT country,id,digest FROM expected_d EXCEPT ALL SELECT country,id,digest FROM d) UNION ALL (SELECT country,id,digest FROM d EXCEPT ALL SELECT country,id,digest FROM expected_d)) AS deposit_exact,
 NOT EXISTS(SELECT FROM world_v2.postwar_industry_original_revocation WHERE world_id='${world}') AS no_revocations`;
  const r =
    re +
    ra +
    `
SELECT coalesce(${rentGuard},false) AS valid_owner_context,
 (SELECT count(*) FROM r) AS rent_count,
 NOT EXISTS((SELECT country,id,digest FROM expected_r EXCEPT ALL SELECT country,id,digest FROM r) UNION ALL (SELECT country,id,digest FROM r EXCEPT ALL SELECT country,id,digest FROM expected_r)) AND coalesce((SELECT bool_and(bundle_exact) FROM r),false) AS rent_exact,
 NOT EXISTS(SELECT FROM world_v2.postwar_beneficial_rent_revocation WHERE world_id='${world}') AS no_revocations`;
  assert.doesNotMatch(i, /postwar_beneficial_rent/);
  assert.doesNotMatch(r, /postwar_industry/);
  for (const q of [i, r]) {
    assert.ok(q.startsWith("WITH"));
    assert.doesNotMatch(
      q,
      /;|\b(?:GRANT|REVOKE|ALTER|CREATE|DELETE|INSERT|UPDATE|COMMIT|SET ROLE)\b/i,
    );
  }
  return Object.freeze({
    classification: "EXACT_SCOPE_QUERY_TEXT_REVIEW_ONLY",
    authority: "NONE",
    industry: {
      query: i,
      sha256: sha(i),
      expected: {
        valid_owner_context: true,
        facility_count: 238,
        deposit_count: 140,
        industry_exact: true,
        deposit_exact: true,
        no_revocations: true,
      },
    },
    rent: {
      query: r,
      sha256: sha(r),
      expected: {
        valid_owner_context: true,
        rent_count: 70,
        rent_exact: true,
        no_revocations: true,
      },
    },
  });
}
if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  const [input, output] = process.argv.slice(2);
  const b = readFileSync(input);
  const x = splitCOriginalReadbackReview(b);
  assert.throws(
    () => splitCOriginalReadbackReview(Buffer.concat([b, Buffer.from(" ")])),
    /EXACT_COMBINED_SOURCE_PROOF/,
  );
  writeFileSync(output, JSON.stringify(x), { flag: "wx" });
  console.log({
    industry: x.industry.sha256,
    rent: x.rent.sha256,
    classification: x.classification,
  });
}
