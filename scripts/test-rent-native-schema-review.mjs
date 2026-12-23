import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { renderRentNativeReview } from "./rent-native-protected-review.mjs";
const root = path.resolve(process.argv[2]),
  dir = path.join(root, "database/proposals");
const H = (x) => createHash("sha256").update(x).digest("hex");
const { renderBeneficialRentFreshOwnerReview: render } = await import(
  pathToFileURL(
    path.join(dir, "helpers/render-beneficial-rent-fresh-owner-review.mjs"),
  ).href
);
const paths = [
  "postwar-beneficial-housing-rent-custody.sql",
  "postwar-beneficial-rent-paged-custody.sql",
  "beneficial-rent-chunked-opening/beneficial-rent-compact-scope.sql",
  "beneficial-rent-chunked-opening/beneficial-rent-chunked-register-adapter.sql",
];
const original = render(
  ...paths.map((x) => readFileSync(path.join(dir, x), "utf8")),
);
const p = renderRentNativeReview(original);
assert.equal(
  H(original),
  "eba62b23fe5646d3d26d81241d783ec806094df5e94c9dd6add610041ab3c17b",
);
assert.equal(
  p.sha256,
  "78adebe109241c1c27a657d81d4b187cc3547707c433bc619b9acaca3c6e8421",
);
assert.equal(
  p.readbackSha256,
  "5726ef17c4cf5bef162ce74968c68f1c53f160d9bec4f6a19aab0ece3a189c78",
);
assert.equal(p.classification, "REVIEW_ONLY_NOT_EXECUTABLE");
assert.ok(
  p.sql.startsWith(
    "BEGIN ISOLATION LEVEL READ COMMITTED;\nDO $review_only$ BEGIN RAISE EXCEPTION 'BENEFICIAL_RENT_FRESH_OWNER_REVIEW_ONLY_UNBOUND'; END $review_only$;\n",
  ),
);
assert.equal(
  p.sql.split("BENEFICIAL_RENT_NATIVE_EXACT_TARGET_SOURCE_H0_REQUIRED").length,
  3,
);
assert.equal(
  p.sql.split(
    "f19109e34a8f2683159d903443bc840c739d6b5d2cbd582debb4e16b72100da7",
  ).length,
  3,
);
assert.ok(
  p.sql.includes(
    original.slice(original.indexOf("do $rent_baseline$"), -"COMMIT;".length),
  ),
);
assert.ok(
  [
    "secure_catalog",
    "empty_compact",
    "original_private_acl",
    "exact_source",
    "h0_no_start",
  ].every((k) => p.readback.includes("AS " + k)),
);
for (const drift of [
  original + " ",
  original.replace("READ COMMITTED", "SERIALIZABLE"),
  original.replace(
    "BENEFICIAL_RENT_FRESH_OWNER_REVIEW_ONLY_UNBOUND",
    "REMOVED",
  ),
])
  assert.throws(() => renderRentNativeReview(drift), /EXACT_REVIEW/);
console.log(
  "RENT_NATIVE_PROTECTED_REVIEW_EXACT_SOURCE_AND_ABORT_FIRST_PASS",
  p.sha256,
  p.readbackSha256,
);

for (const t of [
  "postwar_beneficial_rent_source",
  "postwar_beneficial_rent_revocation",
  "postwar_beneficial_rent_publication",
  "postwar_beneficial_rent_publication_revocation",
])
  assert.ok(!p.readback.includes("SELECT FROM world_v2." + t));
