import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {FIXED,canonical} from "./season1-dual-admin-atomic-import.mjs";
import {validateProtection} from "./check-world-v2-season1-install-protection.mjs";
import {confirmation,reviewedC,bindCSourceInstall} from "./season1-native-c-source-plan.mjs";
import {readCDispatchManifest,verifyCNativeContext,verifyMergedWorldC,renderReviewedCSource} from "./season1-native-c-source-release.mjs";
const root=process.env.WORLD_C_REVIEW_ROOT;assert.ok(path.isAbsolute(root??""));
const helpers=path.join(root,"database/proposals/helpers");
const {renderFinanceSocialCapacityCompatible}=await import(pathToFileURL(path.join(helpers,"render-finance-social-capacity-compatible.mjs")).href);
const {renderProtectedCSourceReview}=await import(pathToFileURL(path.join(helpers,"wrap-reviewed-c-source.mjs")).href);
const read=p=>readFileSync(path.join(root,p),"utf8"),sha=x=>createHash("sha256").update(x).digest("hex");
const source=renderFinanceSocialCapacityCompatible(read("database/proposals/postwar-finance-social-source-publication.sql"),read("database/proposals/postwar-finance-social-chunked-opening-header.sql"),read("config/postwar-genesis/world-bc-capacity-codec-pins.v1.json"));
const wrapped=renderProtectedCSourceReview(reviewedC.sourceKind,source);
const hex="a".repeat(64),osCommit="b".repeat(40),worldCommit="c".repeat(40),manifestBase=()=>({schemaVersion:"season1-native-c-source-install-v1",purpose:confirmation,sourceKind:reviewedC.sourceKind,worldReviewHead:reviewedC.worldReviewHead,wrappedSqlSha256:reviewedC.wrappedSqlSha256,
 osCommit,worldCommit,sourceNativeRunId:"101",admissionNativeRunId:"102",financeNativeRunId:"103",sourceAuthorizationSha256:hex,admissionManifestSha256:hex,financeManifestSha256:hex,admissionRef:"ADMISSION_"+"A".repeat(64),capacityDigest:hex,protection:hex,expiresAt:new Date(Date.now()+300000).toISOString()});
