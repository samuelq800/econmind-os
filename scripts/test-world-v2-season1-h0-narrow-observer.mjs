/** Test only whether existing principals can prove the enrollment pre-state. */
import assert from "node:assert/strict";
import { mock } from "node:test";
import { execFile, execFileSync } from "node:child_process";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  authorizeObserverInstall,
  describeObserverInstall,
  deriveObserverInstallBinding,
  observerInstallSigningBytes,
} from "./season1-h0-observer.mjs";
import { observerOwnerFixture } from "./fixtures/world-v2-season1-h0-scoped-owner.mjs";
import { runScopedH0ObserverOwner } from "./run-world-v2-season1-h0-observer-owner.mjs";

import {
  observerPlanArchive,
  observerPlanCli,
} from "./fixtures/season1-observer-plan-cli.mjs";
import {
  describeAllocatedObserverRun,
  observerPrerequisiteIntent,
  verifyObserverApproval,
} from "./season1-h0-observer-approval.mjs";
import { readEnrolledH0Observer } from "./season1-h0-observer-protected-handoff.mjs";
import {
  collectH0ObserverGitHubEvidence,
  submitH0ObserverFromProtectedGitHubRun,
} from "./season1-h0-observer-github-evidence.mjs";
const [worldPath, builtWorldPath, container, ...extra] = process.argv.slice(2);
assert(worldPath && builtWorldPath && !extra.length);
const world = path.resolve(worldPath);
const builtWorld = path.resolve(builtWorldPath);
const docker = (...args) =>
  execFileSync("docker", args, { encoding: "utf8" }).trim();
assert.match(container, /^season1-h0-observer-fixture-[0-9]+-[0-9]+$/u);
assert.equal(
  docker(
    "inspect",
    "--format",
    '{{index .Config.Labels "purpose"}}',
    container,
  ),
  "season1-h0-narrow-observer-only",
);
assert.equal(
  docker("inspect", "--format", "{{.Config.Image}}", container),
  "postgres@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9",
);
const endpoint = docker("port", container, "5432/tcp");
assert.match(endpoint, /^127\.0\.0\.1:[0-9]+$/u);
const { Pool } = createRequire(path.join(builtWorld, "package.json"))("pg");
const pools = [];
function open(user, database = "postgres") {
  const pool = new Pool({
    host: "127.0.0.1",
    port: Number(endpoint.split(":")[1]),
    database,
    user,
    ssl: false,
    max: 1,
    connectionTimeoutMillis: 2500,
  });
  pools.push(pool);
  return pool;
}
const admin = open("h0_observer_fixture_admin");
const registrar = open("postgres");
const observer = open("world_v2_season1_h0_observer");
const partial = open("fixture_h0_partial_catalog_login");
const writer = open("world_v2_season1_h0_writer");
const reader = open("world_v2_season1_h0_reader");
const worldId = "WORLD_POSTWAR_GCU_OPENING_20261029_V1";
const seedPin =
  "sha256:cd6cd0825fd8b15c13dab28f030e2df24b804d5675e132ff77715a20ec67056a";
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const bytes = (file) => readFileSync(path.join(world, file));
const scalar = async (db, sql, args) => {
  const { rows } = await db.query(sql, args);
  assert.equal(rows.length, 1);
  return Object.values(rows[0])[0];
};
async function observe(pool, work) {
  const tx = await pool.connect();
  try {
    await tx.query("begin isolation level repeatable read read only");
    assert.equal(await scalar(tx, "show transaction_read_only"), "on");
    return await work(tx);
  } finally {
    await tx.query("rollback");
    tx.release();
  }
}
const observerTemplate = bytes(
  "database/proposals/season1-h0-observer/install.sql",
);
const { PostgresSqlDatabase } = await import(
  pathToFileURL(
    path.join(
      builtWorld,
      "apps/world-worker/dist/persistence/postgres-sql-database.js",
    ),
  )
);
const {
  createH0Observer,
  fingerprintH0ObserverRoutines,
  h0ObserverConnectionOptions,
} = await import("./season1-h0-observer-transport.mjs");
const baseline = bytes("database/migrations/manifest.json");
assert.equal(
  hash(baseline),
  "e675bd8bd18ba6c51aeffa674320dba3ac79299b7e12eeef834fe28547f9025e",
);
const { migrations } = JSON.parse(baseline);
assert.equal(migrations.length, 23);
const targetProbe = `select encode(sha256(convert_to(jsonb_build_array(system_identifier::text,
  current_database(),(select oid::text from pg_database where datname=current_database())
  )::text,'UTF8')),'hex') as digest from pg_control_system()
  where not pg_is_in_recovery() and inet_server_addr() is not null`;

