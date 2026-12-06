import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import {
  releaseEnvironmentId,
  releaseRepository,
  releaseReviewerId,
  scopedManifestDigest,
  verifyScopedManifest,
} from "./season1-scoped-readback-manifest.mjs";
import {
  prepareScopedReadbackReview,
  releaseBinding,
  requireScopedReadbackEvidence,
} from "./review-world-v2-season1-scoped-readback.mjs";
import { runIsolatedScopedRelease } from "./run-world-v2-season1-scoped-readback.mjs";
import {
  prepareStagedReadback,
  renderStagedReadback,
  stagedPlanSha256,
} from "./season1-scoped-readback-staged.mjs";
import {
  directControlSql,
  directIssuer,
  directManager,
  renderDirectMigration,
} from "./season1-scoped-readback-direct.mjs";

const image =
  "postgres@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9";
const fixtureRevision = "4831f00cb0006141f19d28a1e8b51dd0dbabbefd";
const cli = new URL(
  "./run-world-v2-season1-scoped-readback.mjs",
  import.meta.url,
);
const installer = "fixture_scoped_installer";
const reader = releaseBinding.auditLogin;
const maintenance = "fixture_scoped_maintenance";
const checkout = execFileSync("git", ["rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
const observed = {
  status: "OBSERVED",
  head: "ABSENT",
  seed: "ABSENT",
  seedFingerprint: null,
  admission: "UNKNOWN",
  runtimeSwitches: "UNKNOWN",
  databaseControls: {
    activePlayerAuthorityPresent: false,
    executionRegistrationPresent: false,
    writerLeasePresent: false,
  },
  writeAuthorized: false,
};

function approval({
  containerId = "a".repeat(64),
  baselineSha256 = "b".repeat(64),
  operation = "install",
  staged = false,
  expiresAt = new Date(Date.now() + 600_000).toISOString(),
} = {}) {
  const fixed = Object.fromEntries(
    Object.entries(releaseBinding).filter(([key]) => key !== "sourceCommit"),
  );
  const manifest = {
    ...fixed,
    repository: releaseRepository,
    ref: "refs/heads/main",
    environmentId: releaseEnvironmentId,
    commit: checkout,
    baselineSha256,
    operation,
    installerLogin: installer,
    targetBindingRef: "docker-" + containerId,
    installerBindingRef: "installer-" + installer,
    auditBindingRef: "audit-" + reader,
    expiresAt,
    ...(staged && { stagedPlanSha256, stagedSchemaOwner: maintenance }),
  };
  return {
    manifest,
    ticket: {
      authorizedManifestSha256: scopedManifestDigest(manifest),
      installCommit: checkout,
      baselineSha256,
      containerId,
      scope: "DISPOSABLE_POSTGRES_ONLY",
      approved: true,
      attempt: 1,
      dispatcherId: 42,
      reviewerId: releaseReviewerId,
    },
  };
}

async function temp(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "scoped-installer-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

test("unapproved or misbound manifest never reaches a database transport", async () => {
  const cases = [
    [{ projectRef: "wrong" }, {}, /TARGET_OR_SOURCE_MISMATCH/],
    [{ installerLogin: "postgres" }, {}, /MANIFEST_INVALID/],
    [{ auditBindingRef: null }, {}, /MANIFEST_INVALID/],
    [{ expiresAt: "2000-01-01T00:00:00.000Z" }, {}, /MANIFEST_INVALID/],
    [{ commit: "c".repeat(40) }, {}, /MANIFEST_UNREVIEWED/],
    [{ operation: "rollback" }, {}, /MANIFEST_UNREVIEWED/],
    [{ baselineSha256: "d".repeat(64) }, {}, /MANIFEST_UNREVIEWED/],
    [{}, { approved: false }, /APPROVAL_OR_TARGET_UNVERIFIED/],
    [{}, { dispatcherId: releaseReviewerId }, /APPROVAL_OR_TARGET_UNVERIFIED/],
    [{}, { containerId: "c".repeat(64) }, /APPROVAL_OR_TARGET_UNVERIFIED/],
  ];
  for (const [changeManifest, changeTicket, expected] of cases) {
    const { manifest, ticket } = approval();
    await assert.rejects(
      runIsolatedScopedRelease({
        stage: "apply",
        manifest: { ...manifest, ...changeManifest },
        ticket: { ...ticket, ...changeTicket },
        query: () => assert.fail("unverified transport call"),
      }),
      expected,
    );
  }
});

test("lost or malformed post-commit receipt holds and never resubmits the transition", async (t) => {
  const journalDirectory = await temp(t);
  const { manifest, ticket } = approval();
  let mutations = 0;
  const query = async (identity, sql) => {
    assert.equal(identity, "installer");
    if (sql.startsWith("begin isolation level")) {
      return JSON.stringify({
        state: "INSTALLED_EXACT",
        baselineSha256: manifest.baselineSha256,
      });
    }
    mutations++;
    assert.match(sql, /\ncommit;\nselect 'SCOPED_COMMIT_ACK /u);
    return "acknowledgement lost after SQL";
  };
  const input = { manifest, ticket, query, journalDirectory };
  await assert.rejects(
    runIsolatedScopedRelease({ ...input, stage: "apply" }),
    /OUTCOME_UNKNOWN_HOLD_RECONCILE/,
  );
  await assert.rejects(
    runIsolatedScopedRelease({ ...input, stage: "apply" }),
    /ATTEMPT_ALREADY_RESERVED/,
  );
  const result = await runIsolatedScopedRelease({
    ...input,
    stage: "reconcile",
  });
  assert.equal(result.matchesDesiredCatalog, true);
  assert.equal(mutations, 1);
  await assert.rejects(
    runIsolatedScopedRelease({
      ...input,
      stage: "readback",
      query: async () => JSON.stringify({ status: "UNKNOWN" }),
    }),
    /READBACK_UNKNOWN_HOLD/,
  );
});

test("apply and separately approved rollback have distinct commit and readback receipts", async (t) => {
  const journalDirectory = await temp(t);
  for (const operation of ["install", "rollback"]) {
    const { manifest, ticket } = approval({ operation });
    const query = async (identity, sql) => {
      if (identity === "audit") {
        assert.match(sql, /repeatable read read only/u);
        return JSON.stringify(operation === "rollback" ? true : observed);
      }
      assert.match(
        sql,
        operation === "rollback" ? /drop role/u : /create role/u,
      );
      return "SCOPED_COMMIT_ACK " + ticket.authorizedManifestSha256;
    };
    const input = { manifest, ticket, query, journalDirectory };
    assert.equal(
      (await runIsolatedScopedRelease({ ...input, stage: "render" })).state,
      "RENDERED",
    );
    assert.equal(
      (await runIsolatedScopedRelease({ ...input, stage: "apply" })).state,
      "COMMIT_ACKNOWLEDGED",
    );
    const audit = await runIsolatedScopedRelease({
      ...input,
      stage: "readback",
    });
    assert.equal(
      audit.state,
      operation === "rollback"
        ? "SCOPED_INTERFACE_ABSENT"
        : "SCOPED_DATABASE_OBSERVED",
    );
  }
});

test("staged approval is isolated-only and binds the audited design and schema owner", async () => {
  const { manifest, ticket } = approval({ staged: true });
  assert.throws(
    () => verifyScopedManifest(manifest, ticket),
    /STAGED_MANIFEST_UNVERIFIED/,
  );
  for (const changed of [
    { stagedPlanSha256: "0".repeat(64) },
    { stagedSchemaOwner: manifest.auditLogin },
    { stagedSchemaOwner: "another_maintenance_owner" },
  ]) {
    await assert.rejects(
      runIsolatedScopedRelease({
        stage: "apply",
        manifest: { ...manifest, ...changed },
        ticket,
        query: () => assert.fail("staged mismatch reached transport"),
      }),
      /STAGED_MANIFEST_UNVERIFIED|MANIFEST_UNREVIEWED/,
    );
  }
});

async function stagedFixture(t, { restartable = false, direct = false } = {}) {
  const fixtureRoot = process.env.WORLD_SEED_READBACK_FIXTURE_ROOT;
  assert(
    fixtureRoot,
    "Set WORLD_SEED_READBACK_FIXTURE_ROOT to the existing World checkout",
  );
  const directory = await temp(t);
  const [
    bootstrap,
    writePassword,
    readPassword,
    managerPassword,
    issuerPassword,
  ] = Array.from({ length: direct ? 5 : 3 }, () =>
    randomBytes(24).toString("hex"),
  );
  const docker = (args, input) =>
    execFileSync("docker", args, {
      input,
      encoding: "utf8",
      timeout: 60_000,
      stdio: ["pipe", "pipe", "pipe"],
      env: {
        PATH: process.env.PATH,
        POSTGRES_PASSWORD: bootstrap,
        PGPASSWORD: bootstrap,
      },
    }).trim();
  const containerId = docker([
    "run",
    ...(restartable ? [] : ["--rm"]),
    "--detach",
    "--pull",
    "never",
    "--network",
    "none",
    "--label",
    "econmind.season1-isolated-installer=true",
    "--env",
    "POSTGRES_PASSWORD",
    "--env",
    "POSTGRES_INITDB_ARGS=--auth-host=scram-sha-256 --auth-local=scram-sha-256",
    image,
  ]);
  t.after(() =>
    docker(
      restartable
        ? ["rm", "--force", "--volumes", containerId]
        : ["stop", containerId],
    ),
  );
  const waitReady = async () => {
    for (let attempt = 0; ; attempt++) {
      try {
        docker(["exec", containerId, "pg_isready", "-q", "-h", "127.0.0.1"]);
        return;
      } catch (error) {
        if (attempt === 29) throw error;
        await delay(500);
      }
    }
  };
  await waitReady();
  const setup = (sql) =>
    docker(
      [
        "exec",
        "-i",
        "-e",
        "PGPASSWORD",
        containerId,
        "psql",
        "-X",
        "-qAt",
        "-v",
        "ON_ERROR_STOP=1",
        "-h",
        "127.0.0.1",
        "-U",
        "postgres",
      ],
      sql,
    );
  const fixture = (file) =>
    execFileSync(
      "git",
      ["-C", fixtureRoot, "show", fixtureRevision + ":" + file],
      { encoding: "utf8", maxBuffer: 2_000_000 },
    );
  const { migrations } = JSON.parse(
    fixture("database/migrations/manifest.json"),
  );
  assert.equal(migrations.length, 23);
  for (const migration of migrations.filter(
    (entry) => entry.release_order <= 19,
  ))
    setup(fixture(migration.path));
  setup(`
    insert into world_v2.schema_release (migration_id,artifact_sha256,source_repo_commit,release_order)
    select * from jsonb_to_recordset('${JSON.stringify(
      migrations.map((m) => ({
        id: m.migration_id,
        sha: m.sha256,
        ref: m.artifact_source_commit,
        position: m.release_order,
      })),
    )}') as v(id text,sha text,ref text,position int);
    create role world_v2_finance_budget_source_reader nologin;
    create role world_v2_social_source_reader nologin;
  `);
  for (const proposal of [
    "runtime-read-binding-storage",
    "runtime-admission-publication",
    "world-command-execution-registration",
  ])
    setup(fixture(`database/proposals/${proposal}.sql`));
  const owner = direct ? directManager : maintenance;
  setup(`
    create role ${reader} login noinherit password '${readPassword}';
    create role ${installer} login noinherit password '${writePassword}';
    ${
      direct
        ? `create role ${owner} login noinherit password '${managerPassword}';
        create role ${directIssuer} login noinherit password '${issuerPassword}';`
        : `create role ${owner} nologin noinherit;`
    }
    grant usage on schema world_v2 to ${installer};
    grant select on world_v2.schema_release to ${installer};
    grant maintain on world_v2.schema_release to ${owner};
    grant select on world_v2.schema_release to ${owner};
    grant usage on schema world_v2 to ${owner} with grant option;
    alter table world_v2.opening_seed owner to ${owner};
    alter table world_v2.world_command_execution_registration owner to ${owner};
    grant select (world_id, world_version, event_sequence) on world_v2.world_head to ${owner} with grant option;
    grant select (world_id) on world_v2.world_writer_lease to ${owner} with grant option;
    grant select (world_id, active) on world_v2.current_commit_authorization to ${owner} with grant option;
    insert into world_v2.world_head (world_id) values ('${releaseBinding.world}');
    insert into world_v2.opening_seed (world_id,seed_id,opening_world_version,replay_binding,canonical_payload,seed_fingerprint,bootstrapped_at_real)
    values ('${releaseBinding.world}','${releaseBinding.seed}',0,'fixture','fixture-only','${releaseBinding.seedFingerprint}',now());
  `);
  const { catalog } = await prepareScopedReadbackReview(releaseBinding);
  const start = JSON.parse(setup(catalog + ";"));
  assert.equal(start.state, "UNINSTALLED");
  const staged = await prepareStagedReadback(owner, { direct });
  const current = () => JSON.parse(setup(staged.catalog + ";"));
  const manage = async (operation) =>
    setup(
      await renderStagedReadback({
        owner,
        operation,
        baselineSha256: start.baselineSha256,
        direct,
      }),
    );
  const ticketFiles = async (options) => {
    const attemptDir = await mkdtemp(path.join(directory, "attempt-"));
    const manifestPath = path.join(attemptDir, "manifest.json");
    const ticketPath = path.join(attemptDir, "ticket.json");
    const { manifest, ticket } = approval({
      containerId,
      staged: true,
      baselineSha256: start.baselineSha256,
      ...options,
    });
    await writeFile(manifestPath, JSON.stringify(manifest), { mode: 0o600 });
    await writeFile(ticketPath, JSON.stringify(ticket), { mode: 0o600 });
    return [manifestPath, ticketPath];
  };
  const invokeTicket =
    (files) =>
    (stage, extra = {}) =>
      spawnSync(
        process.execPath,
        [cli.pathname, "--isolated", stage, ...files],
        {
          encoding: "utf8",
          timeout: 90_000,
          env: {
            PATH: process.env.PATH,
            SCOPED_FIXTURE_INSTALLER_PASSWORD: writePassword,
            SCOPED_FIXTURE_AUDIT_PASSWORD: readPassword,
            ...extra,
          },
        },
      );
  const runTicket = async (options) => invokeTicket(await ticketFiles(options));
  const result = (run, expected) => {
    if (run.status !== 0) {
      const logs = spawnSync("docker", ["logs", containerId], {
        encoding: "utf8",
      });
      const recentErrors = logs.stderr
        .split("\n")
        .filter((line) => /\b(PANIC|FATAL|ERROR|WARNING):/u.test(line))
        .slice(-5)
        .join("\n");
      assert.fail(run.stderr + recentErrors);
    }
    const receipt = JSON.parse(run.stdout);
    assert.equal(receipt.state, expected);
    return receipt;
  };
  const assertNoMemberships = () =>
    assert.equal(
      setup(`
    select count(*) from pg_catalog.pg_auth_members m
    join pg_catalog.pg_roles r on r.oid in (m.member,m.roleid)
    where r.rolname in ('${reader}','${installer}','${owner}','${directIssuer}','world_v2_season1_audit_owner');
  `),
      "0",
    );
  const assertOutsideWindow = () => {
    assertNoMemberships();
    assert.equal(
      setup(`select not has_table_privilege('${installer}','world_v2.opening_seed','SELECT,INSERT,UPDATE,DELETE')
      and not has_database_privilege('${installer}','postgres','CREATE') and not rolcreaterole
      from pg_catalog.pg_roles where rolname='${installer}';`),
      "t",
    );
  };
  return {
    containerId,
    bootstrap,
    writePassword,
    readPassword,
    managerPassword,
    issuerPassword,
    setup,
    start,
    current,
    manage,
    runTicket,
    ticketFiles,
    invokeTicket,
    result,
    assertOutsideWindow,
    stopForRestart: restartable
      ? () => {
          docker(["stop", containerId]);
          return docker([
            "inspect",
            "--format",
            "{{.State.FinishedAt}}",
            containerId,
          ]);
        }
      : undefined,
    startAfterRestart: restartable
      ? async () => {
          docker(["start", containerId]);
          await waitReady();
        }
      : undefined,
  };
}

function fixtureSession(t, target, role, password, application) {
  const connection = spawn(
    "docker",
    [
      "exec",
      "-i",
      "-e",
      "PGPASSWORD",
      "-e",
      "PGAPPNAME",
      target,
      "psql",
      "-X",
      "-qAt",
      "-w",
      "-v",
      "ON_ERROR_STOP=1",
      "-h",
      "127.0.0.1",
      "-d",
      "postgres",
      "-U",
      role,
    ],
    {
      env: {
        PATH: process.env.PATH,
        PGPASSWORD: password,
        PGAPPNAME: application,
      },
      stdio: ["pipe", "pipe", "pipe"],
    },
  );
  connection.stderr.resume();
  const closed = once(connection, "close");
  t.after(() => connection.kill());
  const lines = createInterface({ input: connection.stdout })[
    Symbol.asyncIterator
  ]();
  const readUntil = async (marker) => {
    const rows = [];
    for (let item = await lines.next(); !item.done; item = await lines.next()) {
      if (item.value === marker) return rows;
      if (item.value) rows.push(item.value);
    }
    assert.fail(`fixture session closed before ${marker}`);
  };
  return {
    write: (sql) => connection.stdin.write(sql + "\n"),
    readUntil,
    closed,
    end: () => connection.stdin.end(),
  };
}

// The fixture holds the real PostgreSQL client before, rather than after,
// delivery of the commit acknowledgement. The runner's journal is unmodified.
const runnerWithLostAck = String.raw`
  import { execFileSync } from "node:child_process";
  import { readFile } from "node:fs/promises";
  import path from "node:path";
  const [module, manifestPath, ticketPath, publisher] = process.argv.slice(1);
  const { runIsolatedScopedRelease } = await import(module);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const ticket = JSON.parse(await readFile(ticketPath, "utf8"));
  const query = (identity, sql) => {
    const acknowledgement = "\ncommit;\nselect 'SCOPED_COMMIT_ACK ";
    if (identity !== "installer" || !sql.includes(acknowledgement))
      throw new Error("FIXTURE_EXPECTS_GUARDED_INSTALL");
    const buffered = sql.replace(
      acknowledgement, "\ncommit;\nselect pg_catalog.pg_sleep(60);\nselect 'SCOPED_COMMIT_ACK ",
    );
    return execFileSync("docker", [
      "exec", "-i", "-e", "PGPASSWORD", "-e", "PGAPPNAME", ticket.containerId,
      "psql", "-X", "-qAt", "-w", "-v", "ON_ERROR_STOP=1", "-h", "127.0.0.1",
      "-d", "postgres", "-U", publisher,
    ], { input: buffered, encoding: "utf8", timeout: 70_000 }).trim();
  };
  try {
    const result = await runIsolatedScopedRelease({
      stage: "apply", manifest, ticket, journalDirectory: path.dirname(ticketPath), query,
    });
    process.stdout.write(JSON.stringify(result));
  } catch {
    process.exitCode = 1;
  }
`;

test(
  "isolated CLI installs and rolls back the real staged interface under separate SCRAM identities",
  { timeout: 120_000 },
  async (t) => {
    const {
      containerId,
      readPassword,
      setup,
      start,
      current,
      manage,
      runTicket,
      result,
      assertOutsideWindow,
    } = await stagedFixture(t);
    const inWindow = (apply) => {
      setup(
        `grant ${maintenance} to ${installer} with inherit true, set false, admin false;`,
      );
      try {
        return apply("apply");
      } finally {
        setup(`revoke ${maintenance} from ${installer};`);
      }
    };
    await manage("prepare");
    assert.deepEqual(current(), { ...start, state: "PREPARED_EXACT" });
    assertOutsideWindow();
    const install = await runTicket({ operation: "install" });
    const legacy = await runTicket({ operation: "install", staged: false });
    const unprivileged = await runTicket({ operation: "install" });
    result(install("render"), "RENDERED");
    result(install("reconcile"), "PREPARED_EXACT");
    assert.equal(install("readback").status, 1);
    assert.match(inWindow(legacy).stderr, /OUTCOME_UNKNOWN_HOLD_RECONCILE/u);
    assert.match(
      unprivileged("apply").stderr,
      /OUTCOME_UNKNOWN_HOLD_RECONCILE/u,
    );
    assertOutsideWindow();
    assert.deepEqual(current(), { ...start, state: "PREPARED_EXACT" });

    result(inWindow(install), "COMMIT_ACKNOWLEDGED");
    assertOutsideWindow();
    result(install("reconcile"), "INSTALLED_EXACT");
    assert.deepEqual(JSON.parse(setup(catalog + ";")), {
      ...start,
      state: "INSTALLED_EXACT",
    });
    const snapshot = result(
      install("readback"),
      "SCOPED_DATABASE_OBSERVED",
    ).snapshot;
    assert.deepEqual(snapshot, {
      ...observed,
      head: "H0",
      seed: "EXACT",
      seedFingerprint: releaseBinding.seedFingerprint,
    });
    assert.equal(
      install("readback", { SCOPED_FIXTURE_AUDIT_PASSWORD: writePassword })
        .status,
      1,
    );
    assert.equal(
      setup(`select not has_any_column_privilege('${reader}','world_v2.opening_seed','SELECT,INSERT,UPDATE')
    and not has_table_privilege('${reader}','world_v2.opening_seed','INSERT,UPDATE,DELETE,TRUNCATE');`),
      "t",
    );

    const session = spawn(
      "docker",
      [
        "exec",
        "-i",
        "-e",
        "PGPASSWORD",
        containerId,
        "psql",
        "-X",
        "-qAt",
        "-w",
        "-h",
        "127.0.0.1",
        "-d",
        "postgres",
        "-U",
        reader,
      ],
      {
        env: { PATH: process.env.PATH, PGPASSWORD: readPassword },
        stdio: ["pipe", "pipe", "pipe"],
      },
    );
    t.after(() => session.kill());
    session.stderr.resume();
    const lines = createInterface({ input: session.stdout })[
      Symbol.asyncIterator
    ]();
    const exchange = async (sql, marker) => {
      const output = [];
      session.stdin.write(sql + "\n\\echo " + marker + "\n");
      for (
        let item = await lines.next();
        !item.done;
        item = await lines.next()
      ) {
        if (item.value === marker) return output;
        output.push(item.value);
      }
      assert.fail("persistent audit session closed before marker");
    };
    const readPrepared =
      "begin isolation level repeatable read read only; execute audit_cached;\n\\echo SQLSTATE :SQLSTATE\nrollback;";
    await exchange(
      `prepare audit_cached as select world_v2_season1_audit.read_seed_snapshot(
    '${releaseBinding.projectRef}','${releaseBinding.world}','${releaseBinding.seed}','${releaseBinding.seedFingerprint}');`,
      "PREPARED",
    );
    assert.equal(
      JSON.parse((await exchange(readPrepared, "BEFORE"))[0]).status,
      "OBSERVED",
    );

    const rollback = await runTicket({ operation: "rollback" });
    result(inWindow(rollback), "COMMIT_ACKNOWLEDGED");
    assertOutsideWindow();
    result(rollback("reconcile"), "PREPARED_EXACT");
    result(rollback("readback"), "SCOPED_INTERFACE_INACCESSIBLE");
    const after = await exchange(readPrepared, "AFTER");
    const statuses = after
      .filter((line) => line.startsWith("{"))
      .map((line) => JSON.parse(line).status);
    assert.equal(statuses.includes("OBSERVED"), false);
    assert(
      statuses.includes("UNKNOWN") || after.includes("SQLSTATE 42501"),
      "a cached audit statement must fail closed after rollback",
    );
    const closed = once(session, "close");
    session.stdin.end();
    await closed;

    // A matching catalog without a required grant option fails inside the
    // transaction. Earlier grants and policies cannot survive its failure.
    setup(
      `revoke select (world_id) on world_v2.world_writer_lease from ${maintenance};`,
    );
    const beforeFailure = current();
    assert.equal(beforeFailure.state, "PREPARED_EXACT");
    const failing = await runTicket({
      operation: "install",
      baselineSha256: beforeFailure.baselineSha256,
    });
    assert.match(inWindow(failing).stderr, /OUTCOME_UNKNOWN_HOLD_RECONCILE/u);
    const failedAttemptLog = spawnSync("docker", ["logs", containerId], {
      encoding: "utf8",
    });
    assert.equal(failedAttemptLog.status, 0);
    const failedSql =
      (failedAttemptLog.stdout + failedAttemptLog.stderr)
        .split("\n")
        .filter((line) => /\bERROR:/u.test(line))
        .at(-1)
        ?.split("ERROR:")[1]
        ?.trim() ?? "";
    assert.equal(
      failedSql,
      'permission denied for column "world_id" of relation "world_writer_lease"',
      "the matching baseline must reach SQL and fail inside the transition",
    );
    assert.deepEqual(current(), beforeFailure);
    assertOutsideWindow();
    assert.match(failing("apply").stderr, /ATTEMPT_ALREADY_RESERVED_HOLD/u);
    setup(
      `grant select (world_id) on world_v2.world_writer_lease to ${maintenance} with grant option;`,
    );
    await manage("cleanup");
    assert.deepEqual(JSON.parse(setup(catalog + ";")), start);
    assertOutsideWindow();
    assert.equal(
      setup(
        `select count(*) from world_v2.opening_seed where world_id='${releaseBinding.world}';`,
      ),
      "1",
    );
    t.diagnostic(
      JSON.stringify({
        postgres: setup("show server_version;"),
        stagedPlanSha256,
        originalAndRestoredCatalogSha256: start.baselineSha256,
        independentReadback: {
          head: snapshot.head,
          seed: snapshot.seed,
          seedFingerprint: snapshot.seedFingerprint,
        },
        cachedReadbackAfterRollback: "DENIED",
        persistentMembershipsAfterFailure: 0,
        productionRequests: 0,
      }),
    );
  },
);

test(
  "independent supervisor reclaims the maintenance window after runner loss",
  { timeout: 120_000 },
  async (t) => {
    const fixture = await stagedFixture(t);
    const { containerId, bootstrap, writePassword, readPassword, setup } =
      fixture;
    await fixture.manage("prepare");
    const files = await fixture.ticketFiles({ operation: "install" });
    const invoke = fixture.invokeTicket(files);
    const supervisor = fixtureSession(
      t,
      containerId,
      "postgres",
      bootstrap,
      "fixture-window-supervisor",
    );
    const stale = fixtureSession(
      t,
      containerId,
      installer,
      writePassword,
      "fixture-stale-publisher",
    );
    const audit = fixtureSession(
      t,
      containerId,
      reader,
      readPassword,
      "fixture-independent-audit",
    );
    const membership = (role = "session_user") =>
      `select pg_has_role(${role}, '${maintenance}', 'USAGE');`;
    audit.write("select pg_backend_pid();\n\\echo AUDIT_CONNECTED");
    const [auditPid] = await audit.readUntil("AUDIT_CONNECTED");
    supervisor.write(`
begin;
grant ${maintenance} to ${installer} with inherit true, set false, admin false;
\\echo WINDOW_UNCOMMITTED
`);
    await supervisor.readUntil("WINDOW_UNCOMMITTED");
    stale.write(membership() + "\n\\echo PUBLISHER_BEFORE_COMMIT");
    assert.deepEqual(await stale.readUntil("PUBLISHER_BEFORE_COMMIT"), ["f"]);

    // This autonomous database session is armed before the runner starts.
    // Revoke at the start of the safety margin. Terminate only the dedicated
    // publisher's client backends on the fixed fixture database after REVOKE.
    supervisor.write(`
select clock_timestamp()+interval '12 seconds' as cutoff \\gset
commit;
select jsonb_build_object('deadlineMs',floor(extract(epoch from :'cutoff'::timestamptz)*1000)::bigint,
  'supervisorPid',pg_backend_pid());
\\echo WINDOW_ARMED
select pg_sleep_until(:'cutoff'::timestamptz - interval '3 seconds');
set lock_timeout = '1s';
set statement_timeout = '2.5s';
revoke ${maintenance} from ${installer};
with ended as materialized (
  select pid, pg_terminate_backend(pid, 1000) as removed
  from pg_stat_activity where datname=current_database()
    and usename='${installer}' and backend_type='client backend'
)
select jsonb_build_object('terminated',coalesce(jsonb_agg(pid),'[]'::jsonb),
  'terminatedAll',coalesce(bool_and(removed),true),
  'finishedMs',floor(extract(epoch from clock_timestamp())*1000)::bigint,
  'membershipRemains',pg_has_role('${installer}','${maintenance}','USAGE')) from ended;
\\echo WINDOW_RECLAIMED
`);
    const [leaseRow] = await supervisor.readUntil("WINDOW_ARMED");
    const lease = JSON.parse(leaseRow);
    stale.write(`
begin isolation level repeatable read;
select pg_backend_pid();
${membership()}
\\echo STALE_WINDOW_CONFIRMED
select pg_sleep(60);
`);
    const [stalePid, inherited] = await stale.readUntil(
      "STALE_WINDOW_CONFIRMED",
    );
    assert.equal(inherited, "t");
    assert.notEqual(Number(stalePid), lease.supervisorPid);

    const runner = spawn(
      process.execPath,
      [
        "--input-type=module",
        "--eval",
        runnerWithLostAck,
        "--",
        cli.href,
        ...files,
        installer,
      ],
      {
        env: {
          PATH: process.env.PATH,
          PGPASSWORD: writePassword,
          PGAPPNAME: "fixture-runner-lost-ack",
        },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    const runnerClosed = once(runner, "close");
    t.after(() => runner.kill());
    let response = "";
    runner.stdout.on("data", (chunk) => {
      response += chunk;
    });
    runner.stderr.resume();
    const isInAckGap = () =>
      setup(`
select exists (
  select 1 from pg_stat_activity where datname=current_database()
    and usename='${installer}' and application_name='fixture-runner-lost-ack'
    and wait_event='PgSleep'
);
`) === "t";
    let ackWasWithheld = false;
    while (Date.now() < lease.deadlineMs - 3500) {
      if (isInAckGap()) {
        ackWasWithheld = true;
        break;
      }
      await delay(50);
    }
    assert(
      ackWasWithheld,
      "the actual publish transaction must reach the post-COMMIT gap",
    );
    assert(runner.kill("SIGKILL"));
    assert.deepEqual(await runnerClosed, [null, "SIGKILL"]);
    assert.equal(response, "");
    assert.equal(
      setup(membership(`'${installer}'`)),
      "t",
      "runner loss alone does not revoke the membership",
    );

    const [recoveryRow] = await supervisor.readUntil("WINDOW_RECLAIMED");
    const recovery = JSON.parse(recoveryRow);
    assert(
      recovery.finishedMs <= lease.deadlineMs,
      "independent reclaim must finish before the fixed deadline",
    );
    assert.equal(recovery.membershipRemains, false);
    assert.equal(recovery.terminatedAll, true);
    assert(recovery.terminated.includes(Number(stalePid)));
    assert.notEqual((await stale.closed)[0], 0);
    fixture.assertOutsideWindow();
    supervisor.end();
    assert.equal((await supervisor.closed)[0], 0);

    const reconnect = fixtureSession(
      t,
      containerId,
      installer,
      writePassword,
      "fixture-publisher-reconnect",
    );
    reconnect.write(membership() + "\n\\echo RECONNECTED_WITHOUT_MAINTENANCE");
    assert.deepEqual(
      await reconnect.readUntil("RECONNECTED_WITHOUT_MAINTENANCE"),
      ["f"],
    );
    reconnect.write(
      "begin; lock table world_v2.opening_seed in share row exclusive mode; rollback;",
    );
    reconnect.end();
    assert.notEqual((await reconnect.closed)[0], 0);
    audit.write("select pg_backend_pid();\n\\echo AUDIT_STILL_CONNECTED");
    assert.deepEqual(await audit.readUntil("AUDIT_STILL_CONNECTED"), [
      auditPid,
    ]);
    audit.end();
    assert.equal((await audit.closed)[0], 0);

    const reconciled = fixture.result(invoke("reconcile"), "INSTALLED_EXACT");
    assert.equal(reconciled.matchesDesiredCatalog, true);
    assert.match(invoke("apply").stderr, /ATTEMPT_ALREADY_RESERVED_HOLD/u);
    const snapshot = fixture.result(
      invoke("readback"),
      "SCOPED_DATABASE_OBSERVED",
    ).snapshot;
    assert.equal(snapshot.seedFingerprint, releaseBinding.seedFingerprint);
    assert.equal(snapshot.writeAuthorized, false);
    assert.equal(
      invoke("readback", { SCOPED_FIXTURE_AUDIT_PASSWORD: writePassword })
        .status,
      1,
    );
    assert.deepEqual(fixture.current(), {
      ...fixture.start,
      state: "INSTALLED_EXACT",
    });
    t.diagnostic(
      JSON.stringify({
        postgres: setup("show server_version;"),
        managementWindowMs: 12_000,
        recoveryCompletedBeforeDeadlineMs:
          lease.deadlineMs - recovery.finishedMs,
        committedGrantRequired: true,
        runnerKilledBeforeAcknowledgement: true,
        stalePublisherTerminated: true,
        membershipAfterRecovery: 0,
        reconnectMaintenanceDenied: true,
        auditConnectionPreserved: true,
        readOnlyReconciliation: "INSTALLED_EXACT",
        replay: "REFUSED",
        productionRequests: 0,
      }),
    );
  },
);

test(
  "restart after expiry exposes the retained maintenance grant before supervision returns",
  { timeout: 120_000 },
  async (t) => {
    const fixture = await stagedFixture(t, { restartable: true });
    const { containerId, current, setup, start, writePassword } = fixture;
    await fixture.manage("prepare");
    const prepared = { ...start, state: "PREPARED_EXACT" };
    assert.deepEqual(current(), prepared);
    assert.equal(
      setup("select count(*) from pg_extension where extname='pg_cron';"),
      "0",
    );
    const clusterStamp = () =>
      JSON.parse(
        setup(`
    select jsonb_build_object('identity',system_identifier::text,
      'bootMs',floor(extract(epoch from pg_postmaster_start_time())*1000)::bigint,
      'clockMs',floor(extract(epoch from clock_timestamp())*1000)::bigint)
    from pg_control_system();
  `),
      );
    const before = clusterStamp();
    const deadline = before.clockMs + 8_000;
    const { manifest, ticket } = approval({
      containerId,
      staged: true,
      baselineSha256: start.baselineSha256,
      expiresAt: new Date(deadline).toISOString(),
    });
    // Capture the exact guarded SQL from the ordinary release entry point
    // while it is authorized. The simulated transport does not send it yet.
    let bufferedSql;
    await assert.rejects(
      runIsolatedScopedRelease({
        stage: "apply",
        ticket,
        manifest,
        journalDirectory: await temp(t),
        query: async (identity, sql) => {
          assert.equal(identity, "installer");
          bufferedSql = sql;
          throw new Error("FIXTURE_BUFFERED_WITHOUT_SENDING");
        },
      }),
      /OUTCOME_UNKNOWN_HOLD_RECONCILE/u,
    );
    assert.equal(typeof bufferedSql, "string");
    setup(
      `grant ${maintenance} to ${installer} with inherit true, set false, admin false;`,
    );
    const stoppedAt = Date.parse(fixture.stopForRestart());
    assert(
      stoppedAt < deadline,
      "the database must be offline before the lease expires",
    );
    await delay(Math.max(0, deadline + 100 - Date.now()));
    await fixture.startAfterRestart();
    const after = clusterStamp();
    assert.equal(after.identity, before.identity);
    assert(after.bootMs > before.bootMs && after.bootMs >= deadline);
    assert.equal(
      setup(`select pg_has_role('${installer}','${maintenance}','USAGE');`),
      "t",
    );

    // Submit the buffered, exact SQL as the restricted publisher. The
    // database must enforce expiry even if the client cannot revalidate.
    const publisherSql = (input) =>
      spawnSync(
        "docker",
        [
          "exec",
          "-i",
          "-e",
          "PGPASSWORD",
          containerId,
          "psql",
          "-X",
          "-qAt",
          "-w",
          "-v",
          "ON_ERROR_STOP=1",
          "-h",
          "127.0.0.1",
          "-d",
          "postgres",
          "-U",
          installer,
        ],
        {
          input,
          encoding: "utf8",
          timeout: 10_000,
          env: {
            PATH: process.env.PATH,
            PGPASSWORD: writePassword,
          },
        },
      );
    const guarded = publisherSql(bufferedSql);
    assert.equal(guarded.status, 3);
    assert.match(guarded.stderr, /SCOPED_RELEASE_APPROVAL_EXPIRED/u);
    assert.doesNotMatch(guarded.stdout, /SCOPED_COMMIT_ACK/u);
    assert.deepEqual(current(), prepared);

    // This no-op DDL is permitted by the retained object-owner membership.
    // Roll it back in the fixture. Its acceptance is the production blocker.
    const staleOwner = publisherSql(`
    begin;
    alter table world_v2.opening_seed force row level security;
    select 'OWNER_DDL_ACCEPTED_BEFORE_ROLLBACK';
    rollback;
  `);
    assert.equal(staleOwner.status, 0, staleOwner.stderr);
    assert.equal(
      staleOwner.stdout.trim(),
      "OWNER_DDL_ACCEPTED_BEFORE_ROLLBACK",
    );
    assert.deepEqual(current(), prepared);
    t.diagnostic(
      JSON.stringify({
        postgres: setup("show server_version;"),
        sameCluster: true,
        offlineAtExpiry: true,
        restartedAfterExpiry: true,
        supervisorRecovered: false,
        scheduledRevocationAvailable: false,
        guardedTransition: "DATABASE_DENIED_EXPIRED",
        inheritedMaintenanceSurvived: true,
        directOwnerDdl: "ACCEPTED_THEN_ROLLED_BACK",
        originalPreparedCatalogUnchanged: true,
        productionRequests: 0,
      }),
    );
  },
);

test(
  "trusted direct migration leaves no publisher authority across expiry or disconnect",
  { timeout: 120_000 },
  async (t) => {
    const fixture = await stagedFixture(t, { direct: true, restartable: true });
    const {
      containerId,
      setup,
      current,
      start,
      managerPassword,
      issuerPassword,
      writePassword,
      readPassword,
    } = fixture;
    setup(`begin;
    grant create on database postgres to ${directIssuer};
    set local role ${directIssuer};
    ${await directControlSql()}
    reset role;
    revoke create on database postgres from ${directIssuer};
    grant execute on function pg_catalog.pg_control_system() to ${directManager};
  commit;`);
    await fixture.manage("prepare");
    const prepared = { ...start, state: "PREPARED_EXACT" };
    const installed = { ...start, state: "INSTALLED_EXACT" };
    assert.deepEqual(current(), prepared);
    fixture.assertOutsideWindow();

    const sqlAs = (role, password, input) =>
      spawnSync(
        "docker",
        [
          "exec",
          "-i",
          "-e",
          "PGPASSWORD",
          containerId,
          "psql",
          "-X",
          "-qAt",
          "-w",
          "-v",
          "ON_ERROR_STOP=1",
          "-h",
          "127.0.0.1",
          "-d",
          "postgres",
          "-U",
          role,
        ],
        {
          input,
          encoding: "utf8",
          timeout: 20_000,
          env: { PATH: process.env.PATH, PGPASSWORD: password },
        },
      );
    const manageSql = (sql) => sqlAs(directManager, managerPassword, sql);
    const assertDenied = (result, expected) => {
      assert.equal(result.status, 3, result.stderr);
      assert.match(result.stderr, expected);
      assert.doesNotMatch(result.stdout, /SCOPED_DIRECT_COMMIT_ACK/u);
    };
    const clusterId = setup(
      "select system_identifier::text from pg_control_system();",
    );
    const request = (operation, deltaMs = 60_000, target = clusterId) =>
      renderDirectMigration({
        operation,
        requestId: randomUUID(),
        commit: checkout,
        clusterId: target,
        baselineSha256: start.baselineSha256,
        expiresAt: new Date(Date.now() + deltaMs).toISOString(),
      });
    const issue = (command, binding = command.manifest) => {
      const json = JSON.stringify(binding).replaceAll("'", "''");
      const issuer = sqlAs(
        directIssuer,
        issuerPassword,
        `insert into world_v2_season1_control.approvals
      (manifest_sha256,binding) values ('${command.manifestSha256}','${json}'::jsonb);`,
      );
      assert.equal(issuer.status, 0, issuer.stderr);
    };
    const countReceipts = () =>
      setup("select count(*) from world_v2_season1_control.receipts;");
    const awaitExpiry = async (command) => {
      await delay(
        Math.max(0, Date.parse(command.manifest.expiresAt) - Date.now() + 100),
      );
      assert.equal(
        setup(
          `select clock_timestamp() >= '${command.manifest.expiresAt}'::timestamptz;`,
        ),
        "t",
      );
    };
    const openBeforeCommit = async (command) => {
      const cut = command.sql.lastIndexOf("\ncommit;\nselect ");
      assert(cut > 0);
      const connection = fixtureSession(
        t,
        containerId,
        directManager,
        managerPassword,
        "fixture-direct-before-commit",
      );
      connection.write(command.sql.slice(0, cut) + "\n\\echo READY_TO_COMMIT");
      await connection.readUntil("READY_TO_COMMIT");
      return connection;
    };
    const apply = (command) => {
      const result = manageSql(command.sql);
      assert.equal(result.status, 0, result.stderr);
      assert.equal(
        result.stdout.trim(),
        "SCOPED_DIRECT_COMMIT_ACK " + command.manifestSha256,
      );
    };

    const mismatched = await request("install");
    issue(mismatched, { ...mismatched.manifest, seed: "FIXTURE_WRONG_SEED" });
    assertDenied(
      manageSql(mismatched.sql),
      /SCOPED_DIRECT_APPROVAL_NOT_BOUND/u,
    );
    const wrongTarget = await request("install", 60_000, "0");
    issue(wrongTarget);
    assertDenied(
      manageSql(wrongTarget.sql),
      /SCOPED_DIRECT_IDENTITY_OR_TARGET_UNVERIFIED/u,
    );
    const disabledGate = await request("install");
    issue(disabledGate);
    setup(
      "alter table world_v2_season1_control.receipts disable trigger enforce_receipt_deadline;",
    );
    assertDenied(
      manageSql(disabledGate.sql),
      /SCOPED_DIRECT_COMMIT_GATE_UNVERIFIED/u,
    );
    setup(
      "alter table world_v2_season1_control.receipts enable trigger enforce_receipt_deadline;",
    );
    const expired = await request("install", -1000);
    issue(expired);
    assertDenied(manageSql(expired.sql), /SCOPED_DIRECT_APPROVAL_EXPIRED/u);
    assert.deepEqual(current(), prepared);
    assert.equal(countReceipts(), "0");

    const delayedCommit = await request("install", 4_000);
    issue(delayedCommit);
    const delayed = await openBeforeCommit(delayedCommit);
    assert.equal(countReceipts(), "0");
    await awaitExpiry(delayedCommit);
    delayed.write("commit;");
    delayed.end();
    assert.equal((await delayed.closed)[0], 3);
    const server = spawnSync("docker", ["logs", containerId], {
      encoding: "utf8",
    });
    assert.match(
      server.stdout + server.stderr,
      /SCOPED_DIRECT_COMMIT_APPROVAL_EXPIRED_OR_UNBOUND/u,
    );
    assert.deepEqual(current(), prepared);
    assert.equal(countReceipts(), "0");

    const install = await request("install");
    issue(install);
    assertDenied(
      sqlAs(installer, writePassword, install.sql),
      /SCOPED_DIRECT_IDENTITY_OR_TARGET_UNVERIFIED/u,
    );
    assertDenied(
      manageSql(
        "update world_v2_season1_control.approvals set revoked=false where false;",
      ),
      /permission denied for table approvals/u,
    );
    apply(install);
    assert.deepEqual(current(), installed);
    assert.equal(countReceipts(), "1");
    assert.equal(
      setup("select executed_by from world_v2_season1_control.receipts;"),
      directManager,
    );
    const { catalog: legacyCatalog } =
      await prepareScopedReadbackReview(releaseBinding);
    assert.deepEqual(JSON.parse(setup(legacyCatalog + ";")), installed);
    const auditor = sqlAs(
      reader,
      readPassword,
      `
    begin isolation level repeatable read read only;
    select world_v2_season1_audit.read_seed_snapshot('${releaseBinding.projectRef}',
      '${releaseBinding.world}','${releaseBinding.seed}','${releaseBinding.seedFingerprint}');
    rollback;`,
    );
    assert.equal(auditor.status, 0, auditor.stderr);
    const snapshot = requireScopedReadbackEvidence([
      { snapshot: JSON.parse(auditor.stdout) },
    ]);
    assert.deepEqual(snapshot, {
      ...observed,
      head: "H0",
      seed: "EXACT",
      seedFingerprint: releaseBinding.seedFingerprint,
    });

    const disconnected = await request("rollback", 6_000);
    issue(disconnected);
    const abandoned = await openBeforeCommit(disconnected);
    abandoned.end();
    assert.equal((await abandoned.closed)[0], 0);
    assert(
      Date.parse(fixture.stopForRestart()) <
        Date.parse(disconnected.manifest.expiresAt),
    );
    await delay(
      Math.max(
        0,
        Date.parse(disconnected.manifest.expiresAt) - Date.now() + 100,
      ),
    );
    await fixture.startAfterRestart();
    await awaitExpiry(disconnected);
    assert.equal(
      setup("select system_identifier::text from pg_control_system();"),
      clusterId,
    );
    assert.equal(
      setup(
        `select pg_postmaster_start_time() >= '${disconnected.manifest.expiresAt}'::timestamptz;`,
      ),
      "t",
    );
    assert.deepEqual(current(), installed);
    assert.equal(countReceipts(), "1");
    assertDenied(
      manageSql(disconnected.sql),
      /SCOPED_DIRECT_APPROVAL_EXPIRED/u,
    );
    assertDenied(
      sqlAs(
        installer,
        writePassword,
        "begin; alter table world_v2.opening_seed force row level security; rollback;",
      ),
      /must be owner|permission denied/u,
    );
    fixture.assertOutsideWindow();

    const rollback = await request("rollback");
    issue(rollback);
    apply(rollback);
    assert.deepEqual(current(), prepared);
    assert.equal(countReceipts(), "2");
    await fixture.manage("cleanup");
    assert.deepEqual(current(), start);
    fixture.assertOutsideWindow();
    t.diagnostic(
      JSON.stringify({
        postgres: setup("show server_version;"),
        nativeInstallAndRollback: "COMMITTED",
        wrongBindingAndTarget: "DATABASE_DENIED",
        expiredAtWrite: "DATABASE_DENIED",
        expiredBetweenFinalStatementAndCommit: "DATABASE_ROLLBACK",
        disconnectedMigration: "DATABASE_ROLLBACK",
        restartedAfterExpiryWithoutSupervisor: true,
        independentReadback: { head: snapshot.head, seed: snapshot.seed },
        externalPublisherDdl: "DENIED",
        addedMemberships: 0,
        originalCatalogSha256: start.baselineSha256,
        productionRequests: 0,
      }),
    );
  },
);
