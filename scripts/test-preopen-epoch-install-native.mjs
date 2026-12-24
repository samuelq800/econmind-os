import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {canonical,FIXED} from './season1-dual-admin-atomic-import.mjs';
import {renderEpochInstallReview,renderNativeEpochInstallCandidate} from './preopen-epoch-install-review.mjs';
import {installPlanDigest,renderExactInstallPlan,runInstallOnce,verifyInstallRun,validateInstallEnvelope} from './preopen-epoch-install-native.mjs';
import {validateProtection} from './check-world-v2-season1-install-protection.mjs';
const sha=s=>createHash('sha256').update(s).digest('hex');
const now=Date.parse('2026-12-25T00:00:00Z'),head='78dc75efaa58b6dfade1be3d4ccc54113e8ff9f2';
const dir=process.env.WORLD_EPOCH_REVIEW_ROOT;
const candidate=dir?execFileSync('git',['-C',dir,'show',head+':docs/reviews/preopen-recovery-20261224/preopen-epoch-owner-review-candidate.sql'],{encoding:'utf8',maxBuffer:1024*1024}):null;
const h='fdaedd54b74a720d61dc09b3805b067cc5fb7732599b8d8a400a0e87655bbe8a';
const environment={name:'supabase-production',id:FIXED.envId,can_admins_bypass:false,deployment_branch_policy:{protected_branches:false,custom_branch_policies:true},protection_rules:[{id:1,type:'required_reviewers',prevent_self_review:true,reviewers:[{type:'User',reviewer:{id:FIXED.reviewerId,login:'samuelq800'}}]},{id:2,type:'branch_policy'}]};
const policies={total_count:1,branch_policies:[{id:3,name:'main',type:'branch'}]};
const protection=validateProtection(environment,policies,{environmentId:FIXED.envId});
const install={purpose:'INSTALL_WORLD_SEASON1_NATIVE_PREOPEN_EPOCH_V2',osCommit:'a'.repeat(40),worldCommit:'b'.repeat(40),candidateSha256:h,admissionRef:'ADMISSION_'+'A'.repeat(64),capacitySha256:'c'.repeat(64),expiresAt:new Date(now+600000).toISOString(),protection};
let m={install,worldReviewHead:head,priorLoginRunId:'100',priorLoginManifestSha256:'d'.repeat(64),planSha256:'e'.repeat(64)};
const d=x=>sha(canonical(x));
if(candidate){assert.equal(sha(candidate),h);const p=renderNativeEpochInstallCandidate(install,candidate,d(install),now);m={...m,planSha256:installPlanDigest(p)}}
const wf='.github/workflows/release-world-v2-schema.yml';
const ctx={repository:FIXED.repo,ref:'refs/heads/main',event:'workflow_dispatch',attempt:'1',actor:String(FIXED.dispatcherId),sha:install.osCommit,workflowRef:FIXED.repo+'/'+wf+'@refs/heads/main',job:'season1-native-epoch-install-protected',runId:'101',preflightProtection:protection};
const common={run_attempt:1,path:wf,head_branch:'main',event:'workflow_dispatch',repository:{id:1308370230},head_repository:{id:1308370230},actor:{id:FIXED.dispatcherId},triggering_actor:{id:FIXED.dispatcherId}};
const approved=[{environments:[{id:FIXED.envId,name:'supabase-production'}],state:'approved',user:{id:FIXED.reviewerId}}];
const evidence={run:{...common,id:101,status:'in_progress',head_sha:install.osCommit,display_title:'Season 1 native PREOPEN epoch installation '+d(m)},osMain:install.osCommit,worldMain:install.worldCommit,pr:{number:331,merged:true,base:{ref:'main'},head:{sha:head},merge_commit_sha:'c'.repeat(40)},reviews:[{user:{id:FIXED.reviewerId},commit_id:head,state:'APPROVED'}],lineage:{behind_by:0,status:'ahead'},environment,policies,priorLogin:{...common,id:100,status:'completed',conclusion:'success',display_title:'Season 1 native PREOPEN machine login enrollment '+m.priorLoginManifestSha256},priorApprovals:approved,approvals:approved};
test('native run binds exact approved prior login, current main and new non-self protected environment',()=>{
 assert.equal(verifyInstallRun(m,d(m),ctx,evidence,true,now),protection);
 assert.equal(verifyInstallRun(m,d(m),{...ctx,job:'season1-native-epoch-install-preflight'},{...evidence,approvals:[]},false,now),protection);
 for(const e of [{...evidence,approvals:[]},{...evidence,priorApprovals:[]},{...evidence,worldMain:'3'.repeat(40)},{...evidence,reviews:[{user:{id:FIXED.reviewerId},commit_id:'1'.repeat(40),state:'APPROVED'}]},{...evidence,pr:{...evidence.pr,merged:false}},{...evidence,lineage:{status:'diverged',behind_by:1}},{...evidence,environment:{...environment,can_admins_bypass:true}}])assert.throws(()=>verifyInstallRun(m,d(m),ctx,e,true,now));
 for(const c of [{...ctx,attempt:'2'},{...ctx,runId:'100'},{...ctx,job:'wrong'},{...ctx,preflightProtection:'1'.repeat(64)}])assert.throws(()=>verifyInstallRun(m,d(m),c,evidence,true,now));
 assert.throws(()=>validateInstallEnvelope({...m,extra:1},d({...m,extra:1}),now));
});
test('forged plan or differently pinned source cannot invoke transport',async()=>{
 let calls=0;await assert.rejects(runInstallOnce({classification:'NATIVE_INSTALL_TRANSACTION_CANDIDATE_NO_AUTHORITY',candidateSha256:h},async()=>{calls++}));assert.equal(calls,0);
 assert.throws(()=>renderNativeEpochInstallCandidate({...install,candidateSha256:sha('wrong')},'wrong',d({...install,candidateSha256:sha('wrong')}),now));
});
test('exact World source only: duplicate attempts, failed preflight and ambiguous write are reconciled without replay',{skip:!candidate},async()=>{
 const make=()=>renderExactInstallPlan(m,d(m),candidate,now);
 const abort=renderEpochInstallReview(install,candidate,d(install),now);
 assert.match(abort.sql,/REVIEW_ONLY_UNBOUND_PREOPEN_EPOCH_INSTALL/);assert.match(abort.sql,/rollback;$/);
 const before={read_only:true,target:true,absent:true,empty:true,h0:true};
 const after={read_only:true,target:true,exact_functions:true,isolated_owner:true,exact_v1_cutover:true,no_ticket:true,no_lease:true,h0:true};
 for(const writeFails of [false,true]){
  const plan=make(),calls=[];
  assert.match(plan.sql,/commit;$/);assert.doesNotMatch(plan.sql,/REVIEW_ONLY_UNBOUND_PREOPEN_EPOCH_INSTALL/);
  const call=async(sql,ro)=>{calls.push(ro);if(calls.length===1)return [before];if(!ro){if(writeFails)throw Error('timeout');return []}return [after]};
  const result=await runInstallOnce(plan,call);assert.deepEqual(calls,[true,false,true]);assert.equal(result.exactInstalledH0,true);assert.equal(result.canStart,false);
  await assert.rejects(runInstallOnce(plan,call));assert.deepEqual(calls,[true,false,true]);
 }
 const mismatch=make(),calls=[];await assert.rejects(runInstallOnce(mismatch,async(sql,ro)=>{calls.push(ro);return [{...before,absent:false}]}));assert.deepEqual(calls,[true]);
 for(const row of [{...after,read_only:false},{...after,target:false},{...after,exact_functions:false}]){
  const plan=make(),calls=[];const r=await runInstallOnce(plan,async(sql,ro)=>{calls.push(ro);return calls.length===1?[before]:ro?[row]:[]});assert.deepEqual(calls,[true,false,true]);assert.equal(r.exactInstalledH0,false);
 }
});
test('workflow cannot run on PR or a branch; only protected execute receives Supabase secret',()=>{
 const yaml=readFileSync(new URL('../.github/workflows/release-world-v2-schema.yml',import.meta.url),'utf8');
 const block=yaml.slice(yaml.indexOf('  season1-native-epoch-install-preflight:'),yaml.indexOf('  season1-native-preopen-preflight:'));
 assert.match(block,/github\.repository == 'samuelq800\/econmind-os'.*github\.ref == 'refs\/heads\/main'.*inputs\.confirmation == 'INSTALL_WORLD_SEASON1_NATIVE_PREOPEN_EPOCH_V2'/);
 assert.match(block,/environment: \$\{\{ needs\.season1-native-epoch-install-preflight\.outputs\.environment \}\}/);
 assert.equal((block.match(/SUPABASE_ACCESS_TOKEN:/g)||[]).length,1);
 const pre=block.slice(0,block.indexOf('  season1-native-epoch-install-protected:'));
 assert.doesNotMatch(pre,/SUPABASE_ACCESS_TOKEN/);
 const exec=block.slice(block.indexOf('      - name: Install exact empty B schema once'));
 assert.match(exec,/SUPABASE_ACCESS_TOKEN: \$\{\{ secrets\.SUPABASE_ACCESS_TOKEN \}\}/);
 assert.match(exec,/node scripts\/preopen-epoch-install-native\.mjs execute/);
 const ci=readFileSync(new URL('../.github/workflows/native-epoch-install-source-review.yml',import.meta.url),'utf8');
 assert.match(ci,/pull_request:/);assert.doesNotMatch(ci,/workflow_dispatch:|SUPABASE_ACCESS_TOKEN|environment:|permissions:\s*write/);
});