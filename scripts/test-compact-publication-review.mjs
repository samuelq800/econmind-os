import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { test } from "node:test";
import {
  checkPacket,
  renderCompactPublicationReview,
} from "./compact-publication-plan-review.mjs";
const packet = readFileSync(process.argv[2], "utf8"),
  catalog = readFileSync(process.argv[3], "utf8");
test("exact independent archived packet and immutable schema review", () => {
  const x = checkPacket(packet);
  assert.equal(x.rows.length, 70);
  assert.equal(x.manifest.expected_rows.length, 70);
  const p = renderCompactPublicationReview(packet, catalog);
  assert.equal(
    p.sha256,
    "128c028541866d4dd897ecbf2dd213ccba8654a4a2bc1365960cb56e2b44be7c",
  );
  assert.equal(createHash("sha256").update(p.sql).digest("hex"), p.sha256);
  assert.equal(p.classification, "REVIEW_ONLY_UNBOUND_NOT_EXECUTABLE");
  assert.equal(p.requiresSeparateReaderApproval, true);
  assert.ok(
    p.sql.indexOf("INDUSTRY_COMPACT_REVIEW_ONLY_UNBOUND") <
      p.sql.indexOf("INSERT INTO world_v2.industry_compact_opening_manifest"),
  );
  assert.equal(
    (p.sql.match(/INDUSTRY_FRESH_EXACT_FUNCTION_MISMATCH/g) || []).length,
    2,
  );
  assert.ok(p.sql.includes("INDUSTRY_COMPACT_PUBLICATION_TARGET_NOT_EMPTY"));
  assert.ok(p.readback.includes("h0_no_start"));
  assert.equal((p.sql.match(/\bCOMMIT;/g) || []).length, 1);
  assert.ok(
    !/(?:^|;)\s*(?:GRANT|SET ROLE|CREATE ROLE|UPDATE world_v2|DELETE FROM world_v2)\b/im.test(
      p.sql,
    ),
  );
});
test("any packet or catalog drift fails closed, no plan emitted", () => {
  for (const raw of [
    packet + " ",
    JSON.stringify({ ...JSON.parse(packet), rows: [] }),
    packet.replace("COUNTRY_01", "COUNTRY_00"),
  ])
    assert.throws(() => checkPacket(raw), /EXACT_PACKET_BYTE_DIGEST/);
  assert.throws(
    () => renderCompactPublicationReview(packet, catalog + " "),
    /EXACT_CATALOG_SOURCE/,
  );
});
