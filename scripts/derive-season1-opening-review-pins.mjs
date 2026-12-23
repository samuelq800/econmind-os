/** Deterministic source-only derivation of the 490 official row checksums.
 * Input: season1-production-simulation.jsonl from the existing World release.
 * No network, database connection, mutation or season activation. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const expectedSha =
  "8c2e002caeab7a59c866e653f29be039bbbd78e2b6f9911658db82c9c39c86ee";
const categories = [
  "countryAllocationAndSeats",
  "facilityOperations",
  "mineralExtraction",
  "waterRights",
  "gridAndPower",
  "employmentAndWages",
  "publicServiceAssets",
];
export function deriveOpeningReviewPins(bytes) {
  assert.equal(
    hash(bytes),
    expectedSha,
    "Exact official JSONL SHA-256 required",
  );
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  assert.equal(text.endsWith("\n"), true);
  const lines = text.slice(0, -1).split("\n");
  assert.equal(lines.length, 490);
  return lines.map((line, i) => {
    const countryId =
      "COUNTRY_" + String(Math.floor(i / 7) + 1).padStart(2, "0");
    const category = categories[i % 7];
    const recordId = countryId + ":" + category;
    const record = JSON.parse(line);
    assert.equal(record.recordId, recordId);
    assert.equal(record.countryId, countryId);
    assert.equal(record.category, category);
    return [recordId, hash(Buffer.from(line, "utf8"))];
  });
}
export function renderOpeningReviewPins(bytes) {
  const pins = deriveOpeningReviewPins(bytes);
  return (
    "// Generated from the official World Season 1 production JSONL (SHA-256 " +
    expectedSha +
    ").\n" +
    "// Exact 70-country x 7-category record digests in authoritative order.\n" +
    "export const openingReviewRecordPins: ReadonlyArray<readonly [string, string]> =\n  [\n" +
    pins
      .map(
        (p) =>
          "    [\n      " +
          JSON.stringify(p[0]) +
          ",\n      " +
          JSON.stringify(p[1]) +
          ",\n    ],",
      )
      .join("\n") +
    "\n  ];\n"
  );
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  assert.equal(process.argv.length, 3, "Provide the exact official JSONL path");
  process.stdout.write(renderOpeningReviewPins(readFileSync(process.argv[2])));
}
