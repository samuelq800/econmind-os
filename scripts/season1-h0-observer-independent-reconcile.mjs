/** Independent, read-only H0 recovery. This does not dispatch a workflow,
 * acquire a write credential, consume a ticket, or call the installer.
 */
import { createHash } from "node:crypto";
import { forward490Canonical as canonical } from "./season1-490-forward.mjs";
import { validObserverTicketId } from "./season1-h0-observer.mjs";
import { reconcileInstalledObserver } from "./season1-h0-observer-prerequisite-review.mjs";
import { h0ObserverConnectionOptions } from "./season1-h0-observer-transport.mjs";

const sha = /^[a-f0-9]{64}$/u;
const unknown = () => ({ installation: "UNKNOWN" });
const fail = () => Error("SEASON1_OBSERVER_RECONCILE_UNVERIFIED");

// The commissioning side pins this digest in authenticated enrollment, never
// in a caller-supplied archive. The archive is not permission to start a job.
export function describeIndependentObserverReader(readerRegistration) {
  const options = h0ObserverConnectionOptions(readerRegistration);
  const snapshot = structuredClone(readerRegistration);
  const descriptor = {
    schemaVersion: "season1-h0-independent-observer-reader-v1",
    readerRegistration: snapshot,
    transport: options.transport,
  };
  return createHash("sha256").update(canonical(descriptor)).digest("hex");
}

export async function runIndependentObserverReconcile({
  original,
  expectedTicketId,
  expectedReaderSha256,
  readerRegistration,
  readConsumed,
  getWorldEvidence,
  openReadOnlyObserver,
}) {
  let connection;
  try {
    if (!Buffer.isBuffer(original?.template)) return unknown();
    const archived = {
      ...structuredClone({
        registration: original.registration,
        os: original.os,
        signed: original.signed,
      }),
      template: Buffer.from(original.template),
    };
    const ticket = archived.registration?.observerOwner?.installTicketId;
    const snapshot = structuredClone(readerRegistration);
    if (
      !validObserverTicketId(ticket) ||
      ticket !== expectedTicketId ||
      !sha.test(expectedReaderSha256 ?? "") ||
      describeIndependentObserverReader(snapshot) !== expectedReaderSha256 ||
      typeof readConsumed !== "function" ||
      typeof getWorldEvidence !== "function" ||
      typeof openReadOnlyObserver !== "function"
    )
      return unknown();

    // The existing verifier checks native approval, manifest and the authenticated
    // claim at its original consumedAt. Deferring this connection ensures even
    // a scoped observer credential is not requested before that proof.
    let opening;
    const open = () =>
      (opening ??= Promise.resolve()
        .then(() => openReadOnlyObserver(h0ObserverConnectionOptions(snapshot)))
        .then((readOnly) => {
          connection = readOnly;
          if (
            typeof readOnly?.database?.transaction !== "function" ||
            typeof readOnly?.verifySession !== "function" ||
            typeof readOnly?.close !== "function"
          )
            throw fail();
          return readOnly;
        }));
    return await reconcileInstalledObserver({
      ...archived,
      readConsumed: async (id) => {
        if (id !== expectedTicketId) throw fail();
        return readConsumed(id);
      },
      getWorldEvidence,
      readerRegistration: snapshot,
      connection: {
        database: {
          async transaction(work) {
            return (await open()).database.transaction(work);
          },
        },
        async verifySession(tx) {
          return (await open()).verifySession(tx);
        },
      },
    });
  } catch {
    return unknown();
  } finally {
    // A failed close may not turn a known immutable read into a write/retry.
    await Promise.resolve()
      .then(() => connection?.close?.())
      .catch(() => {});
  }
}
