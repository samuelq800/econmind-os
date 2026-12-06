import { createHash } from "node:crypto";
import { releaseBinding } from "./review-world-v2-season1-scoped-readback.mjs";
import { stagedPlanSha256 } from "./season1-scoped-readback-staged.mjs";

export const releaseRepository = "samuelq800/econmind-os";
export const releaseEnvironmentId = 29683682828;
export const releaseReviewerId = 258837680;
export const digest = (value) =>
  createHash("sha256").update(value).digest("hex");

const sha = /^[a-f0-9]{64}$/u;
const commit = /^[a-f0-9]{40}$/u;
const login = /^[a-z_][a-z0-9_]{0,62}$/u;
const reference = /^[a-z][a-z0-9_-]{2,79}$/u;
const time = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u;
const fixed = {
  repository: releaseRepository,
  ref: "refs/heads/main",
  environmentId: releaseEnvironmentId,
  projectRef: releaseBinding.projectRef,
  database: releaseBinding.database,
  world: releaseBinding.world,
  seed: releaseBinding.seed,
  seedFingerprint: releaseBinding.seedFingerprint,
  auditLogin: releaseBinding.auditLogin,
  forwardSha256: releaseBinding.forwardSha256,
  rollbackSha256: releaseBinding.rollbackSha256,
};
const fields = [
  ...Object.keys(fixed),
  "operation",
  "commit",
  "baselineSha256",
  "installerLogin",
  "targetBindingRef",
  "installerBindingRef",
  "auditBindingRef",
  "expiresAt",
].sort();
const stagedFields = [
  ...fields,
  "stagedPlanSha256",
  "stagedSchemaOwner",
].sort();

export function scopedManifestDigest(manifest) {
  const manifestFields = Object.hasOwn(manifest, "stagedPlanSha256")
    ? stagedFields
    : fields;
  return digest(
    JSON.stringify(
      Object.fromEntries(manifestFields.map((key) => [key, manifest[key]])),
    ),
  );
}

export function verifyScopedManifest(
  manifest,
  binding,
  { now = Date.now(), allowStaged = false } = {},
) {
  const staged = manifest && Object.hasOwn(manifest, "stagedPlanSha256");
  const manifestFields = staged ? stagedFields : fields;
  if (
    !manifest ||
    Object.keys(manifest).length !== manifestFields.length ||
    !manifestFields.every((key) => Object.hasOwn(manifest, key)) ||
    !Object.entries(fixed).every(([key, value]) => manifest[key] === value)
  )
    throw new Error("SCOPED_RELEASE_TARGET_OR_SOURCE_MISMATCH");
  if (
    staged &&
    (!allowStaged ||
      manifest.stagedPlanSha256 !== stagedPlanSha256 ||
      typeof manifest.stagedSchemaOwner !== "string" ||
      !login.test(manifest.stagedSchemaOwner) ||
      [
        manifest.installerLogin,
        manifest.auditLogin,
        "world_v2_season1_audit_owner",
      ].includes(manifest.stagedSchemaOwner))
  )
    throw new Error("SCOPED_STAGED_MANIFEST_UNVERIFIED");
  const refs = [
    manifest.targetBindingRef,
    manifest.installerBindingRef,
    manifest.auditBindingRef,
  ];
  const expires = Date.parse(manifest.expiresAt);
  if (
    !["install", "rollback"].includes(manifest.operation) ||
    typeof manifest.commit !== "string" ||
    !commit.test(manifest.commit) ||
    typeof manifest.baselineSha256 !== "string" ||
    !sha.test(manifest.baselineSha256) ||
    typeof manifest.installerLogin !== "string" ||
    !login.test(manifest.installerLogin) ||
    [
      "postgres",
      "supabase_admin",
      "service_role",
      "anon",
      "authenticated",
      manifest.auditLogin,
    ].includes(manifest.installerLogin) ||
    !refs.every((ref) => typeof ref === "string" && reference.test(ref)) ||
    new Set(refs).size !== refs.length ||
    typeof manifest.expiresAt !== "string" ||
    !time.test(manifest.expiresAt) ||
    !Number.isFinite(expires) ||
    new Date(expires).toISOString() !== manifest.expiresAt ||
    expires <= now
  )
    throw new Error("SCOPED_RELEASE_MANIFEST_INVALID_OR_EXPIRED");
  const manifestSha256 = scopedManifestDigest(manifest);
  if (
    binding?.authorizedManifestSha256 !== manifestSha256 ||
    binding.installCommit !== manifest.commit ||
    binding.baselineSha256 !== manifest.baselineSha256
  )
    throw new Error("SCOPED_RELEASE_MANIFEST_UNREVIEWED");
  return manifestSha256;
}
