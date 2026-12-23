// Disposable PG17 only; original publisher/reader under the two exact source
// representations. Every admission/role/transaction below is TEST_ONLY.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import pg from 'pg';
import {pathToFileURL} from 'node:url';
const {install,publish,reviewHead,publicationSha,renderFxInstall,bindFxPublication}=await import(pathToFileURL(process.env.OS_FX_PLAN_MODULE).href);
const {RECOVERY}=await import(new URL('./season1-dual-admin-recovery.mjs',pathToFileURL(process.env.OS_FX_PLAN_MODULE)).href);
const host = '127.0.0.1',
  port = Number(process.env.FIXTURE_PORT),
  password = 'disposable-fx-chunked-fixture';
assert(Number.isSafeInteger(port) && port > 0 && port <= 65535);
const hash = (x) => createHash('sha256').update(x).digest('hex');
const actual = fs.readFileSync(process.env.FX_FIXTURE_PUBLICATION_FILE, 'utf8');
assert.equal(
  hash(actual),
  '002f1a605c12157c87a8c62e9798c9fc7add7969aabbdb48f1c91ee35d9de8a6',
);
const d = JSON.parse(actual),
  world = d.worldId,
  seed = d.seedId,
  fp = d.seedFingerprint;
const replay =
  '{"domainRegistryVersion":"world-v2-registry-1","engineVersion":"world-v2-engine-foundation-1","eventSchemaVersion":"event-v1","modelVersion":"world-v2-foundation-1","numericPolicyVersion":"world-decimal-exact-or-reject-1","reducerRegistryVersion":"v07-reducer-registry-1","replaySchemaVersion":"replay-v1","worldSchemaVersion":"world-v2-schema-1"}';
