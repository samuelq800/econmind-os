/** One scoped owner operation. Only a registered protected broker can host it. */
import { createHash } from "node:crypto";
import { verifyObserverApproval } from "./season1-h0-observer-approval.mjs";
import { verifySeason1H0ObserverReview } from "./run-world-v2-season1-h0-managed-enrollment.mjs";
import { createManagedRegistrarSubmission } from "./world-v2-managed-registrar.mjs";

const hash = (value) => createHash("sha256").update(value).digest("hex");
const fail = () => {
  throw new Error("SEASON1_H0_SCOPED_OWNER_UNVERIFIED");
};

/** Shared source and signed-program verification. This step has no submitter. */
export async function prepareScopedH0ObserverProgram({
  template,
  signed,
  registration,
  os,
  get,
}) {
  const approval = verifyObserverApproval(registration, os, template, signed);
  const scope = await verifySeason1H0ObserverReview(get, registration);
  if (
    !registration.observerOwner ||
    scope !== registration.observerOwner.sourceScopeSha256
  )
    fail();
  return approval;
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
  consumeTicket,
}) {
  if (typeof consumeTicket !== "function") fail();
  const scoped = registration.observerOwner;
  const { program, manifestSha256, protection, nativeApprovalSha256 } =
    await prepareScopedH0ObserverProgram({
      template,
      signed,
      registration,
      os,
      get,
    });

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
    // The enrolled broker must durably consume before sending any SQL. An
    // already-consumed ticket or ambiguous claim can only be reconciled.
    const ticket = {
      installTicketId: scoped.installTicketId,
      runSha256: scoped.approvedInstallerRunSha256,
      manifestSha256,
      nativeApprovalSha256,
    };
    let consumed;
    try {
      consumed = await consumeTicket(Object.freeze(ticket));
    } catch {
      consumed = false;
    }
    if (consumed !== true)
      return {
        status: "OUTCOME_UNKNOWN_INDEPENDENT_READBACK_REQUIRED",
        manifestSha256,
      };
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
