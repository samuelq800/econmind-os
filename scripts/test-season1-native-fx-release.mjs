import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import path from "node:path";
import {FIXED,canonical} from "./season1-dual-admin-atomic-import.mjs";
import {validateProtection} from "./check-world-v2-season1-install-protection.mjs";
import {install,publish,reviewHead,publicationSha,renderFxInstall,validateFxManifest} from "./season1-native-fx-release-plan.mjs";
import {readFxManifest,verifyFxContext,verifyFxWorld,sealFxReviewedPlan} from "./season1-native-fx-release.mjs";
const root=process.env.FX_WORLD_ROOT;
assert.ok(path.isAbsolute(root??""));
const sha=x=>createHash("sha256").update(x).digest("hex");
const h="a".repeat(64),osCommit="b".repeat(40),worldCommit="c".repeat(40),workflow=".github/workflows/release-world-v2-schema.yml";
async function fixture(publishing=false){
 const environment={name:"supabase-production",id:FIXED.envId,can_admins_bypass:false,deployment_branch_policy:{protected_branches:false,custom_branch_policies:true},protection_rules:[{id:11,type:"required_reviewers",prevent_self_review:true,reviewers:[{type:"User",reviewer:{id:FIXED.reviewerId,login:"samuelq800"}}]},{id:12,type:"branch_policy"}]};
 const policies={total_count:1,branch_policies:[{id:13,name:"main",type:"branch"}]};
 const common={schemaVersion:"season1-native-day-one-fx-v1",purpose:install,osCommit,worldCommit,worldReviewHead:reviewHead,
 sourceNativeRunId:"101",sourceAuthorizationSha256:h,admissionNativeRunId:"102",admissionManifestSha256:h,admissionRef:"ADMISSION_"+"A".repeat(64),planSqlSha256:h,protection:validateProtection(environment,policies,{environmentId:FIXED.envId}),expiresAt:new Date(Date.now()+300000).toISOString()};
 const m=publishing?{...common,purpose:publish,fxInstallNativeRunId:"103",fxInstallManifestSha256:h,publicationSha256:publicationSha}:{...common,planSqlSha256:sha(await renderFxInstall(root,common))};
 const digest=sha(canonical(m));
 const e={GITHUB_REPOSITORY:FIXED.repo,GITHUB_REF:"refs/heads/main",GITHUB_EVENT_NAME:"workflow_dispatch",GITHUB_RUN_ATTEMPT:"1",GITHUB_ACTOR_ID:String(FIXED.dispatcherId),GITHUB_SHA:osCommit,GITHUB_WORKFLOW_REF:FIXED.repo+"/"+workflow+"@refs/heads/main",GITHUB_JOB:"season1-native-fx-preflight",GITHUB_RUN_ID:"200",SEASON1_MANIFEST_SHA256:digest,SEASON1_FX_PREFLIGHT_PROTECTION:m.protection};
 const runBase={event:"workflow_dispatch",path:workflow,head_branch:"main",head_sha:osCommit,run_attempt:1,actor:{id:FIXED.dispatcherId},triggering_actor:{id:FIXED.dispatcherId},repository:{id:1308370230},head_repository:{id:1308370230}};
 const current={...runBase,id:200,status:"in_progress",display_title:"Season 1 native day-one FX "+(publishing?"publication ":"installation ")+digest};
 const approval=[{environments:[{id:FIXED.envId,name:"supabase-production"}],state:"approved",user:{id:FIXED.reviewerId}}];
 const prior={101:{...runBase,id:101,status:"completed",conclusion:"success",display_title:"Season 1 490 import "+h},102:{...runBase,id:102,status:"completed",conclusion:"success",display_title:"Season 1 native admission publication "+h},103:{...runBase,id:103,status:"completed",conclusion:"success",display_title:"Season 1 native day-one FX installation "+h}};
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
  const id=Number(route.split("/").at(-1));if(id===281)return {merged:false};
  return {merged:true,base:{ref:"main"},merge_commit_sha:id===263?"c184e2b8aed394bb8271a0c594e8477feb3bffb3":"d".repeat(40),head:{sha:reviewHead}};
 };
 return {m,e,get,getWorld,approval,environment,digest};
}
test("exact reviewed source DDL and actual A/admission approvals bind before any installation",async()=>{
 const f=await fixture();assert.deepEqual(readFxManifest(canonical(f.m),f.digest),f.m);
 const sql=await sealFxReviewedPlan(root,"",f.m,{requireGit:false});assert.equal(sha(sql),f.m.planSqlSha256);
 assert.ok(sql.indexOf("NATIVE_FX_ACTUAL_A_ADMISSION_H0_REQUIRED")<sql.indexOf("create table world_v2.postwar_day_one_fx_source_original"));
 assert.equal(await verifyFxContext(f.m,{env:f.e,get:f.get,getWorld:f.getWorld}),f.m.protection);
 const execEnv={...f.e,GITHUB_JOB:"season1-native-fx-protected"};
 assert.equal(await verifyFxContext(f.m,{env:execEnv,get:f.get,getWorld:f.getWorld,execute:true}),f.m.protection);
 f.approval[0].user.id=FIXED.dispatcherId;
 await assert.rejects(verifyFxContext(f.m,{env:execEnv,get:f.get,getWorld:f.getWorld,execute:true}),/EXACT_NATIVE_APPROVAL_UNVERIFIED/);
});
test("publication additionally requires exact earlier protected installation; wrong actor, source, rerun or approval refuses",async()=>{
 const f=await fixture(true);
 assert.equal(await verifyFxContext(f.m,{env:f.e,get:f.get,getWorld:f.getWorld}),f.m.protection);
 const badPrior=async route=>route.endsWith("/runs/103")?{...await f.get(route),conclusion:"failure"}:f.get(route);
 await assert.rejects(verifyFxContext(f.m,{env:f.e,get:badPrior,getWorld:f.getWorld}),/PRIOR_NATIVE_RUN/);
 for(const e of [{GITHUB_ACTOR_ID:String(FIXED.reviewerId)},{GITHUB_RUN_ATTEMPT:"2"},{GITHUB_EVENT_NAME:"push"}])
  await assert.rejects(verifyFxContext(f.m,{env:{...f.e,...e},get:f.get,getWorld:f.getWorld}),/CONTEXT/);
 const changed=async route=>route.endsWith("/pulls/272")?{...await f.getWorld(route),merged:false}:f.getWorld(route);
 await assert.rejects(verifyFxWorld(f.m,changed),/WORLD_NORMAL_MERGE_272/);
 assert.throws(()=>validateFxManifest({...f.m,publicationSha256:"f".repeat(64)}),/EXACT_MANIFEST/);
 f.environment.can_admins_bypass=true;
 await assert.rejects(verifyFxContext(f.m,{env:f.e,get:f.get,getWorld:f.getWorld}),/ENVIRONMENT_PROTECTION_UNVERIFIED/);
});
