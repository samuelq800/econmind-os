import test from'node:test';import assert from'node:assert/strict';import{createHash}from'node:crypto';import{reviewFirstEpochInstallChain,reviewFirstEpochPriorInstallEvidence}from'./preopen-epoch-install-chain-review.mjs';
const sha=x=>createHash('sha256').update(JSON.stringify(x,Object.keys(x).sort())).digest('hex');
const now=Date.parse('2026-12-25T01:00:00.000Z'),g=x=>x.repeat(40),h=x=>x.repeat(64);
const prior=(type,runId,osCommit,worldCommit,manifestSha256,start,end)=>{
 const receipt={writeOutcome:'HTTP_OK',exactInstalledH0:true,neverReplay:true,canStart:false,[type==='B'?'canIssue':'canInstall']:false};
 const ref={runId,osCommit,worldCommit,manifestSha256,receiptSha256:sha(receipt)};
 const run={id:Number(runId),run_attempt:1,status:'completed',conclusion:'success',path:'.github/workflows/release-world-v2-schema.yml',head_branch:'main',event:'workflow_dispatch',head_sha:osCommit,repository:{id:1308370230},head_repository:{id:1308370230},actor:{id:134145263},triggering_actor:{id:134145263},display_title:(type==='B'?'Season 1 native PREOPEN epoch installation ':'Season 1 native continuous foundation installation ')+manifestSha256,created_at:start,updated_at:end};
 return{ref,evidence:{run,approvals:[{environments:[{id:29683682828,name:'supabase-production'}],state:'approved',user:{id:258837680}}],job:{run_id:Number(runId),run_attempt:1,head_sha:osCommit,id:Number(runId)+100,status:'completed',conclusion:'success',completed_at:end,steps:(type==='B'?['Seal B schema only after native protected approval','Install exact empty B schema once; read only reconcile; never activate']:['Seal C foundation only after native protected approval','Install exact empty C foundation once; read only reconcile; never activate']).map(name=>({name,status:'completed',conclusion:'success'})),name:type==='B'?'season1-native-epoch-install-protected':'season1-native-continuous-foundation-protected'},receipt}};
};
const B=prior('B','11',g('a'),g('d'),h('1'),'2026-12-25T00:50:00Z','2026-12-25T00:51:00Z');
const C=prior('C','12',g('b'),g('d'),h('2'),'2026-12-25T00:52:00Z','2026-12-25T00:53:00Z');
const cat={observedAt:'2026-12-25T00:59:30.000Z',read_only:true,targetVerified:true,BFull16of16:true,BFull4of4:true,CFull17of17:true,CFull27of27:true,H0:true,noPermit:true,noLease:true,noRuntime:true};
const binding={issuerRunId:'13',issuerOsCommit:g('c'),issuerWorldCommit:g('d'),B:B.ref,C:C.ref,catalogReceiptSha256:sha(cat)};
const edge=(from,to)=>({from,to,status:from===to?'identical':'ahead',behind_by:0,ahead_by:from===to?0:1,total_commits:from===to?0:1,lastCommit:to,complete:true});
const e={B:B.evidence,C:C.evidence,ancestry:{BToIssuerOs:edge(g('a'),g('c')),CToIssuerOs:edge(g('b'),g('c')),BToIssuerWorld:edge(g('d'),g('d')),CToIssuerWorld:edge(g('d'),g('d'))},catalog:cat};
test('exact prior install approvals, ordered runs and fresh full pre-issuance catalog classified review only',()=>{
 const p=reviewFirstEpochInstallChain(binding,e,now);assert.equal(p.canIssue,false);assert.equal(p.canStart,false);assert.equal(p.B.runId,'11');assert.equal(p.C.runId,'12');
});
test('prior wrong route, wrong approval, job or lineage, missing catalog or replay denied',()=>{
 for(const modify of [x=>x.B.run.display_title='old',x=>x.B.run.run_attempt=2,x=>x.B.approvals[0].user.id=134145263,x=>x.C.job.name='another',x=>x.C.job.head_sha=g('e'),x=>x.B.job.steps[1].conclusion='skipped',x=>x.C.job.steps.push(x.C.job.steps[0]),x=>x.ancestry.CToIssuerOs.complete=false,x=>x.ancestry.CToIssuerOs.lastCommit=g('e'),x=>x.C.receipt.exactInstalledH0=false,x=>x.C.run.created_at='2026-12-25T00:49:00Z',x=>x.ancestry.BToIssuerOs.from=g('e'),x=>x.ancestry.CToIssuerWorld.behind_by=1,x=>x.catalog.BFull16of16=false,x=>x.catalog.noPermit=false,x=>x.catalog.observedAt='2026-12-25T00:58:00.000Z']){
  const bad=structuredClone(e);modify(bad);assert.throws(()=>reviewFirstEpochInstallChain(binding,bad,now));
 }
 assert.throws(()=>reviewFirstEpochInstallChain({...binding,issuerRunId:'11'},e,now));
});

