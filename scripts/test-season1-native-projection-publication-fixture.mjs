/** Second step of the disposable exact-source native fixture only. */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {pathToFileURL} from "node:url";
import pg from "pg";
const url=pathToFileURL(process.env.PROJECTION_PLAN_MODULE);
const {publicationPurpose,pins,capsuleSha,renderProjectionPublication}=await import(url);
const {FIXED}=await import(new URL("./season1-dual-admin-atomic-import.mjs",url));
const {RECOVERY}=await import(new URL("./season1-dual-admin-recovery.mjs",url));
const port=Number(process.env.FIXTURE_PORT);assert.equal(port,55511);
const connect=user=>new pg.Client({host:"127.0.0.1",port,user,password:"disposable-projection-fixture",database:"postgres",statement_timeout:120000});
const root=connect("supabase_admin"),admin=connect("postgres");
await root.connect();
try{
 const probe=(await root.query("select current_setting('cluster_name') cluster,host(inet_server_addr()) host,current_user u,version() v")).rows[0];
 assert.equal(probe.cluster,"econmind_native_projection_target_disposable");assert.equal(probe.host,"127.0.0.1");assert.equal(probe.u,"supabase_admin");assert.match(probe.v,/PostgreSQL 17\./u);
 await root.query("grant world_v2_postwar_projection_publisher to postgres with admin true,inherit false,set false granted by supabase_admin");
 await admin.connect();const q=s=>admin.query(s);
 const target=(await q("select encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),(select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex') d from pg_control_system()")).rows[0].d;
 const pub=Object.keys(pins)[process.env.PROJECTION_REPAIRED==="1"?1:0],m={schemaVersion:"season1-native-projection-source-v1",purpose:publicationPurpose,osCommit:"a".repeat(40),worldCommit:"b".repeat(40),sourceNativeRunId:"51081383307",sourceAuthorizationSha256:"4577973b3cfcaf9b1337a0ff935418d4aaaffbc07707fab71356d40a235c7a0f",admissionNativeRunId:"456",admissionManifestSha256:"e".repeat(64),protection:"c".repeat(64),planSha256:"0".repeat(64),admissionRef:"ADMISSION_"+"A".repeat(64),publisherBodySha256:pub,derivativeSha256:pins[pub],capsuleSha256:capsuleSha,expiresAt:new Date(Date.now()+300000).toISOString(),projectionNativeRunId:"789",projectionManifestSha256:"f".repeat(64),sourceBundleSha256:"b".repeat(64)};
 const dir=process.env.PROJECTION_CAPSULE_PATH,plan=renderProjectionPublication(await fs.readFile(path.join(dir,"manifest.json"),"utf8"),await fs.readFile(path.join(dir,"capsules.jsonl"),"utf8"),m);
 const replace=sql=>{assert.equal(sql.split(RECOVERY.target).length,2);return sql.replace(RECOVERY.target,target);};
 await assert.rejects(q(plan.transactions[0].sql),/NATIVE_PROJECTION_ACTUAL_A_ADMISSION_H0_REQUIRED/u);await q("rollback");
 const roleGraph=async()=> (await q("select roleid::regrole::text role,pg_get_userbyid(grantor) grantor,admin_option,inherit_option,set_option from pg_auth_members where roleid IN('world_v2_postwar_projection_owner'::regrole,'world_v2_postwar_projection_publisher'::regrole) AND member='postgres'::regrole order by role")).rows;
 const before=await roleGraph();assert.equal(before.length,2);assert(before.every(r=>r.grantor==="supabase_admin"&&r.admin_option&&!r.inherit_option&&!r.set_option));
 for(const part of plan.transactions){await q(replace(part.sql));if(part.id.endsWith("0"))console.log("TEST_ONLY_PROJECTION_COUNTRY",part.id);}
 await q(replace(plan.readback));assert.deepEqual(await roleGraph(),before);
 const counts=(await root.query("select (select count(*)::int from world_v2.postwar_office_projection_document) docs,(select count(*)::int from world_v2.postwar_office_projection_page) pages,(select sum(total_rows)::int from world_v2.postwar_office_projection_document) items,(select count(*)::int from world_v2.world_writer_lease) leases,(select count(*)::int from world_v2.command_submission) commands,(select count(*)::int from world_v2.authoritative_event) events")).rows[0];
 assert.equal(counts.docs,1120);assert.equal(counts.items,12268);assert(counts.pages>=1120);assert.equal(counts.leases,0);assert.equal(counts.commands,0);assert.equal(counts.events,0);
 await assert.rejects(q(replace(plan.transactions[0].sql)),/NATIVE_PROJECTION_PARTIAL_RECONCILE_REQUIRED/u);await q("rollback");
 console.log("TEST_ONLY_ACTUAL_PROJECTION_1120_DOCS_12268_ITEMS_EXACT_PAGES_H0_PASS",JSON.stringify(counts));
}finally{await admin.end().catch(()=>{});await root.end().catch(()=>{});}
