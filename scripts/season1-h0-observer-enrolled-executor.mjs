/** Compose the reviewed GitHub and database handoffs. No active workflow or
 * identity/credential registration is supplied by this module.
 */
import { createHash } from "node:crypto";
import { forward490Canonical } from "./season1-490-forward.mjs";
import {
  season1TlsOptions,
  validateSeason1Transport,
} from "./season1-490-transport.mjs";
import { season1SimulationSource } from "./world-v2-season1-490-install-review.mjs";
import { openSeason1ProtectedConnection } from "./run-world-v2-season1-490.mjs";
import { createBoundH0TicketLedger } from "./season1-h0-bound-ticket-ledger.mjs";
import { submitH0ObserverFromProtectedGitHubRun } from "./season1-h0-observer-github-evidence.mjs";

const fail = () => Error("SEASON1_H0_OBSERVER_LEDGER_ENROLLMENT_UNVERIFIED");

export function describeH0ObserverLedgerEnrollment(enrollment) {
  if (
    enrollment?.transport?.mode !== "supavisor-session" ||
    !enrollment.binding ||
    enrollment.binding.database !== enrollment.transport.database
  )
    throw fail();
  const transport = validateSeason1Transport(
    enrollment.transport,
    season1SimulationSource,
  );
  const { ca } = season1TlsOptions(transport, enrollment.rootCa);
  const binding = structuredClone(enrollment.binding);
  const sha256 = createHash("sha256")
    .update(forward490Canonical({ transport, binding, rootCa: ca }))
    .digest("hex");
  return { transport, binding, rootCa: ca, sha256 };
}

export async function executeEnrolledH0Observer({
  sourceRoot,
  enrollment,
  acquireTicketPassword,
  openConnection = openSeason1ProtectedConnection,
  ...handoff
}) {
  if (typeof acquireTicketPassword !== "function") throw fail();
  const pinned = describeH0ObserverLedgerEnrollment(enrollment);
  if (
    handoff.registration?.observerOwner?.ticketLedgerBindingSha256 !==
    pinned.sha256
  )
    throw fail();

  // Only the validated role-specific ledger callback can open a connection.
  // The H0 handoff verifies native approval and the signed intent first, then
  // reads the assignment; it opens the claim session only when claiming.
  const connections = [];
  const lazy = (kind) => {
    let opening;
    const get = () =>
      (opening ??= (async () => {
        const user = pinned.binding[kind].name;
        const password = await acquireTicketPassword(kind);
        if (typeof password !== "string" || !password) throw fail();
        const connection = await openConnection(sourceRoot, {
          transport: pinned.transport,
          rootCa: pinned.rootCa,
          user,
          password,
        });
        if (typeof connection?.close === "function")
          connections.push(connection);
        if (
          typeof connection?.close !== "function" ||
          typeof connection?.verifySession !== "function" ||
          typeof connection?.database?.transaction !== "function"
        )
          throw fail();
        return connection;
      })());
    return {
      database: {
        async transaction(work) {
          return (await get()).database.transaction(work);
        },
      },
      async verifySession(tx) {
        return (await get()).verifySession(tx);
      },
    };
  };

  const { ownerLedger } = createBoundH0TicketLedger({
    binding: pinned.binding,
    claimant: lazy("claimant"),
    witness: lazy("witness"),
  });
  try {
    return await submitH0ObserverFromProtectedGitHubRun({
      ...handoff,
      ledger: ownerLedger,
    });
  } finally {
    // Closing a connection must not replace the known/unknown submit outcome.
    await Promise.allSettled(
      connections.map(async (connection) => connection.close()),
    );
  }
}
