import { createBoundH0TicketLedger } from "./season1-h0-bound-ticket-ledger.mjs";

// Supply only the three ledger operations. Dispatch, signatures and the final
// catalog observation must still come from their independent enrolled providers.
function checkedSession(connection) {
  if (typeof connection?.verifySession !== "function") {
    throw Error("SEASON1_H0_TICKET_SESSION_UNVERIFIED");
  }
  return {
    database: connection.database,
    async verifySession(tx) {
      // The protected transport resolves void after verifying the backend.
      // A returned success flag does not implement that transport contract.
      if ((await connection.verifySession(tx)) !== undefined) {
        throw Error("SEASON1_H0_TICKET_SESSION_UNVERIFIED");
      }
    },
  };
}

export function stage0BoundTicketServices({ claimant, witness, binding }) {
  const { ownerLedger, receiptWitness } = createBoundH0TicketLedger({
    claimant: checkedSession(claimant),
    witness: checkedSession(witness),
    binding,
  });
  return Object.freeze({
    readAssignment: ownerLedger.readAssignment,
    consumeTicket: ownerLedger.consumeTicket,
    readConsumed: receiptWitness.readConsumed,
  });
}
