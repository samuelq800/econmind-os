import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import {
  FIXED,
  canonical,
  buildManifest,
  packageEvidence,
  createManagedStagePlan,
  idleRelationsSql,
} from "./season1-dual-admin-atomic-import.mjs";
import {
  RECOVERY,
  recoveryLockSql,
  verifyRecoveryHistory,
  safeManagementDiagnostic,
} from "./season1-dual-admin-recovery.mjs";
import { validateProtection } from "./check-world-v2-season1-install-protection.mjs";
const sha = (x) => createHash("sha256").update(x).digest("hex");
const oldHistory = {
  run: {
    id: Number(RECOVERY.oldRunId),
    status: "completed",
    conclusion: "failure",
    run_attempt: 1,
    repository: { id: 1308370230 },
    head_repository: { id: 1308370230 },
    head_sha: RECOVERY.oldCommit,
    head_branch: "main",
    event: "workflow_dispatch",
    path: ".github/workflows/release-world-v2-schema.yml",
    actor: { id: FIXED.dispatcherId },
    triggering_actor: { id: FIXED.dispatcherId },
    display_title: "Season 1 490 import " + RECOVERY.oldManifest,
  },
  approvals: [
    {
      state: "approved",
      user: { id: FIXED.reviewerId },
      environments: [{ id: FIXED.envId, name: "supabase-production" }],
    },
  ],
  jobs: {
    jobs: [
      {
        id: Number(RECOVERY.oldJobId),
        run_id: Number(RECOVERY.oldRunId),
        head_sha: RECOVERY.oldCommit,
        name: "season1-dual-admin-protected",
        status: "completed",
        conclusion: "failure",
        steps: [
          {
            name: "Stage the exact fixed bytes, then execute one atomic H0 and 490 transaction",
            conclusion: "failure",
          },
        ],
      },
    ],
  },
};
oldHistory.predecessor = {
  run: {
    ...oldHistory.run,
    id: Number(RECOVERY.failedLeanPredecessorRunId),
    head_sha: RECOVERY.failedLeanPredecessorCommit,
    display_title:
      "Season 1 490 import " + RECOVERY.failedLeanPredecessorManifest,
  },
  approvals: oldHistory.approvals,
  jobs: {
    jobs: oldHistory.jobs.jobs.map((j) => ({
      ...j,
      id: Number(RECOVERY.failedLeanPredecessorJobId),
      run_id: Number(RECOVERY.failedLeanPredecessorRunId),
      head_sha: RECOVERY.failedLeanPredecessorCommit,
    })),
  },
};
test("recovery pins exact old approved failed run and safe diagnostics", () => {
  verifyRecoveryHistory(oldHistory);
  verifyRecoveryHistory(oldHistory.predecessor, true);
  assert.throws(
    () => verifyRecoveryHistory({ ...oldHistory, approvals: [] }),
    /RECOVERY_OLD_APPROVAL/,
  );
  assert.throws(
    () =>
      verifyRecoveryHistory({
        ...oldHistory,
        run: { ...oldHistory.run, run_attempt: 2 },
      }),
    /RECOVERY_OLD_RUN/,
  );
  assert.throws(
    () => verifyRecoveryHistory({ ...oldHistory, jobs: { jobs: [] } }),
    /RECOVERY_OLD_JOB/,
  );
  const d = safeManagementDiagnostic(
    JSON.stringify({
      message: "ERROR: 42501: permission denied for table. private token xyz",
      code: "42501",
    }),
  );
  assert.deepEqual(d, {
    sqlState: "42501",
    guard: null,
    category: "PERMISSION_DENIED",
  });
  assert.ok(!JSON.stringify(d).includes("xyz"));
});
const testUrl = process.env.SEASON1_RECOVERY_TEST_ADMIN_URL;
const allowed = () => {
  const u = new URL(testUrl);
  assert.equal(process.env.SEASON1_RECOVERY_TEST_ONLY, "yes");
  assert.equal(u.hostname, "127.0.0.1");
  assert.equal(u.username, "supabase_admin");
  assert.equal(u.pathname, "/postgres");
  assert.equal(u.search, "");
  return u;
};
const roleTables = [
  "runtime_admission_publication_permit",
  "runtime_admission_publication_revocation",
  "world_command_execution_registration",
  "world_command_execution_revocation",
];
const otherTables = [
  "schema_release",
  "runtime_opening_admission",
  "runtime_read_seat",
  "world_writer_lease",
  "command_submission",
  "authoritative_event",
  "current_commit_authorization",
  "financial_posting_batch",
  "world_head",
  "opening_seed",
];
const releaseManifest = canonical({
  buildRef: "WORLD_SOURCE_" + FIXED.worldCommit,
  commit: FIXED.worldCommit,
  conversionManifestSha256: FIXED.conversion,
  dataSha256: FIXED.data,
  projectRef: FIXED.projectRef,
  publisherRole: "postgres",
  purpose: "IMPORT_SEASON1_SIMULATION_SOURCE_ONLY",
  readerRole: "world_v2_api_reader",
  registeredNode: "PREOPEN_SOURCE_ONLY_NOT_REGISTERED",
  rollbackRef: "BASELINE_23_LEDGER_SHA256_" + FIXED.ledger,
  schemaVersion: "season1-simulation-release-v1",
  seedFingerprint: FIXED.seedFingerprint,
  seedId: FIXED.seedId,
  targetSha256: RECOVERY.target,
  worldId: FIXED.worldId,
});
const osCommit = "b".repeat(40);
const environment = {
  id: FIXED.envId,
  name: "supabase-production",
  can_admins_bypass: false,
  deployment_branch_policy: {
    protected_branches: false,
    custom_branch_policies: true,
  },
  protection_rules: [
    {
      type: "required_reviewers",
      id: 1,
      prevent_self_review: true,
      reviewers: [
        {
          type: "User",
          reviewer: { id: FIXED.reviewerId, login: "samuelq800" },
        },
      ],
    },
    { type: "branch_policy", id: 2 },
  ],
};
const branchPolicies = {
  total_count: 1,
  branch_policies: [{ id: 3, name: "main", type: "branch" }],
};
const protection = validateProtection(environment, branchPolicies, {
  environmentId: FIXED.envId,
});
const fixtureManifest = buildManifest({
  osCommit,
  protection,
  target: RECOVERY.target,
  beforeProfile: RECOVERY.beforeProfile,
  releaseManifest,
  expiresAt: new Date(Date.now() + 900000).toISOString(),
  recover: true,
});
const os = {
  mainCommit: osCommit,
  environment,
  branchPolicies,
  run: {
    id: 99,
    status: "in_progress",
    run_attempt: 1,
    repository: { id: 1308370230 },
    head_repository: { id: 1308370230 },
    head_sha: osCommit,
    head_branch: "main",
    event: "workflow_dispatch",
    path: ".github/workflows/release-world-v2-schema.yml",
    actor: { id: FIXED.dispatcherId },
    triggering_actor: { id: FIXED.dispatcherId },
    display_title: "Season 1 490 import " + sha(canonical(fixtureManifest)),
  },
  approvals: [
    {
      state: "approved",
      user: { id: FIXED.reviewerId },
      environments: [{ id: FIXED.envId, name: "supabase-production" }],
    },
  ],
};
test(
  "PG17 exact non-superuser lock, full staged-data rollback/recovery, one commit and repeat refusal",
  { timeout: 300000 },
  async () => {
    const u = allowed();
    const pg = await import(
      process.env.SEASON1_TEST_PG_ENTRY
        ? pathToFileURL(process.env.SEASON1_TEST_PG_ENTRY).href
        : "pg"
    );
    const { Client } = pg.default ?? pg;
    const bootstrap = new Client({ connectionString: u.href });
    await bootstrap.connect();
    try {
      const version = (await bootstrap.query("show server_version_num")).rows[0]
        .server_version_num;
      assert.ok(Number(version) >= 170000 && Number(version) < 180000);
      console.log("TEST_ONLY_PG17", version);
      await bootstrap.query(
        "create role postgres login nosuperuser createrole bypassrls noinherit password 'fixture_writer_only'; create database season1_recovery_fixture;".split(
          ";",
        )[0],
      );
      await bootstrap.query("create database season1_recovery_fixture");
    } finally {
      await bootstrap.end();
    }
    u.pathname = "/season1_recovery_fixture";
    const admin = new Client({ connectionString: u.href });
    await admin.connect();
    const v = new URL(u);
    v.username = "postgres";
    v.password = "fixture_writer_only";
    const writer = new Client({ connectionString: v.href });
    await writer.connect();
    try {
      await writer.query(
        "set createrole_self_grant='';create role world_v2_admission_owner nologin nosuperuser nocreaterole nobypassrls;",
      );
      await admin.query(
        "create role anon;create role authenticated;create role service_role;create role world_v2_api_reader;create role world_v2_api_login;create role world_v2_admission_release;create schema world_v2 authorization postgres;grant usage on schema world_v2 to world_v2_admission_owner;",
      );
      for (const t of roleTables)
        await admin.query(
          "create table world_v2." +
            t +
            "(n int);alter table world_v2." +
            t +
            " owner to world_v2_admission_owner;grant select on world_v2." +
            t +
            " to postgres;",
        );
      for (const t of otherTables.filter(
        (x) =>
          !["world_head", "opening_seed", "runtime_opening_admission"].includes(
            x,
          ),
      ))
        await admin.query(
          "create table world_v2." +
            t +
            "(n int);alter table world_v2." +
            t +
            " owner to postgres;",
        );
      await admin.query(`
  create table world_v2.world_head(world_id text primary key,world_version bigint not null,event_sequence bigint not null);
  alter table world_v2.world_head owner to postgres;
  create table world_v2.opening_seed(world_id text primary key references world_v2.world_head(world_id),seed_id text not null unique,opening_world_version bigint,replay_binding text,canonical_payload text,seed_fingerprint text not null,bootstrapped_at_real timestamptz,unique(world_id,seed_fingerprint));
  alter table world_v2.opening_seed owner to postgres;
  create table world_v2.runtime_opening_admission(world_id text);
  alter table world_v2.runtime_opening_admission owner to postgres;
  -- Test-only shapes of the four preactivation-guard targets; no production rows.
  create table world_v2.inventory_posting(world_id text, operation text);
  create table world_v2.postwar_office_projection_document(world_id text);
  create table world_v2.finance_budget_policy_original(world_id text);
  create table world_v2.social_operating_source_registration(world_id text);
  alter table world_v2.inventory_posting owner to postgres;
  create role world_v2_postwar_projection_owner nologin noinherit;
  create role world_v2_finance_budget_source_owner nologin noinherit;
  create role world_v2_social_source_owner nologin noinherit;
  grant usage on schema world_v2 to world_v2_postwar_projection_owner,world_v2_finance_budget_source_owner,world_v2_social_source_owner;
  grant world_v2_postwar_projection_owner,world_v2_finance_budget_source_owner,world_v2_social_source_owner to postgres with admin true, inherit false, set false granted by supabase_admin;
  alter table world_v2.postwar_office_projection_document owner to world_v2_postwar_projection_owner;
  alter table world_v2.finance_budget_policy_original owner to world_v2_finance_budget_source_owner;
  alter table world_v2.social_operating_source_registration owner to world_v2_social_source_owner;
  grant select on world_v2.postwar_office_projection_document,world_v2.finance_budget_policy_original,world_v2.social_operating_source_registration to postgres;

  create function world_v2.reject_authoritative_history_mutation() returns trigger language plpgsql as $$begin raise exception 'IMMUTABLE';end$$;
  alter function world_v2.reject_authoritative_history_mutation() owner to postgres;
  `);
      const graph = () =>
        writer.query(
          "select session_user,current_user,pg_has_role(session_user,'world_v2_admission_owner','SET') as can_set,pg_has_role(session_user,'world_v2_admission_owner','USAGE') as can_inherit,(select jsonb_agg(jsonb_build_array(pg_get_userbyid(grantor),admin_option,inherit_option,set_option) order by grantor) from pg_auth_members where roleid='world_v2_admission_owner'::regrole) as edges",
        );
      const initial = (await graph()).rows[0];
      const legacyGraph = async () =>
        (
          await writer.query(
            "select c.relname,c.relacl::text,pg_get_userbyid(c.relowner) owner,has_table_privilege('postgres',c.oid,'TRIGGER') as trigger,pg_has_role('postgres',c.relowner,'SET') as can_set,(select jsonb_agg(jsonb_build_array(pg_get_userbyid(grantor),admin_option,set_option,inherit_option) order by grantor) from pg_auth_members where roleid=c.relowner and member='postgres'::regrole) edges from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='world_v2' and c.relname in ('postwar_office_projection_document','finance_budget_policy_original','social_operating_source_registration') order by c.relname",
          )
        ).rows;
      const originalLegacy = await legacyGraph();
      assert.equal(originalLegacy.length, 3);
      assert.ok(
        originalLegacy.every(
          (x) =>
            x.trigger === false &&
            x.can_set === false &&
            JSON.stringify(x.edges) ===
              JSON.stringify([["supabase_admin", true, false, false]]),
        ),
      );

      assert.deepEqual(initial.edges, [["supabase_admin", true, false, false]]);
      await writer.query("begin");
      await assert.rejects(
        writer.query(
          "lock table world_v2.runtime_admission_publication_permit in access exclusive mode",
        ),
        (e) => e.code === "42501",
      );
      await writer.query("rollback");
      await writer.query("begin isolation level serializable");
      await writer.query(recoveryLockSql);
      assert.deepEqual((await graph()).rows[0], initial);
      const lockCount = (
        await writer.query(
          "select count(*)::int as n from pg_locks where pid=pg_backend_pid() and locktype='relation' and mode='AccessExclusiveLock' and granted and relation in (select oid from pg_class where relnamespace='world_v2'::regnamespace and relname=any($1::text[]))",
          [roleTables.concat(otherTables)],
        )
      ).rows[0].n;
      assert.equal(lockCount, 14);
      await writer.query("rollback");
      assert.deepEqual((await graph()).rows[0], initial);
      console.log("TEST_ONLY_PG17_42501_REPRODUCED_AND_14_LOCKS_RETAINED");
      const unzip = (p, f, maxBuffer) =>
        execFileSync("unzip", ["-p", p, f], { maxBuffer });
      const rawSeed = unzip(
          process.env.WORLD_SEASON1_SEED_ARCHIVE,
          "child/candidate-seed.json",
          140000000,
        ),
        conversion = unzip(
          process.env.WORLD_SEASON1_SOURCE_ARCHIVE,
          "conversion-manifest.json",
          50000,
        ),
        data = unzip(
          process.env.WORLD_SEASON1_SOURCE_ARCHIVE,
          "season1-production-simulation.jsonl",
          3000000,
        ),
        profileSql = readFileSync(
          process.env.WORLD_SEASON1_PROFILE_FILE,
          "utf8",
        );
      const pack = packageEvidence(rawSeed, conversion, data),
        plan = createManagedStagePlan({
          rawSeed,
          conversion,
          data,
          profileSql,
          manifest: fixtureManifest,
          releaseManifest,
          os,
          history: oldHistory,
        });
      assert.equal(plan.create, null);
      assert.equal(plan.chunks().next().done, true);
      assert.equal(plan.table, RECOVERY.stage);
      assert.deepEqual(plan.counts, { seed: 60, jsonl: 2 });
      const table = RECOVERY.stage;
      await writer.query(
        `create table ${table}(manifest_sha256 text not null check(manifest_sha256='${RECOVERY.oldManifest}'),kind text not null check(kind in ('seed','jsonl')),ordinal integer not null check(ordinal>=0),content bytea not null check(octet_length(content)>0 and octet_length(content)<=4194304),chunk_sha256 text not null check(encode(sha256(content),'hex')=chunk_sha256),primary key(kind,ordinal));alter table ${table} enable row level security;alter table ${table} force row level security;revoke all on ${table} from public,anon,authenticated,service_role,world_v2_api_reader,world_v2_api_login;`,
      );
      const seed = Buffer.from(pack.seed),
        source = Buffer.from(pack.jsonl),
        chunk = 2 * 1024 * 1024;
      for (const [kind, b] of [
        ["seed", seed],
        ["jsonl", source],
      ])
        for (let i = 0; i < b.length; i += chunk) {
          const part = b.subarray(i, i + chunk);
          await writer.query(
            "insert into " + table + " values($1,$2,$3,$4,$5)",
            [RECOVERY.oldManifest, kind, i / chunk, part, sha(part)],
          );
        }
      const oid = (
        await writer.query("select $1::regclass::oid::text as oid", [table])
      ).rows[0].oid;
      // Reproduce an aborted insertion leaving an allocated physical heap page.
      await writer.query(
        "begin;insert into world_v2.world_head values ('FIXTURE_ROLLED_BACK',0,0);rollback;",
      );
      const emptyAllocated = (
        await writer.query(
          "select count(*)::int as rows, pg_relation_size('world_v2.world_head')::int as bytes from world_v2.world_head",
        )
      ).rows[0];
      assert.equal(emptyAllocated.rows, 0);
      assert.ok(emptyAllocated.bytes > 0);
      const idle = async () =>
        Object.values((await writer.query(idleRelationsSql)).rows[0])[0];
      assert.equal(await idle(), true);
      await writer.query(
        "begin;insert into world_v2.world_head values ('FIXTURE_VISIBLE',0,0)",
      );
      assert.equal(await idle(), false);
      await writer.query("rollback");
      assert.equal(await idle(), true);
      console.log(
        "TEST_ONLY_PG17_EMPTY_ALLOCATED_HEAD_ACCEPTED_VISIBLE_HEAD_REJECTED",
      );
      // A concurrent committed head must be visible after the first exclusive
      // lock, even though the recovery transaction uses SERIALIZABLE.
      const contender = new Client({ connectionString: v.href });
      await contender.connect();
      try {
        const writerPid = (
          await writer.query("select pg_backend_pid() as pid")
        ).rows[0].pid;
        await contender.query(
          "begin;insert into world_v2.world_head values ('FIXTURE_CONCURRENT',0,0)",
        );
        await writer.query("begin isolation level serializable");
        const acquiring = writer.query(recoveryLockSql);
        let waiting = false;
        for (let i = 0; i < 100; i += 1) {
          waiting = (
            await admin.query(
              "select exists(select 1 from pg_locks where pid=$1 and relation='world_v2.world_head'::regclass and mode='AccessExclusiveLock' and not granted) as waiting",
              [writerPid],
            )
          ).rows[0].waiting;
          if (waiting) break;
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        assert.equal(waiting, true);
        await contender.query("commit");
        await acquiring;
        assert.equal(await idle(), false);
        await writer.query("rollback");
        await contender.query(
          "delete from world_v2.world_head where world_id='FIXTURE_CONCURRENT'",
        );
        assert.equal(await idle(), true);
      } finally {
        await contender.end();
      }
      console.log("TEST_ONLY_PG17_CONCURRENT_HEAD_VISIBLE_AFTER_FIRST_LOCK");
      // TEST ONLY: substitute fixture relation OID and unavailable external
      // target/catalog checks; preserve actual idle predicate, role logic and data.
      assert.ok(!plan.final.includes("seed_text::json"));
      assert.ok(!plan.final.includes("declare seed_bytes"));
      const final = plan.final
        .replace(RECOVERY.stageOid + "::oid", oid + "::oid")
        .replace(
          /do \$manager\$[\s\S]*?end \$manager\$;/g,
          `do $fixture_manager$ begin if (${idleRelationsSql}) is distinct from true then raise exception 'SEASON1_DUAL_ADMIN_STAGE_BASELINE'; end if; end $fixture_manager$;`,
        );
      assert.ok(final.includes(RECOVERY.oldManifest));
      assert.ok(final.includes("grant world_v2_admission_owner to postgres"));
      assert.ok(!final.includes("create table " + table));
      const bad = Buffer.from(seed.subarray(0, chunk));
      bad[0] ^= 1;
      await writer.query(
        "update " +
          table +
          " set content=$1,chunk_sha256=$2 where kind='seed' and ordinal=0",
        [bad, sha(bad)],
      );
      await assert.rejects(
        writer.query(final),
        (e) => e.code === "P0001" && e.message.includes("STAGE_DIGEST"),
      );
      await writer.query("rollback");
      assert.equal(
        (await writer.query("select count(*)::int as n from " + table)).rows[0]
          .n,
        62,
      );
      assert.equal(
        (
          await writer.query(
            "select count(*)::int as n from world_v2.world_head",
          )
        ).rows[0].n,
        0,
      );
      assert.equal(
        (
          await writer.query(
            "select to_regclass('world_v2.opening_seed_simulation_source') as t",
          )
        ).rows[0].t,
        null,
      );
      assert.deepEqual((await graph()).rows[0], initial);
      assert.deepEqual(await legacyGraph(), originalLegacy);
      const first = seed.subarray(0, chunk);
      await writer.query(
        "update " +
          table +
          " set content=$1,chunk_sha256=$2 where kind='seed' and ordinal=0",
        [first, sha(first)],
      );
      const finalStart = Date.now();
      await writer.query(final);
      console.log("TEST_ONLY_LEAN_FINAL_MS", Date.now() - finalStart);
      const actual = (
        await writer.query(
          "select (select count(*)::int from world_v2.world_head) as heads,(select count(*)::int from world_v2.opening_seed) as seeds,(select count(*)::int from world_v2.opening_seed_simulation_source) as sources,(select canonical_sha256 from world_v2.opening_seed_payload_manifest) as seed_sha,(select count(*)::int from world_v2.opening_seed_payload_chunk) as chunks,(select count(*)::int from world_v2.opening_inventory_batch_index) as inventory_count,(select count(*)::int from world_v2.opening_social_registration_index) as social_count,(select count(*)::int from world_v2.opening_finance_identity_index) as finance_count,(select payload_storage from world_v2.opening_seed) as storage,(select encode(sha256(convert_to(rows_jsonl,'UTF8')),'hex') from world_v2.opening_seed_simulation_source) as source_sha,(select authorization_manifest_sha256 from world_v2.opening_seed_simulation_source) as new_manifest,(select native_run_id::text from world_v2.opening_seed_simulation_source) as new_run,to_regclass($1) as stage",
          [table],
        )
      ).rows[0];
      assert.deepEqual(actual, {
        heads: 1,
        seeds: 1,
        sources: 1,
        seed_sha: RECOVERY.seedSha256,
        chunks: 60,
        inventory_count: 863,
        social_count: 70,
        finance_count: 70,
        storage: "CHUNKED",
        source_sha: FIXED.data,
        new_manifest: sha(canonical(fixtureManifest)),
        new_run: "99",
        stage: null,
      });
      const streamed = createHash("sha256");
      const fp = createHash("sha256").update("SHA-256\n");
      for (let ordinal = 0; ordinal < 60; ordinal++) {
        const piece = (
          await writer.query(
            "select content,chunk_sha256 from world_v2.opening_seed_payload_chunk where world_id=$1 and ordinal=$2",
            [FIXED.worldId, ordinal],
          )
        ).rows[0];
        assert.equal(sha(piece.content), piece.chunk_sha256);
        streamed.update(piece.content);
        fp.update(piece.content);
      }
      assert.equal(streamed.digest("hex"), RECOVERY.seedSha256);
      assert.equal("sha256:" + fp.digest("hex"), FIXED.seedFingerprint);
      for (const [table, role, fields, vals] of [
        [
          "inventory_posting",
          "postgres",
          "world_id,operation",
          [FIXED.worldId, "PRODUCE_AND_CONSUME"],
        ],
        [
          "postwar_office_projection_document",
          "world_v2_postwar_projection_owner",
          "world_id",
          [FIXED.worldId],
        ],
        [
          "finance_budget_policy_original",
          "world_v2_finance_budget_source_owner",
          "world_id",
          [FIXED.worldId],
        ],
        [
          "social_operating_source_registration",
          "world_v2_social_source_owner",
          "world_id",
          [FIXED.worldId],
        ],
      ]) {
        await admin.query("begin; set local role " + role);
        await assert.rejects(
          admin.query(
            "insert into world_v2." +
              table +
              "(" +
              fields +
              ") values(" +
              vals.map((_, i) => "$" + (i + 1)).join(",") +
              ")",
            vals,
          ),
          /CHUNKED_OPENING/,
        );
        await admin.query("rollback");
      }
      assert.deepEqual(await legacyGraph(), originalLegacy);
      assert.deepEqual((await graph()).rows[0], initial);
      await assert.rejects(writer.query(final), /does not exist/);
      await writer.query("rollback");
      assert.equal(
        (
          await writer.query(
            "select count(*)::int as n from world_v2.opening_seed_simulation_source",
          )
        ).rows[0].n,
        1,
      );
      assert.deepEqual((await graph()).rows[0], initial);
      console.log(
        "TEST_ONLY_PG17_FULL_125315740_H0_2255861_490_ATOMIC_RECOVERY_PASS",
      );
    } finally {
      await writer.end();
      await admin.end();
    }
  },
);