try {
  assert.match(await scalar(admin, "show server_version_num"), /^17/u);
  assert.equal(await scalar(admin, "select to_regnamespace('world_v2')"), null);
  await admin.query(`
    create role anon nologin; create role authenticated nologin;
    create schema storage; create table storage.objects(bucket_id text);
    create role postgres login noinherit createrole nosuperuser bypassrls;
    create role fixture_h0_partial_catalog_login login noinherit;
    revoke all on function pg_catalog.pg_control_system() from public;
    grant execute on function pg_catalog.pg_control_system() to postgres`);
  for (const entry of migrations) {
    const artifact = bytes(entry.path);
    assert.equal(hash(artifact), entry.sha256);
    await admin.query(artifact.toString("utf8"));
    await admin.query(
      "insert into world_v2.schema_release values($1,$2,$3,$4)",
      [
        entry.migration_id,
        entry.sha256,
        entry.artifact_source_commit,
        entry.release_order,
      ],
    );
  }
  await admin.query(`
    alter schema world_v2 owner to postgres;
    alter table world_v2.world_head owner to postgres;
    alter table world_v2.opening_seed owner to postgres;
    grant select on world_v2.schema_release, world_v2.command_submission,
      world_v2.authoritative_event, world_v2.world_writer_lease to postgres with grant option;
    grant execute on function world_v2.reject_authoritative_history_mutation() to postgres`);
  async function readCapabilities() {
    const queries = await registrar.query(
      readFileSync(
        new URL("./season1-h0-observer/capabilities.sql", import.meta.url),
        "utf8",
      ),
    );
    return queries[1].rows[0];
  }
  assert.deepEqual(await readCapabilities(), {
    expected_session: true,
    scoped_owner_profile: true,
    fixed_principals_absent: true,
    fingerprint_execute: true,
    fingerprint_grant_option: false,
    schema_create_and_usage_grant: true,
    opening_seed_policy_owner: true,
    exact_column_grant_options: true,
  });
  const target = await scalar(registrar, targetProbe);
  assert.equal(
    await scalar(
      registrar,
      "select has_function_privilege('pg_catalog.pg_control_system()', 'EXECUTE WITH GRANT OPTION')",
    ),
    false,
  );
  await admin.query("create database h0_observer_sibling");
  assert.notEqual(
    await scalar(open("postgres", "h0_observer_sibling"), targetProbe),
    target,
  );
  const registrarOid = await scalar(
    registrar,
    "select oid::int from pg_roles where rolname = session_user",
  );
  const ownerEvidence = observerOwnerFixture(world);
  const installerIssuer = generateKeyPairSync("ed25519");
  const expiresAt = new Date(Date.now() + 600000).toISOString();
  await admin.query("create database fixture_observer_claims");
  await admin.query(
    "create role fixture_claim_writer login noinherit nobypassrls; create role fixture_claim_reader login noinherit nobypassrls;",
  );
  const claimDb = open("h0_observer_fixture_admin", "fixture_observer_claims");
  await claimDb.query(`create table allocations(ticket uuid primary key default gen_random_uuid());
    create table assignments(ticket uuid primary key references allocations,run_sha text not null unique,intent text not null,unique(ticket,run_sha));
    create table slots(slot text primary key,ticket uuid unique not null,run_sha text not null,manifest text not null,approval text not null,
      claimed timestamptz not null default clock_timestamp(),foreign key(ticket,run_sha) references assignments(ticket,run_sha));
    grant insert(slot,ticket,run_sha,manifest,approval), select(slot) on slots to fixture_claim_writer;
    grant select on slots,assignments to fixture_claim_reader`);
  const allocate = () =>
    scalar(
      claimDb,
      "insert into allocations default values returning ticket::text",
    );
  const ticketA = await allocate(),
    ticketB = await allocate();
  const claimReader = open("fixture_claim_reader", "fixture_observer_claims");
  const assign = (ticket, run, intent) =>
    claimDb.query("insert into assignments values ($1,$2,$3)", [
      ticket,
      run,
      intent,
    ]);
  const readAssignment = (id) =>
    observe(
      claimReader,
      async (tx) =>
        (
          await tx.query(
            `select ticket::text as "installTicketId",run_sha as "runSha256",intent as "intentSha256" from assignments where ticket=$1`,
            [id],
          )
        ).rows[0],
    );
  const initialScope = {
    registrarOid,
    targetSha256: target,
    installTicketId: ticketA,
    approvedInstallerRunSha256: ownerEvidence.approvedInstallerRunSha256,
    reviewedWorldMerge: ownerEvidence.reviewedWorldMerge,
    sourceScopeSha256: ownerEvidence.sourceScopeSha256,
    issuerPublicKeyPem: installerIssuer.publicKey.export({
      type: "spki",
      format: "pem",
    }),
  };
  const signingContext = ownerEvidence.signingContext(initialScope);
  const intentA = observerPrerequisiteIntent(
    signingContext.registration,
    expiresAt,
    ownerEvidence.protection,
  );
  signingContext.registration.authorizedManifestSha256 = intentA;
  signingContext.os.run.display_title =
    "Season 1 H0 observer installation " + intentA;
  await assign(ticketA, ownerEvidence.approvedInstallerRunSha256, intentA);
  const issuedA = await describeAllocatedObserverRun(
    observerTemplate,
    signingContext.registration,
    signingContext.os,
    expiresAt,
    readAssignment,
  );
  const observerRegistration = issuedA.scoped;
  function installerEnvelope(reg) {
    const manifest = describeObserverInstall(observerTemplate, reg, expiresAt);
    return {
      manifest,
      signature: sign(
        null,
        observerInstallSigningBytes(manifest),
        installerIssuer.privateKey,
      ).toString("base64url"),
    };
  }
  const installerBundle = installerEnvelope(observerRegistration);
  assert.deepEqual(installerBundle.manifest, issuedA.manifest);
  for (const signed of [
    { ...installerBundle, signature: "" },
    {
      ...installerBundle,
      manifest: {
        ...installerBundle.manifest,
        programSha256: hash("wrong program"),
      },
    },
  ])
    assert.throws(
      () =>
        authorizeObserverInstall(
          observerTemplate,
          observerRegistration,
          signed,
        ),
      /INSTALL_UNVERIFIED/u,
    );
  assert.throws(
    () => authorizeObserverInstall(observerTemplate, null, installerBundle),
    /INSTALL_UNVERIFIED/u,
  );
  assert.throws(
    () =>
      authorizeObserverInstall(
        observerTemplate,
        observerRegistration,
        installerBundle,
        Date.parse(expiresAt),
      ),
    /INSTALL_UNVERIFIED/u,
  );

  async function rejectedInstall(config) {
    const reg = {
      ...config,
      observerBindingSha256: deriveObserverInstallBinding(config),
    };
    await assert.rejects(
      registrar.query(
        authorizeObserverInstall(observerTemplate, reg, installerEnvelope(reg)),
      ),
      /SEASON1_H0_OBSERVER_INSTALL_DENIED/u,
    );
    await registrar.query("rollback");
    assert.equal(
      await scalar(admin, "select to_regrole('world_v2_h0_observer_owner')"),
      null,
    );
  }
  await rejectedInstall({
    ...observerRegistration,
    targetSha256: hash("foreign target"),
  });
  await rejectedInstall({ ...observerRegistration, registrarOid: 999999 });
  await admin.query(
    "revoke grant option for select on world_v2.schema_release from postgres",
  );
  assert.equal((await readCapabilities()).exact_column_grant_options, false);
  await rejectedInstall(observerRegistration);
  await admin.query(
    "grant select on world_v2.schema_release to postgres with grant option",
  );
  const probeProgram = authorizeObserverInstall(
    observerTemplate,
    observerRegistration,
    installerBundle,
  );
  assert.equal(hash(probeProgram), installerBundle.manifest.programSha256);
  let submitted = 0;
  const probe = "select world_v2.observe_season1_h0_enrollment()";
  const readProbe = (pool = observer) =>
    observe(pool, (tx) => scalar(tx, probe));
  const request = async (url, options) => {
    assert.equal(
      url,
      "https://api.supabase.com/v1/projects/" +
        ownerOptions.managed.policy.projectRef +
        "/database/query",
    );
    assert.equal(options.redirect, "error");
    assert.deepEqual(JSON.parse(options.body), {
      query: probeProgram,
      read_only: false,
    });
    submitted++;
    await registrar.query(probeProgram);
    throw Error("fixture acknowledgement lost after commit");
  };
  const ownerOptions = {
    ...ownerEvidence.options(
      observerRegistration,
      installerBundle,
      request,
      {},
      signingContext,
    ),
    template: observerTemplate,
    consumeTicket: (claim) => reserve(signingContext.os.run, claim),
  };
  await assert.rejects(
    runScopedH0ObserverOwner({
      ...ownerOptions,
      os: { ...ownerOptions.os, approvals: [] },
    }),
    /EXACT_NATIVE_APPROVAL_UNVERIFIED/u,
  );
  await assert.rejects(
    runScopedH0ObserverOwner({
      ...ownerEvidence.options(
        observerRegistration,
        installerBundle,
        request,
        {
          ownerBypassRls: false,
        },
        signingContext,
      ),
      consumeTicket: ownerOptions.consumeTicket,
      template: observerTemplate,
    }),
    /CREDENTIAL_EVIDENCE_UNVERIFIED/u,
  );
  await assert.rejects(
    runScopedH0ObserverOwner({
      ...ownerOptions,
      signed: { ...installerBundle, signature: "" },
    }),
    /INSTALL_UNVERIFIED/u,
  );
  assert.equal(submitted, 0);
  const planInput = await observerPlanArchive(ownerOptions);
  const planResult = observerPlanCli(planInput);
  assert.equal(planResult.status, 0, planResult.stderr);
  const plan = JSON.parse(planResult.stdout);
  assert.equal(plan.programSha256, hash(probeProgram));
  assert.equal(plan.productionAuthorized, false);
  // Same durable unique-slot semantics as the isolated Stage-0 broker.
  // This fixture DB models an external broker; the production CLI has none.
  const originalArchive = JSON.stringify(planInput);
  const reserve = (run, claim) =>
    new Promise((resolve, reject) => {
      // Separate psql processes contend against the broker's unique index.
      const slot = "observer/" + run.id + "/" + run.run_attempt;
      const child = execFile(
        "docker",
        [
          "exec",
          "-i",
          container,
          "psql",
          "-XqAt",
          "-h",
          "127.0.0.1",
          "-U",
          "fixture_claim_writer",
          "-d",
          "fixture_observer_claims",
          "-v",
          "ON_ERROR_STOP=1",
          "-v",
          "slot=" + slot,
          "-v",
          "ticket=" + claim.installTicketId,
          "-v",
          "run=" + claim.runSha256,
          "-v",
          "manifest=" + claim.manifestSha256,
          "-v",
          "approval=" + claim.nativeApprovalSha256,
          "-f",
          "-",
        ],
        (err, stdout) => (err ? reject(err) : resolve(stdout.trim() === slot)),
      );
      child.stdin.end(
        "insert into slots(slot,ticket,run_sha,manifest,approval) values (:'slot',:'ticket',:'run',:'manifest',:'approval') on conflict do nothing returning slot;\n",
      );
    });
  // Serve fixture GitHub responses through the same narrow evidence loader
  // used by the protected handoff, rather than passing an assembled OS proof.
  const gitRepo = "/repos/samuelq800/econmind-os";
  const environmentRoute = gitRepo + "/environments/supabase-production";
  const nativeRun = ownerOptions.os.run;
  const nativeRunRoute = gitRepo + "/actions/runs/" + nativeRun.id;
  const approvalRoute = nativeRunRoute + "/approvals";
  const liveGitHub = new Map([
    [
      gitRepo + "/branches/main",
      { name: "main", commit: { sha: ownerOptions.os.mainCommit } },
    ],
    [nativeRunRoute, nativeRun],
    [environmentRoute, ownerOptions.os.environment],
    [
      environmentRoute + "/deployment-branch-policies?per_page=100",
      ownerOptions.os.branchPolicies,
    ],
    [approvalRoute, ownerOptions.os.approvals],
  ]);
  const gitHubGet = async (route) => {
    assert(liveGitHub.has(route), route);
    return structuredClone(liveGitHub.get(route));
  };
  const nativeEnv = {
    GITHUB_JOB: "observer-preflight",
    SEASON1_OBSERVER_ACTION: "PROVISION_FIXED_H0_OBSERVER",
    GITHUB_REPOSITORY: "samuelq800/econmind-os",
    GITHUB_REF: "refs/heads/main",
    GITHUB_WORKFLOW_REF:
      "samuelq800/econmind-os/" + nativeRun.path + "@refs/heads/main",
    GITHUB_EVENT_NAME: "workflow_dispatch",
    GITHUB_RUN_ATTEMPT: String(nativeRun.run_attempt),
    GITHUB_RUN_ID: String(nativeRun.id),
    GITHUB_ACTOR_ID: String(nativeRun.actor.id),
    GITHUB_SHA: nativeRun.head_sha,
    SEASON1_OBSERVER_INTENT_SHA256:
      ownerOptions.registration.authorizedManifestSha256,
  };
  const preflight = await collectH0ObserverGitHubEvidence({
    env: nativeEnv,
    get: gitHubGet,
  });
  const protectedOptions = {
    ...ownerOptions,
    os: undefined,
    env: { ...nativeEnv, GITHUB_JOB: "observer-protected" },
    priorProtection: preflight.protection,
    githubGet: gitHubGet,
    ledger: { readAssignment, consumeTicket: ownerOptions.consumeTicket },
  };
  await assert.rejects(
    submitH0ObserverFromProtectedGitHubRun({
      ...protectedOptions,
      githubGet: (route) => (route === approvalRoute ? [] : gitHubGet(route)),
      acquireCredential: async () =>
        assert.fail("must not acquire credentials without native approval"),
    }),
    /EXACT_NATIVE_APPROVAL_UNVERIFIED/u,
  );
  await assert.rejects(
    submitH0ObserverFromProtectedGitHubRun({
      ...protectedOptions,
      acquireCredential: async () =>
        assert.fail("must not acquire credentials"),
      ledger: {
        ...protectedOptions.ledger,
        readAssignment: async () => null,
      },
    }),
    /TICKET_ASSIGNMENT_UNVERIFIED/u,
  );
  const submit = () => submitH0ObserverFromProtectedGitHubRun(protectedOptions);
  const contenders = await Promise.all([submit(), submit()]);
  const unknown = contenders[0];
  assert(
    contenders.every(
      (r) => r.status === "OUTCOME_UNKNOWN_INDEPENDENT_READBACK_REQUIRED",
    ),
  );
  assert.equal((await submit()).status, unknown.status);
  assert.equal(submitted, 1);
  assert.equal(
    JSON.stringify(await observerPlanArchive(ownerOptions)),
    originalArchive,
  );
  assert.equal(await scalar(claimDb, "select count(*)::int from slots"), 1);
  assert.equal(unknown.status, "OUTCOME_UNKNOWN_INDEPENDENT_READBACK_REQUIRED");
  await assert.rejects(
    runScopedH0ObserverOwner({
      ...ownerOptions,
      os: {
        ...ownerOptions.os,
        run: { ...ownerOptions.os.run, run_attempt: 2 },
      },
    }),
    /OS_PROTECTED_INSTALL_RUN_UNVERIFIED/u,
  );
  const before = await readProbe();
  const observerOid = await scalar(
    observer,
    "select oid::int from pg_roles where rolname = session_user",
  );
  const writtenRoles =
    await admin.query(`select rolname, rolpassword is null as password_unset
    from pg_authid where rolname in ('world_v2_season1_h0_observer','world_v2_season1_h0_writer','world_v2_season1_h0_reader')`);
  assert.equal(writtenRoles.rows.length, 3);
  assert(writtenRoles.rows.every((role) => role.password_unset));
  assert.equal((await readCapabilities()).fixed_principals_absent, false);

  assert.deepEqual(
    Object.keys(before).sort(),
    [
      "bindingSha256",
      "catalogSha256",
      "eventSequence",
      "exactRuntimeAcl",
      "readOnly",
      "readerOid",
      "rolesScoped",
      "simulationRows",
      "state",
      "targetSha256",
      "ticketRows",
      "ticketState",
      "worldInitialized",
      "worldVersion",
      "writerOid",
    ].sort(),
  );
  assert.equal(before.state, "ABSENT");
  assert.equal(before.ticketState, "ABSENT");
  assert.equal(before.ticketRows, null);
  assert.equal(before.worldInitialized, false);
  assert.equal(before.worldVersion, null);
  assert.equal(before.eventSequence, null);
  assert.equal(before.targetSha256, target);
  assert.equal(before.simulationRows, 0);
  assert.deepEqual(await readProbe(), before);
  assert.equal(
    before.bindingSha256,
    observerRegistration.observerBindingSha256,
  );
  assert(!Object.values(before).includes(plan.manifestSha256));
  assert(
    !Object.hasOwn(before, "runId") && !Object.hasOwn(before, "runAttempt"),
  );
  console.log(
    JSON.stringify({
      fixtureOnly: true,
      cliPlanMatchesSubmittedSql: true,
      concurrentClaimants: 2,
      claimAfterRestart: "READ_ONLY",
      submissions: submitted,
      lostAck: unknown.status,
      catalogWithoutBrokerRecord: "UNKNOWN",
      readbackRows490: before.simulationRows,
    }),
  );
  assert.equal(submitted, 1);
  await assert.rejects(readProbe(writer), { code: "42501" });
  await assert.rejects(
    observer.query(
      "create table world_v2.observer_fixture_unexpected_write(id int)",
    ),
    { code: "42501" },
  );
  await assert.rejects(
    observer.query(probe),
    /SEASON1_H0_OBSERVATION_UNVERIFIED/u,
  );
  await assert.rejects(
    observe(observer, (tx) =>
      tx.query("select world_v2.observe_season1_h0_enrollment('query')"),
    ),
    { code: "42883" },
  );
  await assert.rejects(
    observe(observer, (tx) =>
      tx.query("select world_id from world_v2.opening_seed"),
    ),
    { code: "42501" },
  );
  await assert.rejects(
    observe(observer, (tx) =>
      tx.query("select world_v2.h0_observer_target_and_ticket()"),
    ),
    { code: "42501" },
  );
  await admin.query(
    "grant execute on function world_v2.observe_season1_h0_enrollment() to public",
  );
  await assert.rejects(readProbe(), /SEASON1_H0_OBSERVATION_UNVERIFIED/u);
  await admin.query(
    "revoke execute on function world_v2.observe_season1_h0_enrollment() from public",
  );
  assert.deepEqual(await readProbe(), before);

  // Generate the expected catalog definitions from the already-authorized SQL
  // in a separate empty fixture DB, without executing either definer function.
  await admin.query("create database fixture_observer_definitions");
  const referenceDb = open(
    "h0_observer_fixture_admin",
    "fixture_observer_definitions",
  );
  async function referencePin(program) {
    const tx = await referenceDb.connect();
    try {
      await tx.query("begin");
      await tx.query("create schema world_v2");
      for (const [name, tag] of [
        ["h0_observer_target_and_ticket", "target"],
        ["observe_season1_h0_enrollment", "observer"],
      ]) {
        const begin = "create function world_v2." + name + "() returns jsonb";
        const end = "\n$" + tag + "$;";
        const from = program.indexOf(begin),
          to = program.indexOf(end, from);
        assert(
          from >= 0 && to > from && program.indexOf(begin, from + 1) === -1,
        );
        await tx.query(program.slice(from, to + end.length));
      }
      return await fingerprintH0ObserverRoutines(tx);
    } finally {
      await tx.query("rollback");
      tx.release();
    }
  }
  const routineDefinitionsSha256 = await referencePin(probeProgram);
  assert.equal(
    await observe(observer, fingerprintH0ObserverRoutines),
    routineDefinitionsSha256,
  );
  const registration = {
    observer: {
      oid: observerOid,
      routineDefinitionsSha256,
    },
    enrollment: {
      targetSha256: target,
      registrar: { oid: observerRegistration.registrarOid },
      writer: { oid: before.writerOid },
      reader: { oid: before.readerOid },
    },
    observerBindingSha256: observerRegistration.observerBindingSha256,
    beforeCatalogSha256: before.catalogSha256,
  };
  const fixtureConnection = (pool) => ({
    database: new PostgresSqlDatabase(pool),
    verifySession: async (tx) => {
      assert.equal(await scalar(tx, "show transaction_read_only"), "on");
      assert.equal(
        await scalar(tx, "select session_user"),
        "world_v2_season1_h0_observer",
      );
    },
    close: async () => {},
  });
  const createLocalObserver = (reg, pool = observer) =>
    createH0Observer(fixtureConnection(pool), reg);

  const readConsumed = async (id) =>
    observe(claimReader, async (tx) => {
      const { rows } = await tx.query(
        `select ticket::text as "installTicketId",run_sha as "runSha256",
      manifest as "manifestSha256",approval as "nativeApprovalSha256", claimed from slots where ticket=$1`,
        [id],
      );
      if (rows.length !== 1) return null;
      const { claimed, ...rest } = rows[0];
      return { ...rest, consumedAt: claimed.toISOString() };
    });
  // Run B has its own legitimate allocation, native review and holder receipt.
  // Simulate its worker disappearing after the claim, before submitting SQL.
  const otherOs = structuredClone(planInput.os);
  otherOs.run.id++;
  const otherReg = structuredClone(planInput.registration);
  otherReg.observerOwner.installTicketId = ticketB;
  otherReg.authorizedManifestSha256 = observerPrerequisiteIntent(
    otherReg,
    expiresAt,
    ownerEvidence.protection,
  );
  otherOs.run.display_title =
    "Season 1 H0 observer installation " + otherReg.authorizedManifestSha256;
  const { observerOwnerRunSha256 } =
    await import("./season1-h0-observer-approval.mjs");
  const runB = observerOwnerRunSha256(
    otherReg,
    otherOs,
    ownerEvidence.protection,
  );
  await assert.rejects(
    assign(ticketA, runB, otherReg.authorizedManifestSha256),
    { code: "23505" },
  );
  await assert.rejects(
    describeAllocatedObserverRun(
      observerTemplate,
      otherReg,
      otherOs,
      expiresAt,
      readAssignment,
    ),
  );
  await assign(ticketB, runB, otherReg.authorizedManifestSha256);
  const allocatedB = await describeAllocatedObserverRun(
    observerTemplate,
    otherReg,
    otherOs,
    expiresAt,
    readAssignment,
  );
  otherReg.observerOwner = allocatedB.scoped;
  const otherSigned = installerEnvelope(allocatedB.scoped);
  const otherInput = await observerPlanArchive(
    ownerEvidence.options(
      allocatedB.scoped,
      otherSigned,
      request,
      {},
      { registration: otherReg, os: otherOs },
    ),
  );
  const otherResult = observerPlanCli(otherInput);
  assert.equal(otherResult.status, 0, otherResult.stderr);
  const planB = JSON.parse(otherResult.stdout);
  const pinB = await referencePin(
    authorizeObserverInstall(observerTemplate, allocatedB.scoped, otherSigned),
  );
  assert.notEqual(pinB, routineDefinitionsSha256);
  assert.notEqual(planB.programSha256, plan.programSha256);
  const claimB = {
    installTicketId: ticketB,
    runSha256: allocatedB.scoped.approvedInstallerRunSha256,
    manifestSha256: planB.manifestSha256,
    nativeApprovalSha256: verifyObserverApproval(
      otherInput.registration,
      otherInput.os,
      observerTemplate,
      otherSigned,
    ).nativeApprovalSha256,
  };
  assert.equal(
    await reserve(otherOs.run, { ...claimB, installTicketId: ticketA }),
    false,
  );
  assert.equal(await reserve(otherOs.run, claimB), true);
  const reconciliation = (
    input,
    reviewPlan,
    read = readConsumed,
    conn = fixtureConnection(observer),
    functionPin = reviewPlan.manifestSha256 === plan.manifestSha256
      ? routineDefinitionsSha256
      : pinB,
  ) =>
    readEnrolledH0Observer({
      ...input,
      template: observerTemplate,
      witness: { readConsumed: read },
      getWorldEvidence: ownerOptions.get,
      connection: conn,
      readerRegistration: {
        ...registration,
        observerBindingSha256:
          input.registration.observerOwner.observerBindingSha256,
        observer: {
          ...registration.observer,
          prerequisiteManifestSha256: reviewPlan.manifestSha256,
          routineDefinitionsSha256: functionPin,
        },
      },
    });
  assert.deepEqual(await reconciliation(planInput, plan), {
    installation: "MATCHED",
    companion: "ABSENT",
    manifestSha256: plan.manifestSha256,
  });
  mock.timers.enable({ apis: ["Date"], now: Date.parse(expiresAt) + 1000 });
  try {
    assert.throws(
      () =>
        authorizeObserverInstall(
          observerTemplate,
          observerRegistration,
          installerBundle,
        ),
      /INSTALL_UNVERIFIED/u,
    );
    assert.equal(
      (await reconciliation(planInput, plan)).installation,
      "MATCHED",
    );
  } finally {
    mock.timers.reset();
  }
  const unconfirmed = { installation: "UNKNOWN" };
  assert.deepEqual(
    await reconciliation(planInput, plan, async (id) => ({
      ...(await readConsumed(id)),
      nativeApprovalSha256: hash("unrelated approval"),
    })),
    unconfirmed,
  );
  assert.deepEqual(await reconciliation(otherInput, planB), unconfirmed);
  // Even if supplied A's catalog pin, B cannot match A's actual embedded marker.
  assert.deepEqual(
    await reconciliation(
      otherInput,
      planB,
      readConsumed,
      fixtureConnection(observer),
      routineDefinitionsSha256,
    ),
    unconfirmed,
  );
  assert.deepEqual(
    await reconciliation(otherInput, planB, () => readConsumed(ticketA)),
    unconfirmed,
  );
  assert.deepEqual(
    await reconciliation(planInput, plan, async () => null),
    unconfirmed,
  );
  assert.deepEqual(
    await reconciliation(
      planInput,
      plan,
      readConsumed,
      fixtureConnection(writer),
    ),
    unconfirmed,
  );
  assert.equal(submitted, 1);
  console.log(
    JSON.stringify({
      fixtureOnly: true,
      allocatedTickets: 2,
      consumedTickets: 2,
      submitted: 1,
      lostAckInstaller: "MATCHED",
      otherApprovedRun: "UNKNOWN",
      reassignmentRejectedBeforeSigning: true,
      independentDefinitionPins: 2,
      afterExpiry: "READ_ONLY_MATCH",
      missingReceipt: "UNKNOWN",
      wrongReader: "UNKNOWN",
      companion: "ABSENT",
    }),
  );
  assert.deepEqual(await createLocalObserver(registration).read(), {
    ...before,
    ticketRows: 0,
  });
  await assert.rejects(
    createLocalObserver({ ...registration, observer: { oid: 1 } }).read(),
    /OBSERVER_UNVERIFIED/u,
  );
  await assert.rejects(
    createLocalObserver(registration, writer).read(),
    /OBSERVER_UNVERIFIED/u,
  );
  await assert.rejects(
    createLocalObserver({
      ...registration,
      enrollment: {
        ...registration.enrollment,
        targetSha256: hash("wrong target"),
      },
    }).read(),
    /OBSERVER_UNVERIFIED/u,
  );
  assert.throws(
    () =>
      h0ObserverConnectionOptions({
        ...registration,
        observer: {
          name: "world_v2_season1_h0_writer",
          oid: registration.enrollment.writer.oid,
        },
      }),
    /OBSERVER_UNVERIFIED/u,
  );
  const registeredRoles = (
    await registrar.query(
      "select rolname,oid from pg_roles where rolname=any($1::text[])",
      [
        [
          "postgres",
          "world_v2_season1_h0_writer",
          "world_v2_season1_h0_reader",
        ],
      ],
    )
  ).rows;
  const ids = new Map(
    registeredRoles.map((row) => [row.rolname, Number(row.oid)]),
  );
  const compilerPath = "scripts/season1-fixed-h0-enrollment.mjs";
  const compiler = await import(pathToFileURL(path.join(world, compilerPath)));
  const issuer = generateKeyPairSync("ed25519");
  const bound = (name) => ({
    name,
    oid: ids.get(name),
    bindingSha256: hash("fixture " + name),
  });
  const input = {
    proposal: bytes("database/proposals/season1-fixed-h0-initialization.sql"),
    baseline,
    expiresAt: new Date(Date.now() + 600000).toISOString(),
    registration: {
      targetSha256: target,
      registrar: { name: "postgres", oid: ids.get("postgres") },
      writer: bound("world_v2_season1_h0_writer"),
      reader: bound("world_v2_season1_h0_reader"),
      composerSha256: hash(bytes(compilerPath)),
      authorizationContext: {
        forwardReviewedMerge: "1".repeat(40),
        approvedRegistrarRunSha256: hash("fixture-only run"),
      },
      issuerPublicKeyPem: issuer.publicKey.export({
        type: "spki",
        format: "pem",
      }),
    },
  };
  const authorization = compiler.prepareSeason1H0EnrollmentAuthorization(input);
  const signature = sign(
    null,
    compiler.season1H0EnrollmentSigningBytes(authorization),
    issuer.privateKey,
  ).toString("base64url");
  const forecastProgram = compiler.authorizeSeason1H0EnrollmentSql(input, {
    authorization,
    signature,
  });
  // Preview the publisher-independent catalog in a rollback-only fixture.
  // Extract the fixed catalog expression from the already pinned observer template.
  const forecastSql = observerTemplate
    .toString("utf8")
    .match(
      /select encode\(sha256\(convert_to\(jsonb_build_array\(ledger, target_and_ticket->>'ticketState',[\s\S]*?into catalog;/u,
    )?.[0];
  assert(forecastSql);
  assert.match(forecastProgram, /commit;\s*$/iu);
  const forecast = await registrar.connect();
  let expectedCatalog;
  try {
    await forecast.query(forecastProgram.replace(/commit;\s*$/iu, ""));
    expectedCatalog = await scalar(
      forecast,
      forecastSql
        .replace(
          "ledger, target_and_ticket->>'ticketState'",
          "'530cc4522fe42567d2308f7b514c62c40baf2c076b5171b68d0073cc0af9ed43'::text, 'EMPTY'::text",
        )
        .replace("into catalog;", ";"),
    );
  } finally {
    await forecast.query("rollback");
    forecast.release();
  }
  assert.deepEqual(await readProbe(), before);
  const { runManagedH0CliFixture } =
    await import("./test-world-v2-season1-h0-managed-enrollment.mjs");
  await runManagedH0CliFixture(world, {
    ...observerRegistration,
    observerOid,
    writerOid: before.writerOid,
    readerOid: before.readerOid,
    prerequisiteManifestSha256: hash(
      observerInstallSigningBytes(installerBundle.manifest),
    ),
    bindingSha256: before.bindingSha256,
    routineDefinitionsSha256,
    beforeCatalogSha256: before.catalogSha256,
    afterCatalogSha256: expectedCatalog,
    openConnection: () => fixtureConnection(observer),
    submit: (program) => registrar.query(program),
  });

  const after = await readProbe();
  assert.equal(after.state, "INSTALLED");
  assert.equal(after.ticketState, "EMPTY");
  assert.equal(after.ticketRows, 0);
  assert.equal(after.worldInitialized, false);
  assert.equal(after.worldVersion, null);
  assert.equal(after.eventSequence, null);
  assert.equal(after.simulationRows, 0);
  assert.equal(after.targetSha256, before.targetSha256);
  assert.equal(after.exactRuntimeAcl, true);
  assert.notEqual(after.catalogSha256, before.catalogSha256);
  const finalized = {
    ...registration,
    afterCatalogSha256: after.catalogSha256,
  };
  assert.deepEqual(await createLocalObserver(finalized).read(), after);
  await assert.rejects(
    createLocalObserver({
      ...finalized,
      afterCatalogSha256: hash("unapproved catalog"),
    }).read(),
    /OBSERVER_UNVERIFIED/u,
  );

  assert.equal(
    await scalar(
      admin,
      `select count(*)::int from pg_auth_members
    where 'world_v2_h0_observer_owner'::regrole in (member,roleid)`,
    ),
    0,
  );
  assert.equal(
    await scalar(admin, "select to_regrole('world_v2_h0_observer_bootstrap')"),
    null,
  );
  assert.equal(
    await scalar(
      admin,
      "select to_regclass('world_v2.opening_seed_simulation_source')",
    ),
    null,
  );

  // A restrictive policy would hide a known row. The readback must refuse
  // the altered policy instead of producing another empty receipt.
  await admin.query(`create policy observer_fixture_hides_seed on world_v2.opening_seed
    as restrictive for select to world_v2_h0_observer_owner using (false)`);
  await assert.rejects(readProbe(), /SEASON1_H0_OBSERVATION_UNVERIFIED/u);
  await admin.query(
    "drop policy observer_fixture_hides_seed on world_v2.opening_seed",
  );
  assert.deepEqual(await readProbe(), after);
  const ledger = migrations.map((m) => [
    m.migration_id,
    m.sha256,
    m.artifact_source_commit,
    m.release_order,
  ]);
  await registrar.query(
    `insert into world_v2.season1_h0_ticket
    (manifest_sha256,target_sha256,writer,reader,expected_ledger,expires_at)
    values($1,$2,'world_v2_season1_h0_writer','world_v2_season1_h0_reader',$3,clock_timestamp()+interval '10 minutes')`,
    [hash("fixture ticket"), target, JSON.stringify(ledger)],
  );
  await assert.rejects(readProbe(), /SEASON1_H0_OBSERVATION_UNVERIFIED/u);
  assert.equal(
    await scalar(admin, "select count(*)::int from world_v2.world_head"),
    0,
  );
  assert.equal(
    await scalar(admin, "select count(*)::int from world_v2.opening_seed"),
    0,
  );
  assert.equal(
    await scalar(admin, "select count(*)::int from world_v2.schema_release"),
    23,
  );
  // Inject one synthetic row after the accepted empty receipts. Even when a
  // separate login is granted a column, RLS can still hide it completely.
  await admin.query(`
    grant usage on schema world_v2 to fixture_h0_partial_catalog_login;
    grant select (world_id) on world_v2.opening_seed to fixture_h0_partial_catalog_login;
    create policy observer_fixture_hides_seed on world_v2.opening_seed
      as restrictive for select to world_v2_h0_observer_owner using (false)`);
  await admin.query("insert into world_v2.world_head(world_id) values($1)", [
    worldId,
  ]);
  await admin.query(
    `insert into world_v2.opening_seed(
    world_id,seed_id,opening_world_version,replay_binding,canonical_payload,seed_fingerprint,bootstrapped_at_real)
    values($1,'FIXTURE_HIDDEN_SEED',0,'fixture','{}',$2,clock_timestamp())`,
    [worldId, seedPin],
  );
  assert.equal(
    await scalar(admin, "select count(*)::int from world_v2.opening_seed"),
    1,
  );
  assert.equal(
    await observe(partial, (tx) =>
      scalar(tx, "select count(world_id)::int from world_v2.opening_seed"),
    ),
    0,
  );
  await assert.rejects(readProbe(), /SEASON1_H0_OBSERVATION_UNVERIFIED/u);
  console.log(
    JSON.stringify({
      fixtureOnly: true,
      registrarSuperuser: false,
      registrarBypassRls: true,
      systemFunctionGrantOption: false,
      beforeTicket: before.ticketState,
      afterTicket: after.ticketState,
      independentlyMatchedPhysicalTarget: true,
      independentRoleSqlAndWriterDenied: true,
      deniedWrongTargetRoleSignatureExpiryOrRegistrarPrivilege: true,
      deniedVisibilityOrAclDrift: true,
      deniedNonemptyTicket: true,
      lostAcknowledgementResolvedByReadOnly: true,
      registrarSubmissions: submitted,
      verifiedWorldHeadRows: 0,
      verifiedWorldSeedRows: 0,
      hiddenFixtureRowRejected: true,
      activation: false,
      importedRows: 0,
      ledgerEntries: 23,
    }),
  );
} finally {
  await Promise.all(pools.map((pool) => pool.end()));
}
