import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {readFileSync} from 'node:fs';import {pathToFileURL} from 'node:url';import path from 'node:path';
import {canonical} from './season1-dual-admin-atomic-import.mjs';
import {renderFreshFoundationNativeCandidate,foundationPlanDigest} from './continuous-foundation-install-plan.mjs';
import {normalizeExactCompare,parseExactInstallReceipt,prepareFirstEpochCatalogReview,finishFirstEpochCatalogReview} from './preopen-first-epoch-native-collector-review.mjs';
const root=process.env.WORLD_EPOCH_REVIEW_ROOT;assert.ok(root,'exact World source checkout required');
const dir=path.resolve(root,'docs/reviews/preopen-recovery-20261224');
const {readFoundationSources,renderContinuousEpochFoundationReview}=await import(pathToFileURL(path.join(dir,'continuous-epoch-foundation-renderer.mjs')));
const {reviewFreshContinuousFoundationCatalog}=await import(pathToFileURL(path.join(dir,'continuous-fresh-core-catalog-review.mjs')));
const inputs=readFoundationSources(root),{clock:clockHead,...parts}=inputs.parts,catalog=reviewFreshContinuousFoundationCatalog({...inputs.base,clockHead,...parts});
const source={foundationReviewSql:renderContinuousEpochFoundationReview(inputs).sql,preflight:catalog.preflight,postflight:catalog.postflight,bLegacySql:readFileSync(path.join(root,'database/proposals/preopen-owner/registered-preopen.sql'),'utf8'),bOwnerSql:readFileSync(path.join(dir,'preopen-epoch-owner-review-candidate.sql'),'utf8')};
const hash=x=>createHash('sha256').update(x).digest('hex'),sha=x=>hash(JSON.stringify(x,Object.keys(x).sort())),g=x=>x.repeat(40),h=x=>x.repeat(64),now=Date.parse('2026-12-25T01:00:00Z'),at=n=>new Date(now+n).toISOString();
const bReceipt={writeOutcome:'HTTP_OK',exactInstalledH0:true,neverReplay:true,canIssue:false,canStart:false},cReceipt={writeOutcome:'HTTP_OK',exactInstalledH0:true,neverReplay:true,canInstall:false,canStart:false};
const B={runId:'10',manifestSha256:h('1'),osCommit:g('a'),worldCommit:g('b'),receiptSha256:sha(bReceipt)};
const m={purpose:'INSTALL_WORLD_SEASON1_NATIVE_CONTINUOUS_FOUNDATION',osCommit:g('c'),worldCommit:g('b'),worldReviewHead:g('d'),admissionRef:'ADMISSION_'+h('E'),capacitySha256:h('e'),protection:h('f'),expiresAt:at(-120000),priorEpochRunId:B.runId,priorEpochManifestSha256:B.manifestSha256};
const historical=now-180000;
const p=renderFreshFoundationNativeCandidate({...source,manifest:m,manifestSha256:hash(canonical(m))},historical),envelope={manifest:m,planSha256:foundationPlanDigest(p)},claim=hash(canonical(envelope));
const C={runId:'11',manifestSha256:claim,osCommit:m.osCommit,worldCommit:m.worldCommit,receiptSha256:sha(cReceipt)};
const binding={issuerRunId:'12',issuerOsCommit:g('e'),issuerWorldCommit:g('b'),B,C};
const compare=(a,b)=>({base_commit:{sha:a},merge_base_commit:{sha:a},behind_by:0,status:a===b?'identical':'ahead',ahead_by:a===b?0:1,total_commits:a===b?0:1,commits:a===b?[]:[{sha:b}]});
const edge=(a,b)=>normalizeExactCompare(a,b,compare(a,b),true);
const prior=(type,ref,receipt)=>{const start=type==='B'?at(-300000):at(-180000),end=type==='B'?at(-240000):at(-110000);const steps=(type==='B'?['Seal B schema only after native protected approval','Install exact empty B schema once; read only reconcile; never activate']:['Seal C foundation only after native protected approval','Install exact empty C foundation once; read only reconcile; never activate']).map(name=>({name,status:'completed',conclusion:'success'}));return{run:{id:Number(ref.runId),run_attempt:1,status:'completed',conclusion:'success',path:'.github/workflows/release-world-v2-schema.yml',head_branch:'main',event:'workflow_dispatch',head_sha:ref.osCommit,repository:{id:1308370230},head_repository:{id:1308370230},actor:{id:134145263},triggering_actor:{id:134145263},display_title:(type==='B'?'Season 1 native PREOPEN epoch installation ':'Season 1 native continuous foundation installation ')+ref.manifestSha256,created_at:start,updated_at:end},job:{run_id:Number(ref.runId),run_attempt:1,head_sha:ref.osCommit,id:Number(ref.runId)+100,status:'completed',conclusion:'success',completed_at:end,name:type==='B'?'season1-native-epoch-install-protected':'season1-native-continuous-foundation-protected',steps},approvals:[{environments:[{id:29683682828,name:'supabase-production'}],state:'approved',user:{id:258837680}}],receipt};};
const evidence={B:prior('B',B,bReceipt),C:prior('C',C,cReceipt),ancestry:{BToIssuerOs:edge(B.osCommit,binding.issuerOsCommit),CToIssuerOs:edge(C.osCommit,binding.issuerOsCommit),BToIssuerWorld:edge(B.worldCommit,binding.issuerWorldCommit),CToIssuerWorld:edge(C.worldCommit,binding.issuerWorldCommit)}};
const args={binding,cEnvelope:envelope,cClaimed:claim,cSources:source,cRunCreatedAt:at(-180000)};
const row={observed_at:at(-1000),read_only:true,target:true,baseline:true,exact_b:true,fresh_core_postflight:{read_only:true,h0:true,tables_count:17,function_bodies_count:27,function_acl_owner_and_definer_count:27,tables_rls_and_raw_acl:true,all_empty:true}};
import {collectFirstEpochReadOnly,isCollectedFirstEpochReadOnlyReview} from './preopen-first-epoch-readonly-native-evidence.mjs';
const os='/repos/samuelq800/econmind-os',world='/repos/samuelq800/econmind-os-world-simulation';
const finishArgs={binding,cEnvelope:envelope,cClaimed:claim,cSources:source};
function fixture(fail=null){
 const seen=[];const get=async route=>{seen.push(['GET',route]);for(const key of ['B','C']){const p=evidence[key],prefix=os+'/actions/runs/'+binding[key].runId;
 if(route===prefix)return {body:p.run,hasNext:false};
 if(route===prefix+'/approvals')return {body:fail==='wrongapproval'?[{...p.approvals[0],user:{id:1}}]:p.approvals,hasNext:false};
 if(route===prefix+'/jobs?per_page=100')return {body:{jobs:[p.job],total_count:fail==='partialjob'?2:1},hasNext:false};
 }
 const m=route.match(/^(.*)\/compare\/([a-f0-9]{40})\.\.\.([a-f0-9]{40})\?per_page=100$/);assert(m&&[os,world].includes(m[1]));return {body:compare(m[2],m[3]),hasNext:fail==='partialcompare'};
 };
 const getJobLog=async route=>{seen.push(['LOG',route]);const p=Object.values({B:evidence.B,C:evidence.C}).find(v=>route===os+'/actions/jobs/'+v.job.id+'/logs');assert(p);const line=JSON.stringify(p.receipt);return fail==='duplicatelog'?line+'\n'+line:line;};
 const readCatalog=async req=>{seen.push(['READ_ONLY',req.querySha256]);assert.equal(req.readOnly,true);assert.match(req.query,/^select q\./);assert(!req.query.includes(';'));return {querySha256:req.querySha256,readOnly:true,rows:[fail==='catalogfalse'?{...row,exact_b:false}:row]};};
 return {seen,transport:{get,getJobLog,readCatalog}};
}
import {generateKeyPairSync} from 'node:crypto';
import {reviewEpochIntent} from './epoch-issuer-intent-review.mjs';
import {fixed} from './preopen-ticket-native-review.mjs';
import {validateProtection} from './check-world-v2-season1-install-protection.mjs';
import {createHandoffChallenge,sealWriterHandoff,hostKeySha256} from './preopen-ticket-encrypted-handoff-review.mjs';
import {sealCollectedFirstEpochReview,consumeCollectedFirstEpochRollbackSql} from './preopen-first-epoch-collected-seal-review.mjs';
const {publicKey,privateKey}=generateKeyPairSync('ed25519'),candidateSql='EXACT SYNTHETIC CANDIDATE';
function issuer(){
 const intent={purpose:'ISSUE_ONE_PREOPEN_EPOCH_NO_START',worldId:fixed.worldId,registrationRef:'TEST_REG_1',holderId:'TEST_HOLDER_1',osCommit:binding.issuerOsCommit,worldCommit:binding.issuerWorldCommit,imageSha256:h('a'),nodeConfigSha256:h('a'),instanceSha256:h('a'),capacityBindingSha256:h('a'),hostAttestationSha256:h('a'),priorLoginRunId:'1234',priorLoginManifestSha256:h('a'),expiresAt:at(300000),authorityEpoch:'1',authorityUntil:at(3600000),priorRegistrationRef:null,priorAuthoritySha256:null,priorNativeRunId:null,priorFence:null,expectedCandidateSqlSha256:hash(candidateSql),priorUnregisteredAttemptRef:null,priorUnregisteredAttemptSha256:null,priorUnregisteredAttemptRunId:null};
 const hostAttestation={schema:'seoul-preopen-host-attestation-v2',hostPublicKey:publicKey.export({format:'der',type:'spki'}).toString('base64')};for(const k of ['worldId','registrationRef','holderId','osCommit','worldCommit','imageSha256','nodeConfigSha256','instanceSha256','authorityEpoch','expectedCandidateSqlSha256'])hostAttestation[k]=intent[k];
 intent.hostAttestationSha256=sha(hostAttestation);const envelope={intent,hostAttestation},claimed=reviewEpochIntent(intent,now).intentSha256;
 const env={name:'supabase-production',id:29683682828,can_admins_bypass:false,deployment_branch_policy:{protected_branches:false,custom_branch_policies:true},protection_rules:[{id:1,type:'required_reviewers',prevent_self_review:true,reviewers:[{type:'User',reviewer:{id:258837680,login:'samuelq800'}}]},{id:2,type:'branch_policy'}]};
 const branchPolicies={total_count:1,branch_policies:[{id:3,name:'main',type:'branch'}]},wf='.github/workflows/release-world-v2-schema.yml',repo='samuelq800/econmind-os',base={run_attempt:1,repository:{id:1308370230},head_repository:{id:1308370230},head_sha:intent.osCommit,head_branch:'main',event:'workflow_dispatch',path:wf,actor:{id:134145263},triggering_actor:{id:134145263}};
 const approval=[{environments:[{id:29683682828,name:'supabase-production'}],state:'approved',user:{id:258837680}}];
 const context={repository:repo,ref:'refs/heads/main',event:'workflow_dispatch',attempt:'1',sha:intent.osCommit,actorId:'134145263',workflowRef:repo+'/'+wf+'@refs/heads/main',job:'season1-native-epoch-protected',runId:binding.issuerRunId,osCheckout:intent.osCommit,worldCheckout:intent.worldCommit,preflightProtection:validateProtection(env,branchPolicies,{environmentId:29683682828})};
 const currentEvidence={osMain:intent.osCommit,worldMain:intent.worldCommit,run:{...base,id:Number(context.runId),status:'in_progress',display_title:'Season 1 native PREOPEN epoch issuance '+claimed},priorLogin:{...base,id:1234,status:'completed',conclusion:'success',display_title:'Season 1 native PREOPEN machine login enrollment '+intent.priorLoginManifestSha256},approvals:approval,priorLoginApprovals:approval,environment:env,branchPolicies};
 const ch=createHandoffChallenge({runId:context.runId,intentSha256:claimed,hostKeySha256:hostKeySha256(hostAttestation.hostPublicKey),expiresAt:at(120000)},now);
 const journal=Buffer.from(JSON.stringify({event:'PREOPEN_SESSION_AWAITING_REGISTRATION',worldId:intent.worldId,holder:intent.holderId,registrationRef:intent.registrationRef,writerSession:{login:fixed.login,effective_login:fixed.login,auth:'scram-sha-256:'+fixed.login,login_oid:'1234',session_pid:4567,server_start:at(-600000),backend_start:at(-20000),read_only:'off'},clockStarted:false}));
 const handoff={...ch,raw:sealWriterHandoff(ch.challenge,journal,at(-1000),privateKey,now)},snapshot={authorityEpoch:'1',prior:null,expiredAttempt:null,observedAt:at(-1000)};
 return {envelope,claimed,context,currentEvidence,handoff,snapshot,candidateSql,consumed:new Set()};
}
test('collected exact proof, native signed handoff and rollback-only plan seal together; copied evidence, drift and replay rejected',async()=>{
 const c=await collectFirstEpochReadOnly(finishArgs,fixture().transport,()=>now),i=issuer(),args={...i,collection:c};
 assert(Object.isFrozen(c.firstEpochInstallEvidence.C.job.steps[0]));assert(Object.isFrozen(c.firstEpochInstallBinding.B));assert.throws(()=>{c.firstEpochInstallEvidence.C.job.steps[0].conclusion='skipped'});assert.throws(()=>{c.firstEpochInstallBinding.B.runId='999'});
 assert.throws(()=>sealCollectedFirstEpochReview({...args,collection:{...c}},now),/PROVENANCE/);
 assert.throws(()=>sealCollectedFirstEpochReview({...args,context:{...i.context,runId:'13'}},now),/EXACT_BINDING/);
 assert.throws(()=>sealCollectedFirstEpochReview({...args,currentEvidence:{...i.currentEvidence,firstEpochInstallEvidence:{}}},now),/EXACT_BINDING/);
 const o=sealCollectedFirstEpochReview(args,now);assert.equal(o.canIssue,false);assert.equal(o.binding.catalogReceiptSha256,c.firstEpochInstallBinding.catalogReceiptSha256);assert.equal(o.binding.reviewPlanSha256,o.plan.bindingSha256);assert.equal(o.plan.canIssue,false);assert.throws(()=>sealCollectedFirstEpochReview(args,now),/PROVENANCE/);
 const c2=await collectFirstEpochReadOnly(finishArgs,fixture().transport,()=>now),i2=issuer();assert.throws(()=>sealCollectedFirstEpochReview({...i2,collection:c2},now+91000));assert.throws(()=>sealCollectedFirstEpochReview({...i2,collection:c2},now),/PROVENANCE/);
});

