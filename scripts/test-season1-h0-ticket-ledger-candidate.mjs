/** Disposable PGlite only; accepts a local module path, never a database URL. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";
import { createH0TicketLedgerCandidate } from "./season1-h0-ticket-ledger-candidate.mjs";

const [pgliteModule, ...extra] = process.argv.slice(2);
assert.ok(pgliteModule && isAbsolute(pgliteModule) && extra.length === 0);
const { PGlite } = await import(pathToFileURL(pgliteModule).href);
const db = new PGlite();
const setup = await readFile(
  new URL("./fixtures/season1-h0-ticket-ledger.sql", import.meta.url),
  "utf8",
);
const ticket = {
  installTicketId: "00000000-0000-4000-8000-000000000001",
  runSha256: "a".repeat(64),
  manifestSha256: "b".repeat(64),
  nativeApprovalSha256: "c".repeat(64),
};
const expiredId = "00000000-0000-4000-8000-000000000002";
const intentSha256 = "d".repeat(64);
const lostAckTicket = {
  ...ticket,
  installTicketId: "00000000-0000-4000-8000-000000000003",
  runSha256: "9".repeat(64),
};

async function withDatabaseRole(role, check) {
  // These role names are fixed by the test, not supplied outside it.
  await db.exec(`SET ROLE ${role}`);
  try {
    return await check();
  } finally {
    await db.exec("RESET ROLE");
  }
}
const handle = () => ({ query: db.query.bind(db) });
const ledger = createH0TicketLedgerCandidate({
  writer: handle(),
  witness: handle(),
});
try {
  await db.exec(setup);
  await assert.rejects(() => ledger.consumeTicket({}), /UNVERIFIED/u);
  await withDatabaseRole("h0_ticket_allocate", async () => {
    const insert =
      "INSERT INTO season1_h0_ticket.assignment VALUES ($1, $2, $3, clock_timestamp() + $4::interval)";
    await db.query(insert, [
      ticket.installTicketId,
      ticket.runSha256,
      intentSha256,
      "2 minutes",
    ]);
    await db.query(insert, [
      expiredId,
      "e".repeat(64),
      intentSha256,
      "-2 minutes",
    ]);
    await db.query(insert, [
      lostAckTicket.installTicketId,
      lostAckTicket.runSha256,
      intentSha256,
      "2 minutes",
    ]);
    await assert.rejects(
      () => db.query("DELETE FROM season1_h0_ticket.assignment"),
      /permission denied/u,
    );
  });
  await withDatabaseRole("h0_ticket_claim", async () => {
    assert.equal(
      await ledger.consumeTicket({ ...ticket, runSha256: "f".repeat(64) }),
      false,
    );
    assert.equal(
      await ledger.consumeTicket({
        ...ticket,
        installTicketId: expiredId,
        runSha256: "e".repeat(64),
      }),
      false,
    );
    assert.equal(await ledger.consumeTicket(ticket), true);
    assert.equal(
      await ledger.consumeTicket({ ...ticket, manifestSha256: "f".repeat(64) }),
      false,
    );
    await assert.rejects(
      () => ledger.readConsumed(ticket.installTicketId),
      /permission denied/u,
    );
    const lostAckWriter = {
      async query(sql, parameters) {
        await db.query(sql, parameters);
        throw new Error("fixture lost acknowledgement after statement commit");
      },
    };
    const ambiguous = createH0TicketLedgerCandidate({
      writer: lostAckWriter,
      witness: handle(),
    });
    await assert.rejects(
      () => ambiguous.consumeTicket(lostAckTicket),
      /lost acknowledgement/u,
    );
    assert.equal(await ledger.consumeTicket(lostAckTicket), false);
  });
  await withDatabaseRole("h0_ticket_witness", async () => {
    assert.deepEqual(await ledger.readAssignment(ticket.installTicketId), {
      installTicketId: ticket.installTicketId,
      runSha256: ticket.runSha256,
      intentSha256,
    });
    const receipt = await ledger.readConsumed(ticket.installTicketId);
    assert.equal(
      new Date(receipt.consumedAt).toISOString(),
      receipt.consumedAt,
    );
    const { consumedAt, ...binding } = receipt;
    assert.deepEqual(binding, ticket);
    assert.ok(Date.parse(consumedAt) <= Date.now());
    assert.equal(await ledger.readConsumed(expiredId), null);
    const lostAckReceipt = await ledger.readConsumed(
      lostAckTicket.installTicketId,
    );
    assert.equal(lostAckReceipt.runSha256, lostAckTicket.runSha256);
    assert.equal(lostAckReceipt.manifestSha256, lostAckTicket.manifestSha256);
    assert.equal(
      lostAckReceipt.nativeApprovalSha256,
      lostAckTicket.nativeApprovalSha256,
    );
    await assert.rejects(
      () => ledger.consumeTicket(ticket),
      /permission denied/u,
    );
  });
  console.log(
    "PASS: wrong run and expired ticket denied; repeat does not overwrite; distinct privileges, lost-ack claim and independent readback verified in disposable PGlite",
  );
} finally {
  await db.close();
}
