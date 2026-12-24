/** Disposable exact source tests only. Never connect to production. */
import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import {readFile,writeFile,unlink} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {canonical} from "./season1-dual-admin-atomic-import.mjs";
import {officeActions,validateOfficeCustodyManifest,renderOfficeCustodyInstall,officeCustodyReadback} from "./season1-native-office-custody-plan.mjs";
import {readOfficeCustodyManifest,officeWorldGet,sealOfficeCustodyPlan} from "./season1-native-office-custody-release.mjs";
const sha=x=>createHash("sha256").update(x).digest("hex");
const make=(purpose)=>({schemaVersion:"season1-native-office-custody-v1",purpose,worldReviewHead:officeActions[purpose].head,osCommit:"b".repeat(40),worldCommit:"c".repeat(40),sourceNativeRunId:"101",admissionNativeRunId:"102",sourceAuthorizationSha256:"a".repeat(64),admissionManifestSha256:"a".repeat(64),admissionRef:"ADMISSION_"+"A".repeat(64),planSqlSha256:"a".repeat(64),protection:"a".repeat(64),expiresAt:new Date(Date.now()+300000).toISOString()});
assert.ok(!process.env.SUPABASE_ACCESS_TOKEN,"test must have no production credentials");
for(const [purpose,c] of Object.entries(officeActions)){
 const root=process.env[c.kind==="CB OMO"?"OFFICE_CB_WORLD_ROOT":"OFFICE_CAPTAIN_WORLD_ROOT"];
 assert.ok(path.isAbsolute(root??""));
 test(c.kind+" exact bound source and manifest",async()=>{
  const m=make(purpose),sql=await renderOfficeCustodyInstall(root,m);
  m.planSqlSha256=sha(sql);
  assert.equal(await sealOfficeCustodyPlan(root,m,{requireGit:false}),sql);
  assert.equal((sql.match(/NATIVE_OFFICE_ACTUAL_A_ADMISSION_H0_REQUIRED/g)||[]).length,2);
  assert.ok(sql.includes("NATIVE_OFFICE_EMPTY_EXACT_CATALOG_REQUIRED")&&sql.includes("NATIVE_OFFICE_FRESH_REQUIRED"));
  assert.ok(!sql.includes(c.sentinel));assert.ok(!/CREATE ROLE[^;]*\sLOGIN\b/i.test(sql));
  for(const k of ["no_lease","no_commands","no_events","no_seats"])assert.ok(officeCustodyReadback(m).includes(k));
  const raw=canonical(m);assert.deepEqual(readOfficeCustodyManifest(raw,sha(raw)),m);
  assert.throws(()=>readOfficeCustodyManifest(raw+" ",sha(raw+" ")),/MANIFEST_DIGEST/);
  assert.throws(()=>validateOfficeCustodyManifest({...m,worldReviewHead:"d".repeat(40)}),/EXACT_MANIFEST/);
  assert.throws(()=>validateOfficeCustodyManifest({...m,admissionRef:"x';select 1;"}),/EXACT_MANIFEST/);
  await assert.rejects(sealOfficeCustodyPlan(root,{...m,planSqlSha256:"f".repeat(64)},{requireGit:false}),/EXACT_PLAN_SQL_SHA/);
 });
 test(c.kind+" actual non-superuser fixture: exact bound catalog guard",async()=>{
  const cb=c.kind==="CB OMO",file=path.join(root,"tests/support",cb?"cb-omo-fresh-owner-review.mjs":"captain-fresh-owner-review.mjs");
  const reviewed=await readFile(file,"utf8");
  assert.equal(sha(reviewed),cb?"d09e87b79eac2f8f2a942a2bc3581a5bde8e9b79b657a95707a5fe708b7f3156":"4b4d4764d7e9fa4caa0d5da56f61b8bb91e99be1514fd4d370d8990bb8acaa62");
  const m=make(purpose),bound=await renderOfficeCustodyInstall(root,m);
  // Remove *only* the real production target/A/H0 assertion from the
  // disposable fixture. Every source guard, fresh catalog and ACL remains.
  const re=/SET LOCAL search_path=pg_catalog,pg_temp;\s*LOCK TABLE world_v2.world_head IN SHARE ROW EXCLUSIVE MODE;\s*DO \$office_h0\$[\s\S]+?END \$office_h0\$;\n/g;
  assert.equal([...bound.matchAll(re)].length,2);
  const testSql=bound.replace(re,"/* TEST_ONLY_EXACT_REAL_TARGET_GUARD_REMOVED */");
  assert.ok(testSql.includes("NATIVE_OFFICE_EMPTY_EXACT_CATALOG_REQUIRED"));
  const anchor=cb?"  assert.notEqual(only, reviewed);":"  await db.exec('CREATE ROLE world_v2_captain_source_reader NOLOGIN');";
  assert.equal(reviewed.split(anchor).length,2);
  const insertion=(cb?"":"  await db.exec('CREATE TABLE world_v2.opening_seed_payload_manifest(world_id text);');\n")+"  only = "+JSON.stringify(testSql)+";\n";
  const executeAnchor="  await db.exec(only);";
  assert.equal(reviewed.split(executeAnchor).length,2);
  assert.equal(testSql.split("DO $office_catalog$").length,2);
  const badGrants=[`GRANT SELECT ON world_v2.${c.tables[0]} TO ${c.publisher};`,`GRANT SELECT(adoption_ref) ON world_v2.${c.tables[0]} TO ${c.reader};`];
  const negative=badGrants.map(g=>{
   const bad=testSql.replace("DO $office_catalog$",()=>g+"\nDO $office_catalog$");
   return "  await assert.rejects(db.exec("+JSON.stringify(bad)+"), /NATIVE_OFFICE_EMPTY_EXACT_CATALOG_REQUIRED/);\n  await db.exec('ROLLBACK;');\n";
  }).join("");
  const fixture=reviewed.replace("const only =","let only =").replace(anchor,()=>insertion+anchor).replace(executeAnchor,()=>negative+executeAnchor);
  assert.notEqual(fixture,reviewed);
  const temp=path.join(root,"tests/support","native-office-custody-disposable-fixture.mjs");
  await writeFile(temp,fixture,{flag:"wx",mode:0o600});
  try {
   const out=execFileSync(process.execPath,[temp],{encoding:"utf8",env:{...process.env,SUPABASE_ACCESS_TOKEN:""},timeout:60000});
   assert.match(out,cb?/TEST_ONLY_CHUNKED_EXACT_SOURCE_BYTES_IDEMPOTENT_AND_ROLE_DENIAL_PASS/:/CAPTAIN_FRESH_TWO_NOLOGIN_REAL_ADMISSION_OWNER_GRAPH_CATALOG_AND_ACL_PASS/);
  }finally{await unlink(temp);}
 });
}
test("bounded authenticated public World evidence routes",async()=>{
 const repo="/repos/samuelq800/econmind-os-world-simulation",good=repo+"/pulls/286/reviews?per_page=100";
 const waits=[];let calls=0;
 const r=await officeWorldGet(good,"fixture-token",async(url,o)=>{assert.equal(url,"https://api.github.com"+good);assert.equal(o.method,"GET");assert.equal(o.redirect,"error");assert.equal(o.headers.Authorization,"Bearer fixture-token");return ++calls===4?{ok:true,json:async()=>({ok:true}),headers:{get:()=>null}}:{ok:false,status:403,headers:{get:()=>null}}},async ms=>waits.push(ms));
 assert.deepEqual(r,{ok:true});assert.deepEqual(waits,[250,500,1000]);
 await assert.rejects(officeWorldGet("/repos/other/repo/branches/main","fixture-token",async()=>assert.fail("unexpected network")),/FIXED_READ_ROUTE_TOKEN/);
 await assert.rejects(officeWorldGet(good,"",async()=>assert.fail("unexpected network")),/FIXED_READ_ROUTE_TOKEN/);
});
