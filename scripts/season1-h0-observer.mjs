/** Pure review renderer. No SQL connection, deployment command, or live registration. */
import { createHash, createPublicKey, verify } from "node:crypto";
import { forward490Canonical } from "./season1-490-forward.mjs";

import { season1H0ObserverWorldSource as source } from "./season1-490-verified-world-source.mjs";

const templateSha256 =
  "31f5023aa546a14b90c9d1fb77d918a1f97b2ff8aa86baa92474c794aeae4d71";
const domain = "EconMindOS/season1-h0-observer-scoped-owner/v2\n";
export const observerOwnerPurpose = "PROVISION_ONLY_FIXED_H0_OBSERVER";
const roles = Object.freeze([
  "world_v2_season1_h0_observer",
  "world_v2_season1_h0_writer",
  "world_v2_season1_h0_reader",
]);
const commit = /^[a-f0-9]{40}$/u;
const sha = /^[a-f0-9]{64}$/u;
const oid = (id) => Number.isInteger(id) && id > 0 && id <= 4294967295;
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const requireProof = (condition) => {
  if (!condition) throw Error("SEASON1_H0_OBSERVER_INSTALL_UNVERIFIED");
};

// The pre-allocated ticket is a non-secret opaque ID. Uniqueness and
// consumption are enforced by the registered broker, outside this renderer.
export function validObserverTicketId(id) {
  return (
    typeof id === "string" &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u.test(
      id,
    )
  );
}

export function deriveObserverInstallBinding(scoped) {
  requireProof(
    validObserverTicketId(scoped?.installTicketId) &&
      sha.test(scoped.approvedInstallerRunSha256 ?? "") &&
      sha.test(scoped.targetSha256 ?? "") &&
      scoped.reviewedWorldMerge === source.merge &&
      scoped.sourceScopeSha256 === source.scopeSha256,
  );
  return hash(
    "EconMindOS/season1-h0-observer-install-binding/v1\n" +
      forward490Canonical({
        purpose: observerOwnerPurpose,
        ticketId: scoped.installTicketId,
        runSha256: scoped.approvedInstallerRunSha256,
        targetSha256: scoped.targetSha256,
        worldMerge: source.merge,
        worldScopeSha256: source.scopeSha256,
      }),
  );
}

export function observerInstallSigningBytes(manifest) {
  return Buffer.from(domain + forward490Canonical(manifest));
}

function compose(template, registration, expiresAt, now) {
  const {
    registrarOid,
    targetSha256,
    observerBindingSha256,
    approvedInstallerRunSha256,
    reviewedWorldMerge,
    sourceScopeSha256,
  } = registration ?? {};
  const deadline = Date.parse(expiresAt);
  requireProof(
    oid(registrarOid) &&
      commit.test(reviewedWorldMerge ?? "") &&
      [
        targetSha256,
        observerBindingSha256,
        approvedInstallerRunSha256,
        sourceScopeSha256,
      ].every((value) => sha.test(value ?? "")) &&
      typeof registration.issuerPublicKeyPem === "string" &&
      Number.isFinite(deadline) &&
      new Date(deadline).toISOString() === expiresAt &&
      now < deadline &&
      deadline - now <= 15 * 60 * 1000,
  );
  requireProof(
    observerBindingSha256 === deriveObserverInstallBinding(registration),
  );
  requireProof(Buffer.isBuffer(template) && hash(template) === templateSha256);
  const values = {
    REGISTRAR_OID: registrarOid,
    TARGET: targetSha256,
    OBSERVER_BINDING: observerBindingSha256,
    EXPIRES_AT: expiresAt,
  };
  const program = template
    .toString("utf8")
    .replace(/@([A-Z_]+)@/gu, (_all, key) => {
      requireProof(Object.hasOwn(values, key));
      return String(values[key]);
    });
  return {
    program,
    manifest: {
      purpose: observerOwnerPurpose,
      ownerProfile: "project-owner-nonsuperuser-with-bypassrls",
      principals: roles,
      templateSha256,
      programSha256: hash(program),
      targetSha256,
      registrarOid,
      observerBindingSha256,
      approvedInstallerRunSha256,
      reviewedWorldMerge,
      sourceScopeSha256,
      expiresAt,
    },
  };
}

export function describeObserverInstall(
  template,
  registration,
  expiresAt,
  now = Date.now(),
) {
  return compose(template, registration, expiresAt, now).manifest;
}

export function authorizeObserverInstall(
  template,
  registration,
  signed,
  now = Date.now(),
) {
  const { program, manifest } = compose(
    template,
    registration,
    signed?.manifest?.expiresAt,
    now,
  );
  requireProof(
    forward490Canonical(signed?.manifest ?? null) ===
      forward490Canonical(manifest) && typeof signed.signature === "string",
  );
  let issuer;
  try {
    issuer = createPublicKey(registration.issuerPublicKeyPem);
  } catch {
    requireProof(false);
  }
  const sig = Buffer.from(signed.signature, "base64url");
  requireProof(
    issuer.asymmetricKeyType === "ed25519" &&
      sig.length === 64 &&
      sig.toString("base64url") === signed.signature &&
      verify(null, observerInstallSigningBytes(manifest), issuer, sig),
  );
  return program;
}
