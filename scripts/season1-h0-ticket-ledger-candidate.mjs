/** Review-only adapter. Its caller must enroll and authenticate distinct
 * connections; no network, credentials, workflow or production fallback here.
 */
import { validObserverTicketId } from "./season1-h0-observer.mjs";

const sha = /^[0-9a-f]{64}$/u;
const fields = [
  "installTicketId",
  "runSha256",
  "manifestSha256",
  "nativeApprovalSha256",
];
const fail = () => new Error("H0_TICKET_LEDGER_UNVERIFIED");
const single = (result) => {
  if (!Array.isArray(result?.rows) || result.rows.length > 1) throw fail();
  return result.rows[0] ?? null;
};

export function createH0TicketLedgerCandidate({ writer, witness }) {
  if (
    typeof writer?.query !== "function" ||
    typeof witness?.query !== "function" ||
    writer === witness
  )
    throw fail();
  const id = (value) => {
    if (!validObserverTicketId(value)) throw fail();
    return value;
  };
  return {
    async consumeTicket(ticket) {
      const params = fields.map((field) => ticket?.[field]);
      id(params[0]);
      if (
        params
          .slice(1)
          .some((value) => typeof value !== "string" || !sha.test(value))
      )
        throw fail();
      const row = single(
        await writer.query(
          "select season1_h0_ticket.claim($1, $2, $3, $4) as claimed",
          params,
        ),
      );
      if (typeof row?.claimed !== "boolean") throw fail();
      return row.claimed;
    },
    async readAssignment(ticketId) {
      return single(
        await witness.query(
          `select ticket_id as "installTicketId", run_digest as "runSha256",
                intent_digest as "intentSha256"
         from season1_h0_ticket.assignment where ticket_id = $1`,
          [id(ticketId)],
        ),
      );
    },
    async readConsumed(ticketId) {
      return single(
        await witness.query(
          `select ticket_id as "installTicketId", run_digest as "runSha256",
                manifest_digest as "manifestSha256",
                approval_digest as "nativeApprovalSha256",
                to_char(consumed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "consumedAt"
         from season1_h0_ticket.consumption where ticket_id = $1`,
          [id(ticketId)],
        ),
      );
    },
  };
}