test('preflight historical evidence denies errors and never claims catalog or issuance',()=>{
 const {catalogReceiptSha256,...b}=binding,{catalog,...history}=e;
 const result=reviewFirstEpochPriorInstallEvidence(b,history,now);
 assert.equal(result.freshCatalogVerified,false);assert.equal(result.canIssue,false);assert.equal(result.canStart,false);
 assert.throws(()=>reviewFirstEpochInstallChain(binding,history,now),/FRESH_CATALOG/);
 for(const modify of [x=>x.B.run.conclusion='failure',x=>x.C.approvals[0].user.id=134145263,x=>x.ancestry.CToIssuerOs.complete=false,x=>x.C.receipt.exactInstalledH0=false]){
  const broken=structuredClone(history);modify(broken);assert.throws(()=>reviewFirstEpochPriorInstallEvidence(b,broken,now));
 }
});

import {generateKeyPairSync} from 'node:crypto';
import {canonical} from './season1-dual-admin-atomic-import.mjs';
import {reviewEpochIntent} from './epoch-issuer-intent-review.mjs';
import {reviewFirstEpochNativePreflight} from './preopen-first-epoch-native-preflight-review.mjs';
test('preapproval source-only native context verifies prior chain and protection, without DB or issuance',()=>{
 const {publicKey}=generateKeyPairSync('ed25519'),i={purpose:'ISSUE_ONE_PREOPEN_EPOCH_NO_START',worldId:'WORLD_POSTWAR_GCU_OPENING_20261029_V1',registrationRef:'REG_TEST',holderId:'HOLDER_TEST',osCommit:g('c'),worldCommit:g('d'),imageSha256:h('a'),nodeConfigSha256:h('a'),instanceSha256:h('a'),capacityBindingSha256:h('a'),hostAttestationSha256:h('a'),priorLoginRunId:'10',priorLoginManifestSha256:h('a'),expiresAt:'2026-12-25T01:05:00.000Z',authorityEpoch:'1',authorityUntil:'2026-12-25T02:00:00.000Z',priorRegistrationRef:null,priorAuthoritySha256:null,priorNativeRunId:null,priorFence:null,expectedCandidateSqlSha256:'fdaedd54b74a720d61dc09b3805b067cc5fb7732599b8d8a400a0e87655bbe8a',priorUnregisteredAttemptRef:null,priorUnregisteredAttemptSha256:null,priorUnregisteredAttemptRunId:null};
 const a={schema:'seoul-preopen-host-attestation-v2',hostPublicKey:publicKey.export({format:'der',type:'spki'}).toString('base64')};for(const k of ['worldId','registrationRef','holderId','osCommit','worldCommit','imageSha256','nodeConfigSha256','instanceSha256','authorityEpoch','expectedCandidateSqlSha256'])a[k]=i[k];i.hostAttestationSha256=sha(a);
 const envelope={intent:i,hostAttestation:a},claimed=reviewEpochIntent(i,now).intentSha256;
 const cEnvelope={manifest:{purpose:'INSTALL_WORLD_SEASON1_NATIVE_CONTINUOUS_FOUNDATION',osCommit:C.ref.osCommit,worldCommit:C.ref.worldCommit,worldReviewHead:'30f633014e1babf5ee42fa89c28713f29ab365ad',admissionRef:'ADMISSION_'+h('E'),capacitySha256:h('a'),protection:h('b'),expiresAt:'2026-12-25T00:58:00.000Z',priorEpochRunId:B.ref.runId,priorEpochManifestSha256:B.ref.manifestSha256},planSha256:h('f')};
 const cClaimed=createHash('sha256').update(canonical(cEnvelope)).digest('hex'),cRef={...C.ref,manifestSha256:cClaimed},cEvidence=structuredClone(C.evidence);cEvidence.run.display_title='Season 1 native continuous foundation installation '+cClaimed;
 const b={issuerRunId:'13',issuerOsCommit:i.osCommit,issuerWorldCommit:i.worldCommit,B:B.ref,C:cRef};
 const context={GITHUB_ACTIONS:'true',GITHUB_REPOSITORY:'samuelq800/econmind-os',GITHUB_REPOSITORY_ID:'1308370230',GITHUB_REF:'refs/heads/main',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_RUN_ATTEMPT:'1',GITHUB_ACTOR_ID:'134145263',GITHUB_JOB:'season1-native-epoch-preflight',GITHUB_SHA:i.osCommit,GITHUB_WORKFLOW_SHA:i.osCommit,GITHUB_WORKFLOW_REF:'samuelq800/econmind-os/.github/workflows/release-world-v2-schema.yml@refs/heads/main',GITHUB_RUN_ID:'13'};
 const environment={name:'supabase-production',id:29683682828,can_admins_bypass:false,deployment_branch_policy:{protected_branches:false,custom_branch_policies:true},protection_rules:[{id:1,type:'required_reviewers',prevent_self_review:true,reviewers:[{type:'User',reviewer:{id:258837680,login:'samuelq800'}}]},{id:2,type:'branch_policy'}]};
 const branchPolicies={total_count:1,branch_policies:[{id:3,name:'main',type:'branch'}]},run={...B.evidence.run,id:13,status:'in_progress',head_sha:i.osCommit,display_title:'Season 1 native PREOPEN epoch issuance '+claimed},evidence={run,osMain:i.osCommit,worldMain:i.worldCommit,environment,branchPolicies,priorEvidence:{B:B.evidence,C:cEvidence,ancestry:e.ancestry}};
 Object.assign(evidence,{priorLogin:{...B.evidence.run,id:10,display_title:'Season 1 native PREOPEN machine login enrollment '+i.priorLoginManifestSha256},
 priorLoginApprovals:structuredClone(B.evidence.approvals),priorLoginJobs:{total_count:1,jobs:[{...B.evidence.job,run_id:10,name:'season1-native-preopen-login-protected',steps:['Seal non-secret PREOPEN machine login metadata without production credentials','Enroll five approved fixed machine identities once and read back'].map(name=>({name,status:'completed',conclusion:'success'}))}]},
 priorLoginCompare:{base_commit:{sha:B.ref.osCommit},merge_base_commit:{sha:B.ref.osCommit},behind_by:0,status:'ahead',ahead_by:1,total_commits:1,commits:[{sha:i.osCommit}]},priorLoginCompareComplete:true});
 const args={envelope,claimed,context,binding:b,cEnvelope,cClaimed,evidence};
 const result=reviewFirstEpochNativePreflight(args,now);assert.equal(result.canIssue,false);assert.equal(result.requiresFreshProtectedCatalog,true);assert.equal(result.history.freshCatalogVerified,false);
 for(const mutate of [x=>x.context.SUPABASE_ACCESS_TOKEN='SYNTHETIC',x=>x.context.GITHUB_ACTOR_ID='258837680',x=>x.evidence.environment.can_admins_bypass=true,x=>x.evidence.run.display_title='wrong',x=>x.evidence.priorEvidence.C.run.conclusion='failure',x=>x.cEnvelope.manifest.priorEpochRunId='99',x=>x.evidence.priorLoginJobs.total_count=2,x=>x.evidence.priorLoginJobs.jobs[0].steps[0].conclusion='skipped',x=>x.evidence.priorLoginApprovals[0].user.id=134145263,x=>x.evidence.priorLoginCompareComplete=false]){
  const bad=structuredClone(args);mutate(bad);assert.throws(()=>reviewFirstEpochNativePreflight(bad,now));
 }
});
