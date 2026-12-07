/** One fresh, loopback-only PostgreSQL 17 container. Never uses release credentials. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { generateKeyPairSync, sign } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  digest,
  hash,
  season1ReviewFixture,
} from "./fixtures/world-v2-season1-490-evidence.mjs";
import { runSeason1ProtectedOperation } from "./run-world-v2-season1-490.mjs";
import {
  renderSeason1InstallBroker,
  season1CatalogSql,
  season1BrokerIdentitySql,
} from "./season1-490-install-broker.mjs";
import {
  loadSeason1SimulationExecutionSource,
  season1SimulationSource,
} from "./world-v2-season1-490-install-review.mjs";

const root = process.env.WORLD_V2_RELEASE_SOURCE_ROOT;
const seedPath = process.env.SEASON1_FIXTURE_SEED;
const fixtureContainer = process.env.SEASON1_FIXTURE_CONTAINER;
assert.match(fixtureContainer ?? "", /^econmind-os-490-entry-[a-z0-9-]+$/u);
const inspect = (format) =>
  execFileSync("docker", ["inspect", "--format", format, fixtureContainer], {
    encoding: "utf8",
  }).trim();
assert.equal(
  inspect('{{index .Config.Labels "purpose"}}'),
  "econmind-490-disposable",
);
assert.equal(
  inspect("{{.Config.Image}}"),
  "postgres@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9",
);
const endpoint = execFileSync(
  "docker",
  ["port", fixtureContainer, "5432/tcp"],
  { encoding: "utf8" },
).trim();
assert.match(endpoint, /^127\.0\.0\.1:[0-9]+$/u);
const port = Number(endpoint.split(":")[1]);

const revision = "86d258f14aa0da1b6c1237ebcc19f2ac926902ef";
const source = await loadSeason1SimulationExecutionSource(root, revision);
const load = (file) => import(pathToFileURL(path.join(root, file)).href);
const { canonicalSerialize } = await load("packages/core/dist/index.js");
const { PostgresSqlDatabase } = await load(
  "apps/world-worker/dist/persistence/postgres-sql-database.js",
);
const { SEASON1_SIMULATION_IMPORT_SIGNATURE_DOMAIN } = await load(
  "apps/world-worker/dist/admission/season1-opening-simulation-import.js",
);
const { Pool } = createRequire(path.join(root, "package.json"))("pg");
const createPool = (user) =>
  new Pool({
    host: "127.0.0.1",
    port,
    database: "postgres",
    user,
    ssl: false,
    max: 1,
    options: "-c statement_timeout=90000 -c lock_timeout=10000",
  });
const admin = createPool("postgres");
const installer = "simulation_install_test";
const reader = "simulation_reader_test";
const publisher = "world_v2_opening_admission_simulation_ci";
const operationRoles = { installer, reader, publisher };
const fixed = season1SimulationSource;
const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const issuer = {
  keyId: "ISOLATED_KEY",
  ownerIdentity: "ISOLATED_OWNER",
  publicKeyPem: publicKey.export({ type: "spki", format: "pem" }),
};
const now = Date.now();
const expiresAt = new Date(now + 600_000).toISOString();
const outerDomain = "EconMindOS/season1-490-protected-execution/v1\n";
const signWithFixtureKey = (domain, bytes) =>
  sign(null, Buffer.from(domain + bytes), privateKey).toString("base64url");
const value = async (db, query) =>
  Object.values((await db.query(query)).rows[0])[0];
const catalog = (db) => value(db, season1CatalogSql);
const sessions = [];
async function connect(kind, role) {
  assert.equal(role, operationRoles[kind]);
  const pool = createPool(role);
  sessions.push([kind, role]);
  return { database: new PostgresSqlDatabase(pool), close: () => pool.end() };
}
const nestedError = (pattern) => (err) =>
  pattern.test(err.cause?.message ?? err.message);

let brokerSha256 = "a".repeat(64);
function evidence(
  operation,
  targetSha256,
  catalogSha256,
  postInstallCatalogSha256,
  importManifest = null,
) {
  const e = season1ReviewFixture(root, source, fixed.reviewedHead);
  const installing = operation === "install";
  const receipt = { ...e.target };
  delete receipt.targetReceiptSha256;
  Object.assign(receipt, {
    targetSha256,
    catalogSha256: installing ? catalogSha256 : postInstallCatalogSha256,
    catalogState: installing
      ? "EXACT_READY_FOR_ORDERED_INSTALL"
      : "EXACT_INSTALLED_FOR_IMPORT",
    proposals: source.candidate.steps.map(({ id }) => ({
      id,
      state: installing ? "ABSENT" : "INSTALLED_EXACT",
    })),
  });
  receipt.transaction.sha256 = hash(source.bodies.join("\n"));
  receipt.transaction.expectedPostInstallCatalogSha256 =
    postInstallCatalogSha256;
  const targetReceiptSha256 = digest(receipt);
  Object.assign(e.manifest, {
    purpose: installing
      ? "INSTALL_SEASON1_SIMULATION_SCHEMA_ONLY"
      : "IMPORT_SEASON1_SIMULATION_SOURCE_ONLY",
    targetSha256,
    catalogSha256,
    postInstallCatalogSha256,
    targetReceiptSha256,
    renderedTransactionSha256: receipt.transaction.sha256,
    expiresAt,
  });
  const manifestSha256 = digest(e.manifest);
  Object.assign(e.registration, {
    authorizedManifestSha256: manifestSha256,
    issuer,
    publisherRole: publisher,
    registeredNode: "ISOLATED_NODE",
    buildRef: "ISOLATED_BUILD",
  });
  e.os.run.display_title = `Season 1 490 ${installing ? "installation" : "import"} ${manifestSha256}`;
  const authorization = {
    schemaVersion: "season1-490-execution-authorization-v1",
    operation,
    manifestSha256,
    sourceCommit: revision,
    environmentId: String(e.manifest.environmentId),
    runId: String(e.os.run.id),
    targetSha256,
    brokerSha256,
    importManifestSha256: installing ? null : hash(importManifest),
    reference: installing ? null : "ISOLATED_EXACT",
    expiresAt,
  };
  const { manifest } = e;
  return {
    sourceRoot: root,
    registration: e.registration,
    world: e.world,
    os: e.os,
    operation,
    connect,
    bundle: {
      manifest,
      target: { ...receipt, targetReceiptSha256 },
      authorization,
      signature: signWithFixtureKey(
        outerDomain,
        canonicalSerialize(authorization),
      ),
      importManifest,
    },
  };
}

try {
  assert.match(await value(admin, "show server_version"), /^17\./u);
  assert.equal(await value(admin, "select to_regnamespace('world_v2')"), null);
  await admin.query(
    "create role anon nologin; create role authenticated nologin; create schema storage; create table storage.objects(bucket_id text)",
  );
  for (const migration of source.baseline.migrations) {
    const body = await readFile(path.join(root, migration.path));
    assert.equal(hash(body), migration.sha256);
    await admin.query(body.toString("utf8"));
    await admin.query(
      "insert into world_v2.schema_release(migration_id,artifact_sha256,source_repo_commit,release_order) values($1,$2,$3,$4)",
      [
        migration.migration_id,
        migration.sha256,
        migration.artifact_source_commit,
        migration.release_order,
      ],
    );
  }
  await admin.query(`create role ${installer} login; create role ${reader} login; create role ${publisher} login;
    grant usage on schema world_v2 to ${installer}, ${reader}, ${publisher};`);
  {
    const seedBytes = await readFile(seedPath, "utf8");
    assert.equal(
      hash(seedBytes),
      "835f9ec096746e3bc8f8cd1a7235fc7a2af0daee06d4ceeedff1fdff99d0262f",
    );
    const { fingerprint, ...seed } = JSON.parse(seedBytes);
    const payload = JSON.stringify(seed);
    assert.equal(
      `sha256:${hash(`SHA-256\n${payload}`)}`,
      fixed.seedFingerprint,
    );
    assert.equal(fingerprint, fixed.seedFingerprint);
    assert.equal(seed.worldId, fixed.worldId);
    assert.equal(seed.seedId, fixed.seedId);
    await admin.query("insert into world_v2.world_head(world_id) values($1)", [
      fixed.worldId,
    ]);
    await admin.query(
      `insert into world_v2.opening_seed
      (world_id,seed_id,opening_world_version,replay_binding,canonical_payload,seed_fingerprint,bootstrapped_at_real)
      values ($1,$2,0,$3,$4,$5,clock_timestamp())`,
      [
        seed.worldId,
        seed.seedId,
        canonicalSerialize(seed.replayBinding),
        payload,
        fingerprint,
      ],
    );
  }
  const targetSha256 = await value(
    admin,
    `select encode(sha256(convert_to(jsonb_build_array(
    system_identifier::text,current_database(),(select oid::text from pg_database where datname=current_database())
    )::text,'UTF8')),'hex') from pg_control_system()`,
  );
  const calc = await admin.connect();
  let catalogSha256, postInstallCatalogSha256;
  try {
    await calc.query("begin");
    await calc.query("set local search_path=pg_catalog");
    catalogSha256 = await catalog(calc);
    for (const body of source.bodies) await calc.query(body);
    postInstallCatalogSha256 = await catalog(calc);
  } finally {
    await calc.query("rollback");
    calc.release();
  }
  assert.notEqual(catalogSha256, postInstallCatalogSha256);
  assert.equal(
    await value(
      admin,
      "select to_regclass('world_v2.opening_seed_simulation_source')",
    ),
    null,
  );
  let install = evidence(
    "install",
    targetSha256,
    catalogSha256,
    postInstallCatalogSha256,
  );
  const binding = {
    ...install.bundle.manifest,
    manifestSha256: install.registration.authorizedManifestSha256,
  };

  // Force a post-DDL failure first. No proposal or ledger rows may survive.
  const wrong = await renderSeason1InstallBroker({
    sourceRoot: root,
    revision,
    binding: { ...binding, postInstallCatalogSha256: "f".repeat(64) },
  });
  await admin.query(wrong.program);
  await admin.query(
    `grant execute on function world_v2.install_season1_simulation_schema(text,text) to ${installer}`,
  );
  const scopedInstaller = createPool(installer);
  try {
    await assert.rejects(
      scopedInstaller.query(
        "select world_v2.install_season1_simulation_schema($1,$2)",
        [binding.manifestSha256, targetSha256],
      ),
      /SEASON1_POST_INSTALL_CATALOG_CONFLICT/u,
    );
  } finally {
    await scopedInstaller.end();
  }
  assert.equal(
    await value(admin, "select count(*)::int from world_v2.schema_release"),
    23,
  );
  assert.equal(
    await value(
      admin,
      "select to_regclass('world_v2.opening_seed_simulation_source')",
    ),
    null,
  );
  assert.equal(
    await value(admin, "select to_regrole('world_v2_admission_owner')"),
    null,
  );
  await admin.query(
    "drop function world_v2.install_season1_simulation_schema(text,text),world_v2.audit_season1_simulation_schema()",
  );

  const provision = await renderSeason1InstallBroker({
    sourceRoot: root,
    revision,
    binding,
  });
  assert.equal(
    provision.transactionSha256,
    install.bundle.manifest.renderedTransactionSha256,
  );
  await admin.query(provision.program);
  await admin.query(`grant execute on function world_v2.install_season1_simulation_schema(text,text) to ${installer};
    grant execute on function world_v2.audit_season1_simulation_schema() to ${reader};`);

  brokerSha256 = await value(admin, season1BrokerIdentitySql);
  assert.match(brokerSha256, /^[a-f0-9]{64}$/u);
  install = evidence(
    "install",
    targetSha256,
    catalogSha256,
    postInstallCatalogSha256,
  );

  await assert.rejects(
    runSeason1ProtectedOperation({
      ...install,
      bundle: { ...install.bundle, signature: "bad" },
    }),
    /SEASON1_TRUSTED_EXECUTION_SIGNATURE_INVALID/u,
  );
  assert.equal(sessions.length, 0);
  const signedWrongTarget = evidence(
    "install",
    "0".repeat(64),
    catalogSha256,
    postInstallCatalogSha256,
  );
  await assert.rejects(
    runSeason1ProtectedOperation(signedWrongTarget),
    nestedError(/SEASON1_INSTALL_BINDING_DENIED/u),
  );
  assert.equal(sessions.filter(([kind]) => kind === "publisher").length, 0);
  assert.equal(
    await value(admin, "select count(*)::int from world_v2.schema_release"),
    23,
  );
  const pretendReader = await connect("installer", installer);
  try {
    await assert.rejects(
      runSeason1ProtectedOperation({
        ...install,
        connect: (kind, role) =>
          kind === "reader" ? pretendReader : connect(kind, role),
      }),
      nestedError(/permission denied/u),
    );
  } finally {
    await pretendReader.close().catch(() => {});
  }
  assert.equal(
    await value(admin, "select count(*)::int from world_v2.schema_release"),
    23,
  );
  assert.equal(
    (await runSeason1ProtectedOperation(install)).disposition,
    "INSTALLED",
  );
  assert.equal(
    (await runSeason1ProtectedOperation(install)).disposition,
    "ALREADY_INSTALLED",
  );
  assert.equal(
    await value(admin, "select count(*)::int from world_v2.schema_release"),
    26,
  );

  // Only the fixture registrar enrolls the operation-specific existing World
  // functions and seeds its independently signed import permit.
  await admin.query(`grant execute on function world_v2.read_season1_simulation_permit(text),
    world_v2.import_season1_simulation_source(text,text,text) to ${publisher};
    grant execute on function world_v2.read_season1_simulation_source(text) to ${reader};`);
  const purpose = "IMPORT_SEASON1_SIMULATION_SOURCE_ONLY";
  const importBinding = {
    schemaVersion: "season1-simulation-release-v1",
    purpose,
    worldId: fixed.worldId,
    seedId: fixed.seedId,
    seedFingerprint: fixed.seedFingerprint,
    conversionManifestSha256: fixed.conversionManifestSha256,
    dataSha256: fixed.dataSha256,
    targetSha256,
    publisherRole: publisher,
    readerRole: reader,
    commit: revision,
    projectRef: fixed.projectRef,
    registeredNode: "ISOLATED_NODE",
    buildRef: "ISOLATED_BUILD",
    rollbackRef: binding.rollbackRef,
  };
  const importManifest = canonicalSerialize(importBinding);
  const write = evidence(
    "import",
    targetSha256,
    catalogSha256,
    postInstallCatalogSha256,
    importManifest,
  );
  await assert.rejects(
    runSeason1ProtectedOperation(write),
    nestedError(/PERMIT_REQUIRED/u),
  );
  const authorization = canonicalSerialize({
    schemaVersion: "season1-simulation-import-authorization-v1",
    purpose,
    reference: "ISOLATED_EXACT",
    worldId: fixed.worldId,
    seedId: fixed.seedId,
    seedFingerprint: fixed.seedFingerprint,
    conversionManifestSha256: fixed.conversionManifestSha256,
    dataSha256: fixed.dataSha256,
    releaseManifestSha256: hash(importManifest),
    targetSha256,
    readerRole: reader,
    publisherRole: publisher,
    keyId: issuer.keyId,
    ownerIdentity: issuer.ownerIdentity,
    issuedAtReal: new Date(now - 5_000).toISOString(),
    expiresAtReal: expiresAt,
  });
  const registrar = await admin.connect();
  try {
    await registrar.query("begin; set local role world_v2_admission_release");
    await registrar.query(
      "insert into world_v2.season1_simulation_permit(reference,canonical_authorization,signature_base64url) values($1,$2,$3)",
      [
        "ISOLATED_EXACT",
        authorization,
        signWithFixtureKey(
          SEASON1_SIMULATION_IMPORT_SIGNATURE_DOMAIN,
          authorization,
        ),
      ],
    );
    await registrar.query("commit");
  } finally {
    registrar.release();
  }
  const result = await runSeason1ProtectedOperation(write);
  assert.equal(result.disposition, "IMPORTED");
  assert.equal(
    (await runSeason1ProtectedOperation(write)).disposition,
    "ALREADY_IMPORTED",
  );
  const expected = source.simulationJsonl
    .trimEnd()
    .split("\n")
    .map((line) => [JSON.parse(line).recordId, hash(line)]);
  assert.deepEqual(result.records, expected);
  assert.equal(
    new Set(result.records.map(([key]) => key.split(":")[0])).size,
    70,
  );
  assert.equal(result.dataSha256, fixed.dataSha256);
  const state = await value(
    admin,
    `select json_build_array(
    (select count(*)::int from world_v2.opening_seed_simulation_source),
    (select cardinality(string_to_array(rtrim(rows_jsonl,chr(10)),chr(10))) from world_v2.opening_seed_simulation_source),
    (select count(*)::int from world_v2.runtime_opening_admission),
    (select count(*)::int from world_v2.runtime_read_seat),
    (select count(*)::int from world_v2.command_submission),
    (select count(*)::int from world_v2.authoritative_event),
    (select count(*)::int from pg_auth_members where roleid = 'world_v2_admission_owner'::regrole),
    (select world_version::int from world_v2.world_head),
    (select event_sequence::int from world_v2.world_head))`,
  );
  assert.deepEqual(state, [1, 490, 0, 0, 0, 0, 0, 0, 0]);
  console.log(
    JSON.stringify({
      status: "PASS",
      postgres: 17,
      worldCommit: revision,
      isolatedDatabase: true,
      productionCredentials: false,
      install: "INSTALLED, ALREADY_INSTALLED",
      import: "IMPORTED, ALREADY_IMPORTED",
      records: expected.length,
      countries: 70,
      readbackSha256: hash(canonicalSerialize(result.records)),
      dataSha256: result.dataSha256,
      worldVersion: 0,
      eventSequence: 0,
      admissions: 0,
      seats: 0,
      commands: 0,
      events: 0,
      definerMembers: 0,
      rejected: [
        "wrong signature",
        "wrong target",
        "wrong audit identity",
        "missing permit",
        "post-DDL mismatch rolled back",
      ],
    }),
  );
} finally {
  await admin.end();
}
