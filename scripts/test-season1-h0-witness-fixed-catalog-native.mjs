import A from "node:assert/strict";
import {createHash} from "node:crypto";
import {checkServerIdentity} from "node:tls";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {resolve} from "node:path";
import {createFixedCatalogProvider} from "./season1-h0-witness-fixed-catalog-provider.mjs";
const [pg,world,caPath]=process.argv.slice(2);
const {Client}=createRequire(import.meta.url)(pg);
const ca=readFileSync(caPath);
const role="world_v2_stage0_catalog_witness";
const deny={message:"SEASON1_H0_FIXED_CATALOG_UNVERIFIED"};
const sha=(x)=>createHash("sha256").update(x).digest("hex");
const raw=(f)=>readFileSync(resolve(world,f),"utf8");
const connect=(user,ssl={ca,rejectUnauthorized:true,checkServerIdentity:(_,cert)=>checkServerIdentity("127.0.0.1",cert)})=>new Client({host:"127.0.0.1",port:57483,database:"postgres",user,password:"disposable-local-fixture",ssl});
const admin=connect("fixture_admin");
try {
await admin.connect();
const fixture=(await admin.query("select current_setting('h0.probe_fixture',true) mode, current_setting('server_version_num')::int version, to_regnamespace('world_v2') existing")).rows[0];
A.equal(fixture.mode,"disposable-fixed-probe");A.equal(fixture.version,170012);A.equal(fixture.existing,null);
const manifest=raw("database/migrations/manifest.json");
A.equal(sha(manifest),"e675bd8bd18ba6c51aeffa674320dba3ac79299b7e12eeef834fe28547f9025e");
const {migrations}=JSON.parse(manifest);
A.equal(migrations.length,23);
await admin.query("create role anon nologin;create role authenticated nologin;create schema storage;create table storage.objects(bucket_id text)");
for(const m of migrations) {
 const sql=raw(m.path); A.equal(sha(sql),m.sha256); await admin.query(sql);
 await admin.query("insert into world_v2.schema_release(migration_id,artifact_sha256,source_repo_commit,release_order) values($1,$2,$3,$4)",[m.migration_id,m.sha256,m.artifact_source_commit,m.release_order]);
}
await admin.query(`
create role postgres login createrole nosuperuser bypassrls;
create role world_v2_stage0_catalog_witness login noinherit password 'disposable-local-fixture';
create role fixture_wrong_witness login noinherit password 'disposable-local-fixture';
alter schema world_v2 owner to postgres;
alter table world_v2.world_head owner to postgres;
alter table world_v2.opening_seed owner to postgres;
grant select on world_v2.schema_release,world_v2.command_submission,world_v2.authoritative_event,world_v2.world_writer_lease to postgres with grant option;
grant execute on function pg_catalog.pg_control_system() to public;
grant usage on schema world_v2 to world_v2_stage0_catalog_witness,fixture_wrong_witness;
grant select (migration_id,artifact_sha256,source_repo_commit,release_order) on world_v2.schema_release to world_v2_stage0_catalog_witness;
grant select (world_id) on world_v2.world_head to world_v2_stage0_catalog_witness;
`);
const fingerprint=(await admin.query(`select pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array(system_identifier::text,current_database(),(select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex') as target from pg_control_system()`)).rows[0].target;
const oid=(await admin.query("select oid::int from pg_roles where rolname=$1",[role])).rows[0].oid;
const read=async (user=role,targetSha256=fingerprint,ssl)=>{
 const client=connect(user,ssl);
 try {
  await client.connect();
  A.deepEqual((await client.query("select ssl from pg_stat_ssl where pid=pg_backend_pid()")).rows,[{ssl:true}]);
  return await createFixedCatalogProvider({enrollment:{oid,targetSha256},connection:{
   database:{transaction:async fn=>{await client.query("begin");try{const out=await fn(client);await client.query("commit");return out;}catch(e){await client.query("rollback");throw e;}}},
   verifySession:async session=>{
    A.equal(session,client);
    const socket=client.connection.stream;
    A.equal(socket.authorized,true);A.equal(socket.encrypted,true);
    A.match(socket.getProtocol(),/^TLSv1\.[23]$/u);
   },
  }})();
 } finally {await client.end();}
};
const result=await read();
A.deepEqual(Object.keys(result).sort(),["ledger","observedAt","state","targetSha256"]);
A.equal(result.state,"CATALOG_PREREQUISITES_ABSENT");
A.equal(result.ledger,"530cc4522fe42567d2308f7b514c62c40baf2c076b5171b68d0073cc0af9ed43");
A.equal(result.targetSha256,fingerprint);
await A.rejects(read(role,"0".repeat(64)),deny);
await A.rejects(read("fixture_wrong_witness"),deny);
await A.rejects(read(role,fingerprint,{ca,rejectUnauthorized:true,checkServerIdentity:(_,cert)=>checkServerIdentity("127.0.0.2",cert)}),{code:"ERR_TLS_CERT_ALTNAME_INVALID"});
await admin.query("create role world_v2_season1_h0_observer nologin");
await A.rejects(read(),deny);
await admin.query("drop role world_v2_season1_h0_observer");
A.equal((await read()).targetSha256,fingerprint);
// Preserve the immutable seed table and its triggers. Exercise the same
// provider with a disposable heap so DELETE can leave pages behind.
await admin.query(`
  alter table world_v2.opening_seed rename to original_seed;
  create table world_v2.opening_seed(world_id text) with (autovacuum_enabled=false);
  alter table world_v2.opening_seed enable row level security;
  alter table world_v2.opening_seed force row level security;
  alter table world_v2.opening_seed owner to postgres;
`);
const heap = async () => (await admin.query(
  "select count(*)::int as rows, pg_relation_size('world_v2.opening_seed'::regclass)::int as bytes from world_v2.opening_seed"
)).rows[0];
A.deepEqual(await heap(), {rows:0, bytes:0});
A.equal((await read()).targetSha256, fingerprint);
await admin.query("insert into world_v2.opening_seed values ('fixture'); delete from world_v2.opening_seed");
const afterDelete = await heap();
A.equal(afterDelete.rows, 0);
A.ok(afterDelete.bytes > 0);
await A.rejects(read(), deny);
console.log("PASS opening_seed: fresh accepted, deleted heap rejected", afterDelete);
await admin.query("alter table world_v2.opening_seed rename to deleted_seed; alter table world_v2.original_seed rename to opening_seed");
A.equal((await read()).targetSha256, fingerprint);
await admin.query("insert into world_v2.world_head(world_id) values ('disposable-native-probe')");
await A.rejects(read(),deny);
} catch (e) {
  console.error('NATIVE FIXTURE FAILED:', e?.code ?? e?.name, e?.stack?.split('\n').slice(1,3).join('\n'));
  process.exitCode=1;
} finally { await admin.end(); }
if (!process.exitCode)
console.log("PASS native PG 17.12 over verified local TLS: 23 pinned migrations and baseline digest, fixed target; rejected wrong target, role, TLS identity, existing world head and observer role.");
