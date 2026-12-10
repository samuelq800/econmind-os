/** Bind the one-shot ticket ledger to authenticated, independently scoped
 * sessions. No connection is opened, role installed or grant changed here.
 */
import { createHash } from "node:crypto";
import { createH0TicketLedgerCandidate } from "./season1-h0-ticket-ledger-candidate.mjs";

const sha = /^[a-f0-9]{64}$/u;
const login = /^[a-z][a-z0-9_]{0,62}$/u;
const fail = () => Error("SEASON1_H0_TICKET_SESSION_UNVERIFIED");
const supported = (c) =>
  typeof c?.database?.transaction === "function" &&
  typeof c?.verifySession === "function";
const validIdentity = (i) =>
  login.test(i?.name ?? "") &&
  Number.isInteger(i?.oid) &&
  i.oid > 0 &&
  i.oid <= 4294967295;

const identify = `select
  r.oid::text as oid,
  pg_catalog.current_database() as db,
  session_user::text as "sessionUser",
  current_user::text as "currentUser",
  pg_catalog.current_setting('transaction_read_only') = 'on' as "readOnly",
  r.rolcanlogin and not (
    r.rolsuper or r.rolbypassrls or r.rolcreaterole or r.rolcreatedb or r.rolreplication
  ) as narrow,
  pg_catalog.has_schema_privilege(current_user, 'season1_h0_ticket', 'USAGE') as "usesSchema",
  pg_catalog.has_schema_privilege(current_user, 'season1_h0_ticket', 'CREATE') as "createsSchema",
  pg_catalog.has_table_privilege(current_user, 'season1_h0_ticket.assignment', 'SELECT') as "readsAssignment",
  pg_catalog.has_table_privilege(current_user, 'season1_h0_ticket.consumption', 'SELECT') as "readsConsumption",
  pg_catalog.has_any_column_privilege(current_user, 'season1_h0_ticket.assignment', 'SELECT') as "readsAssignmentColumns",
  pg_catalog.has_any_column_privilege(current_user, 'season1_h0_ticket.consumption', 'SELECT') as "readsConsumptionColumns",
  exists (
    select 1 from unnest(array['INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) as v(mode)
    where pg_catalog.has_table_privilege(current_user, 'season1_h0_ticket.assignment', v.mode)
      or pg_catalog.has_table_privilege(current_user, 'season1_h0_ticket.consumption', v.mode)
  ) or exists (
    select 1 from unnest(array['INSERT','UPDATE','REFERENCES']) as v(mode)
    where pg_catalog.has_any_column_privilege(current_user, 'season1_h0_ticket.assignment', v.mode)
      or pg_catalog.has_any_column_privilege(current_user, 'season1_h0_ticket.consumption', v.mode)
  ) as "writesTables",
  pg_catalog.has_function_privilege(current_user, p.oid, 'EXECUTE') as claims,
  pg_catalog.pg_get_functiondef(p.oid) as "claimDefinition"
from pg_catalog.pg_roles r cross join pg_catalog.pg_proc p
where r.rolname = session_user
  and p.oid = pg_catalog.to_regprocedure('season1_h0_ticket.claim(text,text,text,text)')
  and p.prosecdef
  and p.provolatile = 'v'
  and p.proconfig = array['search_path=pg_catalog']`;

export function createBoundH0TicketLedger({ claimant, witness, binding }) {
  if (
    !supported(claimant) ||
    !supported(witness) ||
    claimant === witness ||
    claimant.database === witness.database ||
    !validIdentity(binding?.claimant) ||
    !validIdentity(binding?.witness) ||
    binding.claimant.name === binding.witness.name ||
    binding.claimant.oid === binding.witness.oid ||
    binding.database !== "postgres" ||
    !sha.test(binding.claimDefinitionSha256 ?? "")
  )
    throw fail();

  const hash = (value) => createHash("sha256").update(value).digest("hex");
  const pinnedDefinition = binding.claimDefinitionSha256;
  const adapter = (connection, enrolled, reading) => {
    const identity = { ...enrolled };
    return {
      query: (statement, params) =>
        connection.database.transaction(async (tx) => {
          if (reading)
            await tx.query(
              "set transaction isolation level repeatable read read only",
            );
          await connection.verifySession(tx);
          const { rows } = await tx.query(identify);
          const row = rows?.[0];
          if (
            rows?.length !== 1 ||
            row.oid !== String(identity.oid) ||
            row.db !== "postgres" ||
            row.sessionUser !== identity.name ||
            row.currentUser !== identity.name ||
            row.readOnly !== reading ||
            row.narrow !== true ||
            row.usesSchema !== true ||
            row.createsSchema !== false ||
            row.readsAssignment !== reading ||
            row.readsConsumption !== reading ||
            row.readsAssignmentColumns !== reading ||
            row.readsConsumptionColumns !== reading ||
            row.writesTables !== false ||
            row.claims !== !reading ||
            typeof row.claimDefinition !== "string" ||
            hash(row.claimDefinition) !== pinnedDefinition
          )
            throw fail();
          return tx.query(statement, params);
        }),
    };
  };
  const ledger = createH0TicketLedgerCandidate({
    writer: adapter(claimant, binding.claimant, false),
    witness: adapter(witness, binding.witness, true),
  });
  return Object.freeze({
    ownerLedger: Object.freeze({
      readAssignment: ledger.readAssignment,
      consumeTicket: ledger.consumeTicket,
    }),
    receiptWitness: Object.freeze({ readConsumed: ledger.readConsumed }),
  });
}
