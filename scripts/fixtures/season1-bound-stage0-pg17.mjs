// Test-only. This fixture requires the disposable launcher's networkless
// container, pinned image and temporary private Unix socket.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { verifySeason1BoundSession } from "../season1-490-transport.mjs";
import { stage0BoundTicketServices } from "../season1-stage0-bound-ticket-services.mjs";

export async function boundLedgerFixture(
  container,
  driver,
  dispatch,
  run,
  brokerAllocates = false,
) {
  assert.match(container, /^stage0-bound-fixture-[0-9]+$/u);
  const [info] = JSON.parse(execFileSync("docker", ["inspect", container]));
  assert.equal(info.HostConfig.NetworkMode, "none");
  assert.equal(
    info.Config.Image,
    "postgres@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9",
  );
  const host = info.Mounts.find(
    (m) => m.Destination === "/var/run/postgresql",
  )?.Source;
  assert.match(host, /^\/tmp\/stage0-bound-private\.[a-zA-Z0-9]+\/socket$/u);
  const require = createRequire(path.resolve(driver, "package.json"));
  assert.equal(require("pg/package.json").version, "8.16.3");
  const clients = [];
  async function open(user) {
    const client = new (require("pg").Client)({
      host,
      user,
      database: "postgres",
      port: 5432,
      ssl: false,
      statement_timeout: 5000,
    });
    await client.connect();
    clients.push(client);
    return client;
  }
  const close = () => Promise.all(clients.map((c) => c.end()));
  try {
    const setup = await open("fixture_local_owner");
    const version = (await setup.query("show server_version_num")).rows[0]
      .server_version_num;
    assert.match(version, /^17/u);
    await setup.query(
      await readFile(
        new URL("./season1-h0-ticket-ledger.sql", import.meta.url),
        "utf8",
      ),
    );
    await setup.query(
      "alter role h0_ticket_allocate login; alter role h0_ticket_claim login; alter role h0_ticket_witness login; alter role h0_ticket_witness set default_transaction_read_only=on",
    );
    const allocator = await open("h0_ticket_allocate");
    const writer = await open("h0_ticket_claim");
    const rival = await open("h0_ticket_claim");
    const reader = await open("h0_ticket_witness");
    assert.equal(
      new Set([writer.processID, rival.processID, reader.processID]).size,
      3,
    );
    const roles = (
      await setup.query(
        "select rolname as name, oid::int as oid from pg_roles where rolname in ('h0_ticket_claim','h0_ticket_witness','h0_ticket_allocate')",
      )
    ).rows;
    const definition = (
      await setup.query(
        "select pg_get_functiondef('season1_h0_ticket.claim(text,text,text,text)'::regprocedure) as definition",
      )
    ).rows[0].definition;
    const binding = {
      database: "postgres",
      claimant: roles.find((r) => r.name === "h0_ticket_claim"),
      witness: roles.find((r) => r.name === "h0_ticket_witness"),
      claimDefinitionSha256: createHash("sha256")
        .update(definition)
        .digest("hex"),
    };
    const audited = [];
    function session(client, beforeCommit) {
      return {
        database: {
          async transaction(fn) {
            await client.query("begin");
            try {
              const result = await fn(client);
              if (beforeCommit) await beforeCommit();
              await client.query("commit");
              return result;
            } catch (e) {
              await client.query("rollback");
              throw e;
            }
          },
        },
        async verifySession(tx) {
          assert.equal(tx, client);
          const row = (
            await tx.query(
              "select pg_backend_pid() as pid, inet_server_addr() is null as local, current_user as active, session_user as login, current_setting('transaction_read_only') as ro",
            )
          ).rows[0];
          assert.equal(row.local, true);
          assert.equal(row.pid, client.processID);
          assert.equal(row.active, client.user);
          assert.equal(row.login, client.user);
          audited.push(row);
        },
      };
    }
    const claimant = session(writer),
      witness = session(reader);
    const make = (c = claimant, w = witness, b = binding) =>
      stage0BoundTicketServices({ claimant: c, witness: w, binding: b });
    const services = make();
    const assign = (id, runId) =>
      allocator.query(
        "insert into season1_h0_ticket.assignment values ($1,$2,$3,$4)",
        [id, runId, dispatch.intentSha256, dispatch.expiresAt],
      );
    if (!brokerAllocates) await assign(dispatch.installTicketId, run);
    await assert.rejects(
      allocator.query(
        "update season1_h0_ticket.assignment set run_digest=$1 where ticket_id=$2",
        ["9".repeat(64), dispatch.installTicketId],
      ),
      /permission denied/,
    );
    const other = {
      installTicketId: "00000000-0000-4000-8000-000000000018",
      runSha256: "1".repeat(64),
      manifestSha256: "2".repeat(64),
      nativeApprovalSha256: "3".repeat(64),
    };
    await assign(other.installTicketId, other.runSha256);
    const wrongRunClaim = await services.consumeTicket({
      ...other,
      runSha256: "4".repeat(64),
    });
    assert.equal(wrongRunClaim, false);
    // Hold the first successful transaction until PostgreSQL itself confirms
    // the second claimant backend is waiting on the same unique ticket.
    const locked = Promise.withResolvers(),
      release = Promise.withResolvers();
    const held = make(
      session(writer, async () => {
        locked.resolve();
        await release.promise;
      }),
    );
    const first = held.consumeTicket(other);
    await Promise.race([
      locked.promise,
      first.then(() => assert.fail("expected held transaction")),
    ]);
    const second = make(session(rival)).consumeTicket(other);
    let blocked = false;
    try {
      for (let i = 0; i < 100 && !blocked; i++) {
        blocked = (
          await setup.query(
            "select $1::int=any(pg_blocking_pids($2)) as blocked",
            [writer.processID, rival.processID],
          )
        ).rows[0].blocked;
        if (!blocked) await delay(10);
      }
    } finally {
      release.resolve();
    }
    assert.deepEqual(await Promise.all([first, second]), [true, false]);
    assert.equal(blocked, true);
    const otherReceipt = await services.readConsumed(other.installTicketId);
    assert.equal(otherReceipt.runSha256, other.runSha256);
    return {
      services,
      brokerSessions: {
        allocator: session(allocator),
        witness,
        ledger: {
          allocator: roles.find((r) => r.name === "h0_ticket_allocate"),
          witness: binding.witness,
        },
      },
      close,
      version,
      other,
      otherReceipt,
      audited,
      booleanVerifier: make(claimant, {
        ...witness,
        verifySession: async () => true,
      }),
      // The real TLS verifier must reject the Unix-socket session even with
      // the correct nonce, timeouts, login, database and backend PID.
      protectedTlsWitness: make(claimant, {
        ...witness,
        verifySession: async (tx) => {
          const nonce = "isolated-bound-ticket-test";
          await tx.query("set local lock_timeout='10s'");
          await tx.query("set local statement_timeout='1min'");
          await tx.query(
            "select set_config('econmind.season1_transport_nonce',$1,true)",
            [nonce],
          );
          return verifySeason1BoundSession(tx, {
            user: reader.user,
            database: "postgres",
            pid: reader.processID,
            nonce,
          });
        },
      }),
      wrongClaimant: make(witness, session(reader)),
      wrongWitness: make(claimant, session(writer)),
      swapped: make(witness, claimant),
      wrongOid: make(claimant, witness, {
        ...binding,
        witness: { ...binding.witness, oid: binding.witness.oid + 10000 },
      }),
      rowsFor: async (id) =>
        (
          await setup.query(
            "select count(*)::int as n from season1_h0_ticket.consumption where ticket_id=$1",
            [id],
          )
        ).rows[0].n,
    };
  } catch (e) {
    await close();
    throw e;
  }
}
