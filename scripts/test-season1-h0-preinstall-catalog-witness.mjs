import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { test } from "node:test";
import { createSeason1PreinstallCatalogWitness } from "./season1-h0-preinstall-catalog-witness.mjs";
const login = "world_v2_stage0_catalog_witness";
const definition = "fixture-only function body";
const ledger = "530cc4522fe42567d2308f7b514c62c40baf2c076b5171b68d0073cc0af9ed43";
const domain = "EconMindOS/season1-observer-preinstall-witness/v1\n";
const stamp = Date.parse("2026-12-10T15:48:00.000Z");
const expected = {
  state: "CATALOG_PREREQUISITES_ABSENT",
  ledger,
  targetSha256: "1".repeat(64),
  witnessPolicySha256: "2".repeat(64),
  installTicketId: "00000000-0000-4000-8000-000000000001",
  runSha256: "3".repeat(64),
  manifestSha256: "4".repeat(64),
  nativeApprovalSha256: "5".repeat(64),
};

function fixture({ identity = {}, snapshot = {}, stale = false, wrongKey = false, claim = {} } = {}) {
  const key = generateKeyPairSync("ed25519");
  const usedKey = wrongKey ? generateKeyPairSync("ed25519") : key;
  const calls = [];
  let millis = stamp;
  let txActive = false;
  const conn = {
    database: {
      async transaction(fn) {
        txActive = true;
        try {
          return await fn({
            async query(sql) {
              if (sql === "set transaction isolation level repeatable read read only") calls.push("readonly");
              else if (sql.includes("pg_get_functiondef")) {
                calls.push("identity");
                return { rows: [{ oid: "987", db: "postgres", sessionUser: login,
                  currentUser: login, readonly: true, narrow: true, definition, ...identity }] };
              } else {
                assert.equal(sql, "select season1_h0_witness.probe_catalog() as snapshot");
                calls.push("snapshot");
                return {rows: [{snapshot: {state: expected.state,ledger, targetSha256: expected.targetSha256,...snapshot}}]};
              }
            },
          });
        } finally { txActive = false; }
      },
    },
    async verifySession() { calls.push("tls"); },
  };
  const readBefore = createSeason1PreinstallCatalogWitness({
    connection: conn,
    enrollment: {
      login,
      oid: 987,
      witnessPolicySha256: expected.witnessPolicySha256,
      definitionSha256: createHash("sha256").update(definition).digest("hex"),
      publicKeyPem: key.publicKey.export({format:"pem",type:"spki"}),
    },
    async sign(bytes) {
      assert.equal(txActive, false);
      assert(bytes.toString().startsWith(domain));
      calls.push("sign");
      if (stale) millis += 60000;
      return sign(null, bytes, usedKey.privateKey).toString("base64url");
    },
    now: () => millis,
  });
  return { calls, read: () => readBefore({...expected, ...claim}) };
}
test("signs the fixed independent snapshot only after a verified read-only transaction", async () => {
  const f=fixture();
  const proof=await f.read();
  assert.deepEqual(proof.body, {...expected, observedAt:new Date(stamp).toISOString()});
  assert.deepEqual(f.calls, ["readonly","tls","identity","snapshot","sign"]);
});
for (const [name, change, calls] of [
  ["wrong enrolled session OID",{identity:{oid:"988"}},["readonly","tls","identity"]],
  ["non-readonly transaction",{identity:{readonly:false}},["readonly","tls","identity"]],
  ["changed helper definition",{identity:{definition:"different"}},["readonly","tls","identity"]],
  ["other target",{snapshot:{targetSha256:"6".repeat(64)}},["readonly","tls","identity","snapshot"]],
  ["extra data in probe",{snapshot:{note:"unexpected"}},["readonly","tls","identity","snapshot"]],
  ["unregistered intent policy",{claim:{witnessPolicySha256:"7".repeat(64)}},[]],
  ["wrong signer key",{wrongKey:true},["readonly","tls","identity","snapshot","sign"]],
  ["stale signature",{stale:true},["readonly","tls","identity","snapshot","sign"]],
]) test(name, async () => {
  const f=fixture(change);
  await assert.rejects(f.read, /SEASON1_H0_WITNESS_CATALOG_UNVERIFIED/u);
  assert.deepEqual(f.calls, calls);
});
