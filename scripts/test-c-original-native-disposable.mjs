/** Exact candidate integration in the existing disposable PG17 fixtures only.
 * The production transaction never accepts a target override. Test rebinds its
 * fingerprint only after verifying localhost, fixed fixture cluster and port.
 */
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import path from "node:path";
import {renderProtectedCOriginal} from "./c-original-registration-protected-plan.mjs";
import {splitCOriginalReadbackReview} from "./split-c-registrar-owner-readback-review.mjs";
const H=x=>createHash("sha256").update(x).digest("hex");
const world="WORLD_POSTWAR_GCU_OPENING_20261029_V1";
const production="f19109e34a8f2683159d903443bc840c739d6b5d2cbd582debb4e16b72100da7";
const tables=["preopen_ticket","preopen_registration","preopen_lease_fact","preopen_epoch_ticket","preopen_epoch_registration","preopen_epoch_revocation","preopen_epoch_lease_fact","world_writer_lease","command_submission","authoritative_event","runtime_read_seat","world_command_execution_registration"];
export async function testOriginalCandidate(db,scope,dir){
 assert.ok(!process.env.SUPABASE_ACCESS_TOKEN);
 assert.ok(scope==="industry"||scope==="rent");
 const i=(await db.query("SELECT current_setting('cluster_name') cluster,current_setting('server_version_num') version,session_user,current_user,host(inet_server_addr()) ip,inet_server_port() port,current_database() db,pg_is_in_recovery() recovery")).rows[0];
 assert.equal(i.cluster,scope==="industry"?"econmind_industry_compact_disposable_fixture":"econmind_rent_fresh_disposable_fixture");
 assert.equal(i.session_user,"postgres");assert.equal(i.current_user,"postgres");assert.equal(i.ip,"127.0.0.1");assert.equal(i.port,scope==="industry"?55489:55488);assert.equal(i.db,"postgres");assert.equal(i.recovery,false);assert.match(i.version,/^17[0-9]{4}$/);
 // Existing native fixture has real registrar and source tables. The
 // unrelated runtime tables are empty test sentinels, never production objects.
 for(const t of tables)await db.exec("CREATE TABLE IF NOT EXISTS world_v2."+t+"(world_id text);");
 const f=n=>readFileSync(path.join(dir,n));
 const input={industryBytes:f("registrar.json"),rentBytes:f("rent-bundle.json"),industryPlanBytes:f("industry-route.json"),rentPlanBytes:f("rent-route.json"),readbackBytes:f("readback.sql")};
 const plan=renderProtectedCOriginal(scope,input);
 const base="world_v2_"+(scope==="industry"?"industry":"beneficial_rent")+"_source_";
 const owner=base+"owner",publisher=base+"publisher";
 const graphQuery="select roleid::regrole::text role,member::regrole::text member,grantor::regrole::text grantor,admin_option,inherit_option,set_option from pg_auth_members where roleid in ('"+owner+"'::regrole,'"+publisher+"'::regrole,'"+base+"reader'::regrole) or member in ('"+owner+"'::regrole,'"+publisher+"'::regrole,'"+base+"reader'::regrole) order by roleid,member,grantor";
 const before=(await db.query(graphQuery)).rows;
 const target=(await db.query("SELECT encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),(SELECT oid::text FROM pg_database WHERE datname=current_database()))::text,'UTF8')),'hex') fingerprint FROM pg_control_system()")).rows[0].fingerprint;
 assert.match(target,/^[a-f0-9]{64}$/);assert.notEqual(target,production);
 await assert.rejects(db.exec(plan.sql),/C_ORIGINAL_LOCKED_H0_REQUIRED/);
 await db.exec("ROLLBACK");assert.deepEqual((await db.query(graphQuery)).rows,before);
 assert.equal(plan.sql.split(production).length,6);
 const isolated=plan.sql.replaceAll(production,target);
 await db.exec("UPDATE world_v2.world_head SET world_version=1 WHERE world_id='"+world+"'");
 await assert.rejects(db.exec(isolated),/C_ORIGINAL_LOCKED_H0_REQUIRED/);await db.exec("ROLLBACK");
 await db.exec("UPDATE world_v2.world_head SET world_version=0 WHERE world_id='"+world+"'");
 await db.exec(isolated);
 assert.deepEqual((await db.query(graphQuery)).rows,before);
 // Separate post-commit owner-scoped readback in disposable fixture.
 await db.exec("BEGIN;GRANT "+owner+" TO postgres WITH ADMIN FALSE,INHERIT FALSE,SET TRUE GRANTED BY postgres;SET LOCAL ROLE "+owner+";");
 const cfg=scope==="industry"?"econmind.industry_source_world":"econmind.beneficial_rent_world";
 await db.query("select set_config($1,$2,true)",[cfg,world]);
 const proof=splitCOriginalReadbackReview(input.readbackBytes)[scope];
 const row=(await db.query(proof.query)).rows[0];
 assert.deepEqual(Object.fromEntries(Object.entries(row).map(([k,v])=>[k,k.endsWith("_count")?Number(v):v])),proof.expected);
 await db.exec("ROLLBACK");assert.deepEqual((await db.query(graphQuery)).rows,before);
 await assert.rejects(db.exec(isolated),/C_ORIGINAL_EXACT_READBACK_REQUIRED/);await db.exec("ROLLBACK");assert.deepEqual((await db.query(graphQuery)).rows,before);
 console.log("C_ORIGINAL_EXACT_NATIVE_PROTECTED_CANDIDATE_PASS",scope,plan.sha256,proof.sha256);
}
