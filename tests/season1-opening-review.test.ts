import { describe, expect, it } from "vitest";
import { openingReviewRecordPins } from "../lib/season1/opening-review-record-pins";
import { verifyOpeningReview } from "../lib/season1/opening-review";

const actualA =
  "4577973b3cfcaf9b1337a0ff935418d4aaaffbc07707fab71356d40a235c7a0f";
// Synthetic envelope with real public record pins, never a real review receipt.
function fixture() {
  return {
    evidenceSha256: "a".repeat(64),
    evidence: {
      schemaVersion: "season1-dual-admin-opening-review-v1",
      worldId: "WORLD_POSTWAR_GCU_OPENING_20261029_V1",
      seedId: "SEED_POSTWAR_GCU_OPENING_20261029_V1",
      seedFingerprint:
        "sha256:cd6cd0825fd8b15c13dab28f030e2df24b804d5675e132ff77715a20ec67056a",
      seedVerification: "A_IMMUTABLE_CHUNKS_COMMIT_PIN",
      payloadStorage: "CHUNKED",
      chunkManifestSha256: "b".repeat(64),
      seedOctets: 125315740,
      replaySha256:
        "bf881d8b9a0b0be24366148b669ebe08674154a229a1415be5d7b4ae1b7576cc",
      seedSha256:
        "fda043f64940ef8429ac98cc04c5f803fa5e93b84475509e43e8311cf06493f4",
      simulationSha256:
        "8c2e002caeab7a59c866e653f29be039bbbd78e2b6f9911658db82c9c39c86ee",
      targetSha256:
        "f19109e34a8f2683159d903443bc840c739d6b5d2cbd582debb4e16b72100da7",
      batchId: "DUALADMIN_" + actualA.toUpperCase(),
      authorizationManifestSha256: actualA,
      releaseManifestSha256: "c".repeat(64),
      nativeRunId: "51081383307",
      reviewedOsCommit: "d".repeat(40),
      modelVersion: "world-v2-foundation-1",
      replayBinding:
        '{"domainRegistryVersion":"world-v2-registry-1","engineVersion":"world-v2-engine-foundation-1","eventSchemaVersion":"event-v1","modelVersion":"world-v2-foundation-1","numericPolicyVersion":"world-decimal-exact-or-reject-1","reducerRegistryVersion":"v07-reducer-registry-1","replaySchemaVersion":"replay-v1","worldSchemaVersion":"world-v2-schema-1"}',
      worldVersion: "0",
      eventSequence: "0",
      records: openingReviewRecordPins.map((r) => [...r]),
    },
  };
}

describe("independent Season 1 browser opening review", () => {
  it("binds the exact 490 official row digests and current A provenance", () => {
    const result = verifyOpeningReview(fixture());
    expect(result.recordCount).toBe(490);
    expect(result.countryCount).toBe(70);
    expect(result.nativeRunId).toBe("51081383307");
    expect(result.evidenceSha256).toBe("a".repeat(64));
    expect(new Set(openingReviewRecordPins.map((r) => r[0])).size).toBe(490);
    expect(
      new Set(openingReviewRecordPins.map((r) => r[0].split(":")[0])).size,
    ).toBe(70);
  });

  it("rejects incorrect environment, source, seed, run, or live World", () => {
    for (const changed of [
      { targetSha256: "f".repeat(64) },
      { simulationSha256: "f".repeat(64) },
      { seedOctets: 1 },
      { nativeRunId: "51081383308" },
      { authorizationManifestSha256: "f".repeat(64) },
      { payloadStorage: "INLINE" },
      { worldVersion: "1" },
      { eventSequence: "1" },
      { replayBinding: "{}" },
    ]) {
      const base = fixture();
      expect(() =>
        verifyOpeningReview({
          ...base,
          evidence: { ...base.evidence, ...changed },
        }),
      ).toThrow();
    }
  });

  it("rejects missing, duplicate, reordered or modified row digests", () => {
    const missing = fixture();
    missing.evidence.records.pop();
    expect(() => verifyOpeningReview(missing)).toThrow(
      "OPENING_REVIEW_490_ROW_MISMATCH",
    );
    const duplicate = fixture();
    duplicate.evidence.records[489] = duplicate.evidence.records[0];
    expect(() => verifyOpeningReview(duplicate)).toThrow(
      "OPENING_REVIEW_490_ROW_MISMATCH",
    );
    const reordered = fixture();
    [reordered.evidence.records[0], reordered.evidence.records[1]] = [
      reordered.evidence.records[1],
      reordered.evidence.records[0],
    ];
    expect(() => verifyOpeningReview(reordered)).toThrow(
      "OPENING_REVIEW_490_ROW_MISMATCH",
    );
    const changed = fixture();
    changed.evidence.records[0][1] = "f".repeat(64);
    expect(() => verifyOpeningReview(changed)).toThrow(
      "OPENING_REVIEW_490_ROW_MISMATCH",
    );
  });
});
