import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { realpathSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { mock, test } from "node:test";

// Every single database connection below is a process-local synthetic mock.
// The actual source imports are used; no network, host or database is used.
const envKeys = [
  "RECOVERY_RELEASE_PASSWORD",
  "PREOPEN_RELEASE_PASSWORD",
  "SUPABASE_ACCESS_TOKEN",
  "RECOVERY_FACT_PASSWORD",
  "RECOVERY_STATE_PASSWORD",
];
const worldId = "WORLD_POSTWAR_GCU_OPENING_20261029_V1";
const intent = () => ({
  worldId,
  registrationRef: "TEST_PREOPEN_REG",
  holderId: "TEST_HOLDER",
  authorityUntil: new Date(Date.now() + 3600000).toISOString(),
});
const stamp = "2026-12-31T00:00:00.000000Z";
let clients = [],
  scenario = {},
  pinned = intent();
const at = (ms) => new Date(ms).toISOString();
const renewedAt = () => (scenario.renewedAt ??= Date.now() - 50);
class FakeClient extends EventEmitter {
  constructor(config) {
    super();
    this.config = config;
    this.login = config.user.split(".")[0];
    this.roleKey = this.login.split("_").at(-1);
    this.connection = new EventEmitter();
    this.saslSession = null;
    this.pid = scenario.samePid ? 100 : 100 + clients.length;
    this.oid = String(this.pid + 300);
    this.ro = false;
    this.identityCalls = 0;
    this.closed = false;
    this.queries = [];
    clients.push(this);
  }
  _handleAuthSASL() {}
  _handleAuthSASLFinal() {}
  _handleAuthCleartextPassword() {}
  _handleAuthMD5Password() {}
  async connect() {
    if (scenario.nonScram === this.roleKey) return;
    this.connection.emit("authenticationSASL");
    this.connection.emit("authenticationSASLFinal");
  }
  async query(text, params = []) {
    this.queries.push({ text, params });
    if (text.startsWith("set statement_timeout=")) {
      this.ro = text.endsWith("on");
      return { rows: [] };
    }
    if (text.startsWith("select set_config(")) {
      this.nonce = params[0];
      return { rows: [] };
    }
    if (text.startsWith("select session_user")) {
      ++this.identityCalls;
      let pid = this.pid;
      if (scenario.backendDrift === this.roleKey && this.identityCalls > 1)
        pid++;
      return {
        rows: [
          {
            login: this.login,
            effective: this.login,
            auth: "scram-sha-256:" + this.login,
            isolation: "read committed",
            role: "none",
            ro: this.ro ? "on" : "off",
            pid,
            backend: stamp,
            server:
              scenario.serverDrift === this.roleKey
                ? "2026-12-31T00:00:01.000000Z"
                : stamp,
            nonce: this.nonce,
            statement_timeout: "5500ms",
            lock_timeout: "2s",
            oid: this.oid,
            allowed: true,
            scoped: scenario.scopeFail !== this.roleKey,
          },
        ],
      };
    }
    if (text.startsWith("with actual as materialized")) {
      assert.equal(params.at(-1), worldId);
      assert.equal(params[7], "on");
      assert.equal(
        this.roleKey === "fact"
          ? text.includes("read_preopen_epoch_fact($9)")
          : text.includes("read_preopen_epoch_current($9)"),
        true,
      );
      if (scenario.noRows === this.roleKey) return { rows: [] };
      const renew = renewedAt();
      const r = {
        session_bound: scenario.guardFailed !== this.roleKey,
        registration_ref: scenario.wrongRegistration
          ? "OTHER_REG"
          : pinned.registrationRef,
        revision: "0",
        holder_id: scenario.wrongHolder ? "OTHER_HOLDER" : pinned.holderId,
        fencing_token: "1",
        acquired: at(renew - (scenario.firstIssued ? 0 : 1000)),
        renewed: at(renew),
        expiry: at(renew + 30000),
      };
      if (this.roleKey === "fact") r.ordinal = scenario.firstIssued ? "1" : "2";
      else {
        r.observed = at(Date.now() - (scenario.stale ? 6000 : 0));
        r.revoked = Boolean(scenario.revoked);
        if (scenario.skew) r.expiry = at(renew + 29999);
      }
      return { rows: [r] };
    }
    throw Error("TEST_UNEXPECTED_QUERY");
  }
  async end() {
    this.closed = true;
  }
}
const pg = pathToFileURL(
  realpathSync(
    fileURLToPath(
      new URL(
        "../../scripts/preopen-recovery/node_modules/pg/esm/index.mjs",
        import.meta.url,
      ),
    ),
  ),
);
mock.module(pg.href, { exports: { Client: FakeClient } });
const { openCurrentPreopenLeaseReader, sessions } =
  await import("../../scripts/preopen-recovery/session.mjs");
function reset(changes = {}) {
  for (const key of envKeys) delete process.env[key];
  process.env.RECOVERY_FACT_PASSWORD = "synthetic-no-network";
  process.env.RECOVERY_STATE_PASSWORD = "synthetic-no-network";
  clients = [];
  scenario = changes;
  pinned = intent();
}
const closed = () => assert(clients.every((x) => x.closed));
test("exact two fixed read-only SCRAM identities, one fresh same-world renewal, no writer capability", async () => {
  reset();
  const reader = await openCurrentPreopenLeaseReader(pinned, 1000);
  assert.deepEqual(Object.keys(reader).sort(), ["close", "observe"]);
  assert.deepEqual(
    clients.map((c) => c.roleKey),
    ["fact", "state"],
  );
  assert(
    clients.every(
      (c) =>
        c.config.port === 5432 &&
        c.config.ssl.rejectUnauthorized === true &&
        c.ro,
    ),
  );
  const result = await reader.observe();
  assert.equal(result.lease.ordinal, "2");
  assert.equal(result.lease.registration_ref, pinned.registrationRef);
  assert.equal(
    result.classification,
    "CURRENT_PREOPEN_LEASE_READONLY_NOT_C_AUTHORITY",
  );
  assert.deepEqual(
    [result.canRegister, result.canIssue, result.canStart],
    [false, false, false],
  );
  assert(
    Object.isFrozen(result) &&
      Object.isFrozen(result.leaseRows) &&
      Object.isFrozen(result.lease),
  );
  assert(
    clients.every(
      (c) => !c.queries.some((q) => q.text.includes("register_preopen_epoch")),
    ),
  );
  closed();
  await assert.rejects(reader.observe(), /READER_OBSERVATION_USED/);
});
test("fixed intent and credentials reject before any session is opened", async () => {
  for (const bad of [
    { ...intent(), worldId: "WRONG_WORLD" },
    { ...intent(), registrationRef: "bad" },
    { ...intent(), holderId: "bad holder" },
    { ...intent(), authorityUntil: at(Date.now() + 100) },
    { ...intent(), extra: "value" },
  ]) {
    reset();
    await assert.rejects(openCurrentPreopenLeaseReader(bad, 1000));
    assert.equal(clients.length, 0);
  }
  for (const budget of [999, 27001, 1000.5]) {
    reset();
    await assert.rejects(
      openCurrentPreopenLeaseReader(pinned, budget),
      /READER_INTENT/,
    );
    assert.equal(clients.length, 0);
  }
  for (const key of envKeys) {
    reset();
    if (key.endsWith("FACT_PASSWORD") || key.endsWith("STATE_PASSWORD"))
      delete process.env[key];
    else process.env[key] = "synthetic-prohibited";
    await assert.rejects(
      openCurrentPreopenLeaseReader(pinned, 1000),
      /READER_CREDENTIAL_SCOPE/,
    );
    assert.equal(clients.length, 0);
  }
});
test("failed auth, scoped identity, shared PID or server drift closes both without observation", async () => {
  for (const [sc, err] of [
    [{ nonScram: "state" }, /SCRAM_FRONTEND/],
    [{ scopeFail: "fact" }, /SCRAM/],
    [{ samePid: true }, /DISTINCT_SESSIONS/],
    [{ serverDrift: "state" }, /READER_SERVER_DRIFT/],
  ]) {
    reset(sc);
    await assert.rejects(openCurrentPreopenLeaseReader(pinned, 1000), err);
    assert(
      clients.every(
        (c) => !c.queries.some((q) => q.text.startsWith("with actual")),
      ),
    );
    closed();
  }
});
test("backend drift, missing guarded rows, wrong registration/holder, revoked, stale, skew and short lease close without retry", async () => {
  for (const [sc, err, budget = 1000] of [
    [{ backendDrift: "state" }, /RECONNECTED/],
    [{ noRows: "fact" }, /READ_SESSION_DRIFT/],
    [{ guardFailed: "state" }, /READ_SESSION_DRIFT/],
    [{ wrongRegistration: true }, /LEASE/],
    [{ wrongHolder: true }, /LEASE/],
    [{ revoked: true }, /DUAL_READ/],
    [{ firstIssued: true }, /READER_RENEWAL_REQUIRED/],
    [{ stale: true }, /LEASE_TIME/],
    [{ skew: true }, /DUAL_READ/],
    [{ renewedAt: Date.now() - 15000 }, /READER_LEASE_BUDGET/, 15000],
  ]) {
    reset(sc);
    const reader = await openCurrentPreopenLeaseReader(pinned, budget);
    await assert.rejects(reader.observe(), err);
    closed();
    await assert.rejects(reader.observe(), /READER_OBSERVATION_USED/);
    assert(
      clients.every(
        (c) =>
          c.queries.filter((q) => q.text.startsWith("with actual")).length <= 1,
      ),
    );
  }
});
test("original B entry still opens its original three roles with unchanged public surface", async () => {
  reset();
  process.env.RECOVERY_RELEASE_PASSWORD = "synthetic-no-network";
  const db = await sessions();
  assert.deepEqual(
    clients.map((c) => c.roleKey),
    ["release", "fact", "state"],
  );
  assert.deepEqual(
    clients.map((c) => c.ro),
    [false, true, true],
  );
  assert.deepEqual(Object.keys(db).sort(), [
    "close",
    "linkQuery",
    "probe",
    "read",
    "register",
  ]);
  await db.probe();
  await db.close();
  closed();
});