test('virgin collected seal cannot accept a hand-entered time or prior; derives expected checkpoint from actual fresh catalog',async()=>{
 const c=await collectFirstEpochReadOnly(finishArgs,fixture().transport,()=>now),i=issuer();
 assert.throws(()=>sealCollectedFirstEpochReview({...i,collection:c,snapshot:{...i.snapshot,observedAt:at(-2000)}},now),/SNAPSHOT_NOT_COLLECTED/);
 assert.throws(()=>sealCollectedFirstEpochReview({...i,collection:c},now),/PROVENANCE/);
 const c2=await collectFirstEpochReadOnly(finishArgs,fixture().transport,()=>now),i2=issuer();
 const {snapshot,...args}=i2;
 const result=sealCollectedFirstEpochReview({...args,collection:c2},now);
 assert.equal(result.canIssue,false);assert.equal(result.canStart,false);assert.equal(result.binding.catalogReceiptSha256,c2.firstEpochInstallBinding.catalogReceiptSha256);
});

test('only authentic collected seal exposes original rollback-only bytes once',async()=>{
 const c=await collectFirstEpochReadOnly(finishArgs,fixture().transport,()=>now),i=issuer();
 const seal=sealCollectedFirstEpochReview({...i,collection:c},now);
 assert.throws(()=>consumeCollectedFirstEpochRollbackSql({...seal}),/PROVENANCE/);
 const sql=consumeCollectedFirstEpochRollbackSql(seal);
 assert.equal(hash(sql),seal.plan.binding.reviewSqlSha256);assert.match(sql,/REVIEW_ONLY_UNBOUND_PREOPEN_EPOCH/);assert.equal(sql.endsWith('rollback;\n'),true);
 assert.throws(()=>consumeCollectedFirstEpochRollbackSql(seal),/PROVENANCE/);
});
