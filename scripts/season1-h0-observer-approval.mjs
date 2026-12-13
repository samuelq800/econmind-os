/** Shared signed and native approval contract for the ticket-bound observer only. */
import { createHash } from "node:crypto";
import { forward490Canonical as canonical } from "./season1-490-forward.mjs";
import { season1H0ObserverWorldSource as source } from "./season1-490-verified-world-source.mjs";
import {
  authorizeObserverInstall,
  describeObserverInstall,
  deriveObserverInstallBinding,
  validObserverTicketId,
  observerInstallSigningBytes,
} from "./season1-h0-observer.mjs";
import { validateProtection } from "./check-world-v2-season1-install-protection.mjs";
import {
  verifySeason1NativeRun,
  verifySeason1NativeApproval,
} from "./world-v2-season1-490-install-review.mjs";

const environmentId = 29683682828;
const digest = (value) => createHash("sha256").update(value).digest("hex");
export const observerManifestSha256 = (manifest) =>
  digest(observerInstallSigningBytes(manifest));
export const observerManifestReviewComment = (sha256) =>
  `Season1-H0-Observer-Manifest-SHA256: ${sha256}`;
const hex = /^[0-9a-f]{64}$/u;
function requireProof(condition) {
  if (!condition)
    throw Error("SEASON1_OBSERVER_PREREQUISITE_EVIDENCE_UNVERIFIED");
}

export function observerOwnerRunSha256(registration, os, protection) {
  return digest(
    canonical({
      osCommit: registration.osCommit,
      dispatcherId: registration.dispatcherId,
      environmentId,
      protection,
      runId: os.run.id,
      runAttempt: os.run.run_attempt,
    }),
  );
}

// Dispatch commits to the allocated ticket before a native run exists. The
// issuer then commits the run-specific binding to the final signed program.
export function observerPrerequisiteIntent(
  registration,
  expiresAt,
  protection,
) {
  const scoped = registration?.observerOwner;
  requireProof(
    scoped?.reviewedWorldMerge === source.merge &&
      scoped.sourceScopeSha256 === source.scopeSha256 &&
      registration?.companion?.merge === source.base &&
      canonical(registration?.observer?.source ?? null) === canonical(source) &&
      /^[a-f0-9]{40}$/u.test(registration.osCommit) &&
      Number.isSafeInteger(registration.dispatcherId) &&
      registration.dispatcherId > 0 &&
      registration.dispatcherId !== 258837680 &&
      Number.isSafeInteger(scoped.registrarOid) &&
      scoped.registrarOid > 0 &&
      [
        protection,
        scoped.targetSha256,
        registration.executorPolicySha256,
      ].every((v) => hex.test(v ?? "")) &&
      validObserverTicketId(scoped.installTicketId) &&
      (scoped.ticketLedgerBindingSha256 === undefined ||
        hex.test(scoped.ticketLedgerBindingSha256)) &&
      typeof scoped.issuerPublicKeyPem === "string" &&
      Number.isFinite(Date.parse(expiresAt)) &&
      new Date(expiresAt).toISOString() === expiresAt,
  );
  return digest(
    canonical({
      purpose: "REVIEW_FIXED_H0_OBSERVER_PREREQUISITE_V2",
      project: "vimksjrhaxdpnkvgsavz",
      database: "postgres",
      worldMerge: source.merge,
      sourceScopeSha256: source.scopeSha256,
      osCommit: registration.osCommit,
      environmentId,
      protection,
      dispatcherId: registration.dispatcherId,
      registrarOid: scoped.registrarOid,
      issuerPublicKeyPem: scoped.issuerPublicKeyPem,
      executorPolicySha256: registration.executorPolicySha256,
      targetSha256: scoped.targetSha256,
      installTicketId: scoped.installTicketId,
      ...(scoped.ticketLedgerBindingSha256 === undefined
        ? {}
        : { ticketLedgerBindingSha256: scoped.ticketLedgerBindingSha256 }),
      expiresAt,
    }),
  );
}

