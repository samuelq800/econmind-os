/** Actual PostgreSQL 17 fixture, localhost only; never use against production. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const [worldRoot,industryPacket,rentManifest,rowsPath,pgModule]=process.argv.slice(2);
assert.equal(process.env.ECONMIND_COMPACT_OWNER_EXEC_FIXTURE,'1');
assert.equal(process.env.FIXTURE_PORT,'55487');
assert.ok(!process.env.SUPABASE_ACCESS_TOKEN&&!process.env.DATABASE_URL);
const pg=(await import(pathToFileURL(pgModule).href)).default;
import {renderCompactOwnerExecReview as render} from './compact-owner-exec-review.mjs';
const {Client}=pg;
const H=s=>crypto.createHash('sha256').update(s).digest('hex');
const world='WORLD_POSTWAR_GCU_OPENING_20261029_V1',seed='SEED_POSTWAR_GCU_OPENING_20261029_V1',fp='sha256:cd6cd0825fd8b15c13dab28f030e2df24b804d5675e132ff77715a20ec67056a',ref='ADMISSION_AF850F6576EE68BB0621AB0F40F9C515EA5B88F0B4E28E968E7571EAF3667D7F',shaA='4577973b3cfcaf9b1337a0ff935418d4aaaffbc07707fab71356d40a235c7a0f',release='175fb405e6c05953dae9859b301db8efa047a179c2660cf005ab5f0a984c05bd',canonical='fda043f64940ef8429ac98cc04c5f803fa5e93b84475509e43e8311cf06493f4';
const roles=['world_v2_industry_source_owner','world_v2_industry_source_reader','world_v2_industry_source_publisher','world_v2_beneficial_rent_source_owner','world_v2_beneficial_rent_source_reader','world_v2_beneficial_rent_source_publisher'];
const privI=['postwar_industry_original','postwar_industry_deposit_original','postwar_industry_original_revocation'];
const privR=['postwar_beneficial_rent_source','postwar_beneficial_rent_revocation','postwar_beneficial_rent_publication','postwar_beneficial_rent_publication_revocation'];
const sourceI=fs.readFileSync(path.join(worldRoot,'database/proposals/industry-chunked-opening/industry-compact-opening-custody.sql'),'utf8'),sourceR=fs.readFileSync(path.join(worldRoot,'database/proposals/beneficial-rent-chunked-opening/beneficial-rent-compact-scope.sql'),'utf8');
const iPlan=render('industry',sourceI),rPlan=render('rent',sourceR);
const originalRows=fs.readFileSync(rowsPath,'utf8');
assert.equal(H(originalRows),'8c2e002caeab7a59c866e653f29be039bbbd78e2b6f9911658db82c9c39c86ee');
const industry=JSON.parse(fs.readFileSync(industryPacket,'utf8'));
const rent=JSON.parse(fs.readFileSync(rentManifest,'utf8'));
assert.equal(H(fs.readFileSync(rentManifest)),'bfd94ee0041a0a5af16a028b0abe8d8ee9f61e108b678718a69c68cff81a27ba');
assert.equal(H(fs.readFileSync(industryPacket)),'9eb6da44919dd7561de63346f403458d2b0c4e7249581a8b9183e4963edb4c16');
const port=55487,cluster='econmind_compact_owner_disposable_fixture',password='disposable-owner-exec-fixture-password';
const clients=[];let pass=0;
async function connect(user){const x=new Client({host:'127.0.0.1',port,database:'postgres',user,password,statement_timeout:30000});await x.connect();clients.push(x);const a=(await x.query("select current_setting('cluster_name') AS cluster,host(inet_server_addr()) AS host,current_database() AS db,version() AS v")).rows[0];assert.equal(a.cluster,cluster);assert.equal(a.host,'127.0.0.1');assert.equal(a.db,'postgres');assert.match(a.v,/PostgreSQL 17\.12/);return x;}
const log=s=>{pass++;console.log('PASS',s)};
const sentinel="DO $review_only$ BEGIN RAISE EXCEPTION 'COMPACT_OWNER_EXEC_REVIEW_ONLY_UNBOUND'; END $review_only$;\n";
const target="f19109e34a8f2683159d903443bc840c739d6b5d2cbd582debb4e16b72100da7";
async function attemptReject(admin,sql,code){try{await assert.rejects(admin.query(sql),code)}finally{await admin.query('rollback')}}
try{
 assert.throws(()=>render('unknown',sourceI));assert.throws(()=>render('rent',sourceI));assert.throws(()=>render('industry',sourceI+' '));
 for(const p of [iPlan,rPlan]){assert(!p.canExecute);assert(p.sql.includes(sentinel));assert.match(p.sql,/ROLLBACK;\s*$/);assert(!/\bCOMMIT\b/i.test(p.sql.replace('READ COMMITTED','')));}
 assert.equal(iPlan.priorEvidence,'NATIVE_SUCCESS_AND_INDEPENDENT_READBACK');assert.equal(rPlan.priorEvidence,'TERMINAL_FAILURE_WITH_AUTHENTIC_APPROVAL_AND_INDEPENDENT_PERSISTED_READBACK_NOT_NATIVE_SUCCESS');assert.equal(rPlan.priorIndependentReadbackSha256,'d88c9c6c0aded921f04502ef52bd1cd193fba78ddc26349bf096912303342dda');
 log('fixed scope, exact source and permanent abort/rollback; no generic grant API');
 const su=await connect('supabase_admin');
 await su.query("create role postgres login noinherit createrole createdb bypassrls password '"+password+"'; grant create on database postgres to postgres; grant execute on function pg_control_system() to postgres; create role anon; create role authenticated; create role service_role;");
 for(const r of roles) await su.query("create role "+r+" nologin; grant "+r+" to postgres with admin true,inherit false,set false");
 const admin=await connect('postgres');
 await admin.query(`create schema world_v2;
 grant usage on schema world_v2 to ${roles.join(',')},anon,authenticated,service_role;
 create table world_v2.world_head(world_id text primary key,world_version bigint,event_sequence bigint);
 create table world_v2.world_writer_lease(world_id text);
 create table world_v2.command_submission(world_id text);
 create table world_v2.authoritative_event(world_id text);
 create table world_v2.runtime_read_seat(world_id text);
 create table world_v2.opening_seed_payload_manifest(world_id text primary key,seed_fingerprint text,canonical_sha256 text,native_run_id bigint,authorization_manifest_sha256 text,release_manifest_sha256 text,chunk_count int,canonical_bytes bigint);
 create table world_v2.opening_seed(world_id text,seed_id text,seed_fingerprint text,payload_storage text,canonical_payload text);
 create table world_v2.opening_seed_simulation_source(world_id text,seed_fingerprint text,native_run_id bigint,authorization_manifest_sha256 text,release_manifest_sha256 text,rows_jsonl text);
 create table world_v2.runtime_opening_admission(world_id text,admission_ref text,seed_id text,seed_fingerprint text,model_version text,replay_binding text,admitted_at_real timestamptz,authorization_kind text);
 create table world_v2.runtime_admission_publication_permit(world_id text,authorization_id text,authorization_sha256 text,seed_id text,seed_fingerprint text,model_version text,replay_binding text,authorization_kind text,valid_from timestamptz,valid_until timestamptz);
 create table world_v2.runtime_admission_publication_revocation(authorization_id text);
 create function world_v2.reject_authoritative_history_mutation() returns trigger language plpgsql as $$begin raise exception 'immutable' using errcode='55000'; end$$;
 insert into world_v2.world_head values('${world}',0,0);
 insert into world_v2.opening_seed_payload_manifest values('${world}','${fp}','${canonical}',51081383307,'${shaA}','${release}',60,125315740);
 insert into world_v2.opening_seed values('${world}','${seed}','${fp}','CHUNKED',null);
 insert into world_v2.runtime_opening_admission values('${world}','${ref}','${seed}','${fp}','model','replay',clock_timestamp(),'DUAL_ADMIN_NATIVE');
 insert into world_v2.runtime_admission_publication_permit values('${world}','FIXTURE_PERMIT','${ref.slice(10)}','${seed}','${fp}','model','replay','DUAL_ADMIN_NATIVE',clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 hour');
 `);
 await admin.query("insert into world_v2.opening_seed_simulation_source values($1,$2,51081383307,$3,$4,$5)",[world,fp,shaA,release,originalRows]);
 for(const [owner,tables] of [[roles[0],privI],[roles[3],privR]])for(const t of tables){
   await admin.query("create table world_v2."+t+"(fixture_only text); alter table world_v2."+t+" enable row level security; alter table world_v2."+t+" force row level security;");
   await su.query("alter table world_v2."+t+" owner to "+owner);
 }
 await admin.query(fs.readFileSync(path.join(worldRoot,'database/proposals/canonical-json-scalar-fast-path.sql'),'utf8'));
 await admin.query(sourceI);
 const originalRentSentinel="DO $review_only$ BEGIN RAISE EXCEPTION 'BENEFICIAL_RENT_COMPACT_SCOPE_REVIEW_ONLY_UNBOUND'; END $review_only$;\n";
 assert.equal(sourceR.split(originalRentSentinel).length,2);
 await admin.query(sourceR.replace(originalRentSentinel,''));
 await admin.query("insert into world_v2.industry_compact_opening_manifest select * from jsonb_populate_record(null::world_v2.industry_compact_opening_manifest,$1::jsonb)",[JSON.stringify(industry.manifest)]);
 for(const row of industry.rows) await admin.query("insert into world_v2.industry_compact_opening_country values($1,$2,$3,$4)",[world,row.country_id,row.capsule_text,row.capsule_sha256]);
 await admin.query("insert into world_v2.beneficial_rent_compact_scope select * from jsonb_populate_record(null::world_v2.beneficial_rent_compact_scope,$1::jsonb)",[JSON.stringify(rent)]);
 const aclSql=`select p.proname,encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex') definition,encode(sha256(convert_to(coalesce(to_jsonb(p.proacl)::text,'null'),'UTF8')),'hex') acl from pg_proc p where p.oid in(to_regprocedure('world_v2.read_industry_compact_opening_country(text,text,text,text,text)'),to_regprocedure('world_v2.read_beneficial_rent_compact_scope(text,text,text,text,text,integer)'),to_regprocedure('world_v2.beneficial_rent_compact_canonical_json(jsonb)')) order by p.proname`;
 console.log('FIXTURE_CATALOG',JSON.stringify((await admin.query(aclSql)).rows));
 for(const plan of [iPlan,rPlan]){await attemptReject(admin,plan.sql,/COMPACT_OWNER_EXEC_REVIEW_ONLY_UNBOUND/);}
 log('unmodified review SQL always aborts before any ACL change');
 // The following two operations are intentionally restricted to this local,
 // password-only disposable fixture; the returned sealed review is unchanged.
 for(const plan of [iPlan,rPlan]){assert.equal(plan.sql.split(sentinel).length,2);await attemptReject(admin,plan.sql.replace(sentinel,''),/COMPACT_OWNER_EXEC_SCOPE_BEFORE_FAILED/);}
 log('even fixture sentinel removal leaves real-target guard refusing wrong server');
 const localTarget=(await admin.query("select encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),(select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex') digest from pg_control_system()")).rows[0].digest;
 const bindFixture=plan=>{assert.equal(plan.sql.split(sentinel).length,2);assert.equal(plan.sql.split(target).length,3);return plan.sql.replace(sentinel,'').replaceAll(target,localTarget);};
 // Initial exact before/after guard plus transaction rollback: no role persists.
 for(const plan of [iPlan,rPlan])await admin.query(bindFixture(plan));
 assert((await admin.query(aclSql)).rows.every(x=>x.acl==='832d3a9c7b63b399d0470999a0f869119332fb42e27ab93c9c7b65122675b540'));
 log('real reviewed functions/data/roles: two guarded grants + rollback succeed, original ACLs intact');
 // Test a non-permitted extra grant in the disposable fixture only.
 await admin.query("grant execute on function world_v2.read_industry_compact_opening_country(text,text,text,text,text) to anon");
 await attemptReject(admin,bindFixture(iPlan),/COMPACT_OWNER_EXEC_SCOPE_BEFORE_FAILED/);
 await admin.query("revoke execute on function world_v2.read_industry_compact_opening_country(text,text,text,text,text) from anon");
 log('unexpected existing extra ACL fails closed');
 // Confirm the separately authorised scopes could commit sequentially in a
 // disposable test, without touching other scope, registry or runtime.
 const fixtureCommit=plan=>bindFixture(plan).replace(/ROLLBACK;\s*$/,'COMMIT;');
 await admin.query(fixtureCommit(iPlan));
 assert.equal((await admin.query("select has_function_privilege('world_v2_beneficial_rent_source_owner','world_v2.read_beneficial_rent_compact_scope(text,text,text,text,text,integer)','EXECUTE') as ok")).rows[0].ok,false);
 await admin.query(fixtureCommit(rPlan));
 const calls=await connect('supabase_admin');
 await calls.query('set role '+roles[0]);
 let got;
 for(const row of industry.rows){got=(await calls.query("select world_v2.read_industry_compact_opening_country($1,$2,$3,$4,$5) as v",[world,row.country_id,seed,fp,ref])).rows[0].v;assert.deepEqual(got.country,JSON.parse(row.capsule_text));}
 await assert.rejects(calls.query('select * from world_v2.industry_compact_opening_country'),{code:'42501'});
 await calls.query('reset role; set role '+roles[3]);
 got=(await calls.query("select world_v2.read_beneficial_rent_compact_scope($1,$2,$3,$4,$5,$6) as v",[world,seed,fp,ref,rent.bundle_sha256,rent.bundle_bytes])).rows[0].v;
 assert.equal(got.scope_tuples.length,70);assert.deepEqual(got.scope_tuples,rent.scope_tuples);
 assert.equal((await calls.query("select world_v2.beneficial_rent_compact_canonical_json('{\"b\":2,\"a\":1}'::jsonb) as v")).rows[0].v,'{"a":1,"b":2}');
 await assert.rejects(calls.query('select * from world_v2.beneficial_rent_compact_scope'),{code:'42501'});
 await calls.query('reset role; set role '+roles[1]);await assert.rejects(calls.query("select world_v2.read_industry_compact_opening_country($1,$2,$3,$4,$5)",[world,'COUNTRY_01',seed,fp,ref]),{code:'42501'});
 await calls.query('reset role; set role '+roles[4]);await assert.rejects(calls.query("select world_v2.read_beneficial_rent_compact_scope($1,$2,$3,$4,$5,$6)",[world,seed,fp,ref,rent.bundle_sha256,rent.bundle_bytes]),{code:'42501'});
 await calls.query('reset role');
 log('separate scopes commit sequentially in fixture: all 70 industry capsules and 70 rent scope tuples exact; raw access and other readers denied');
 console.log('COMPACT_OWNER_EXEC_DISPOSABLE_PG17 '+pass+'/'+pass+' PASS; review output remains abort/rollback, real production untouched');
}finally{for(const c of clients.reverse())await c.end().catch(()=>{});}
