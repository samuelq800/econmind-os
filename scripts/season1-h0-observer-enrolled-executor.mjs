/** PostgreSQL ticket-service adapter for the single protected Stage-0 runner. */
import { createHash } from "node:crypto";
import { forward490Canonical } from "./season1-490-forward.mjs";
import {
  season1TlsOptions,
  validateSeason1Transport,
} from "./season1-490-transport.mjs";
import { season1SimulationSource } from "./world-v2-season1-490-install-review.mjs";
import { openSeason1ProtectedConnection } from "./run-world-v2-season1-490.mjs";
import { createBoundH0TicketLedger } from "./season1-h0-bound-ticket-ledger.mjs";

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

export function createEnrolledStage0TicketServices({
  sourceRoot,
  enrollment,
  acquireTicketPassword,
  openConnection = openSeason1ProtectedConnection,
  expectedBindingSha256,
}) {
  if (typeof acquireTicketPassword !== "function") throw fail();
  const pinned = describeH0ObserverLedgerEnrollment(enrollment);
  if (expectedBindingSha256 !== pinned.sha256) throw fail();

  // Stage-0 owns run approval and orchestration. An assignment/receipt read
  // lazily opens only the witness; a claim lazily opens only the claimant.
  const connections = [];
  const openings = [];
  let closed = false;
  const lazy = (kind) => {
    let opening;
    const get = () => {
      if (closed) throw fail();
      if (opening) return opening;
      opening = (async () => {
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
      })();
      openings.push(opening);
      return opening;
    };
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

  const { ownerLedger, receiptWitness } = createBoundH0TicketLedger({
    binding: pinned.binding,
    claimant: lazy("claimant"),
    witness: lazy("witness"),
  });
  return Object.freeze({
    readAssignment: ownerLedger.readAssignment,
    consumeTicket: ownerLedger.consumeTicket,
    readConsumed: receiptWitness.readConsumed,
    async close() {
      closed = true;
      await Promise.allSettled(openings);
      // Closing a connection must not replace the known/unknown claim outcome.
      await Promise.allSettled(
        connections.splice(0).map(async (connection) => connection.close()),
      );
    },
  });
}
