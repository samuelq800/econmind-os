/** Initial permit for the one fixed forward batch. The World runtime independently
 * verifies this same signed permit before it can import any data.
 */
import { createHash, createPublicKey, verify } from "node:crypto";
import { season1SimulationSource as fixed } from "./world-v2-season1-490-install-review.mjs";

export const forward490PermitDomain =
  "EconMindWorld/season1-simulation-import/v1\n";
const purpose = "IMPORT_SEASON1_SIMULATION_SOURCE_ONLY";
const reference = /^[A-Z][A-Z0-9]*(?:[_-][A-Z0-9]+)*$/u;
const sha = /^[a-f0-9]{64}$/u;
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const utc = (value) =>
  typeof value === "string" &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString() === value;
const required = (allowed) => {
  if (!allowed) throw Error("SEASON1_490_FORWARD_INITIAL_PERMIT_UNVERIFIED");
};

export function checkInitialPermitBinding(binding) {
  return (
    binding &&
    Object.keys(binding).length === 5 &&
    typeof binding.reference === "string" &&
    binding.reference.length <= 160 &&
    reference.test(binding.reference) &&
    [
      binding.authorizationSha256,
      binding.signatureSha256,
      binding.worldReleaseManifestSha256,
    ].every((value) => sha.test(value ?? "")) &&
    utc(binding.expiresAt)
  );
}

export function forwardWorldRelease(
  { targetSha256, publisher, reader },
  enrollment,
) {
  return {
    schemaVersion: "season1-simulation-release-v1",
    purpose,
    worldId: fixed.worldId,
    seedId: fixed.seedId,
    seedFingerprint: fixed.seedFingerprint,
    conversionManifestSha256: fixed.conversionManifestSha256,
    dataSha256: fixed.dataSha256,
    targetSha256,
    commit: enrollment.worldCommit,
    projectRef: fixed.projectRef,
    registeredNode: enrollment.registeredNode,
    buildRef: enrollment.buildRef,
    rollbackRef: enrollment.rollbackRef,
    publisherRole: publisher,
    readerRole: reader,
  };
}

export function verifyInitialPermit({
  manifest,
  permit,
  enrollment,
  canonicalSerialize,
  now,
}) {
  const authorization = permit?.canonicalAuthorization;
  const signature = permit?.signature;
  const binding = manifest.initialPermit;
  required(
    typeof authorization === "string" &&
      Buffer.byteLength(authorization) <= 16384 &&
      typeof signature === "string" &&
      signature.length === 86 &&
      [
        enrollment.issuerKeyId,
        enrollment.issuerIdentity,
        enrollment.registeredNode,
        enrollment.buildRef,
        enrollment.rollbackRef,
      ].every((value) => typeof value === "string" && value.trim().length > 0),
  );
  const worldRelease = canonicalSerialize(
    forwardWorldRelease(manifest, enrollment),
  );
  const parsed = JSON.parse(authorization);
  const expected = {
    schemaVersion: "season1-simulation-import-authorization-v1",
    purpose,
    reference: binding.reference,
    worldId: fixed.worldId,
    seedId: fixed.seedId,
    seedFingerprint: fixed.seedFingerprint,
    conversionManifestSha256: fixed.conversionManifestSha256,
    dataSha256: fixed.dataSha256,
    releaseManifestSha256: digest(worldRelease),
    targetSha256: manifest.targetSha256,
    readerRole: manifest.reader,
    publisherRole: manifest.publisher,
    keyId: enrollment.issuerKeyId,
    ownerIdentity: enrollment.issuerIdentity,
    issuedAtReal: parsed?.issuedAtReal,
    expiresAtReal: binding.expiresAt,
  };
  const sig = Buffer.from(signature, "base64url");
  const key = createPublicKey(enrollment.publicKeyPem);
  required(
    digest(authorization) === binding.authorizationSha256 &&
      digest(signature) === binding.signatureSha256 &&
      expected.releaseManifestSha256 === binding.worldReleaseManifestSha256 &&
      canonicalSerialize(expected) === authorization &&
      utc(expected.issuedAtReal) &&
      Date.parse(expected.issuedAtReal) <= now &&
      now < Date.parse(expected.expiresAtReal) &&
      sig.length === 64 &&
      sig.toString("base64url") === signature &&
      key.asymmetricKeyType === "ed25519" &&
      verify(
        null,
        Buffer.from(forward490PermitDomain + authorization),
        key,
        sig,
      ),
  );
  return {
    reference: binding.reference,
    authorization,
    signature,
    issuedAt: expected.issuedAtReal,
    expiresAt: binding.expiresAt,
  };
}

export function initialPermitProgram(verified) {
  const ascii = (value) =>
    `convert_from(decode('${Buffer.from(value, "utf8").toString("hex")}','hex'),'UTF8')`;
  return `set local role world_v2_season1_490_bootstrap;
grant world_v2_season1_490_release to session_user with set true, inherit false, admin false;
set local role world_v2_season1_490_release;
do $permit$
declare observed timestamptz := clock_timestamp();
begin
  if observed < (${ascii(verified.issuedAt)})::timestamptz or observed >= (${ascii(verified.expiresAt)})::timestamptz
  then raise exception 'SEASON1_490_FORWARD_INITIAL_PERMIT_OUTSIDE_WINDOW'; end if;
  insert into world_v2.season1_simulation_permit
    (reference,canonical_authorization,signature_base64url)
  values (${ascii(verified.reference)},${ascii(verified.authorization)},${ascii(verified.signature)});
end $permit$;
set local role world_v2_season1_490_bootstrap;
revoke world_v2_season1_490_release from session_user;
reset role;`;
}
