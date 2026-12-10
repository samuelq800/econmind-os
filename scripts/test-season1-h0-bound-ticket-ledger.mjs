/** Disposable PGlite only. A real SQL catalog test, not a live TLS test. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";
import { createBoundH0TicketLedger } from "./season1-h0-bound-ticket-ledger.mjs";

const [modulePath, ...extra] = process.argv.slice(2);
assert(modulePath && isAbsolute(modulePath) && extra.length === 0);
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
const ticket = {
  installTicketId: "00000000-0000-4000-8000-000000000001",
  runSha256: "a".repeat(64),
  manifestSha256: "b".repeat(64),
  nativeApprovalSha256: "c".repeat(64),
};
const intentSha256 = "d".repeat(64);
const fixtureClaimant = "h0_ticket_claim";
const fixtureWitness = "h0_ticket_witness";
const fail = /TICKET_SESSION_UNVERIFIED/u;

function sandboxSession(fixedRole) {
  assert([fixtureClaimant, fixtureWitness].includes(fixedRole));
  const recentSql = [];
  return {
    recentSql,
    database: {
      async transaction(work) {
        let stopped;
        const result = await db.transaction(async (tx) => {
          await tx.exec(`SET LOCAL SESSION AUTHORIZATION ${fixedRole}`);
          try {
            return await work({
              query(sql, params) {
                recentSql.push(sql);
                return tx.query(sql, params);
              },
            });
          } catch (error) {
            // Only the JS guard may be exercised as a negative case here.
            // No SQL errors or rejected claims may be hidden by this harness.
            assert.match(error.message, fail);
            stopped = error;
          } finally {
            await tx.exec("SET SESSION AUTHORIZATION postgres");
          }
        });
        if (stopped) throw stopped;
        return result;
      },
    },
    async verifySession(tx) {
      const { rows } = await tx.query("select session_user::text as login");
      assert.equal(rows[0].login, fixedRole);
    },
  };
}
try {
  await db.exec(
    await readFile(
      new URL("./fixtures/season1-h0-ticket-ledger.sql", import.meta.url),
      "utf8",
    ),
  );
  await db.exec(
    "alter role h0_ticket_claim login; alter role h0_ticket_witness login",
  );
  const { rows } = await db.query(
    "select rolname as name, oid::int as oid from pg_roles where rolname in ($1, $2)",
    [fixtureClaimant, fixtureWitness],
  );
  const { rows: definitions } = await db.query(
    "select pg_get_functiondef('season1_h0_ticket.claim(text,text,text,text)'::regprocedure) as definition",
  );
  const binding = {
    database: "postgres",
    claimant: rows.find((r) => r.name === fixtureClaimant),
    witness: rows.find((r) => r.name === fixtureWitness),
    claimDefinitionSha256: createHash("sha256")
      .update(definitions[0].definition)
      .digest("hex"),
  };
  const claimant = sandboxSession(fixtureClaimant);
  const witness = sandboxSession(fixtureWitness);
  const setup = { claimant, witness, binding };
  assert.throws(
    () => createBoundH0TicketLedger({ ...setup, witness: claimant }),
    fail,
  );
  const ledger = createBoundH0TicketLedger(setup);
  assert.equal(Object.hasOwn(ledger.receiptWitness, "consumeTicket"), false);
  await db.query(
    "insert into season1_h0_ticket.assignment values ($1, $2, $3, clock_timestamp() + interval '5 minutes')",
    [ticket.installTicketId, ticket.runSha256, intentSha256],
  );
  await assert.rejects(
    createBoundH0TicketLedger({
      ...setup,
      binding: { ...binding, claimDefinitionSha256: "1".repeat(64) },
    }).ownerLedger.consumeTicket(ticket),
    fail,
  );
  await assert.rejects(
    createBoundH0TicketLedger({
      ...setup,
      binding: { ...binding, witness: { ...binding.witness, oid: 1 } },
    }).ownerLedger.readAssignment(ticket.installTicketId),
    fail,
  );
  await db.exec(
    "grant select (ticket_id) on season1_h0_ticket.assignment to h0_ticket_claim",
  );
  await assert.rejects(ledger.ownerLedger.consumeTicket(ticket), fail);
  await db.exec(
    "revoke select (ticket_id) on season1_h0_ticket.assignment from h0_ticket_claim",
  );
  await db.exec(
    "grant execute on function season1_h0_ticket.claim(text,text,text,text) to h0_ticket_witness",
  );
  await assert.rejects(
    ledger.ownerLedger.readAssignment(ticket.installTicketId),
    fail,
  );
  await db.exec(
    "revoke execute on function season1_h0_ticket.claim(text,text,text,text) from h0_ticket_witness",
  );
  assert.equal(
    claimant.recentSql.some((v) =>
      v.startsWith("select season1_h0_ticket.claim"),
    ),
    false,
  );
  assert.deepEqual(
    await ledger.ownerLedger.readAssignment(ticket.installTicketId),
    {
      installTicketId: ticket.installTicketId,
      runSha256: ticket.runSha256,
      intentSha256,
    },
  );
  assert.equal(await ledger.ownerLedger.consumeTicket(ticket), true);
  assert.equal(await ledger.ownerLedger.consumeTicket(ticket), false);
  const { consumedAt, ...receipt } = await ledger.receiptWitness.readConsumed(
    ticket.installTicketId,
  );
  assert.deepEqual(receipt, ticket);
  assert.equal(new Date(consumedAt).toISOString(), consumedAt);
  assert(
    witness.recentSql.includes(
      "set transaction isolation level repeatable read read only",
    ),
  );
  console.log(
    "PASS: distinct session identity, exact catalog and privileges, single claim and independent receipt",
  );
} finally {
  await db.close();
}
