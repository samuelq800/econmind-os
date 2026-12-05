import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import {
  prepareScopedReadbackReview,
  releaseBinding,
  renderScopedReadbackTransition,
  requireScopedReadbackEvidence,
} from "./review-world-v2-season1-scoped-readback.mjs";

const fixtureRevision = "4831f00cb0006141f19d28a1e8b51dd0dbabbefd";
const image =
  "postgres@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9";
const docker = (args, input) =>
  execFileSync("docker", args, {
    input,
    encoding: "utf8",
    timeout: 60_000,
    maxBuffer: 500_000,
  }).trim();

test("release review rejects altered bytes, target, reader and unverified inputs", async () => {
  const plan = await prepareScopedReadbackReview(releaseBinding);
  assert.equal(
    plan.binding.sourceCommit,
    "562690d87f56526c85c471c65ce7cb6b117c7d63",
  );
  assert(!plan.catalog.includes("__FUNCTION_BODY_SHA256__"));
  await assert.rejects(
    prepareScopedReadbackReview({ ...releaseBinding, projectRef: "other" }),
    /TARGET_BINDING_MISMATCH/,
  );
  await assert.rejects(
    prepareScopedReadbackReview({ ...releaseBinding, database: "other" }),
    /TARGET_BINDING_MISMATCH/,
  );
  await assert.rejects(
    prepareScopedReadbackReview({ ...releaseBinding, auditLogin: "postgres" }),
    /TARGET_BINDING_MISMATCH/,
  );
  await assert.rejects(
    prepareScopedReadbackReview(releaseBinding, Buffer.from("select 1")),
    /SQL_HASH_MISMATCH/,
  );
  await assert.rejects(
    prepareScopedReadbackReview(
      releaseBinding,
      undefined,
      Buffer.from("select 1"),
    ),
    /SQL_HASH_MISMATCH/,
  );
  await assert.rejects(
    renderScopedReadbackTransition({
      binding: releaseBinding,
      operation: "forward",
      baselineSha256: "unknown",
    }),
    /VERIFIED_SCOPED_READBACK_BASELINE_REQUIRED/,
  );
  assert.throws(
    () => requireScopedReadbackEvidence([{ snapshot: { status: "UNKNOWN" } }]),
    /UNKNOWN_HOLD/,
  );
  assert.throws(() => requireScopedReadbackEvidence([]), /UNKNOWN_HOLD/);
});

