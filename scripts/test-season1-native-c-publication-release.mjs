import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {FIXED,canonical} from "./season1-dual-admin-atomic-import.mjs";
import {validateProtection} from "./check-world-v2-season1-install-protection.mjs";
import {reviewedC} from "./season1-native-c-source-plan.mjs";
import {publish,sourceManifestSha,validatePublicationManifest} from "./season1-native-c-publication-plan.mjs";
import {readPublicationManifest,verifyPublicationContext,validateSealedPlan} from "./season1-native-c-publication-release.mjs";
import {verifyMergedWorldC} from "./season1-native-c-source-release.mjs";
const sha=x=>createHash("sha256").update(x).digest("hex");
const hex="a".repeat(64),osCommit="b".repeat(40),worldCommit="c".repeat(40),manifestBase=()=>({schemaVersion:"season1-native-c-source-publication-v1",purpose:publish,sourceKind:reviewedC.sourceKind,worldReviewHead:reviewedC.worldReviewHead,wrappedSqlSha256:reviewedC.wrappedSqlSha256,
 osCommit,worldCommit,sourceNativeRunId:"101",admissionNativeRunId:"102",financeNativeRunId:"103",sourceAuthorizationSha256:hex,admissionManifestSha256:hex,financeManifestSha256:hex,admissionRef:"ADMISSION_"+"A".repeat(64),capacityDigest:hex,protection:hex,cInstallNativeRunId:"104",cInstallManifestSha256:hex,sourceManifestSha256:sourceManifestSha,planSha256:hex,expiresAt:new Date(Date.now()+300000).toISOString()});
const workflow=".github/workflows/release-world-v2-schema.yml";
const fixture=()=>{
 const environment={name:"supabase-production",id:FIXED.envId,can_admins_bypass:false,deployment_branch_policy:{protected_branches:false,custom_branch_policies:true},protection_rules:[{id:11,type:"required_reviewers",prevent_self_review:true,reviewers:[{type:"User",reviewer:{id:FIXED.reviewerId,login:"samuelq800"}}]},{id:12,type:"branch_policy"}]};
 const policies={total_count:1,branch_policies:[{id:13,name:"main",type:"branch"}]};
 const plan={...manifestBase(),protection:validateProtection(environment,policies,{environmentId:FIXED.envId})};
 const m=plan;
 const digest=sha(canonical(m));
 const e={GITHUB_REPOSITORY:FIXED.repo,GITHUB_REF:"refs/heads/main",GITHUB_EVENT_NAME:"workflow_dispatch",GITHUB_RUN_ATTEMPT:"1",GITHUB_ACTOR_ID:String(FIXED.dispatcherId),GITHUB_SHA:osCommit,GITHUB_WORKFLOW_REF:FIXED.repo+"/"+workflow+"@refs/heads/main",GITHUB_JOB:"season1-native-c-publication-preflight",GITHUB_RUN_ID:"200",SEASON1_MANIFEST_SHA256:digest,SEASON1_C_PREFLIGHT_PROTECTION:m.protection};
 const runBase={event:"workflow_dispatch",path:workflow,head_branch:"main",head_sha:osCommit,run_attempt:1,actor:{id:FIXED.dispatcherId},triggering_actor:{id:FIXED.dispatcherId},repository:{id:1308370230},head_repository:{id:1308370230}};
 const current={...runBase,id:200,status:"in_progress",display_title:"Season 1 native C Finance/Social source publication "+digest};
 const approval=[{environments:[{id:FIXED.envId,name:"supabase-production"}],state:"approved",user:{id:FIXED.reviewerId}}];
 const prior={
  101:{...runBase,id:101,status:"completed",conclusion:"success",display_title:"Season 1 490 import "+hex},
  102:{...runBase,id:102,status:"completed",conclusion:"success",display_title:"Season 1 native admission publication "+hex},
  103:{...runBase,id:103,status:"completed",conclusion:"success",display_title:"Season 1 native Finance capacity publication "+hex},
  104:{...runBase,id:104,status:"completed",conclusion:"success",display_title:"Season 1 native C Finance/Social source installation "+hex},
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
test("native publication requires all four independent prior approvals and current protected context",async()=>{
 const f=fixture();assert.deepEqual(readPublicationManifest(canonical(f.m),f.digest),f.m);
 assert.equal(await verifyPublicationContext(f.m,{env:f.e,get:f.get,getWorld:f.getWorld}),f.m.protection);
 const execEnv={...f.e,GITHUB_JOB:"season1-native-c-publication-protected"};
 assert.equal(await verifyPublicationContext(f.m,{env:execEnv,get:f.get,getWorld:f.getWorld,execute:true}),f.m.protection);
 const missing=async route=>route.endsWith('/runs/104')?{...await f.get(route),conclusion:'failure'}:f.get(route);
 await assert.rejects(verifyPublicationContext(f.m,{env:execEnv,get:missing,getWorld:f.getWorld,execute:true}),/PRIOR_NATIVE_RUN/);
 f.approval[0].user.id=FIXED.dispatcherId;
 await assert.rejects(verifyPublicationContext(f.m,{env:execEnv,get:f.get,getWorld:f.getWorld,execute:true}),/EXACT_NATIVE_APPROVAL_UNVERIFIED/);
});
test("reject actor/repeat/expiry/manifest/plan or current review drift",async()=>{
 const f=fixture();
 for(const patch of [{GITHUB_ACTOR_ID:String(FIXED.reviewerId)},{GITHUB_RUN_ATTEMPT:"2"},{GITHUB_SHA:"e".repeat(40)},{GITHUB_EVENT_NAME:"push"}])
  await assert.rejects(verifyPublicationContext(f.m,{env:{...f.e,...patch},get:f.get,getWorld:f.getWorld}),/CONTEXT/);
 const changed=async route=>route.endsWith("/pulls/280")?{...await f.getWorld(route),merged:false}:f.getWorld(route);
 await assert.rejects(verifyMergedWorldC(f.m,changed),/WORLD_EXACT_NORMAL_MERGE_280/);
 assert.throws(()=>readPublicationManifest(canonical(f.m),'f'.repeat(64)),/EXACT_MANIFEST_DIGEST/);
 assert.throws(()=>validatePublicationManifest({...f.m,expiresAt:'2000-01-01T00:00:00.000Z'}),/EXACT_MANIFEST_REQUIRED/);
 assert.throws(()=>validateSealedPlan('{}',f.m),/EXACT_PLAN_DIGEST/);
 f.environment.can_admins_bypass=true;
 await assert.rejects(verifyPublicationContext(f.m,{env:f.e,get:f.get,getWorld:f.getWorld}),/ENVIRONMENT_PROTECTION_UNVERIFIED/);
});
