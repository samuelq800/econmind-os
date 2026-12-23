/** Exact one-row compact scope review, abort-first. No full 70-row registrar,
 * helper EXECUTE, new permission, credentials, runtime action or dispatch. */
import { createHash } from "node:crypto";
import { renderRentNativeReview } from "./rent-native-protected-review.mjs";
const H = (x) => createHash("sha256").update(x).digest("hex");
function norm(v) {
  if (Array.isArray(v)) return v.map(norm);
  if (v !== null && typeof v === "object")
    return Object.fromEntries(
      Object.keys(v)
        .sort()
        .map((k) => [k, norm(v[k])]),
    );
  return v;
}
const C = (x) => JSON.stringify(norm(x));
const need = (ok, c) => {
  if (!ok) throw Error("BENEFICIAL_RENT_COMPACT_PUBLICATION_REVIEW_" + c);
};
const manifestBytes =
  "bfd94ee0041a0a5af16a028b0abe8d8ee9f61e108b678718a69c68cff81a27ba";
const manifestHash =
  "b2c983dc57e81f06cb554bf728e807e3852b59b4cc3278def8842ee28863faf5";
const bundleHash =
  "2bb1999d9c2f67277d0252237887a73227fc60909d2883d2eb642e6811c7bf02";
const tupleHash =
  "03ca2ac49c6021837159fb4fb8a01e26f61e1b24babf623e78cf70a64c26e14a";
const w = "WORLD_POSTWAR_GCU_OPENING_20261029_V1";
const textSql = (x) =>
  "convert_from(decode('" +
  Buffer.from(x, "utf8").toString("base64") +
  "','base64'),'UTF8')";