test("native guarded review rejects drift, installs exact readback and rolls back without changing seed state", async (t) => {
  const root = process.env.WORLD_SEED_READBACK_FIXTURE_ROOT;
  assert(
    root,
    "WORLD_SEED_READBACK_FIXTURE_ROOT must identify the pinned local World fixture repository",
  );
  const fixture = (file) =>
    execFileSync("git", ["-C", root, "show", fixtureRevision + ":" + file], {
      encoding: "utf8",
      maxBuffer: 2_000_000,
    });
  const verified = JSON.parse(
    fixture("database/migrations/manifest.json"),
  ).migrations;
  assert.equal(verified.length, 23);
  const password = randomBytes(24).toString("hex");
  const container = docker([
    "run",
    "--rm",
    "--detach",
    "--pull",
    "never",
    "--network",
    "none",
    "--label",
    "econmind.season1-scoped-readback-release-review",
    "--env",
    `POSTGRES_PASSWORD=${password}`,
    image,
  ]);
  t.after(() => docker(["stop", container]));
  const query = (sql, user = "postgres") =>
    docker(
      [
        "exec",
        "-i",
        "-e",
        `PGPASSWORD=${password}`,
        container,
        "psql",
        "-X",
        "--quiet",
        "--no-align",
        "--tuples-only",
        "-v",
        "ON_ERROR_STOP=1",
        "--host",
        "127.0.0.1",
        "--dbname",
        "postgres",
        "--username",
        user,
      ],
      sql,
    );
  for (let attempt = 0; ; attempt++) {
    try {
      docker([
        "exec",
        container,
        "pg_isready",
        "-h",
        "127.0.0.1",
        "-U",
        "postgres",
      ]);
      break;
    } catch (error) {
      if (attempt === 29) throw error;
      await delay(500);
    }
  }
  for (const migration of verified.filter((entry) => entry.release_order <= 19))
    query(fixture(migration.path));
  query(`
    insert into world_v2.schema_release (migration_id,artifact_sha256,source_repo_commit,release_order)
    select * from jsonb_to_recordset('${JSON.stringify(
      verified.map((m) => ({
        id: m.migration_id,
        sha: m.sha256,
        ref: m.artifact_source_commit,
        position: m.release_order,
      })),
    )}'::jsonb) as v(id text,sha text,ref text,position int);
    create role world_v2_finance_budget_source_reader nologin;
    create role world_v2_social_source_reader nologin;
    create role anon login password '${password}';
  `);
  for (const proposal of [
    "runtime-read-binding-storage",
    "runtime-admission-publication",
    "world-command-execution-registration",
  ])
    query(fixture(`database/proposals/${proposal}.sql`));

  const plan = await prepareScopedReadbackReview(releaseBinding);
  const catalog = () => JSON.parse(query(plan.catalog + ";"));
  const render = (operation, baselineSha256) =>
    renderScopedReadbackTransition({
      binding: releaseBinding,
      operation,
      baselineSha256,
    });
  const wrongState = (sql) =>
    assert.throws(() => query(sql), /SCOPED_READBACK_CATALOG_UNKNOWN_OR_DRIFT/);
  assert.equal(catalog().state, "UNKNOWN");
  wrongState(await render("forward", catalog().baselineSha256));
  query(
    `create role world_v2_season1_audit_login login noinherit password '${password}';`,
  );

  const original = catalog();
  assert.equal(original.state, "UNINSTALLED");
  const install = await render("forward", original.baselineSha256);
  wrongState(await render("forward", "0".repeat(64)));
  query("alter table world_v2.opening_seed no force row level security;");
  assert.equal(catalog().state, "UNKNOWN");
  wrongState(await render("forward", catalog().baselineSha256));
  query("alter table world_v2.opening_seed force row level security;");
  assert.deepEqual(catalog(), original);

  query(install);
  assert.deepEqual(catalog(), {
    state: "INSTALLED_EXACT",
    baselineSha256: original.baselineSha256,
  });
  wrongState(install);
  const auditQuery = `begin isolation level repeatable read read only;
    select world_v2_season1_audit.read_seed_snapshot('${releaseBinding.projectRef}',
      '${releaseBinding.world}','${releaseBinding.seed}','${releaseBinding.seedFingerprint}');
    rollback;`;
  const snapshot = JSON.parse(query(auditQuery, releaseBinding.auditLogin));
  const independent = requireScopedReadbackEvidence([{ snapshot }]);
  assert.equal(independent.head, "ABSENT");
  assert.equal(independent.seed, "ABSENT");
  assert.equal(independent.writeAuthorized, false);
  assert.throws(() => query(auditQuery, "anon"), /permission denied/);
  assert.throws(
    () =>
      query(
        "select canonical_payload from world_v2.opening_seed;",
        releaseBinding.auditLogin,
      ),
    /permission denied/,
  );
  assert.throws(
    () =>
      query(
        "update world_v2.world_head set world_version=1;",
        releaseBinding.auditLogin,
      ),
    /permission denied/,
  );

  const remove = await render("rollback", original.baselineSha256);
  query(
    "alter policy season1_selected_seed_audit on world_v2.opening_seed using (false);",
  );
  assert.equal(catalog().state, "UNKNOWN");
  wrongState(remove);
  assert.throws(
    () =>
      requireScopedReadbackEvidence([
        {
          snapshot: JSON.parse(query(auditQuery, releaseBinding.auditLogin)),
        },
      ]),
    /UNKNOWN_HOLD/,
  );
  query(`alter policy season1_selected_seed_audit on world_v2.opening_seed
    using (world_id = '${releaseBinding.world}'::text);`);
  query(remove);
  assert.deepEqual(catalog(), original);
  assert.throws(
    () => query(auditQuery, releaseBinding.auditLogin),
    /schema .* does not exist/,
  );
  wrongState(remove);
  assert.equal(query("select count(*) from world_v2.opening_seed;"), "0");
  assert.equal(
    query("select count(*) from world_v2.runtime_opening_admission;"),
    "0",
  );
  t.diagnostic(
    JSON.stringify({
      scope: "isolated-native-postgres",
      originalCatalogRestored: true,
      missingRole: "HOLD",
      targetOrHashMismatch: "HOLD",
      forceRlsDrift: "HOLD",
      indeterminateAuditReadback: "HOLD",
      installedAuditSeed: independent.seed,
      anonymousPayloadAndWriteDenied: true,
      productionRequests: 0,
    }),
  );
});
