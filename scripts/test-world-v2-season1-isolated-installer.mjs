import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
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
} from "./review-world-v2-season1-scoped-readback.mjs";
import { runIsolatedScopedRelease } from "./run-world-v2-season1-scoped-readback.mjs";
import {
  prepareStagedReadback,
  renderStagedReadback,
  stagedPlanSha256,
} from "./season1-scoped-readback-staged.mjs";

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
    expiresAt: new Date(Date.now() + 600_000).toISOString(),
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

test(
  "isolated CLI installs and rolls back the real staged interface under separate SCRAM identities",
  { timeout: 120_000 },
  async (t) => {
    const fixtureRoot = process.env.WORLD_SEED_READBACK_FIXTURE_ROOT;
    assert(
      fixtureRoot,
      "Set WORLD_SEED_READBACK_FIXTURE_ROOT to the existing World checkout",
    );
    const directory = await temp(t);
    const [bootstrap, writePassword, readPassword] = Array.from(
      { length: 3 },
      () => randomBytes(24).toString("hex"),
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
      "--rm",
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
    t.after(() => docker(["stop", containerId]));
    for (let attempt = 0; ; attempt++) {
      try {
        docker(["exec", containerId, "pg_isready", "-q", "-h", "127.0.0.1"]);
        break;
      } catch (error) {
        if (attempt === 29) throw error;
        await delay(500);
      }
    }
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
    setup(`
    create role ${reader} login noinherit password '${readPassword}';
    create role ${installer} login noinherit password '${writePassword}';
    create role ${maintenance} nologin noinherit;
    grant usage on schema world_v2 to ${installer};
    grant select on world_v2.schema_release to ${installer};
    grant maintain on world_v2.schema_release to ${maintenance};
    grant usage on schema world_v2 to ${maintenance} with grant option;
    alter table world_v2.opening_seed owner to ${maintenance};
    alter table world_v2.world_command_execution_registration owner to ${maintenance};
    grant select (world_id, world_version, event_sequence) on world_v2.world_head to ${maintenance} with grant option;
    grant select (world_id) on world_v2.world_writer_lease to ${maintenance} with grant option;
    grant select (world_id, active) on world_v2.current_commit_authorization to ${maintenance} with grant option;
    insert into world_v2.world_head (world_id) values ('${releaseBinding.world}');
    insert into world_v2.opening_seed (world_id,seed_id,opening_world_version,replay_binding,canonical_payload,seed_fingerprint,bootstrapped_at_real)
    values ('${releaseBinding.world}','${releaseBinding.seed}',0,'fixture','fixture-only','${releaseBinding.seedFingerprint}',now());
  `);
    const { catalog } = await prepareScopedReadbackReview(releaseBinding);
    const start = JSON.parse(setup(catalog + ";"));
    assert.equal(start.state, "UNINSTALLED");
    const staged = await prepareStagedReadback(maintenance);
    const current = () => JSON.parse(setup(staged.catalog + ";"));
    const manage = async (operation) =>
      setup(
        await renderStagedReadback({
          owner: maintenance,
          operation,
          baselineSha256: start.baselineSha256,
        }),
      );
    const runTicket = async (options) => {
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
      return (stage, extra = {}) =>
        spawnSync(
          process.execPath,
          [cli.pathname, "--isolated", stage, manifestPath, ticketPath],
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
    };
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
    where r.rolname in ('${reader}','${installer}','${maintenance}','world_v2_season1_audit_owner');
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
