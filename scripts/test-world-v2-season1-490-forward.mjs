/** Focused fresh-install test. Requires a newly created, labeled loopback PostgreSQL 17 container. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  describeForward490,
  forward490Canonical,
  forward490CatalogSql,
  forward490Domain,
  loadForward490Source,
  renderForward490Installation,
  verifyForward490Readback,
} from "./season1-490-forward.mjs";
import {
  forward490PermitDomain,
  forwardWorldRelease,
} from "./season1-490-forward-permit.mjs";
import { h0BrokerIdentitySql } from "./world-v2-season1-fixed-h0.mjs";
import { season1SimulationSource as fixed } from "./world-v2-season1-490-install-review.mjs";

const [world, frozen, seedFile, container] = process.argv.slice(2);
assert.match(container ?? "", /^season1-490-forward-fixture-[a-f0-9]+$/u);
const docker = (...args) =>
  execFileSync("docker", args, { encoding: "utf8" }).trim();
assert.equal(
  docker(
    "inspect",
    "--format",
    '{{index .Config.Labels "purpose"}}',
    container,
  ),
  "season1-490-forward-local",
);
assert.equal(
  docker("inspect", "--format", "{{.Config.Image}}", container),
  "postgres@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9",
);
const endpoint = docker("port", container, "5432/tcp");
assert.match(endpoint, /^127\.0\.0\.1:[0-9]+$/u);
const { Pool } = createRequire(path.join(frozen, "package.json"))("pg");
const { parseOpeningSeed, canonicalSerialize } = await import(
  pathToFileURL(path.join(frozen, "packages/core/dist/index.js")).href
);
const all = [];
const pool = (user) => {
  const connection = new Pool({
    user,
    database: "postgres",
    host: "127.0.0.1",
    port: Number(endpoint.split(":")[1]),
    ssl: false,
    max: 1,
  });
  all.push(connection);
  return connection;
};
const admin = pool("forward_fixture_admin");
const registrar = pool("postgres");
const writer = pool("forward_fixture_h0_writer");
const reader = pool("forward_fixture_reader");
const wrongReader = pool("forward_fixture_wrong_reader");
const hash = (value) => createHash("sha256").update(value).digest("hex");
const h0Manifest = hash("isolated forward test H0");
const scalar = async (database, query, values) =>
  Object.values((await database.query(query, values)).rows[0])[0];
const read = (file) => readFile(path.join(world, file), "utf8");
const source = await loadForward490Source(world);
const runtimeRoles = {
  publisher: "forward_fixture_publisher",
  reader: "forward_fixture_reader",
};
const description = describeForward490(source, runtimeRoles);
const publisher = pool(runtimeRoles.publisher);
const catalog = (connection) => scalar(connection, forward490CatalogSql);
const legacy = () =>
  scalar(
    admin,
    `select jsonb_agg(jsonb_build_array(r.oid,r.rolname,r.rolcanlogin,
    (select jsonb_agg(to_jsonb(m) order by m.member,m.grantor) from pg_auth_members m where m.roleid=r.oid or m.member=r.oid),
    (select jsonb_agg(to_jsonb(d) order by d.dbid,d.classid,d.objid,d.objsubid,d.deptype) from pg_shdepend d
     where d.refclassid='pg_authid'::regclass and d.refobjid=r.oid)) order by r.rolname)
  from pg_roles r where r.rolname in ('world_v2_admission_owner','world_v2_admission_release')`,
  );

async function independent(connection, callback) {
  const tx = await connection.connect();
  try {
    await tx.query("begin read only");
    return await callback(tx);
  } finally {
    await tx.query("rollback");
    tx.release();
  }
}

try {
  assert.equal(await scalar(admin, "select to_regnamespace('world_v2')"), null);
  assert.match(await scalar(admin, "show server_version_num"), /^17/u);
  await admin.query(`
    create role postgres login createrole nosuperuser nobypassrls;
    create role anon nologin; create role authenticated nologin;
    create schema storage; create table storage.objects(bucket_id text);
    create role forward_fixture_h0_writer login;
    create role forward_fixture_reader login;
    create role forward_fixture_publisher login;
    create role forward_fixture_wrong_reader login;`);
  const baseline = JSON.parse(await read(fixed.baselinePath)).migrations;
  for (const [index, entry] of baseline.entries()) {
    await admin.query(await read(entry.path));
    await admin.query(
      "insert into world_v2.schema_release values($1,$2,$3,$4)",
      source.baseline[index],
    );
  }
  await admin.query(`
    alter schema world_v2 owner to postgres;
    alter table world_v2.world_head owner to postgres;
    alter table world_v2.opening_seed owner to postgres;
    grant select,insert,maintain on world_v2.schema_release to postgres;
    grant select on world_v2.schema_release,world_v2.command_submission,world_v2.authoritative_event,
      world_v2.world_writer_lease,world_v2.inventory_posting,world_v2.financial_posting_batch to postgres with grant option;
    grant execute on function world_v2.reject_authoritative_history_mutation() to postgres;
    revoke all on function pg_catalog.pg_control_system() from public;
    grant execute on function pg_catalog.pg_control_system() to postgres;
    grant usage on schema world_v2 to forward_fixture_h0_writer,forward_fixture_reader,forward_fixture_wrong_reader,forward_fixture_publisher;`);
  await registrar.query("create role world_v2_admission_owner nologin");
  await admin.query(`
    create role world_v2_admission_release nologin;
    create schema legacy_fixture; create table legacy_fixture.original(id int);
    alter table legacy_fixture.original owner to world_v2_admission_owner;
    grant select on legacy_fixture.original to world_v2_admission_release;`);
  const legacyBefore = await legacy();
  const preExistingOwner = legacyBefore.find(
    (entry) => entry[1] === "world_v2_admission_owner",
  );
  assert.equal(preExistingOwner[3].length, 1);
  assert.deepEqual(
    [
      preExistingOwner[3][0].admin_option,
      preExistingOwner[3][0].inherit_option,
      preExistingOwner[3][0].set_option,
    ],
    [true, false, false],
  );
  await registrar.query(
    await read("database/proposals/season1-fixed-h0-initialization.sql"),
  );
  await admin.query(`grant execute on function world_v2.initialize_season1_h0(text,text,text) to forward_fixture_h0_writer;
    grant execute on function world_v2.audit_season1_h0(text,text) to forward_fixture_reader;`);
  const target = await scalar(
    registrar,
    "select world_v2.season1_h0_target_sha256()",
  );
  const h0Broker = await scalar(registrar, h0BrokerIdentitySql);
  assert.match(h0Broker, /^[a-f0-9]{64}$/u);
  await registrar.query(
    `insert into world_v2.season1_h0_ticket
    (manifest_sha256,target_sha256,writer,reader,expected_ledger,expires_at)
    values($1,$2,'forward_fixture_h0_writer','forward_fixture_reader',$3,clock_timestamp()+interval '10 minutes')`,
    [h0Manifest, target, JSON.stringify(source.baseline)],
  );
  const { fingerprint, ...payload } = parseOpeningSeed(
    JSON.parse(await readFile(seedFile)),
    hash,
  );
  assert.equal(fingerprint, fixed.seedFingerprint);
  assert.equal(
    await scalar(writer, "select world_v2.initialize_season1_h0($1,$2,$3)", [
      h0Manifest,
      target,
      canonicalSerialize(payload),
    ]),
    "BOOTSTRAPPED",
  );
  assert.equal(
    (
      await independent(reader, (tx) =>
        scalar(tx, "select world_v2.audit_season1_h0($1,$2)", [
          h0Manifest,
          target,
        ]),
      )
    ).manifestSha256,
    h0Manifest,
  );

  const before = await catalog(registrar);
  const preview = await registrar.connect();
  let after;
  try {
    await preview.query("begin; set local search_path=pg_catalog,pg_temp");
    await preview.query(
      "select set_config('econmind.season1_forward_h0_receipt',$1,true)",
      [h0Manifest],
    );
    await preview.query(description.reviewWorldProgram);
    await preview.query(description.reviewSetup);
    after = await catalog(preview);
  } finally {
    await preview.query("rollback");
    preview.release();
  }
  assert.notEqual(before, after);
  assert.equal(await catalog(registrar), before);
  assert.deepEqual(await legacy(), legacyBefore);

  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const git = (dir) =>
    execFileSync("git", ["-C", dir, "rev-parse", "HEAD"], {
      encoding: "utf8",
    }).trim();
  const enrollment = {
    worldCommit: git(world),
    osCommit: git(
      path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."),
    ),
    protectedApprovalSha256: hash(
      "isolated fixture enrollment, not a native approval",
    ),
    publicKeyPem: publicKey.export({ type: "spki", format: "pem" }),
    issuerKeyId: "ISOLATED_KEY",
    issuerIdentity: "ISOLATED_OWNER",
    registeredNode: "ISOLATED_NODE",
    buildRef: "ISOLATED_BUILD",
    rollbackRef: "ISOLATED_ROLLBACK",
    ...runtimeRoles,
  };
  const permitReference = "ISOLATED_FORWARD_BATCH";
  const permitExpires = new Date(Date.now() + 120000).toISOString();
  const releaseManifest = forward490Canonical(
    forwardWorldRelease(
      {
        targetSha256: target,
        ...runtimeRoles,
      },
      enrollment,
    ),
  );
  const permitAuthorization = forward490Canonical({
    schemaVersion: "season1-simulation-import-authorization-v1",
    purpose: "IMPORT_SEASON1_SIMULATION_SOURCE_ONLY",
    reference: permitReference,
    worldId: fixed.worldId,
    seedId: fixed.seedId,
    seedFingerprint: fixed.seedFingerprint,
    conversionManifestSha256: fixed.conversionManifestSha256,
    dataSha256: fixed.dataSha256,
    releaseManifestSha256: hash(releaseManifest),
    targetSha256: target,
    readerRole: runtimeRoles.reader,
    publisherRole: runtimeRoles.publisher,
    keyId: enrollment.issuerKeyId,
    ownerIdentity: enrollment.issuerIdentity,
    issuedAtReal: new Date(Date.now() - 1000).toISOString(),
    expiresAtReal: permitExpires,
  });
  const permit = {
    canonicalAuthorization: permitAuthorization,
    signature: sign(
      null,
      Buffer.from(forward490PermitDomain + permitAuthorization),
      privateKey,
    ).toString("base64url"),
  };
  const manifest = {
    version: "season1-490-forward-release-v3",
    purpose: "INSTALL_SEASON1_490_SCHEMA_AND_REGISTER_ONE_PERMIT",
    worldCommit: enrollment.worldCommit,
    osCommit: enrollment.osCommit,
    protectedApprovalSha256: enrollment.protectedApprovalSha256,
    worldId: fixed.worldId,
    seedFingerprint: fixed.seedFingerprint,
    baselineSha256: fixed.baselineSha256,
    dataSha256: fixed.dataSha256,
    conversionManifestSha256: fixed.conversionManifestSha256,
    worldManifestSha256: description.worldManifestSha256,
    worldProgramSha256: description.worldProgramSha256,
    catalogQuerySha256: description.catalogQuerySha256,
    registrar: "postgres",
    ...runtimeRoles,
    runtimeEnrollmentSha256: description.runtimeEnrollmentSha256,
    initialPermit: {
      reference: permitReference,
      authorizationSha256: hash(permit.canonicalAuthorization),
      signatureSha256: hash(permit.signature),
      worldReleaseManifestSha256: hash(releaseManifest),
      expiresAt: permitExpires,
    },
    targetSha256: target,
    h0ManifestSha256: h0Manifest,
    h0BrokerSha256: h0Broker,
    catalogBeforeSha256: before,
    catalogAfterSha256: after,
    issuedAt: new Date(Date.now() - 1000).toISOString(),
    expiresAt: new Date(Date.now() + 120000).toISOString(),
  };
  const signed = (value) =>
    sign(
      null,
      Buffer.from(forward490Domain + forward490Canonical(value)),
      privateKey,
    ).toString("base64url");
  const bundle = (value) => ({
    manifest: value,
    signature: signed(value),
    permit,
    enrollment,
    source,
  });
  assert.throws(
    () =>
      renderForward490Installation({ ...bundle(manifest), enrollment: null }),
    /NOT_REGISTERED/u,
  );
  assert.throws(
    () =>
      renderForward490Installation({
        ...bundle(manifest),
        signature: signed({ ...manifest, reader: "substitute" }),
      }),
    /ISSUER_UNVERIFIED/u,
  );
  assert.throws(
    () =>
      renderForward490Installation({
        ...bundle(manifest),
        source: { ...source, body: "select 1" },
      }),
    /SOURCE_BYTES_UNVERIFIED/u,
  );
  assert.throws(
    () =>
      renderForward490Installation(
        bundle({ ...manifest, dataSha256: hash("changed") }),
      ),
    /SIGNED_BINDING_MISMATCH/u,
  );
  assert.throws(
    () =>
      renderForward490Installation(
        bundle({
          ...manifest,
          protectedApprovalSha256: hash("different approval"),
        }),
      ),
    /SIGNED_BINDING_MISMATCH/u,
  );
  assert.throws(
    () =>
      renderForward490Installation(
        bundle({ ...manifest, targetSha256: hash("wrong target") }),
      ),
    /INITIAL_PERMIT_UNVERIFIED/u,
  );
  assert.throws(
    () =>
      renderForward490Installation({
        ...bundle(manifest),
        permit: { ...permit, signature: "0".repeat(86) },
      }),
    /INITIAL_PERMIT_UNVERIFIED/u,
  );
  assert.throws(
    () =>
      renderForward490Installation(
        bundle({
          ...manifest,
          initialPermit: {
            ...manifest.initialPermit,
            expiresAt: new Date(Date.now() - 1000).toISOString(),
          },
        }),
      ),
    /INITIAL_PERMIT_UNVERIFIED/u,
  );
  for (const [change, reason] of [
    [{ catalogBeforeSha256: hash("wrong catalog") }, /PRECONDITION_DENIED/u],
    [{ h0ManifestSha256: hash("wrong H0") }, /H0_CONTENT_MISMATCH/u],
    [
      { catalogAfterSha256: hash("wrong expected shape") },
      /POSTCONDITION_DENIED/u,
    ],
  ]) {
    const rendered = renderForward490Installation(
      bundle({ ...manifest, ...change }),
    );
    await assert.rejects(registrar.query(rendered.program), reason);
    await registrar.query("rollback");
    assert.equal(await catalog(registrar), before);
    assert.deepEqual(await legacy(), legacyBefore);
    assert.equal(
      await scalar(
        admin,
        "select to_regrole('world_v2_season1_490_bootstrap')",
      ),
      null,
    );
    assert.equal(
      await scalar(admin, "select to_regrole('world_v2_season1_490_owner')"),
      null,
    );
  }

  assert.throws(
    () =>
      renderForward490Installation(
        bundle({ ...manifest, publisher: "substitute" }),
      ),
    /SIGNED_BINDING_MISMATCH/u,
  );
  assert.throws(
    () =>
      renderForward490Installation(
        bundle({ ...manifest, runtimeEnrollmentSha256: hash("wrong ACL") }),
      ),
    /SIGNED_BINDING_MISMATCH/u,
  );
  assert.throws(
    () =>
      renderForward490Installation({
        ...bundle(manifest),
        enrollment: { ...enrollment, publisher: enrollment.reader },
      }),
    /RUNTIME_IDENTITIES_UNVERIFIED/u,
  );

  // A digest matching the catalog is insufficient when the enrolled role
  // can invoke an unrelated security definer or access a base table.
  const unrelatedGrant =
    "execute on function world_v2.initialize_season1_h0(text,text,text)";
  await admin.query(`grant ${unrelatedGrant} to forward_fixture_publisher`);
  const wideCatalog = await catalog(registrar);
  const excessive = renderForward490Installation(
    bundle({ ...manifest, catalogBeforeSha256: wideCatalog }),
  );
  await assert.rejects(
    registrar.query(excessive.program),
    /PRECONDITION_DENIED/u,
  );
  await registrar.query("rollback");
  await admin.query(`revoke ${unrelatedGrant} from forward_fixture_publisher`);
  assert.equal(await catalog(registrar), before);

  const rendered = renderForward490Installation(bundle(manifest));
  await registrar.query(rendered.program);
  assert.deepEqual(await legacy(), legacyBefore);
  assert.equal(
    await scalar(admin, "select count(*)::int from world_v2.schema_release"),
    24,
  );
  assert.deepEqual(
    (
      await admin.query(`select migration_id,artifact_sha256,source_repo_commit,release_order
    from world_v2.schema_release order by release_order`)
    ).rows.map(Object.values),
    [
      ...source.baseline,
      [
        "season1-490-forward-install",
        manifest.worldProgramSha256,
        enrollment.worldCommit,
        24,
      ],
    ],
  );

  assert.equal(
    await scalar(
      admin,
      `select count(*)::int from pg_auth_members m
    where m.roleid in ('world_v2_season1_490_owner'::regrole,'world_v2_season1_490_release'::regrole)
       or m.member in ('world_v2_season1_490_owner'::regrole,'world_v2_season1_490_release'::regrole)`,
    ),
    0,
  );
  const observed = await independent(reader, (tx) =>
    verifyForward490Readback({ tx, ...bundle(manifest) }),
  );
  assert.equal(observed.manifestSha256, rendered.manifestSha256);
  assert.deepEqual(observed.initialPermit, manifest.initialPermit);
  assert.deepEqual(
    (
      await publisher.query(
        "select * from world_v2.read_season1_simulation_permit($1)",
        [permitReference],
      )
    ).rows,
    [
      {
        canonical_authorization: permit.canonicalAuthorization,
        signature_base64url: permit.signature,
      },
    ],
  );
  await assert.rejects(
    publisher.query("select * from world_v2.season1_simulation_permit"),
    { code: "42501" },
  );
  await assert.rejects(
    reader.query("select * from world_v2.read_season1_simulation_permit($1)", [
      permitReference,
    ]),
    { code: "42501" },
  );
  assert.equal(
    await scalar(
      admin,
      "select count(*)::int from world_v2.season1_simulation_permit",
    ),
    1,
  );

  assert.equal(
    observed.runtimeEnrollmentSha256,
    description.runtimeEnrollmentSha256,
  );
  for (const [connection, statement, message] of [
    [
      publisher,
      "select * from world_v2.read_season1_simulation_permit('MISSING')",
      "SEASON1_SIMULATION_PERMIT_REQUIRED",
    ],
    [
      publisher,
      "select * from world_v2.read_season1_simulation_receipt('MISSING')",
      "permission denied",
    ],
    [
      reader,
      "select world_v2.import_season1_simulation_source('TEST','a','b')",
      "permission denied",
    ],
    [
      publisher,
      "select * from world_v2.opening_seed_simulation_source",
      "permission denied",
    ],
    [
      reader,
      "select * from world_v2.opening_seed_simulation_source",
      "permission denied",
    ],
    [
      wrongReader,
      "select * from world_v2.read_season1_simulation_receipt('MISSING')",
      "permission denied",
    ],
  ]) {
    await assert.rejects(
      connection.query(statement),
      (error) => error.code === "42501" && error.message.includes(message),
    );
  }
  await assert.rejects(
    independent(wrongReader, (tx) =>
      verifyForward490Readback({ tx, ...bundle(manifest) }),
    ),
    /INDEPENDENT_CATALOG_UNVERIFIED/u,
  );
  await assert.rejects(
    verifyForward490Readback({ tx: reader, ...bundle(manifest) }),
    /INDEPENDENT_CATALOG_UNVERIFIED/u,
  );
  await assert.rejects(
    registrar.query(rendered.program),
    /PRECONDITION_DENIED/u,
  );
  await registrar.query("rollback");
  for (const table of [
    "opening_seed_simulation_source",
    "runtime_read_seat",
    "runtime_opening_admission",
    "command_submission",
    "authoritative_event",
    "world_writer_lease",
    "financial_posting_batch",
  ]) {
    assert.equal(
      await scalar(admin, "select count(*)::int from world_v2." + table),
      0,
      table,
    );
  }
  await admin.query(
    "grant execute on function world_v2.read_season1_simulation_receipt(text) to forward_fixture_wrong_reader",
  );
  await assert.rejects(
    independent(reader, (tx) =>
      verifyForward490Readback({ tx, ...bundle(manifest) }),
    ),
    /INDEPENDENT_CATALOG_UNVERIFIED/u,
  );
  console.log(
    JSON.stringify({
      pass: true,
      fixtureOnly: true,
      baselineBefore: 23,
      forwardLedgerAfter: 24,
      raw490Imported: false,
      forcedLegacyRolePreservation: true,
      signedRenderRejected: 11,
      exactPermitRegisteredWithoutPersistentMembership: true,
      scopedRuntimeAclVerified: true,
      overprivilegedPublisherRejected: true,
      runtimeEnrollmentSha256: observed.runtimeEnrollmentSha256,
      transactionalRollbackRejected: 3,
      duplicateInstallDenied: true,
      separateReadOnlyReadback: true,
      catalogDriftDenied: true,
      worldProgramSha256: description.worldProgramSha256,
      osProgramSha256: rendered.programSha256,
      fixtureSignedManifestSha256: rendered.manifestSha256,
      catalogQuerySha256: description.catalogQuerySha256,
      fixtureCatalogBeforeSha256: before,
      fixtureCatalogAfterSha256: after,
    }),
  );
} finally {
  await Promise.all(all.map((db) => db.end()));
}
