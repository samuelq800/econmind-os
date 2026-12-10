/** One scoped owner operation. Only a registered protected broker can host it. */
import { createHash } from "node:crypto";
import { validateProtection } from "./check-world-v2-season1-install-protection.mjs";
import { forward490Canonical } from "./season1-490-forward.mjs";
import {
  authorizeObserverInstall,
  observerInstallSigningBytes,
} from "./season1-h0-observer.mjs";
import { verifySeason1H0ObserverReview } from "./run-world-v2-season1-h0-managed-enrollment.mjs";
import {
  verifySeason1NativeRun,
  verifySeason1NativeApproval,
} from "./world-v2-season1-490-install-review.mjs";
import { createManagedRegistrarSubmission } from "./world-v2-managed-registrar.mjs";

const environmentId = 29683682828;
const hash = (value) => createHash("sha256").update(value).digest("hex");
const fail = () => {
  throw new Error("SEASON1_H0_SCOPED_OWNER_UNVERIFIED");
};

export function observerOwnerRunSha256(registration, os, protection) {
  return hash(
    forward490Canonical({
      osCommit: registration.osCommit,
      dispatcherId: registration.dispatcherId,
      environmentId,
      protection,
      runId: os.run.id,
      runAttempt: os.run.run_attempt,
    }),
  );
}

/** Shared source and signed-program verification. This step has no submitter. */
export async function prepareScopedH0ObserverProgram({
  template,
  signed,
  registration,
  os,
  get,
}) {
  verifySeason1NativeRun(registration, os);
  const protection = validateProtection(os.environment, os.branchPolicies, {
    environmentId,
  });
  const scoped = registration.observerOwner;
  const scope = await verifySeason1H0ObserverReview(get, registration);
  if (
    !scoped ||
    scoped.sourceScopeSha256 !== scope ||
    scoped.reviewedWorldMerge !== registration.observer.source.merge ||
    scoped.approvedInstallerRunSha256 !==
      observerOwnerRunSha256(registration, os, protection)
  )
    fail();
  const program = authorizeObserverInstall(template, scoped, signed);
  const manifestSha256 = hash(observerInstallSigningBytes(signed.manifest));
  return { program, manifestSha256, protection };
}

/** The caller supplies verified-provider read access and a dedicated broker
 * credential seam. There is no default credential, network adapter or CLI.
 */
export async function runScopedH0ObserverOwner({
  template,
  signed,
  registration,
  os,
  get,
  managed,
  acquireCredential,
  request,
}) {
  const scoped = registration.observerOwner;
  const { program, manifestSha256, protection } =
    await prepareScopedH0ObserverProgram({
      template,
      signed,
      registration,
      os,
      get,
    });
  verifySeason1NativeApproval(
    registration,
    os,
    manifestSha256,
    `Season 1 H0 scoped owner prerequisite ${manifestSha256}`,
  );

  const transport = createManagedRegistrarSubmission({
    purpose: "h0-observer-owner",
    managed,
    registration,
    issuerPublicKeyPem: scoped.issuerPublicKeyPem,
    authorizationExpiresAt: signed.manifest.expiresAt,
    acquireCredential,
    request,
  });
  const claims = {
    runId: String(os.run.id),
    runAttempt: 1,
    targetSha256: scoped.targetSha256,
    registrarOid: scoped.registrarOid,
    manifestSha256,
    programSha256: hash(program),
    approvedInstallerRunSha256: scoped.approvedInstallerRunSha256,
    protection,
  };
  await transport.authorize(claims);
  try {
    await transport.submit({ program, claims });
    return { status: "SUBMITTED_AWAIT_INDEPENDENT_READBACK", manifestSha256 };
  } catch (error) {
    if (
      !(error instanceof Error) ||
      error.message !== "SEASON1_490_MANAGED_SUBMISSION_OUTCOME_UNKNOWN"
    )
      throw error;
    return {
      status: "OUTCOME_UNKNOWN_INDEPENDENT_READBACK_REQUIRED",
      manifestSha256,
    };
  } finally {
    transport.clear();
  }
}
