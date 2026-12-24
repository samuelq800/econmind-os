import { openingReviewRecordPins } from "./opening-review-record-pins";

const exact = {
  schemaVersion: "season1-dual-admin-opening-review-v1",
  worldId: "WORLD_POSTWAR_GCU_OPENING_20261029_V1",
  seedId: "SEED_POSTWAR_GCU_OPENING_20261029_V1",
  seedFingerprint:
    "sha256:cd6cd0825fd8b15c13dab28f030e2df24b804d5675e132ff77715a20ec67056a",
  seedVerification: "A_IMMUTABLE_CHUNKS_COMMIT_PIN",
  payloadStorage: "CHUNKED",
  seedOctets: 125315740,
  replaySha256:
    "bf881d8b9a0b0be24366148b669ebe08674154a229a1415be5d7b4ae1b7576cc",
  seedSha256:
    "fda043f64940ef8429ac98cc04c5f803fa5e93b84475509e43e8311cf06493f4",
  simulationSha256:
    "8c2e002caeab7a59c866e653f29be039bbbd78e2b6f9911658db82c9c39c86ee",
  targetSha256:
    "f19109e34a8f2683159d903443bc840c739d6b5d2cbd582debb4e16b72100da7",
  batchId:
    "DUALADMIN_4577973B3CFCAF9B1337A0FF935418D4AAAFFBC07707FAB71356D40A235C7A0F",
  authorizationManifestSha256:
    "4577973b3cfcaf9b1337a0ff935418d4aaaffbc07707fab71356d40a235c7a0f",
  nativeRunId: "51081383307",
  modelVersion: "world-v2-foundation-1",
  replayBinding:
    '{"domainRegistryVersion":"world-v2-registry-1","engineVersion":"world-v2-engine-foundation-1","eventSchemaVersion":"event-v1","modelVersion":"world-v2-foundation-1","numericPolicyVersion":"world-decimal-exact-or-reject-1","reducerRegistryVersion":"v07-reducer-registry-1","replaySchemaVersion":"replay-v1","worldSchemaVersion":"world-v2-schema-1"}',
  worldVersion: "0",
  eventSequence: "0",
} as const;
const hex = /^[a-f0-9]{64}$/;
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
export type VerifiedOpeningReview = {
  evidenceSha256: string;
  worldId: string;
  nativeRunId: string;
  seedSha256: string;
  simulationSha256: string;
  recordCount: 490;
  countryCount: 70;
  seedOctets: number;
};

/** The browser compares the actual database-returned evidence against the
 * separate official Release pins. The protected database still computes and
 * verifies its own evidence digest when the existing administrator confirms. */
export function verifyOpeningReview(value: unknown): VerifiedOpeningReview {
  if (
    !isObject(value) ||
    !isObject(value.evidence) ||
    typeof value.evidenceSha256 !== "string" ||
    !hex.test(value.evidenceSha256)
  )
    throw new Error("OPENING_REVIEW_ENVELOPE_INVALID");
  const data = value.evidence;
  if (
    Object.entries(exact).some(([key, expected]) => data[key] !== expected) ||
    typeof data.chunkManifestSha256 !== "string" ||
    !hex.test(data.chunkManifestSha256) ||
    typeof data.releaseManifestSha256 !== "string" ||
    !hex.test(data.releaseManifestSha256) ||
    typeof data.reviewedOsCommit !== "string" ||
    !/^[a-f0-9]{40}$/.test(data.reviewedOsCommit)
  )
    throw new Error("OPENING_REVIEW_PRODUCTION_BINDING_MISMATCH");
  const records = data.records;
  if (
    !Array.isArray(records) ||
    records.length !== 490 ||
    openingReviewRecordPins.length !== 490 ||
    records.some(
      (row, i) =>
        !Array.isArray(row) ||
        row.length !== 2 ||
        row[0] !== openingReviewRecordPins[i][0] ||
        row[1] !== openingReviewRecordPins[i][1],
    )
  )
    throw new Error("OPENING_REVIEW_490_ROW_MISMATCH");
  return {
    evidenceSha256: value.evidenceSha256,
    worldId: exact.worldId,
    nativeRunId: exact.nativeRunId,
    seedSha256: exact.seedSha256,
    simulationSha256: exact.simulationSha256,
    recordCount: 490,
    countryCount: 70,
    seedOctets: exact.seedOctets,
  };
}
