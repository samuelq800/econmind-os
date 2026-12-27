import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {canonical,FIXED} from './season1-dual-admin-atomic-import.mjs';
import {validateProtection} from './check-world-v2-season1-install-protection.mjs';
import {verifyFoundationNativeRun,validateNativeFoundationEnvelope,purpose} from './continuous-foundation-install-native.mjs';
const sha=x=>createHash('sha256').update(canonical(x)).digest('hex');
const now=Date.parse('2026-12-25T00:00:00Z'),wf='.github/workflows/release-world-v2-schema.yml';
const environment={name:'supabase-production',id:FIXED.envId,can_admins_bypass:false,deployment_branch_policy:{protected_branches:false,custom_branch_policies:true},protection_rules:[{id:1,type:'required_reviewers',prevent_self_review:true,reviewers:[{type:'User',reviewer:{id:FIXED.reviewerId,login:'samuelq800'}}]},{id:2,type:'branch_policy'}]};
const policies={total_count:1,branch_policies:[{id:3,name:'main',type:'branch'}]};
const protection=validateProtection(environment,policies,{environmentId:FIXED.envId});
const m={purpose,osCommit:'a'.repeat(40),worldCommit:'b'.repeat(40),worldReviewHead:'c'.repeat(40),admissionRef:'ADMISSION_'+'A'.repeat(64),capacitySha256:'d'.repeat(64),protection,expiresAt:new Date(now+600000).toISOString(),priorEpochRunId:'100',priorEpochManifestSha256:'e'.repeat(64)};
const e={manifest:m,planSha256:'f'.repeat(64)},claimed=sha(e);
const ctx={repository:FIXED.repo,ref:'refs/heads/main',event:'workflow_dispatch',attempt:'1',actor:String(FIXED.dispatcherId),sha:m.osCommit,workflowRef:FIXED.repo+'/'+wf+'@refs/heads/main',job:'season1-native-continuous-foundation-protected',runId:'101',preflightProtection:protection};
const common={run_attempt:1,path:wf,head_branch:'main',event:'workflow_dispatch',repository:{id:1308370230},head_repository:{id:1308370230},actor:{id:FIXED.dispatcherId},triggering_actor:{id:FIXED.dispatcherId}};
const approved=[{environments:[{id:FIXED.envId,name:'supabase-production'}],state:'approved',user:{id:FIXED.reviewerId}}];
const steps=['Seal B schema only after native protected approval','Install exact empty B schema once; read only reconcile; never activate'].map(name=>({name,conclusion:'success'}));
const job={name:'season1-native-epoch-install-protected',status:'completed',conclusion:'success',run_id:100,steps};
const edge=(from,to)=>({base_commit:{sha:from},merge_base_commit:{sha:from},behind_by:0,status:from===to?'identical':'ahead',ahead_by:from===to?0:1,total_commits:from===to?0:1,commits:from===to?[]:[{sha:to}]});
const v={priorBReviewedLineage:edge('3a3d393401f0ab90c5de4cfc5d3c9ed7843f72d0','2'.repeat(40)),priorBCurrentLineage:edge('2'.repeat(40),m.osCommit),run:{...common,id:101,status:'in_progress',head_sha:m.osCommit,display_title:'Season 1 native continuous foundation installation '+claimed},osMain:m.osCommit,worldMain:m.worldCommit,pr:{number:331,merged:true,base:{ref:'main'},head:{sha:m.worldReviewHead},merge_commit_sha:'1'.repeat(40)},reviews:[{user:{id:FIXED.reviewerId},commit_id:m.worldReviewHead,state:'APPROVED'}],lineage:{behind_by:0,status:'ahead'},environment,policies,priorEpoch:{...common,id:100,status:'completed',conclusion:'success',head_sha:'2'.repeat(40),display_title:'Season 1 native PREOPEN epoch installation '+m.priorEpochManifestSha256},priorJobs:{total_count:1,jobs:[job]},priorApprovals:approved,approvals:approved};
test('C only after exact approved and completed B; independent protected approval',()=>{
assert.equal(verifyFoundationNativeRun(e,claimed,ctx,v,true,now),protection);
assert.equal(verifyFoundationNativeRun(e,claimed,{...ctx,job:'season1-native-continuous-foundation-preflight'},{...v,approvals:[]},false,now),protection);
for(const x of [{...v,approvals:[]},{...v,priorApprovals:[]},{...v,priorEpoch:{...v.priorEpoch,conclusion:'failure'}},{...v,priorEpoch:{...v.priorEpoch,run_attempt:2}},{...v,priorJobs:{total_count:1,jobs:[]}},{...v,priorJobs:{total_count:1,jobs:[{...job,steps:steps.slice(0,1)}]}},{...v,worldMain:'3'.repeat(40)},{...v,reviews:[{user:{id:FIXED.reviewerId},commit_id:'1'.repeat(40),state:'APPROVED'}]},{...v,pr:{...v.pr,merged:false}},{...v,lineage:{status:'diverged',behind_by:1}},{...v,environment:{...environment,can_admins_bypass:true}}])assert.throws(()=>verifyFoundationNativeRun(e,claimed,ctx,x,true,now));
for(const x of [{...ctx,attempt:'2'},{...ctx,runId:'100'},{...ctx,job:'wrong'},{...ctx,actor:String(FIXED.reviewerId)},{...ctx,preflightProtection:'1'.repeat(64)}])assert.throws(()=>verifyFoundationNativeRun(e,claimed,x,v,true,now));
assert.throws(()=>validateNativeFoundationEnvelope({...e,extra:1},sha({...e,extra:1}),now));
assert.throws(()=>validateNativeFoundationEnvelope(e,'0'.repeat(64),now));
});
test('C workflow is main-only, exact World reviewed checkout, native protected secret only',()=>{
const yaml=readFileSync(new URL('../.github/workflows/release-world-v2-schema.yml',import.meta.url),'utf8');
const block=yaml.slice(yaml.indexOf('  season1-native-continuous-foundation-preflight:'),yaml.indexOf('  # Explicit, independently reviewed first V2 permit;'));
assert.match(block,/github\.repository == 'samuelq800\/econmind-os'.*github\.ref == 'refs\/heads\/main'.*inputs\.confirmation == 'INSTALL_WORLD_SEASON1_NATIVE_CONTINUOUS_FOUNDATION'/);
assert.match(block,/x\.manifest\.worldReviewHead/);
assert.equal((block.match(/SUPABASE_ACCESS_TOKEN:/g)||[]).length,1);
assert.doesNotMatch(block.slice(0,block.indexOf('  season1-native-continuous-foundation-protected:')),/SUPABASE_ACCESS_TOKEN/);
assert.match(block,/needs\.season1-native-continuous-foundation-preflight\.outputs\.environment/);
assert.match(block,/node scripts\/continuous-foundation-install-native\.mjs execute/);
const ci=readFileSync(new URL('../.github/workflows/native-continuous-foundation-source-review.yml',import.meta.url),'utf8');
assert.match(ci,/pull_request:/);assert.doesNotMatch(ci,/workflow_dispatch:|SUPABASE_ACCESS_TOKEN|environment:|permissions:\s*write/);
});

test('prior successful B run must descend from reviewed #297 and be an exact ancestor of current C',()=>{
 for(const x of [{...v,priorEpoch:{...v.priorEpoch,head_sha:'9'.repeat(40)}},{...v,priorBReviewedLineage:{...v.priorBReviewedLineage,behind_by:1}},{...v,priorBCurrentLineage:{...v.priorBCurrentLineage,commits:[{sha:'9'.repeat(40)}]}},{...v,priorBCurrentLineage:{...v.priorBCurrentLineage,total_commits:2}},{...v,priorBReviewedLineage:{...v.priorBReviewedLineage,merge_base_commit:{sha:'9'.repeat(40)}}}])assert.throws(()=>verifyFoundationNativeRun(e,claimed,ctx,x,true,now),/PRIOR_B_OS_LINEAGE/);
});
