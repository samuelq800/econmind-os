/**
 * Handoff from an enrolled protected executor to the existing owner contract.
 * The hosting job must supply independently authenticated connections and
 * live GitHub evidence. This module configures or opens no live credentials.
 */
import { forward490Canonical as canonical } from "./season1-490-forward.mjs";
import { validObserverTicketId } from "./season1-h0-observer.mjs";
import { runScopedH0ObserverOwner } from "./run-world-v2-season1-h0-observer-owner.mjs";
import { verifyObserverApproval } from "./season1-h0-observer-approval.mjs";
import { reconcileInstalledObserver } from "./season1-h0-observer-prerequisite-review.mjs";

const sha = /^[a-f0-9]{64}$/u;
const fail = () =>
  new Error("SEASON1_H0_OBSERVER_TICKET_ASSIGNMENT_UNVERIFIED");

export function requireObserverTicketAssignment(row, scoped, intentSha256) {
  if (
    !validObserverTicketId(scoped?.installTicketId) ||
    !sha.test(scoped?.approvedInstallerRunSha256 ?? "") ||
    !sha.test(intentSha256 ?? "")
  )
    throw fail();
  const expected = {
    installTicketId: scoped.installTicketId,
    runSha256: scoped.approvedInstallerRunSha256,
    intentSha256,
  };
  if (!row || canonical(row) !== canonical(expected)) throw fail();
  return expected;
}

export async function submitEnrolledH0Observer({
  template,
  signed,
  registration,
  os,
  get,
  managed,
  acquireCredential,
  request,
  ledger,
}) {
  if (
    typeof ledger?.readAssignment !== "function" ||
    typeof ledger?.consumeTicket !== "function"
  )
    throw fail();
  // Verify the signed program and native approval before reading the ledger.
  // The owner also rechecks the reviewed World source before asking for a token.
  const { intent } = verifyObserverApproval(registration, os, template, signed);
  const scoped = registration.observerOwner;
  requireObserverTicketAssignment(
    await ledger.readAssignment(scoped.installTicketId),
    scoped,
    intent,
  );
  return runScopedH0ObserverOwner({
    template,
    signed,
    registration,
    os,
    get,
    managed,
    acquireCredential,
    request,
    consumeTicket: (claim) => ledger.consumeTicket(claim),
  });
}

export async function readEnrolledH0Observer({
  template,
  signed,
  registration,
  os,
  getWorldEvidence,
  readerRegistration,
  connection,
  witness,
}) {
  if (typeof witness?.readConsumed !== "function") throw fail();
  return reconcileInstalledObserver({
    template,
    signed,
    registration,
    os,
    getWorldEvidence,
    readerRegistration,
    connection,
    readConsumed: (ticketId) => witness.readConsumed(ticketId),
  });
}