export function verifyRentCompactPacket(manifestText, bundleText) {
  need(
    typeof manifestText === "string" &&
      typeof bundleText === "string" &&
      Buffer.byteLength(manifestText) === 27377 &&
      H(manifestText) === manifestBytes &&
      Buffer.byteLength(bundleText) === 645032 &&
      H(bundleText) === bundleHash,
    "EXACT_PACKET_BYTES",
  );
  const m = JSON.parse(manifestText),
    b = JSON.parse(bundleText);
  need(
    C(m) === manifestText &&
      C(b) === bundleText &&
      m.world_id === w &&
      b.worldId === w &&
      b.seedId === m.seed_id &&
      b.seedFingerprint === m.seed_fingerprint &&
      b.parentSeedFingerprint === m.parent_seed_fingerprint &&
      m.scope_tuples.length === 70 &&
      b.receipts.length === 70 &&
      m.bundle_sha256 === bundleHash &&
      m.scope_tuple_sha256 === tupleHash &&
      H(C(m.scope_tuples)) === tupleHash,
    "CANONICAL_PACKET",
  );
  const { manifest_sha256, ...body } = m;
  need(
    manifest_sha256 === manifestHash && H(C(body)) === manifestHash,
    "MANIFEST_HASH",
  );
  let leases = 0,
    groups = 0,
    subaccounts = 0;
  const source = new Set(),
    batch = new Set();
  for (let i = 0; i < 70; i++) {
    const r = b.receipts[i],
      t = m.scope_tuples[i],
      country = "COUNTRY_" + String(i + 1).padStart(2, "0");
    const { fingerprint, ...original } = r;
    need(
      r.countryId === country &&
        t.length === 6 &&
        t[0] === country &&
        t[1] === fingerprint &&
        fingerprint === "sha256:" + H("SHA-256\n" + C(original)) &&
        t[2] === r.supplementalSourceId &&
        /^sha256:[a-f0-9]{64}$/.test(t[3]) &&
        t[4] === r.reclassificationBatchId &&
        t[5] === H(C(r)) &&
        r.rentPaidAtOpening === "0" &&
        r.rentAccruedAtOpening === "0" &&
        r.newLegalClaims === false,
      "COUNTRY_EXACT_RECEIPT",
    );
    leases += r.leases.length;
    groups += r.groups.length;
    subaccounts += r.subaccounts.length;
    source.add(t[2]);
    batch.add(t[4]);
  }
  need(
    leases === 244 &&
      groups === 488 &&
      subaccounts === 488 &&
      source.size === 70 &&
      batch.size === 70,
    "EXACT_SCOPE_COUNTS",
  );
  return m;
}
export function renderRentCompactPublicationReview(
  originalSchema,
  manifestText,
  bundleText,
) {
  const m = verifyRentCompactPacket(manifestText, bundleText);
  const review = renderRentNativeReview(originalSchema);
  const guards = [
    ...review.sql.matchAll(
      /DO \$rent_native_target\$ BEGIN IF NOT\([\s\S]*?END \$rent_native_target\$;\n/g,
    ),
  ];
  need(
    guards.length === 2 && guards[0][0] === guards[1][0],
    "EXACT_TARGET_SOURCE_GUARD",
  );
  const guard = guards[0][0],
    pre = review.readback.replace(/;$/, "");
  const empty =
    "NOT EXISTS(SELECT FROM world_v2.beneficial_rent_compact_scope)";
  const anchor = "(" + empty + ") AS empty_compact";
  need(pre.split(anchor).length === 2, "EXACT_READBACK_ANCHOR");
  const check = (fields, sql, code) =>
    "DO $scope_check$ DECLARE scope_result record;BEGIN SELECT q.* INTO STRICT scope_result FROM (" +
    sql +
    ")q;IF NOT(" +
    fields.map((k) => "scope_result." + k + " IS TRUE").join(" AND ") +
    ") THEN RAISE EXCEPTION '" +
    code +
    "'; END IF;END $scope_check$;\n";
  const fields = [
    "secure_catalog",
    "empty_compact",
    "original_private_acl",
    "exact_source",
    "h0_no_start",
  ];
  const exact =
    "(SELECT count(*) FROM world_v2.beneficial_rent_compact_scope)=1 AND EXISTS(SELECT FROM world_v2.beneficial_rent_compact_scope m WHERE m.world_id='" +
    w +
    "' AND m.manifest_sha256='" +
    manifestHash +
    "' AND m.scope_tuple_sha256='" +
    tupleHash +
    "' AND m.bundle_sha256='" +
    bundleHash +
    "' AND jsonb_array_length(m.scope_tuples)=70 AND world_v2.assert_beneficial_rent_compact_scope_original(m) IS TRUE)";
  const post = pre.replace(anchor, () => "(" + exact + ") AS exact_compact");
  const keys = Object.keys(m).sort();
  const vals = keys.map((k) =>
    typeof m[k] === "number"
      ? String(m[k])
      : textSql(typeof m[k] === "string" ? m[k] : C(m[k])) +
        (k === "scope_tuples" ? "::jsonb" : ""),
  );
  const sql =
    "BEGIN ISOLATION LEVEL READ COMMITTED;\nDO $review_only$ BEGIN RAISE EXCEPTION 'BENEFICIAL_RENT_COMPACT_PUBLICATION_REVIEW_ONLY_UNBOUND'; END $review_only$;\nSET LOCAL search_path=pg_catalog,pg_temp;\nLOCK TABLE world_v2.world_head IN SHARE ROW EXCLUSIVE MODE;\nLOCK TABLE world_v2.beneficial_rent_compact_scope IN SHARE ROW EXCLUSIVE MODE;\n" +
    guard +
    check(
      fields,
      pre,
      "BENEFICIAL_RENT_COMPACT_PUBLICATION_EMPTY_SCHEMA_REQUIRED",
    ) +
    "INSERT INTO world_v2.beneficial_rent_compact_scope(" +
    keys.join(",") +
    ") VALUES(" +
    vals.join(",") +
    ");\n" +
    guard +
    check(
      fields.map((k) => (k === "empty_compact" ? "exact_compact" : k)),
      post,
      "BENEFICIAL_RENT_COMPACT_PUBLICATION_READBACK_REQUIRED",
    ) +
    "COMMIT;";
  need(
    Buffer.byteLength(sql) < 100000 &&
      !/\b(?:GRANT|CREATE ROLE|SET ROLE|ALTER ROLE)\b/i.test(sql),
    "SCOPE_ONLY",
  );
  return {
    classification: "REVIEW_ONLY_NOT_EXECUTABLE",
    sql,
    sha256: H(sql),
    readback: post + ";",
    readbackSha256: H(post + ";"),
  };
}
