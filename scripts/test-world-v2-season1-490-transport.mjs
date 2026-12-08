import assert from "node:assert/strict";
import { rootCertificates } from "node:tls";
import { test } from "node:test";
import {
  season1PoolOptions,
  season1TlsOptions,
  validateSeason1Transport,
} from "./season1-490-transport.mjs";
import { season1SimulationSource as fixed } from "./world-v2-season1-490-install-review.mjs";

const direct = {
  mode: "direct",
  host: fixed.tlsHost,
  port: "5432",
  projectRef: fixed.projectRef,
  database: fixed.database,
};
const session = {
  ...direct,
  mode: "supavisor-session",
  host: "aws-42-us-test-1.pooler.supabase.com",
};

test("a single route must bind the fixed project, database and session port", () => {
  assert.deepEqual(validateSeason1Transport(session, fixed), session);
  assert.deepEqual(validateSeason1Transport(direct, fixed), direct);
  for (const route of [
    null,
    { ...session, port: "6543" },
    { ...session, projectRef: "different-project" },
    { ...session, database: "different_database" },
    { ...session, mode: "transaction" },
    { ...session, host: fixed.tlsHost },
    { ...session, host: session.host + ".example.test" },
    { ...session, host: `postgres://${session.host}` },
    { ...session, fallback: direct },
    { ...session, ssl: false },
  ]) {
    assert.throws(
      () => validateSeason1Transport(route, fixed),
      /SEASON1_DATABASE_TRANSPORT_UNVERIFIED/u,
    );
  }
});

test("pooler TLS requires the pinned Supabase root even when system CAs exist", () => {
  for (const pem of [undefined, "not a PEM", rootCertificates[0]]) {
    assert.throws(
      () => season1TlsOptions(session, pem),
      /SEASON1_DATABASE_TRUST_ANCHOR_UNVERIFIED/u,
    );
  }
  assert.deepEqual(season1TlsOptions(direct), {
    servername: fixed.tlsHost,
    rejectUnauthorized: true,
  });
});

test("database options do not accept weak TLS, alternate login or a startup options string", () => {
  const options = season1PoolOptions(
    direct,
    fixed,
    "isolated_reader",
    "fixture",
  );
  assert.equal(options.ssl.rejectUnauthorized, true);
  assert.equal(options.ssl.servername, fixed.tlsHost);
  assert.equal(options.user, "isolated_reader");
  assert.equal(options.host, fixed.tlsHost);
  assert.equal(options.options, undefined);
  assert.equal(options.connectionString, undefined);
  for (const user of [
    "postgres",
    "service_role",
    "world_v2_admission_release",
    `isolated_reader.${fixed.projectRef}`,
    "reader@project",
  ]) {
    assert.throws(
      () => season1PoolOptions(session, fixed, user, "fixture"),
      /SEASON1_DATABASE_LOGIN_UNVERIFIED/u,
    );
  }
});

test("a changed backend or lost session settings stops initialization", async () => {
  const { onConnect } = season1PoolOptions(
    direct,
    fixed,
    "isolated_reader",
    "fixture",
  );
  let nonce;
  const client = {
    async query(sql, values) {
      if (sql.startsWith("set ")) return {};
      if (values.length === 1) {
        [nonce] = values;
        return { rows: [{ pid: 123 }] };
      }
      assert.deepEqual(values, ["isolated_reader", fixed.database, nonce, 123]);
      return { rows: [{ matched: false }] };
    },
  };
  await assert.rejects(
    onConnect(client),
    /SEASON1_DATABASE_SESSION_UNVERIFIED/u,
  );
});
