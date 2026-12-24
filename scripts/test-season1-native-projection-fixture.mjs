/** Disposable PG17 only, actual 490 and capsule source, synthetic admission.
 * The live target fails closed; only an explicit isolated test substitution
 * is allowed, never returned as a release input. */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
import pg from "pg";
const rootPath=path.resolve(process.env.PROJECTION_WORLD_ROOT??"");
const {purpose,pins,capsuleSha,renderProjectionPlan}=await import(pathToFileURL(process.env.PROJECTION_PLAN_MODULE).href);
const {FIXED}=await import(new URL("./season1-dual-admin-atomic-import.mjs",pathToFileURL(process.env.PROJECTION_PLAN_MODULE)));
const {RECOVERY}=await import(new URL("./season1-dual-admin-recovery.mjs",pathToFileURL(process.env.PROJECTION_PLAN_MODULE)));
const sha=x=>createHash("sha256").update(x).digest("hex");
const port=Number(process.env.FIXTURE_PORT);
assert.equal(port,55511);
const connect=user=>new pg.Client({host:"127.0.0.1",port,user,password:"disposable-projection-fixture",database:"postgres",statement_timeout:60000});
const superuser=connect("supabase_admin"),admin=connect("postgres");
const read=rel=>fs.readFile(path.join(rootPath,"database/proposals",rel),"utf8");
await superuser.connect();
try{
 const probe=(await superuser.query("select current_setting('cluster_name') cluster,host(inet_server_addr()) host,current_user u,version() v")).rows[0];
 assert.equal(probe.cluster,"econmind_native_projection_target_disposable");assert.equal(probe.host,"127.0.0.1");assert.equal(probe.u,"supabase_admin");assert.match(probe.v,/PostgreSQL 17\./u);
 await superuser.query("create role postgres login superuser createrole bypassrls noinherit password 'disposable-projection-fixture';alter database postgres owner to postgres");
 await admin.connect();
 const q=(s,a)=>admin.query(s,a);
 const repo=await read("postwar-office-derived-read.sql"),projectionDDL=repo.slice(repo.indexOf("create role world_v2_postwar_projection_owner"),repo.indexOf("grant select on world_v2.world_head")),header=repo.slice(repo.indexOf("create function world_v2.postwar_projection_admission_header"),repo.indexOf("create function world_v2.read_postwar_office_projection_seats")),originalPublisher=repo.slice(repo.indexOf("create function world_v2.publish_postwar_office_projection("),repo.indexOf("alter function world_v2.publish_postwar_office_projection("));
 await q(`create role anon nologin;create role authenticated nologin;create role service_role nologin;
 create schema world_v2 authorization postgres;
 create table world_v2.world_head(world_id text primary key,world_version bigint,event_sequence bigint);
 create table world_v2.opening_seed(world_id text primary key,seed_id text unique,opening_world_version bigint not null,replay_binding text not null,canonical_payload text not null check(canonical_payload<>''),seed_fingerprint text not null,bootstrapped_at_real timestamptz,unique(world_id,seed_fingerprint));
 create table world_v2.runtime_opening_admission(admission_ref text primary key,world_id text,seed_id text,seed_fingerprint text,model_version text,replay_binding text,admitted_at_real timestamptz,authorization_kind text);
 create table world_v2.runtime_admission_publication_permit(authorization_id text primary key,authorization_sha256 text,world_id text,seed_id text,seed_fingerprint text,model_version text,replay_binding text,source_bundle_sha256 text,valid_from timestamptz,valid_until timestamptz,authorization_kind text);
 create table world_v2.runtime_admission_publication_revocation(authorization_id text primary key);
 create table world_v2.opening_seed_simulation_source(world_id text,seed_fingerprint text,authorization_manifest_sha256 text,release_manifest_sha256 text,native_run_id bigint,rows_jsonl text);
 create table world_v2.runtime_read_seat(world_id text);create table world_v2.world_writer_lease(world_id text);create table world_v2.command_submission(world_id text);create table world_v2.authoritative_event(world_id text);
 create function world_v2.reject_authoritative_history_mutation() returns trigger language plpgsql as $$begin raise exception 'IMMUTABLE';end$$;`);
 await q(projectionDDL);
 await q(`grant select on world_v2.world_head,world_v2.opening_seed,world_v2.runtime_opening_admission,world_v2.runtime_admission_publication_permit,world_v2.runtime_admission_publication_revocation to world_v2_postwar_projection_owner;
 grant update(world_version) on world_v2.world_head to world_v2_postwar_projection_owner;
 grant update(authorization_id) on world_v2.runtime_admission_publication_permit to world_v2_postwar_projection_owner;`);
 await q(header);await q(originalPublisher);
 if(process.env.PROJECTION_REPAIRED==="1"){
  const repair=await read("postwar-complete-opening-inventory-read-repair.sql"),segment=repair.slice(repair.indexOf("-- Fixed adaptation: world_v2.publish_postwar_office_projection(")),body=segment.split("$newbody$")[1];
  assert.equal(sha(body),Object.keys(pins)[1]);
  const orig=(await q("select prosrc,pg_get_functiondef(oid) def from pg_proc where oid='world_v2.publish_postwar_office_projection(text,text,text,text,text,text,text,text)'::regprocedure")).rows[0];
  assert.equal(sha(orig.prosrc),Object.keys(pins)[0]);assert.equal(orig.def.split(orig.prosrc).length,2);
  await q(orig.def.replace(orig.prosrc,body));
 }

 await q(`alter function world_v2.publish_postwar_office_projection(text,text,text,text,text,text,text,text) owner to world_v2_postwar_projection_owner;
 revoke all on function world_v2.publish_postwar_office_projection(text,text,text,text,text,text,text,text) from public;
 grant execute on function world_v2.publish_postwar_office_projection(text,text,text,text,text,text,text,text) to world_v2_postwar_projection_publisher;`);
 await q(await read("chunked-opening-payload-representation.sql"));await q(await read("chunked-opening-compact-indexes.sql"));
 await q("create table world_v2.finance_budget_policy_original(world_id text);create table world_v2.social_operating_source_registration(world_id text);");
 await q(await read("chunked-opening-legacy-publication-preactivation-guard.sql"));
 const world=FIXED.worldId,seed=FIXED.seedId,fp=FIXED.seedFingerprint,admission="ADMISSION_"+"A".repeat(64),sourceBundle="b".repeat(64),auth="4577973b3cfcaf9b1337a0ff935418d4aaaffbc07707fab71356d40a235c7a0f",nativeRun=51081383307;
 const replay='{"domainRegistryVersion":"world-v2-registry-1","engineVersion":"world-v2-engine-foundation-1","eventSchemaVersion":"event-v1","modelVersion":"world-v2-foundation-1","numericPolicyVersion":"world-decimal-exact-or-reject-1","reducerRegistryVersion":"v07-reducer-registry-1","replaySchemaVersion":"replay-v1","worldSchemaVersion":"world-v2-schema-1"}';
 const raw490=await fs.readFile(process.env.PROJECTION_490_FILE,"utf8");assert.equal(sha(raw490),FIXED.data);
 const rawSeed=await fs.readFile(process.env.PROJECTION_CHILD_FILE);assert.equal(sha(rawSeed),FIXED.rawSeed);
 const {fingerprint,...payload}=JSON.parse(rawSeed.toString("utf8"));assert.equal(fingerprint,fp);
 const actual=Buffer.from(JSON.stringify(payload));assert.equal(sha(actual),RECOVERY.seedSha256);assert.equal(actual.length,125315740);
 const chunks=[];for(let i=0;i<actual.length;i+=2097152){const b=actual.subarray(i,i+2097152);chunks.push([chunks.length,b.length,sha(b),b]);}assert.equal(chunks.length,60);
 await q("insert into world_v2.world_head values($1,0,0)",[world]);
 await q("insert into world_v2.opening_seed values($1,$2,0,$3,null,$4,clock_timestamp(),'CHUNKED')",[world,seed,replay,fp]);
 await q("insert into world_v2.opening_seed_simulation_source values($1,$2,$3,$4,$5,$6)",[world,fp,auth,sourceBundle,nativeRun,raw490]);
 await q("insert into world_v2.opening_seed_payload_manifest values($1,$2,$3,$4,125315740,60,$5::jsonb,$6,$7,$8)",[world,fp,RECOVERY.seedSha256,sha(replay),JSON.stringify(chunks.map(x=>x.slice(0,3))),auth,sourceBundle,nativeRun]);
 for(const [ordinal,,digest,data] of chunks)await q("insert into world_v2.opening_seed_payload_chunk values($1,$2,$3,$4)",[world,ordinal,data,digest]);
 await q("insert into world_v2.runtime_opening_admission values($1,$2,$3,$4,'world-v2-foundation-1',$5,clock_timestamp(),'DUAL_ADMIN_NATIVE')",[admission,world,seed,fp,replay]);
 await q("insert into world_v2.runtime_admission_publication_permit values('TEST_AUTH',$1,$2,$3,$4,'world-v2-foundation-1',$5,$6,clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day','DUAL_ADMIN_NATIVE')",["a".repeat(64),world,seed,fp,replay,sourceBundle]);
 await q("revoke create on schema world_v2 from world_v2_postwar_projection_owner");
 await superuser.query("grant world_v2_postwar_projection_owner to postgres with admin true,inherit false,set false granted by supabase_admin; grant execute on function pg_catalog.pg_control_system() to postgres; alter role postgres nosuperuser createrole bypassrls");
 const target=(await q("select encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),(select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex') d from pg_control_system()")).rows[0].d;
 const publisherBodySha256=Object.keys(pins)[process.env.PROJECTION_REPAIRED==="1"?1:0],m={schemaVersion:"season1-native-projection-source-v1",purpose,osCommit:"a".repeat(40),worldCommit:"b".repeat(40),sourceNativeRunId:String(nativeRun),sourceAuthorizationSha256:auth,admissionNativeRunId:"456",admissionManifestSha256:"e".repeat(64),protection:"c".repeat(64),planSha256:"0".repeat(64),admissionRef:admission,publisherBodySha256,derivativeSha256:pins[publisherBodySha256],capsuleSha256:capsuleSha,expiresAt:new Date(Date.now()+300000).toISOString()};
 const dir=process.env.PROJECTION_CAPSULE_PATH,plan=await renderProjectionPlan(rootPath,await fs.readFile(path.join(dir,"manifest.json"),"utf8"),await fs.readFile(path.join(dir,"capsules.jsonl"),"utf8"),m);
 await assert.rejects(q(plan.transactions[0].sql),/NATIVE_PROJECTION_ACTUAL_A_ADMISSION_H0_REQUIRED/u);await q("rollback");
 const replace=sql=>{assert.equal(sql.split(RECOVERY.target).length,2);return sql.replace(RECOVERY.target,target);};
 const roleGraph=async()=> (await q("select pg_get_userbyid(m.grantor) grantor,m.admin_option,m.inherit_option,m.set_option from pg_auth_members m where roleid='world_v2_postwar_projection_owner'::regrole and member='postgres'::regrole")).rows;
 const before=await roleGraph();assert.deepEqual(before,[{grantor:"supabase_admin",admin_option:true,inherit_option:false,set_option:false}]);
 for(const part of plan.transactions)await q(replace(part.sql));
 await q(replace(plan.readback));assert.deepEqual(await roleGraph(),before);
 const result=(await q("select count(*)::int n,sum(jsonb_array_length(capsule_text::jsonb->'items'))::int items,max(octet_length(capsule_text))::int maxbytes from world_v2.opening_office_projection_capsule")).rows[0];
 assert.deepEqual(result,{n:1120,items:12268,maxbytes:30935});
 await assert.rejects(q(replace(plan.transactions[0].sql)),/NATIVE_PROJECTION_FRESH_OR_RECONCILE_REQUIRED/u);await q("rollback");
 assert.equal((await q("select count(*)::int n from world_v2.world_writer_lease")).rows[0].n,0);
 console.log("ACTUAL_SOURCE_60_CHUNKS_490_1120_CAPSULES_NATIVE_PG17_TEST_ONLY_EXACT_PASS_NO_CLOCK");
}finally{await admin.end().catch(()=>{});await superuser.end().catch(()=>{});}