const workflow=".github/workflows/release-world-v2-schema.yml";
const fixture=()=>{
 const environment={name:"supabase-production",id:FIXED.envId,can_admins_bypass:false,deployment_branch_policy:{protected_branches:false,custom_branch_policies:true},protection_rules:[{id:11,type:"required_reviewers",prevent_self_review:true,reviewers:[{type:"User",reviewer:{id:FIXED.reviewerId,login:"samuelq800"}}]},{id:12,type:"branch_policy"}]};
 const policies={total_count:1,branch_policies:[{id:13,name:"main",type:"branch"}]};
 const plan={...manifestBase(),protection:validateProtection(environment,policies,{environmentId:FIXED.envId})};
 const m={...plan,boundSqlSha256:sha(bindCSourceInstall(wrapped,plan))};
 const digest=sha(canonical(m));
 const e={GITHUB_REPOSITORY:FIXED.repo,GITHUB_REF:"refs/heads/main",GITHUB_EVENT_NAME:"workflow_dispatch",GITHUB_RUN_ATTEMPT:"1",GITHUB_ACTOR_ID:String(FIXED.dispatcherId),GITHUB_SHA:osCommit,GITHUB_WORKFLOW_REF:FIXED.repo+"/"+workflow+"@refs/heads/main",GITHUB_JOB:"season1-native-c-source-preflight",GITHUB_RUN_ID:"200",SEASON1_MANIFEST_SHA256:digest,SEASON1_C_PREFLIGHT_PROTECTION:m.protection};
 const runBase={event:"workflow_dispatch",path:workflow,head_branch:"main",head_sha:osCommit,run_attempt:1,actor:{id:FIXED.dispatcherId},triggering_actor:{id:FIXED.dispatcherId},repository:{id:1308370230},head_repository:{id:1308370230}};
 const current={...runBase,id:200,status:"in_progress",display_title:"Season 1 native C Finance/Social source installation "+digest};
 const approval=[{environments:[{id:FIXED.envId,name:"supabase-production"}],state:"approved",user:{id:FIXED.reviewerId}}];
 const prior={
  101:{...runBase,id:101,status:"completed",conclusion:"success",display_title:"Season 1 490 import "+hex},
  102:{...runBase,id:102,status:"completed",conclusion:"success",display_title:"Season 1 native admission publication "+hex},
  103:{...runBase,id:103,status:"completed",conclusion:"success",display_title:"Season 1 native Finance capacity publication "+hex},
 };
 const heads={260:"3179a849335dcfdfb87f32ac6f7a249433b719ae",269:"0ca276dcab68b20c02812e748b51c4ef7a36c537",265:"d23653fac3d194543deed0c75a3042d4314ca752",279:"a8fe2a3f9882ed40967bcbd78fb9b09b103b3542",273:"78b672e5026cfd046d8652dec07bca6f90bc040b",278:"3c2e92d82be505193aa0ef3a3749bcd2edcc5be6",280:reviewedC.worldReviewHead};
 const get=async route=>{
  if(route.endsWith("/branches/main"))return {name:"main",commit:{sha:osCommit}};
  if(route.endsWith("/environments/supabase-production"))return environment;
  if(route.includes("/deployment-branch-policies"))return policies;
  if(route.endsWith("/approvals"))return approval;
  const id=Number(route.split("/").at(-1));if(id===200)return current;if(prior[id])return prior[id];throw Error("unknown fixture route");
 };
 const getWorld=async route=>{
  if(route.endsWith("/branches/main"))return {name:"main",commit:{sha:worldCommit}};
  if(route.includes("/compare/"))return {behind_by:0,status:"ahead"};
  const id=Number(route.split("/").at(-1));
  if(id===281)return {merged:false};
  return {merged:true,base:{ref:"main"},merge_commit_sha:id===263?"c184e2b8aed394bb8271a0c594e8477feb3bffb3":"d".repeat(40),head:{sha:heads[id]??"e".repeat(40)}};
 };
 return {m,e,get,getWorld,current,approval,environment,digest};
};
test("exact current wrapper produces bound source and post-readback; self/altered approval is not silently accepted",async()=>{
 const f=fixture();assert.deepEqual(readCDispatchManifest(canonical(f.m),f.digest),f.m);
 const sql=await renderReviewedCSource(root,f.m,{requireGit:false});
 assert.equal(sha(sql),f.m.boundSqlSha256);assert.match(sql,/^BEGIN ISOLATION LEVEL READ COMMITTED;/);
 assert.ok(sql.indexOf("NATIVE_C_SOURCE_ACTUAL_H0_REQUIRED")<sql.indexOf("create function world_v2.finance_social_exact_chunked_opening_sha"));
 assert.ok(sql.indexOf("NATIVE_C_SOURCE_EXACT_INSTALL_READBACK_REQUIRED")>sql.indexOf("create function world_v2.publish_postwar_finance_source_bounded"));
 assert.ok(sql.indexOf("NATIVE_C_SOURCE_EXACT_INSTALL_READBACK_REQUIRED")<sql.indexOf("REVOKE CREATE ON SCHEMA world_v2 FROM world_v2_finance_budget_source_owner;"));
 assert.equal(await verifyCNativeContext(f.m,{env:f.e,get:f.get,getWorld:f.getWorld}),f.m.protection);
 const execEnv={...f.e,GITHUB_JOB:"season1-native-c-source-protected"};
 assert.equal(await verifyCNativeContext(f.m,{env:execEnv,get:f.get,getWorld:f.getWorld,execute:true}),f.m.protection);
 f.approval[0].user.id=FIXED.dispatcherId;
 await assert.rejects(verifyCNativeContext(f.m,{env:execEnv,get:f.get,getWorld:f.getWorld,execute:true}),/EXACT_NATIVE_APPROVAL_UNVERIFIED/);
});
test("reject wrong actor, repeat attempt, source or approval drift, unmerged/changed/non-ancestor review",async()=>{
 const f=fixture();
 for(const patch of [{GITHUB_ACTOR_ID:String(FIXED.reviewerId)},{GITHUB_RUN_ATTEMPT:"2"},{GITHUB_SHA:"e".repeat(40)},{GITHUB_EVENT_NAME:"push"}])
  await assert.rejects(verifyCNativeContext(f.m,{env:{...f.e,...patch},get:f.get,getWorld:f.getWorld}),/CONTEXT/);
 const changed=async route=>route.endsWith("/pulls/280")?{...await f.getWorld(route),merged:false}:f.getWorld(route);
 await assert.rejects(verifyMergedWorldC(f.m,changed),/WORLD_EXACT_NORMAL_MERGE_280/);
 const moved=async route=>route.endsWith("/pulls/278")?{...await f.getWorld(route),head:{sha:"a".repeat(40)}}:f.getWorld(route);
 await assert.rejects(verifyMergedWorldC(f.m,moved),/WORLD_EXACT_NORMAL_MERGE_278/);
 const diverged=async route=>route.includes("/compare/")?{behind_by:1,status:"diverged"}:f.getWorld(route);
 await assert.rejects(verifyMergedWorldC(f.m,diverged),/WORLD_ANCESTOR/);
 f.environment.can_admins_bypass=true;
 await assert.rejects(verifyCNativeContext(f.m,{env:f.e,get:f.get,getWorld:f.getWorld}),/ENVIRONMENT_PROTECTION_UNVERIFIED/);
 await assert.rejects(renderReviewedCSource(root,{...f.m,boundSqlSha256:"f".repeat(64)},{requireGit:false}),/EXACT_BOUND_SQL_SHA256/);
});
