import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import {FIXED,canonical} from "./season1-dual-admin-atomic-import.mjs";
import {validateProtection} from "./check-world-v2-season1-install-protection.mjs";
import {purpose,publicationPurpose,pins,capsuleSha,validateManifest,validateProjectionPublicationManifest} from "./season1-native-projection-plan.mjs";
import {readProjectionManifest,verifyProjectionContext,verifyWorldProjection} from "./season1-native-projection-release.mjs";
const sha=x=>createHash("sha256").update(x).digest("hex");
const h="a".repeat(64),osCommit="b".repeat(40),worldCommit="c".repeat(40),workflow=".github/workflows/release-world-v2-schema.yml";
function fixture(publishing=false){
 const environment={name:"supabase-production",id:FIXED.envId,can_admins_bypass:false,deployment_branch_policy:{protected_branches:false,custom_branch_policies:true},protection_rules:[{id:11,type:"required_reviewers",prevent_self_review:true,reviewers:[{type:"User",reviewer:{id:FIXED.reviewerId,login:"samuelq800"}}]},{id:12,type:"branch_policy"}]};
 const policies={total_count:1,branch_policies:[{id:13,name:"main",type:"branch"}]};
 const pub=Object.keys(pins)[0],common={schemaVersion:"season1-native-projection-source-v1",purpose,osCommit,worldCommit,sourceNativeRunId:"101",sourceAuthorizationSha256:h,admissionNativeRunId:"102",admissionManifestSha256:h,admissionRef:"ADMISSION_"+"A".repeat(64),planSha256:h,protection:validateProtection(environment,policies,{environmentId:FIXED.envId}),publisherBodySha256:pub,derivativeSha256:pins[pub],capsuleSha256:capsuleSha,expiresAt:new Date(Date.now()+300000).toISOString()};
 const m=publishing?{...common,purpose:publicationPurpose,projectionNativeRunId:"103",projectionManifestSha256:h,sourceBundleSha256:h}:common;
 const digest=sha(canonical(m)),e={GITHUB_REPOSITORY:FIXED.repo,GITHUB_REF:"refs/heads/main",GITHUB_EVENT_NAME:"workflow_dispatch",GITHUB_RUN_ATTEMPT:"1",GITHUB_ACTOR_ID:String(FIXED.dispatcherId),GITHUB_SHA:osCommit,GITHUB_WORKFLOW_REF:FIXED.repo+"/"+workflow+"@refs/heads/main",GITHUB_JOB:"season1-native-projection-preflight",GITHUB_RUN_ID:"200",SEASON1_MANIFEST_SHA256:digest,SEASON1_PROJECTION_PREFLIGHT_PROTECTION:m.protection};
 const base={event:"workflow_dispatch",path:workflow,head_branch:"main",head_sha:osCommit,run_attempt:1,actor:{id:FIXED.dispatcherId},triggering_actor:{id:FIXED.dispatcherId},repository:{id:1308370230},head_repository:{id:1308370230}};
 const current={...base,id:200,status:"in_progress",display_title:"Season 1 native Office projection "+(publishing?"document publication ":"source installation ")+digest};
 const approval=[{environments:[{id:FIXED.envId,name:"supabase-production"}],state:"approved",user:{id:FIXED.reviewerId}}];
 const prior={101:{...base,id:101,status:"completed",conclusion:"success",display_title:"Season 1 490 import "+h},102:{...base,id:102,status:"completed",conclusion:"success",display_title:"Season 1 native admission publication "+h},103:{...base,id:103,status:"completed",conclusion:"success",display_title:"Season 1 native Office projection source installation "+h}};
 const get=async r=>{if(r.endsWith("/branches/main"))return{name:"main",commit:{sha:osCommit}};if(r.endsWith("/environments/supabase-production"))return environment;if(r.includes("/deployment-branch-policies"))return policies;if(r.endsWith("/approvals"))return approval;const id=Number(r.split("/").at(-1));if(id===200)return current;if(prior[id])return prior[id];throw Error("unexpected fixture route");};
 const getWorld=async r=>{if(r.endsWith("/branches/main"))return{name:"main",commit:{sha:worldCommit}};if(r.includes("/compare/"))return{behind_by:0,status:"ahead"};const n=Number(r.split("/").at(-1));if(n===281)return{merged:false};return{merged:true,base:{ref:"main"},merge_commit_sha:n===263?"c184e2b8aed394bb8271a0c594e8477feb3bffb3":"d".repeat(40),head:{sha:"6a597f9904818d337f738f180228076265aa733c"}};};
 return {m,digest,e,get,getWorld,approval,environment};
}
test("exact source install manifest and separate native actor approval",async()=>{
 const f=fixture();assert.deepEqual(readProjectionManifest(canonical(f.m),f.digest),f.m);
 assert.equal(await verifyProjectionContext(f.m,{env:f.e,get:f.get,getWorld:f.getWorld}),f.m.protection);
 const e={...f.e,GITHUB_JOB:"season1-native-projection-protected"};
 assert.equal(await verifyProjectionContext(f.m,{env:e,get:f.get,getWorld:f.getWorld,execute:true}),f.m.protection);
 f.approval[0].user.id=FIXED.dispatcherId;
 await assert.rejects(verifyProjectionContext(f.m,{env:e,get:f.get,getWorld:f.getWorld,execute:true}),/EXACT_NATIVE_APPROVAL_UNVERIFIED/);
 assert.throws(()=>validateManifest({...f.m,publisherBodySha256:"f".repeat(64)}),/NATIVE_PROJECTION_MANIFEST/);
});
test("publication requires previous successful native exact source installation and unchanged branch protection",async()=>{
 const f=fixture(true);assert.deepEqual(validateProjectionPublicationManifest(f.m),f.m);
 assert.equal(await verifyProjectionContext(f.m,{env:f.e,get:f.get,getWorld:f.getWorld}),f.m.protection);
 const denied=async r=>r.endsWith("/runs/103")?{...await f.get(r),conclusion:"failure"}:f.get(r);
 await assert.rejects(verifyProjectionContext(f.m,{env:f.e,get:denied,getWorld:f.getWorld}),/PRIOR_NATIVE_RUN/);
 await assert.rejects(verifyWorldProjection(f.m,async r=>r.endsWith("/pulls/264")?{...await f.getWorld(r),merged:false}:f.getWorld(r)),/WORLD_NORMAL_MERGE_264/);
 await assert.rejects(verifyProjectionContext(f.m,{env:{...f.e,GITHUB_RUN_ATTEMPT:"2"},get:f.get,getWorld:f.getWorld}),/CONTEXT/);
 f.environment.can_admins_bypass=true;
 await assert.rejects(verifyProjectionContext(f.m,{env:f.e,get:f.get,getWorld:f.getWorld}),/ENVIRONMENT_PROTECTION_UNVERIFIED/);
});