const replaySha = hash(replay);
assert.equal(
  replaySha,
  'bf881d8b9a0b0be24366148b669ebe08674154a229a1415be5d7b4ae1b7576cc',
);
const sessions = [];
async function open(user) {
  const c = new pg.Client({
    host,
    port,
    user,
    password,
    database: 'postgres',
    statement_timeout: 15000,
  });
  await c.connect();
  sessions.push(c);
  return c;
}
const root = await open('supabase_admin');
try {
  const check = (
    await root.query(
      "select current_setting('cluster_name') cluster,host(inet_server_addr()) host,version() version",
    )
  ).rows[0];
  assert.equal(check.cluster, 'econmind_fx_native_protected_disposable');
  assert.equal(check.host, host);
  assert.match(check.version, /PostgreSQL 17\./);
  await root.query(`create role postgres login noinherit createrole createdb bypassrls password 'disposable-fx-chunked-fixture';grant create on database postgres to postgres;
 create role anon;create role authenticated;create role service_role;
 create role world_v2_admission_owner nologin noinherit;
 grant world_v2_admission_owner to postgres with admin true,inherit false,set false;grant execute on function pg_control_system() to postgres;
 create role fixture_fx_publisher login password 'disposable-fx-chunked-fixture';create role fixture_fx_reader login password 'disposable-fx-chunked-fixture';create role fixture_fx_rogue login password 'disposable-fx-chunked-fixture';
`);
  const admin = await open('postgres');
  await admin.query(`create schema world_v2;
 grant usage on schema world_v2 to world_v2_admission_owner,fixture_fx_rogue;
 create table world_v2.world_head(world_id text primary key,world_version bigint,event_sequence bigint);
 create table world_v2.opening_seed(world_id text primary key,seed_id text,seed_fingerprint text,payload_storage text,canonical_payload text,replay_binding text,opening_world_version bigint,unique(world_id,seed_fingerprint));
 create table world_v2.opening_seed_payload_manifest(world_id text,seed_fingerprint text,canonical_sha256 text,replay_sha256 text,canonical_bytes bigint,chunk_count int,authorization_manifest_sha256 text,release_manifest_sha256 text,native_run_id bigint);
 create table world_v2.opening_seed_simulation_source(world_id text,seed_fingerprint text,authorization_manifest_sha256 text,release_manifest_sha256 text,native_run_id bigint,rows_jsonl text);
 create table world_v2.runtime_opening_admission(world_id text primary key,admission_ref text unique,seed_id text,seed_fingerprint text,model_version text,replay_binding text,admitted_at_real timestamptz,authorization_kind text);
 create table world_v2.runtime_admission_publication_permit(authorization_id text primary key,authorization_sha256 text,world_id text,seed_id text,seed_fingerprint text,model_version text,replay_binding text,valid_from timestamptz,valid_until timestamptz,authorization_kind text);
 create table world_v2.runtime_admission_publication_revocation(authorization_id text);
 create table world_v2.current_commit_authorization(world_id text,authorization_version text);
 create table world_v2.runtime_read_seat(world_id text);
 create table world_v2.world_writer_lease(world_id text);create table world_v2.command_submission(world_id text);create table world_v2.authoritative_event(world_id text);
 create table world_v2.projection_entitlement(world_id text,active boolean);
 create function world_v2.reject_authoritative_history_mutation() returns trigger language plpgsql as $$begin raise exception 'immutable fixture' using errcode='55000';end$$;
 create trigger opening_seed_is_immutable before update or delete on world_v2.opening_seed for each row execute function world_v2.reject_authoritative_history_mutation();
 create trigger opening_simulation_immutable before update or delete on world_v2.opening_seed_simulation_source for each row execute function world_v2.reject_authoritative_history_mutation();
 create trigger opening_simulation_no_truncate before truncate on world_v2.opening_seed_simulation_source for each statement execute function world_v2.reject_authoritative_history_mutation();
 create trigger opening_seed_payload_manifest_no_truncate before truncate on world_v2.opening_seed_payload_manifest for each statement execute function world_v2.reject_authoritative_history_mutation();
 create trigger opening_seed_payload_manifest_immutable before update or delete on world_v2.opening_seed_payload_manifest for each row execute function world_v2.reject_authoritative_history_mutation();
 alter table world_v2.opening_seed_payload_manifest enable row level security;
 alter table world_v2.opening_seed_payload_manifest force row level security;
 revoke all on world_v2.opening_seed_payload_manifest from public,anon,authenticated,service_role;`);
  const canonicalSql = fs
    .readFileSync(
      new URL(
        '../../database/migrations/artifacts/0009_world_v2_posting_payload_integrity.sql',
        import.meta.url,
      ),
      'utf8',
    )
    .split('create or replace function world_v2.authoritative_sha256')[0];
  await admin.query(canonicalSql);
  const a='1'.repeat(64),rel='2'.repeat(64),pn='3'.repeat(64),permit='ADMISSION_'+pn.toUpperCase();
  const raw490=fs.readFileSync(process.env.FIXTURE_490_FILE,'utf8');
  assert.equal(hash(raw490),'8c2e002caeab7a59c866e653f29be039bbbd78e2b6f9911658db82c9c39c86ee');
  await admin.query('insert into world_v2.world_head values($1,0,0)',[world]);
  await admin.query("insert into world_v2.opening_seed values($1,$2,$3,'CHUNKED',null,$4,0)",[world,seed,fp,replay]);
  await admin.query('insert into world_v2.opening_seed_simulation_source values($1,$2,$3,$4,10,$5)',[world,fp,a,rel,raw490]);
  await admin.query('insert into world_v2.opening_seed_payload_manifest values($1,$2,$3,$4,125315740,60,$5,$6,10)',[world,fp,d.canonicalSeedSha256,replaySha,a,rel]);
  await admin.query("insert into world_v2.runtime_opening_admission values($1,$2,$3,$4,'world-v2-foundation-1',$5,clock_timestamp(),'DUAL_ADMIN_NATIVE')",[world,permit,seed,fp,replay]);
  await admin.query("insert into world_v2.runtime_admission_publication_permit values('TEST_AUTH',$1,$2,$3,$4,'world-v2-foundation-1',$5,clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 hour','DUAL_ADMIN_NATIVE')",[pn,world,seed,fp,replay]);
  await root.query(`alter table world_v2.runtime_admission_publication_permit owner to world_v2_admission_owner;alter table world_v2.runtime_admission_publication_revocation owner to world_v2_admission_owner;grant select on world_v2.runtime_admission_publication_permit,world_v2.runtime_admission_publication_revocation to postgres;`);
  const admissionGraph=async()=> (await admin.query("select g.rolname grantor,m.admin_option,m.inherit_option,m.set_option from pg_auth_members m join pg_roles g on g.oid=m.grantor where m.roleid='world_v2_admission_owner'::regrole and m.member='postgres'::regrole")).rows;
  const admissionBaseline=await admissionGraph();assert.deepEqual(admissionBaseline,[{grantor:'supabase_admin',admin_option:true,inherit_option:false,set_option:false}]);
  const graph=async()=> (await admin.query("select r.rolname,g.rolname grantor,m.admin_option,m.inherit_option,m.set_option from pg_auth_members m join pg_roles r on r.oid=m.roleid join pg_roles g on g.oid=m.grantor where m.member='postgres'::regrole and r.rolname in('world_v2_day_one_fx_source_owner','world_v2_day_one_fx_source_publisher','world_v2_day_one_fx_source_reader') order by r.rolname,g.rolname")).rows;
  const missing=await graph();assert.deepEqual(missing,[]);
  const target=(await admin.query("select encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),(select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex') target from pg_control_system()")).rows[0].target;
  assert.notEqual(target,RECOVERY.target);
  const m={schemaVersion:'season1-native-day-one-fx-v1',purpose:install,osCommit:'1'.repeat(40),worldCommit:'2'.repeat(40),worldReviewHead:reviewHead,sourceNativeRunId:'10',sourceAuthorizationSha256:a,admissionNativeRunId:'100',admissionManifestSha256:'4'.repeat(64),admissionRef:permit,planSqlSha256:'5'.repeat(64),protection:'6'.repeat(64),expiresAt:new Date(Date.now()+300000).toISOString()};
  const ddl=await renderFxInstall(process.env.FX_WORLD_ROOT,m);
  await assert.rejects(admin.query(ddl),/NATIVE_FX_ACTUAL_A_ADMISSION_H0_REQUIRED/);await admin.query('rollback');assert.deepEqual(await graph(),missing);assert.deepEqual(await admissionGraph(),admissionBaseline);
  assert.equal((await admin.query("select to_regclass('world_v2.postwar_day_one_fx_source_original') is null absent")).rows[0].absent,true);
  assert.equal(ddl.split(RECOVERY.target).length,4);
  const localDdl=ddl.replaceAll(RECOVERY.target,target);
  await admin.query('create role world_v2_day_one_fx_source_reader nologin');await assert.rejects(admin.query(localDdl),/NATIVE_FX_FRESH_ROLE_OR_ADMISSION_OWNER_BASELINE/);await admin.query('rollback');await admin.query('drop role world_v2_day_one_fx_source_reader');assert.deepEqual(await graph(),missing);
  await admin.query(localDdl);const baseline=await graph();assert.equal(baseline.length,3);assert.ok(baseline.every(x=>x.grantor==='supabase_admin'&&x.admin_option&&!x.inherit_option&&!x.set_option));assert.deepEqual(await admissionGraph(),admissionBaseline);
  assert.equal((await root.query("select count(*)::int n from pg_roles where rolname in ('world_v2_day_one_fx_source_owner','world_v2_day_one_fx_source_publisher','world_v2_day_one_fx_source_reader') and not(rolcanlogin or rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication)")).rows[0].n,3);
  console.log('TEST_ONLY_NATIVE_FX_EXACT_A_ADMISSION_TARGET_REFUSAL_AND_FIXTURE_DDL_ROLE_RESTORE_PASS');
  const pm={...m,purpose:publish,fxInstallNativeRunId:'101',fxInstallManifestSha256:'7'.repeat(64),publicationSha256:publicationSha};
  assert.throws(()=>bindFxPublication(actual+' ',pm),/EXACT_ADOPTED_PUBLICATION/);
  const sql=bindFxPublication(actual,pm);
  await assert.rejects(admin.query(sql),/NATIVE_FX_ACTUAL_A_ADMISSION_H0_REQUIRED/);await admin.query('rollback');assert.deepEqual(await graph(),baseline);
  assert.equal(sql.split(RECOVERY.target).length,3);
  const local=sql.replaceAll(RECOVERY.target,target);
  await admin.query(local);assert.deepEqual(await graph(),baseline);assert.deepEqual(await admissionGraph(),admissionBaseline);
  const source=(await root.query("select publication_text,publication_sha256 from world_v2.postwar_day_one_fx_source_original")).rows;
  assert.deepEqual(source,[{publication_text:actual,publication_sha256:publicationSha}]);
  const got=(await root.query("select country_id,quote_ref,quote_text,quote_text_sha256 from world_v2.postwar_day_one_fx_quote_original order by country_id")).rows;
  assert.equal(got.length,70);
  for(let i=0;i<70;i++){const q=JSON.parse(d.quotes[i].quoteText);assert.equal(got[i].country_id,q.countryId);assert.equal(got[i].quote_ref,q.quoteRef);assert.equal(got[i].quote_text,d.quotes[i].quoteText);assert.equal(got[i].quote_text_sha256,hash(d.quotes[i].quoteText));}
  await assert.rejects(admin.query(local),/NATIVE_FX_INSTALL_OR_PARTIAL_RECONCILE_REQUIRED/);await admin.query('rollback');assert.deepEqual(await graph(),baseline);
  assert.equal((await root.query("select not has_table_privilege('world_v2_day_one_fx_source_owner','world_v2.opening_seed_payload_manifest','SELECT') and not has_table_privilege('world_v2_day_one_fx_source_publisher','world_v2.postwar_day_one_fx_quote_original','SELECT') and not has_function_privilege('world_v2_day_one_fx_source_reader','world_v2.publish_postwar_day_one_fx_originals(text)','EXECUTE') as narrow")).rows[0].narrow,true);
  console.log('TEST_ONLY_NATIVE_FX_ADOPTED_70_QUOTE_EXACT_BYTES_H0_GRAPH_RESTORED_NO_START_PASS');
} finally {await Promise.all(sessions.map(x=>x.end()));}
