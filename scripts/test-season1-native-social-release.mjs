import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import {FIXED,canonical} from "./season1-dual-admin-atomic-import.mjs";
import {validateProtection} from "./check-world-v2-season1-install-protection.mjs";
import {action,validateSocialManifest} from "./season1-native-social-release-plan.mjs";
import {readSocialManifest,verifySocialContext,verifyMergedSocial} from "./season1-native-social-release.mjs";
const sha=x=>createHash("sha256").update(x).digest("hex");
const h="a".repeat(64),osCommit="b".repeat(40),worldCommit="c".repeat(40),workflow=".github/workflows/release-world-v2-schema.yml";
const heads={260:"3179a849335dcfdfb87f32ac6f7a249433b719ae",269:"0ca276dcab68b20c02812e748b51c4ef7a36c537",265:"d23653fac3d194543deed0c75a3042d4314ca752",279:"a8fe2a3f9882ed40967bcbd78fb9b09b103b3542",273:"78b672e5026cfd046d8652dec07bca6f90bc040b",278:"3c2e92d82be505193aa0ef3a3749bcd2edcc5be6",280:"c8d8258f77358522be0459102a3cff11cae3e9cc",274:"e8ec2b1610311d22bfd3f25e21d9065e9a519891",276:"06a29360b8dab2383d29a80c87f40e7842db4f93",277:"f51c0687c8d43e3fc79f5430292c2067b1e0565b"};
function fixture(){
 const environment={name:"supabase-production",id:FIXED.envId,can_admins_bypass:false,deployment_branch_policy:{protected_branches:false,custom_branch_policies:true},protection_rules:[{id:11,type:"required_reviewers",prevent_self_review:true,reviewers:[{type:"User",reviewer:{id:FIXED.reviewerId,login:"samuelq800"}}]},{id:12,type:"branch_policy"}]};
 const policies={total_count:1,branch_policies:[{id:13,name:"main",type:"branch"}]};
 const m={schemaVersion:"season1-native-social-source-v1",purpose:action,osCommit,worldCommit,sourceNativeRunId:"101",sourceAuthorizationSha256:h,admissionNativeRunId:"102",admissionManifestSha256:h,financeNativeRunId:"103",financeManifestSha256:h,cPublicationNativeRunId:"104",cPublicationManifestSha256:h,projectionPublicationNativeRunId:"105",projectionPublicationManifestSha256:h,capacityDigest:h,sourceBundleSha256:h,planSha256:h,protection:validateProtection(environment,policies,{environmentId:FIXED.envId}),admissionRef:"ADMISSION_"+"A".repeat(64),expiresAt:new Date(Date.now()+300000).toISOString()};
 const digest=sha(canonical(m)),e={GITHUB_REPOSITORY:FIXED.repo,GITHUB_REF:"refs/heads/main",GITHUB_EVENT_NAME:"workflow_dispatch",GITHUB_RUN_ATTEMPT:"1",GITHUB_ACTOR_ID:String(FIXED.dispatcherId),GITHUB_SHA:osCommit,GITHUB_WORKFLOW_REF:FIXED.repo+"/"+workflow+"@refs/heads/main",GITHUB_JOB:"season1-native-social-preflight",GITHUB_RUN_ID:"200",SEASON1_MANIFEST_SHA256:digest,SEASON1_SOCIAL_PREFLIGHT_PROTECTION:m.protection};
 const base={event:"workflow_dispatch",path:workflow,head_branch:"main",head_sha:osCommit,run_attempt:1,actor:{id:FIXED.dispatcherId},triggering_actor:{id:FIXED.dispatcherId},repository:{id:1308370230},head_repository:{id:1308370230}};
 const current={...base,id:200,status:"in_progress",display_title:"Season 1 native Social source installation and publication "+digest};
 const approval=[{environments:[{id:FIXED.envId,name:"supabase-production"}],state:"approved",user:{id:FIXED.reviewerId}}];
 const prior=Object.fromEntries(["Season 1 490 import","Season 1 native admission publication","Season 1 native Finance capacity publication","Season 1 native C Finance/Social source publication","Season 1 native Office projection document publication"].map((t,i)=>[i+101,{...base,id:i+101,status:"completed",conclusion:"success",display_title:t+" "+h}]));
 const get=async r=>{if(r.endsWith("/branches/main"))return{name:"main",commit:{sha:osCommit}};if(r.endsWith("/environments/supabase-production"))return environment;if(r.includes("/deployment-branch-policies"))return policies;if(r.endsWith("/approvals"))return approval;const id=Number(r.split("/").at(-1));if(id===200)return current;if(prior[id])return prior[id];throw Error("unexpected fixture route");};
 const getWorld=async r=>{if(r.endsWith("/branches/main"))return{name:"main",commit:{sha:worldCommit}};if(r.includes("/compare/"))return{behind_by:0,status:"ahead"};const n=Number(r.split("/").at(-1));if(n===281)return{merged:false};return{merged:true,base:{ref:"main"},merge_commit_sha:n===263?"c184e2b8aed394bb8271a0c594e8477feb3bffb3":"d".repeat(40),head:{sha:heads[n]}};};
 return {m,digest,e,get,getWorld,approval,environment};
}
test("binding requires complete A, B, C and Office native proof and independent current approval",async()=>{
 const f=fixture();assert.deepEqual(readSocialManifest(canonical(f.m),f.digest),f.m);
 assert.equal(await verifySocialContext(f.m,{env:f.e,get:f.get,getWorld:f.getWorld}),f.m.protection);
 const e={...f.e,GITHUB_JOB:"season1-native-social-protected"};
 assert.equal(await verifySocialContext(f.m,{env:e,get:f.get,getWorld:f.getWorld,execute:true}),f.m.protection);
 f.approval[0].user.id=FIXED.dispatcherId;
 await assert.rejects(verifySocialContext(f.m,{env:e,get:f.get,getWorld:f.getWorld,execute:true}),/EXACT_NATIVE_APPROVAL_UNVERIFIED/);
 assert.throws(()=>validateSocialManifest({...f.m,projectionPublicationNativeRunId:"0"}),/NATIVE_SOCIAL_EXACT_MANIFEST/);
});
test("unmerged source or previous native failure, repeat attempt and changed protection are denied",async()=>{
 const f=fixture();
 for(let i=101;i<=105;i++){const get=async r=>r.endsWith("/runs/"+i)?{...await f.get(r),conclusion:"failure"}:f.get(r);await assert.rejects(verifySocialContext(f.m,{env:f.e,get,getWorld:f.getWorld}),/PRIOR_NATIVE_RUN/);}
 await assert.rejects(verifyMergedSocial(f.m,async r=>r.endsWith("/pulls/274")?{...await f.getWorld(r),merged:false}:f.getWorld(r)),/WORLD_NORMAL_MERGE_274/);
 await assert.rejects(verifySocialContext(f.m,{env:{...f.e,GITHUB_RUN_ATTEMPT:"2"},get:f.get,getWorld:f.getWorld}),/CONTEXT/);
 f.environment.can_admins_bypass=true;
 await assert.rejects(verifySocialContext(f.m,{env:f.e,get:f.get,getWorld:f.getWorld}),/ENVIRONMENT_PROTECTION_UNVERIFIED/);
});
