import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
const { PGlite } = await import(
  process.env.SEASON1_TEST_PGLITE_ENTRY
    ? pathToFileURL(process.env.SEASON1_TEST_PGLITE_ENTRY).href
    : "@electric-sql/pglite"
);
import {
  FIXED,
  atomicImportSql,
  packageEvidence,
  buildManifest,
  canonical,
  createManagedStagePlan,
  verifyManagedReadback,
} from "./season1-dual-admin-atomic-import.mjs";
import { validateProtection } from "./check-world-v2-season1-install-protection.mjs";
const sha = (x) => createHash("sha256").update(x).digest("hex");
const unzip = (zip, f, maxBuffer) =>
  execFileSync("unzip", ["-p", zip, f], { maxBuffer });
const rawSeed = unzip(
  process.env.WORLD_SEASON1_SEED_ARCHIVE,
  "child/candidate-seed.json",
  140000000,
);
const data = unzip(
  process.env.WORLD_SEASON1_SOURCE_ARCHIVE,
  "season1-production-simulation.jsonl",
  3000000,
);
const conversion = unzip(
  process.env.WORLD_SEASON1_SOURCE_ARCHIVE,
  "conversion-manifest.json",
  50000,
);
const profileSql = readFileSync(process.env.WORLD_SEASON1_PROFILE_FILE, "utf8");
const target = "f".repeat(64),
  beforeProfile = "a".repeat(64),
  osCommit = "b".repeat(40);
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
const releaseManifest = canonical({
  schemaVersion: "season1-simulation-release-v1",
  purpose: "IMPORT_SEASON1_SIMULATION_SOURCE_ONLY",
  worldId: FIXED.worldId,
  seedId: FIXED.seedId,
  seedFingerprint: FIXED.seedFingerprint,
  conversionManifestSha256: FIXED.conversion,
  dataSha256: FIXED.data,
  targetSha256: target,
  commit: FIXED.worldCommit,
  projectRef: FIXED.projectRef,
  registeredNode: "PREOPEN_SOURCE_ONLY_NOT_REGISTERED",
  buildRef: "FIXTURE_ONLY",
  rollbackRef: "FIXTURE_ONLY",
  publisherRole: "postgres",
  readerRole: "fixture_reader",
});
const manifest = buildManifest({
  osCommit,
  protection,
  target,
  beforeProfile,
  releaseManifest,
  expiresAt: new Date(Date.now() + 600000).toISOString(),
});
const os = {
  mainCommit: osCommit,
  environment,
  branchPolicies,
  run: {
    id: 1,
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
    display_title: "Season 1 490 import " + sha(canonical(manifest)),
  },
  approvals: [
    {
      state: "approved",
      user: { id: FIXED.reviewerId },
      environments: [{ id: FIXED.envId, name: "supabase-production" }],
    },
  ],
};
test("actual archive exact canonical H0 and 490 rows", () => {
  const pack = packageEvidence(rawSeed, conversion, data);
  assert.equal(pack.records.length, 490);
  assert.equal(Buffer.byteLength(pack.seed), 125315740);
  assert.equal(new Set(pack.records.map((x) => x[0])).size, 490);
  assert.throws(
    () => packageEvidence(rawSeed, conversion, data.subarray(1)),
    /DATA_BYTES/,
  );
});
test("actual native guard denies absent approval before exposing staged SQL", () => {
  assert.throws(
    () =>
      createManagedStagePlan({
        rawSeed,
        conversion,
        data,
        profileSql,
        manifest,
        releaseManifest,
        os: { ...os, approvals: [] },
      }),
    /SEASON1_EXACT_NATIVE_APPROVAL_UNVERIFIED/,
  );
});
test("native stage plan keeps writes in final atomic transaction and chunks exact", () => {
  const p = createManagedStagePlan({
    rawSeed,
    conversion,
    data,
    profileSql,
    manifest,
    releaseManifest,
    os,
  });
  let n = 0,
    total = 0;
  for (const x of p.chunks()) {
    n++;
    total += x.bytes;
    assert.ok(x.sql.includes(x.digest));
    assert.ok(x.sql.includes("on conflict"));
    assert.ok(!x.sql.includes("insert into world_v2.opening_seed("));
  }
  assert.equal(n, p.counts.seed + p.counts.jsonl);
  assert.equal(total, 125315740 + 2255861);
  assert.match(p.final, /begin isolation level serializable/);
  assert.ok(p.final.includes("drop table " + p.table + "; commit;"));
  assert.ok(p.final.includes(FIXED.seedFingerprint));
  assert.ok(p.final.includes("stage_baseline".toUpperCase()));
  assert.equal(p.expectedRecords.length, 490);
});
test("actual SQL DDL creates fixed source atomically, rejects corrupted bytes and mutation", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
 create schema world_v2;create role anon;create role authenticated;create role service_role;create role world_v2_api_reader;create role world_v2_api_login;create role world_v2_admission_owner;create role world_v2_admission_release;
 create table world_v2.world_head(world_id text primary key,world_version bigint,event_sequence bigint);
 create table world_v2.opening_seed(world_id text primary key,seed_fingerprint text,unique(world_id,seed_fingerprint));
 create table world_v2.runtime_opening_admission(world_id text);
 create function world_v2.reject_authoritative_history_mutation() returns trigger language plpgsql as $$begin raise exception 'IMMUTABLE';end$$;
 insert into world_v2.world_head values ('${FIXED.worldId}',0,0);
 insert into world_v2.opening_seed values ('${FIXED.worldId}','${FIXED.seedFingerprint}');
 `);
    await db.exec("begin");
    await db.exec(atomicImportSql);
    await db.exec("rollback");
    assert.equal(
      (
        await db.query(
          "select to_regclass('world_v2.opening_seed_simulation_source') as t",
        )
      ).rows[0].t,
      null,
    );
    await db.exec(atomicImportSql);
    const input = [
      FIXED.worldId,
      FIXED.seedFingerprint,
      "DUALADMIN_" + "A".repeat(64),
      "a".repeat(64),
      "b".repeat(64),
      target,
      1,
      FIXED.reviewerId,
      osCommit,
      data.toString("utf8"),
    ];
    const insert =
      "insert into world_v2.opening_seed_simulation_source(world_id,seed_fingerprint,authorization_reference,release_manifest_sha256,authorization_manifest_sha256,target_sha256,native_run_id,approval_actor_id,reviewed_os_commit,rows_jsonl) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)";
    await assert.rejects(
      db.query(insert, [...input.slice(0, 9), "corrupt"]),
      /check constraint/,
    );
    await db.query(insert, input);
    assert.equal(
      (
        await db.query(
          "select count(*)::int as n from world_v2.opening_seed_simulation_source",
        )
      ).rows[0].n,
      1,
    );
    await assert.rejects(db.query(insert, input), /duplicate key/);
    await assert.rejects(
      db.exec("delete from world_v2.opening_seed_simulation_source"),
      /IMMUTABLE/,
    );
    await assert.rejects(
      db.exec("truncate world_v2.opening_seed_simulation_source"),
      /IMMUTABLE/,
    );
    await assert.rejects(
      db.query("insert into world_v2.runtime_opening_admission values($1)", [
        FIXED.worldId,
      ]),
      /check constraint/,
    );
    await assert.rejects(
      db.query("select * from world_v2.read_season1_simulation_source($1)", [
        FIXED.worldId,
      ]),
      /READ_SCOPE_DENIED/,
    );
    const a = await db.query(
      "select has_table_privilege('anon','world_v2.opening_seed_simulation_source','SELECT') as e,has_function_privilege('anon','world_v2.read_season1_simulation_source(text)','EXECUTE') as f",
    );
    assert.equal(a.rows[0].e, false);
    assert.equal(a.rows[0].f, false);
  } finally {
    await db.close();
  }
});
test("managed readback rejects missing/mismatched row hashes", () => {
  const records = data
    .toString("utf8")
    .trimEnd()
    .split("\n")
    .map((x) => [JSON.parse(x).recordId, sha(x)]);
  const r = {
    target_sha256: target,
    release_manifest_sha256: manifest.releaseManifestSha256,
    conversion_manifest_sha256: FIXED.conversion,
    data_sha256: FIXED.data,
    seed_fingerprint: FIXED.seedFingerprint,
    world_version: "0",
    event_sequence: "0",
    admitted: false,
    batch_id: "DUALADMIN_" + sha(canonical(manifest)).toUpperCase(),
    written_at: "2026-12-22T00:00:00.000000Z",
    records,
  };
  const e = {
    readOnly: true,
    target,
    catalog: beforeProfile,
    provenance: true,
    hold: true,
    h0: true,
    idle: true,
    receipt: r,
  };
  assert.equal(verifyManagedReadback(e, { manifest, records }).records, 490);
  assert.throws(
    () =>
      verifyManagedReadback(
        { ...e, receipt: { ...r, records: records.slice(1) } },
        { manifest, records },
      ),
    /MISMATCH/,
  );
  assert.throws(
    () => verifyManagedReadback({ ...e, hold: false }, { manifest, records }),
    /MISMATCH/,
  );
});

test("isolated final SQL rolls back H0+source on corrupt staged chunk; one commit and no duplicate", async () => {
  const p = createManagedStagePlan({
    rawSeed,
    conversion,
    data,
    profileSql,
    manifest,
    releaseManifest,
    os,
  });
  const db = new PGlite();
  // Test-only substitution: PG18 WASM cannot attest the remote PG17 target.
  // Keep the generated final transaction/body/DDL, use a small synthetic H0
  // instead of requiring 125MB in WASM. The real package is separately hashed.
  const syntheticSeed = Buffer.from(
    canonical({
      worldId: FIXED.worldId,
      seedId: FIXED.seedId,
      replayBinding: { modelVersion: "TEST_ONLY" },
    }),
  );
  const fixtureFp =
    "sha256:" + sha(Buffer.concat([Buffer.from("SHA-256\n"), syntheticSeed]));
  const stripTarget = (x) =>
    x.replace(/do \$manager\$[\s\S]*?end \$manager\$;/g, "");
  let final = stripTarget(p.final)
    .replaceAll(FIXED.seedFingerprint, fixtureFp)
    .replace(
      "from " + p.table + " where kind='seed') <> " + p.counts.seed,
      "from " + p.table + " where kind='seed') <> 1",
    )
    .replace(
      "kind='seed' and ordinal>=" + p.counts.seed,
      "kind='seed' and ordinal>=1",
    )
    .replace(
      "octet_length(seed_bytes) is distinct from 125315740",
      "octet_length(seed_bytes) is distinct from " + syntheticSeed.length,
    );
  try {
    await db.exec(
      `create schema world_v2;create role anon;create role authenticated;create role service_role;create role world_v2_api_reader;create role world_v2_api_login;create role world_v2_admission_owner;create role world_v2_admission_release;
 create table world_v2.world_head(world_id text primary key,world_version bigint,event_sequence bigint);
 create table world_v2.opening_seed(world_id text primary key,seed_id text,opening_world_version bigint,replay_binding text,canonical_payload text,seed_fingerprint text,bootstrapped_at_real timestamptz,unique(world_id,seed_fingerprint));
 create table world_v2.runtime_opening_admission(world_id text);
 create function world_v2.reject_authoritative_history_mutation() returns trigger language plpgsql as $$begin raise exception 'IMMUTABLE';end$$;
 ` +
        [
          "schema_release",
          "runtime_read_seat",
          "runtime_admission_publication_permit",
          "runtime_admission_publication_revocation",
          "world_command_execution_registration",
          "world_command_execution_revocation",
          "world_writer_lease",
          "command_submission",
          "authoritative_event",
          "current_commit_authorization",
          "financial_posting_batch",
        ]
          .map((x) => "create table world_v2." + x + "(world_id text);")
          .join("\n"),
    );
    await db.exec(stripTarget(p.create));
    const put = async (kind, i, b) =>
      db.query(
        "insert into " +
          p.table +
          "(manifest_sha256,kind,ordinal,content,chunk_sha256) values($1,$2,$3,$4,$5)",
        [p.manifestSha256, kind, i, b, sha(b)],
      );
    await put("seed", 0, syntheticSeed);
    for (let i = 0; i < p.counts.jsonl; i++)
      await put(
        "jsonl",
        i,
        data.subarray(i * 2 * 1024 * 1024, (i + 1) * 2 * 1024 * 1024),
      );
    await db.query(
      "update " + p.table + " set content=$1,chunk_sha256=$2 where kind='seed'",
      [Buffer.from("bad"), sha("bad")],
    );
    await assert.rejects(db.exec(final), /STAGE_DIGEST/);
    await db.exec("rollback");
    assert.equal(
      (await db.query("select count(*)::int as n from world_v2.world_head"))
        .rows[0].n,
      0,
    );
    assert.equal(
      (
        await db.query(
          "select to_regclass('world_v2.opening_seed_simulation_source') as t",
        )
      ).rows[0].t,
      null,
    );
    await db.query(
      "update " + p.table + " set content=$1,chunk_sha256=$2 where kind='seed'",
      [syntheticSeed, sha(syntheticSeed)],
    );
    await db.exec(final);
    assert.equal(
      (await db.query("select count(*)::int as n from world_v2.world_head"))
        .rows[0].n,
      1,
    );
    assert.equal(
      (
        await db.query(
          "select count(*)::int as n from world_v2.opening_seed_simulation_source",
        )
      ).rows[0].n,
      1,
    );
    assert.equal(
      (await db.query("select to_regclass($1) as t", [p.table])).rows[0].t,
      null,
    );
    await assert.rejects(db.exec(final), /does not exist/);
    await db.exec("rollback");
    assert.equal(
      (
        await db.query(
          "select count(*)::int as n from world_v2.opening_seed_simulation_source",
        )
      ).rows[0].n,
      1,
    );
  } finally {
    await db.close();
  }
});
