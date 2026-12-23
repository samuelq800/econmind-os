/** Disposable test only. No production connection or credentials. */
import { readFileSync, writeFileSync, unlinkSync, realpathSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { renderCompactPublicationReview } from "./compact-publication-plan-review.mjs";
const [rootArg, packetPath, rowsPath, pgModule] = process.argv.slice(2);
assert.equal(process.env.ECONMIND_COMPACT_PG17_TEST, "1");
assert.equal(process.env.FIXTURE_PORT, "55489");
assert.ok(!process.env.SUPABASE_ACCESS_TOKEN);
const root = realpathSync(rootArg);
const h = (x) => createHash("sha256").update(x).digest("hex");
const file = path.join(
  root,
  "tests/support/industry-fresh-owner-catalog-review.mjs",
);
const w = readFileSync(file, "utf8");
assert.equal(
  h(w),
  "bdc1b5a4e7641138bef1d33f85b7ae138f99f2d25a3794883e982c639190e084",
);
const catalog = readFileSync(
  path.join(
    root,
    "database/proposals/industry-chunked-opening/industry-fresh-catalog-readback-review.sql",
  ),
  "utf8",
);
const packet = readFileSync(packetPath, "utf8");
const canon = path.join(
  root,
  "database/proposals/canonical-json-scalar-fast-path.sql",
);
assert.equal(
  h(readFileSync(canon)),
  "6f59c3975c1c8ca093ecaeb36fefecec049411e545256ecf1c05732296fa39b6",
);
assert.equal(
  h(readFileSync(rowsPath)),
  "8c2e002caeab7a59c866e653f29be039bbbd78e2b6f9911658db82c9c39c86ee",
);
const p = renderCompactPublicationReview(packet, catalog);
const exact = p.sql.replace(
  " DO $review_only$ BEGIN RAISE EXCEPTION 'INDUSTRY_COMPACT_REVIEW_ONLY_UNBOUND'; END $review_only$;\n",
  "",
);
const target =
  / AND EXISTS\(SELECT FROM pg_control_system\(\) WHERE NOT pg_is_in_recovery\(\) AND inet_server_addr\(\) IS NOT NULL AND encode\(sha256\(convert_to\(jsonb_build_array\(system_identifier::text,current_database\(\),\(select oid::text from pg_database where datname=current_database\(\)\)\)::text,'UTF8'\)\),'hex'\)='[a-f0-9]{64}'\)/g;
if ([...exact.matchAll(target)].length !== 2) throw Error("target shape");
const isolated = exact.replace(
  target,
  " /* TEST ONLY: disposable PGlite target, production target guard untouched in source */",
);
const setup = `
ALTER TABLE world_v2.opening_seed_payload_manifest ADD COLUMN chunk_count integer,ADD COLUMN canonical_bytes bigint;
ALTER TABLE world_v2.runtime_opening_admission ADD COLUMN authorization_kind text;
SET SESSION AUTHORIZATION supabase_admin;
ALTER TABLE world_v2.runtime_admission_publication_permit ADD COLUMN authorization_kind text;
GRANT SELECT ON world_v2.runtime_admission_publication_permit,world_v2.runtime_admission_publication_revocation TO postgres;
INSERT INTO world_v2.runtime_admission_publication_permit VALUES ('permit_exact_industry','AF850F6576EE68BB0621AB0F40F9C515EA5B88F0B4E28E968E7571EAF3667D7F','WORLD_POSTWAR_GCU_OPENING_20261029_V1','SEED_POSTWAR_GCU_OPENING_20261029_V1','sha256:cd6cd0825fd8b15c13dab28f030e2df24b804d5675e132ff77715a20ec67056a','model','replay','2026-01-01T00:00Z','2026-01-01T00:05Z','DUAL_ADMIN_NATIVE');
SET SESSION AUTHORIZATION postgres;
CREATE TABLE world_v2.opening_seed_simulation_source(world_id text,seed_fingerprint text,native_run_id bigint,authorization_manifest_sha256 text,rows_jsonl text);
CREATE TABLE world_v2.world_writer_lease(world_id text);
CREATE TABLE world_v2.authoritative_event(world_id text);
INSERT INTO world_v2.world_head VALUES ('WORLD_POSTWAR_GCU_OPENING_20261029_V1',0,0);
INSERT INTO world_v2.opening_seed VALUES ('WORLD_POSTWAR_GCU_OPENING_20261029_V1','SEED_POSTWAR_GCU_OPENING_20261029_V1','sha256:cd6cd0825fd8b15c13dab28f030e2df24b804d5675e132ff77715a20ec67056a',NULL,'CHUNKED');
INSERT INTO world_v2.opening_seed_payload_manifest VALUES ('WORLD_POSTWAR_GCU_OPENING_20261029_V1','fda043f64940ef8429ac98cc04c5f803fa5e93b84475509e43e8311cf06493f4','sha256:cd6cd0825fd8b15c13dab28f030e2df24b804d5675e132ff77715a20ec67056a',51081383307,'4577973b3cfcaf9b1337a0ff935418d4aaaffbc07707fab71356d40a235c7a0f','175fb405e6c05953dae9859b301db8efa047a179c2660cf005ab5f0a984c05bd',60,125315740);
INSERT INTO world_v2.runtime_opening_admission VALUES ('ADMISSION_AF850F6576EE68BB0621AB0F40F9C515EA5B88F0B4E28E968E7571EAF3667D7F','WORLD_POSTWAR_GCU_OPENING_20261029_V1','SEED_POSTWAR_GCU_OPENING_20261029_V1','sha256:cd6cd0825fd8b15c13dab28f030e2df24b804d5675e132ff77715a20ec67056a','model','replay','2026-01-01T00:01Z','DUAL_ADMIN_NATIVE');
`;
const append = `
  await db.exec(${JSON.stringify(setup)});
  await db.exec(readFileSync(${JSON.stringify(canon)},'utf8'));
  const actualRows=readFileSync(${JSON.stringify(rowsPath)},'utf8');
  assert.equal(createHash('sha256').update(actualRows).digest('hex'),'8c2e002caeab7a59c866e653f29be039bbbd78e2b6f9911658db82c9c39c86ee');
  await db.query("INSERT INTO world_v2.opening_seed_simulation_source VALUES('WORLD_POSTWAR_GCU_OPENING_20261029_V1','sha256:cd6cd0825fd8b15c13dab28f030e2df24b804d5675e132ff77715a20ec67056a',51081383307,'4577973b3cfcaf9b1337a0ff935418d4aaaffbc07707fab71356d40a235c7a0f',$1)",[actualRows]);
  const bound=${JSON.stringify(isolated)};
  // Wrong target must reject in the actual unmodified SQL.
  await assert.rejects(db.exec(${JSON.stringify(exact)}));await db.exec('ROLLBACK');
  await db.exec("UPDATE world_v2.world_head SET world_version=1 WHERE world_id='WORLD_POSTWAR_GCU_OPENING_20261029_V1'");
  await assert.rejects(db.exec(bound),/INDUSTRY_COMPACT_PUBLICATION_TARGET_SOURCE_SCHEMA_H0/);await db.exec('ROLLBACK');
  await db.exec("UPDATE world_v2.world_head SET world_version=0 WHERE world_id='WORLD_POSTWAR_GCU_OPENING_20261029_V1'");
  await db.exec(bound);
  const rb=await db.query(${JSON.stringify(p.readback)});assert.equal(rb.rows.length,1);assert.ok(Object.values(rb.rows[0]).every(Boolean));
  await assert.rejects(db.exec(bound),/INDUSTRY_COMPACT_PUBLICATION_TARGET_NOT_EMPTY/);await db.exec('ROLLBACK');
  console.log('REAL_70_COUNTRY_238_FACILITY_140_DEPOSIT_COMPACT_PG17_PASS',JSON.stringify(rb.rows[0]));
`;
const anchor = "  await db.exec(review);";
if (w.split(anchor).length !== 2) throw Error("anchor");

const bootstrap =
  "    'CREATE ROLE fixture_super SUPERUSER LOGIN;SET SESSION AUTHORIZATION fixture_super;ALTER ROLE postgres RENAME TO supabase_admin;SET SESSION AUTHORIZATION supabase_admin;',";
assert.equal(w.split(bootstrap).length, 2);
const dbAnchor = "const db = new PGlite();";
assert.equal(w.split(dbAnchor).length, 2);
const native = `assert.deepEqual(pg.types.getTypeParser(1034)('{world_v2_industry_source_owner=X/world_v2_industry_source_owner}'),['world_v2_industry_source_owner=X/world_v2_industry_source_owner']);
assert.deepEqual(pg.types.getTypeParser(1034)('{=X/world_v2_industry_source_owner}'),['=X/world_v2_industry_source_owner']);
const client=new Client({host:'127.0.0.1',port:55489,database:'postgres',user:'supabase_admin',password:'disposable-industry-compact-fixture-password',statement_timeout:25000});
await client.connect();
const p=(await client.query("select current_setting('cluster_name') cluster,current_setting('server_version_num') version,session_user,host(inet_server_addr()) ip,inet_server_port() port,current_database() db,pg_is_in_recovery() recovery")).rows[0];
assert.equal(p.cluster,'econmind_industry_compact_disposable_fixture');assert.equal(p.session_user,'supabase_admin');assert.equal(p.ip,'127.0.0.1');assert.equal(p.port,55489);assert.equal(p.db,'postgres');assert.equal(p.recovery,false);assert.match(p.version,/^17[0-9]{4}$/);
assert.equal(Number((await client.query("select count(*) n from pg_namespace where nspname='world_v2'")).rows[0].n),0);
const db={exec:s=>client.query(s),query:(s,v)=>client.query(s,v),close:()=>client.end()};`;
const body = w
  .replace(
    "import { PGlite } from '@electric-sql/pglite';",
    "import pg from " +
      JSON.stringify(pathToFileURL(realpathSync(pgModule)).href) +
      "; const {Client}=pg; pg.types.setTypeParser(1034,pg.types.getTypeParser(1009));",
  )
  .replace(dbAnchor, () => native)
  .replace(bootstrap, "    'SELECT 1;',")
  .replace(anchor, () => anchor + append);
const tmp = path.join(
  root,
  "tests/support/industry-native-compact-disposable-fixture.mjs",
);
writeFileSync(tmp, body, { flag: "wx", mode: 0o600 });
try {
  const out = execFileSync(process.execPath, [tmp], {
    encoding: "utf8",
    env: { ...process.env, SUPABASE_ACCESS_TOKEN: "" },
    timeout: 90000,
  });
  assert.match(
    out,
    /REAL_70_COUNTRY_238_FACILITY_140_DEPOSIT_COMPACT_PG17_PASS/,
  );
  console.log(out);
} finally {
  unlinkSync(tmp);
}
