import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import {
  releaseEnvironmentId,
  releaseRepository,
  releaseReviewerId,
  scopedManifestDigest,
} from "./season1-scoped-readback-manifest.mjs";
import {
  prepareScopedReadbackReview,
  releaseBinding,
} from "./review-world-v2-season1-scoped-readback.mjs";
import { runIsolatedScopedRelease } from "./run-world-v2-season1-scoped-readback.mjs";

const image =
  "postgres@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9";
const fixtureRevision = "4831f00cb0006141f19d28a1e8b51dd0dbabbefd";
const cli = new URL(
  "./run-world-v2-season1-scoped-readback.mjs",
  import.meta.url,
);
const installer = "fixture_scoped_installer";
const reader = releaseBinding.auditLogin;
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

test("isolated CLI refuses protected publisher incompatibility and independently reads with fixture credentials", async (t) => {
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
    create role ${installer} login noinherit createrole nosuperuser nobypassrls password '${writePassword}';
    grant create on database postgres to ${installer};
    alter schema world_v2 owner to ${installer};
    ${[
      "schema_release",
      "world_head",
      "opening_seed",
      "world_command_execution_registration",
      "world_writer_lease",
      "current_commit_authorization",
    ]
      .map((name) => `alter table world_v2.${name} owner to ${installer};`)
      .join("\n")}
  `);
  const { catalog } = await prepareScopedReadbackReview(releaseBinding);
  const start = JSON.parse(setup(catalog + ";"));
  assert.equal(start.state, "UNINSTALLED");
  const manifestPath = path.join(directory, "manifest.json");
  const ticketPath = path.join(directory, "ticket.json");
  const selectOperation = async (operation) => {
    const { manifest, ticket } = approval({
      containerId,
      operation,
      baselineSha256: start.baselineSha256,
    });
    await writeFile(manifestPath, JSON.stringify(manifest), { mode: 0o600 });
    await writeFile(ticketPath, JSON.stringify(ticket), { mode: 0o600 });
  };
  const invoke = (stage, env = {}) =>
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
          ...env,
        },
      },
    );
  const result = (stage, expected) => {
    const run = invoke(stage);
    assert.equal(run.status, 0, run.stderr);
    assert.equal(JSON.parse(run.stdout).state, expected);
  };
  await selectOperation("install");
  result("render", "RENDERED");
  result("reconcile", "UNINSTALLED");
  const invalidPassword = invoke("reconcile", {
    SCOPED_FIXTURE_INSTALLER_PASSWORD: "invalid-fixture-credential",
  });
  assert.equal(invalidPassword.status, 1);
  const attempt = invoke("apply");
  assert.equal(attempt.status, 1, attempt.stderr);
  assert.match(attempt.stderr, /OUTCOME_UNKNOWN_HOLD_RECONCILE/u);
  result("reconcile", "UNINSTALLED");
  assert.match(invoke("apply").stderr, /ATTEMPT_ALREADY_RESERVED_HOLD/u);
  assert.deepEqual(JSON.parse(setup(catalog + ";")), start);
  const serverLog = spawnSync("docker", ["logs", containerId], {
    encoding: "utf8",
  });
  assert.equal(serverLog.status, 0);
  assert(
    (serverLog.stdout + serverLog.stderr).includes(
      'must be able to SET ROLE "world_v2_season1_audit_owner"',
    ),
    "the actual guarded DDL must fail at the pinned ownership transfer",
  );

  // Test the PostgreSQL 17 role boundary in this disposable fixture.
  assert.equal(
    setup(`
    begin;
    set session authorization ${installer};
    create role fixture_definer nologin noinherit;
    select (admin_option and not set_option and not inherit_option)::text
    from pg_catalog.pg_auth_members
    where member = '${installer}'::regrole and roleid = 'fixture_definer'::regrole;
    rollback;
  `),
    "true",
  );

  // Provide a synthetic read-only response for the audit transport, without
  // installing the production candidate as the bootstrap account.
  setup(`
    create schema world_v2_season1_audit;
    create function world_v2_season1_audit.read_seed_snapshot(text,text,text,text)
    returns jsonb language sql stable as $$ select '${JSON.stringify(observed)}'::jsonb $$;
    revoke all on function world_v2_season1_audit.read_seed_snapshot(text,text,text,text) from public;
    grant usage on schema world_v2_season1_audit to ${reader};
    grant execute on function world_v2_season1_audit.read_seed_snapshot(text,text,text,text) to ${reader};
  `);
  result("readback", "SCOPED_DATABASE_OBSERVED");
  assert.equal(invoke("reconcile").status, 1);
  assert.equal(
    invoke("readback", {
      SCOPED_FIXTURE_AUDIT_PASSWORD: "invalid-fixture-credential",
    }).status,
    1,
  );
  setup(`
    drop function world_v2_season1_audit.read_seed_snapshot(text,text,text,text);
    drop schema world_v2_season1_audit;
  `);
  await selectOperation("rollback");
  result("render", "RENDERED");
  assert.match(invoke("apply").stderr, /OUTCOME_UNKNOWN_HOLD_RECONCILE/u);
  result("reconcile", "UNINSTALLED");
  result("readback", "SCOPED_INTERFACE_ABSENT");
  assert.deepEqual(JSON.parse(setup(catalog + ";")), start);
  t.diagnostic(
    "native PostgreSQL: dedicated publisher attempt left the exact baseline; independent fixture reader authenticated",
  );
});