export function requireApprovalWindow(createdAt, expiresAt, authorizedAt) {
  // GitHub's review-history response has no approval timestamp. A run-scoped
  // approval observed before expiry is bounded below by native run creation.
  // Refuse runs whose lifetime does not fit inside the signed 15-minute window.
  const runCreated = Date.parse(createdAt);
  const expires = Date.parse(expiresAt);
  requireProof(
    Number.isFinite(runCreated) &&
      runCreated <= authorizedAt &&
      runCreated >= expires - 15 * 60 * 1000 &&
      authorizedAt < expires,
  );
}

// Called by the signer after allocation and native dispatch, but before the
// final manifest exists. Never accept a run hash or binding from the caller.
export async function describeAllocatedObserverRun(
  template,
  registration,
  os,
  expiresAt,
  readAssignment,
) {
  verifySeason1NativeRun(registration, os);
  const protection = validateProtection(os.environment, os.branchPolicies, {
    environmentId,
  });
  requireApprovalWindow(os.run.created_at, expiresAt, Date.now());
  const intent = observerPrerequisiteIntent(
    registration,
    expiresAt,
    protection,
  );
  requireProof(
    registration.authorizedManifestSha256 === intent &&
      os.run.display_title === "Season 1 H0 observer installation " + intent,
  );
  const scoped = {
    ...registration.observerOwner,
    approvedInstallerRunSha256: observerOwnerRunSha256(
      registration,
      os,
      protection,
    ),
  };
  requireProof(typeof readAssignment === "function");
  const assignment = await readAssignment(scoped.installTicketId);
  requireProof(
    canonical(assignment ?? null) ===
      canonical({
        installTicketId: scoped.installTicketId,
        runSha256: scoped.approvedInstallerRunSha256,
        intentSha256: intent,
      }),
  );
  scoped.observerBindingSha256 = deriveObserverInstallBinding(scoped);
  return {
    scoped,
    manifest: describeObserverInstall(template, scoped, expiresAt),
  };
}

export function verifyObserverApproval(
  registration,
  os,
  template,
  signed,
  authorizedAt = Date.now(),
) {
  verifySeason1NativeRun(registration, os);
  const scoped = registration.observerOwner;
  const program = authorizeObserverInstall(
    template,
    scoped,
    signed,
    authorizedAt,
  );
  const manifest = signed.manifest;
  const protection = validateProtection(os.environment, os.branchPolicies, {
    environmentId,
  });
  const intent = observerPrerequisiteIntent(
    registration,
    manifest.expiresAt,
    protection,
  );
  const runHash = observerOwnerRunSha256(registration, os, protection);
  requireProof(
    manifest.purpose === "PROVISION_ONLY_FIXED_H0_OBSERVER" &&
      manifest.targetSha256 === scoped.targetSha256 &&
      manifest.registrarOid === scoped.registrarOid &&
      manifest.observerBindingSha256 === scoped.observerBindingSha256 &&
      manifest.reviewedWorldMerge === source.merge &&
      manifest.sourceScopeSha256 === source.scopeSha256 &&
      manifest.approvedInstallerRunSha256 === runHash &&
      scoped.approvedInstallerRunSha256 === runHash,
  );
  verifySeason1NativeApproval(
    registration,
    os,
    intent,
    `Season 1 H0 observer installation ${intent}`,
  );
  const relevant = os.approvals.filter((event) =>
    event.environments?.some(
      (env) => env.id === environmentId && env.name === "supabase-production",
    ),
  );
  const manifestSha256 = observerManifestSha256(manifest);
  requireApprovalWindow(os.run.created_at, manifest.expiresAt, authorizedAt);
  requireProof(
    relevant.length === 1 &&
      relevant[0].comment === observerManifestReviewComment(manifestSha256),
  );
  const nativeApprovalSha256 = digest(
    canonical({
      runSha256: runHash,
      environmentId,
      reviewerId: relevant[0].user.id,
      state: relevant[0].state,
      comment: relevant[0].comment,
    }),
  );
  return { program, intent, manifestSha256, nativeApprovalSha256, protection };
}
