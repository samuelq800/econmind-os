import {sealEpochExecutionReview,classifyEpochReconciliation} from './preopen-epoch-executor-review.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import {createHash,generateKeyPairSync} from 'node:crypto';
import {reviewEpochIntent} from './epoch-issuer-intent-review.mjs';
import {validateEpochEnvelope,bindEpochObservation,renderEpochIssueReview} from './preopen-epoch-native-issuer-review.mjs';
import {fixed} from './preopen-ticket-native-review.mjs';
const hash=x=>createHash('sha256').update(x).digest('hex'),now=Date.parse('2026-12-24T15:10:00.000Z'),at=n=>new Date(now+n).toISOString(),h='a'.repeat(64);
const {publicKey,privateKey}=generateKeyPairSync('ed25519');const candidate='EXACT SYNTHETIC CANDIDATE';
function envelope(epoch='1'){
 const i={purpose:'ISSUE_ONE_PREOPEN_EPOCH_NO_START',worldId:fixed.worldId,registrationRef:'TEST_REG_'+epoch,holderId:'TEST_HOLDER_'+epoch,osCommit:'b'.repeat(40),worldCommit:'c'.repeat(40),imageSha256:h,nodeConfigSha256:h,instanceSha256:h,capacityBindingSha256:h,hostAttestationSha256:h,priorLoginRunId:'1234',priorLoginManifestSha256:h,expiresAt:at(300000),authorityEpoch:epoch,authorityUntil:at(3600000),priorRegistrationRef:epoch==='1'?null:'TEST_REG_1',priorAuthoritySha256:epoch==='1'?null:h,priorNativeRunId:epoch==='1'?null:'7',priorFence:epoch==='1'?null:'1',expectedCandidateSqlSha256:hash(candidate),priorUnregisteredAttemptRef:null,priorUnregisteredAttemptSha256:null,priorUnregisteredAttemptRunId:null};
 const a={schema:'seoul-preopen-host-attestation-v2',hostPublicKey:publicKey.export({format:'der',type:'spki'}).toString('base64')};for(const k of ['worldId','registrationRef','holderId','osCommit','worldCommit','imageSha256','nodeConfigSha256','instanceSha256','authorityEpoch','expectedCandidateSqlSha256'])a[k]=i[k];
 i.hostAttestationSha256=hash(JSON.stringify(Object.fromEntries(Object.keys(a).sort().map(k=>[k,a[k]]))));
 return {intent:i,hostAttestation:a};
}
const digest=e=>reviewEpochIntent(e.intent,now).intentSha256;
const event=e=>Buffer.from(JSON.stringify({event:'PREOPEN_SESSION_AWAITING_REGISTRATION',worldId:fixed.worldId,holder:e.intent.holderId,registrationRef:e.intent.registrationRef,writerSession:{login:fixed.login,effective_login:fixed.login,auth:'scram-sha-256:'+fixed.login,login_oid:'1234',session_pid:4567,server_start:at(-600000),backend_start:at(-20000),read_only:'off'},clockStarted:false}));
const snapshot=e=>({authorityEpoch:e.intent.authorityEpoch,prior:e.intent.authorityEpoch==='1'?null:{authorityEpoch:'1',authoritySha256:h,fencingToken:'1',nativeRunId:'7',registrationRef:'TEST_REG_1'},expiredAttempt:null,observedAt:at(-1000)});
const render=e=>renderEpochIssueReview(e,digest(e),event(e),at(-1000),snapshot(e),'1235',candidate,now);
test('v2 envelope pins image config epoch and candidate, v1 or drift denied',()=>{const e=envelope();const o=validateEpochEnvelope(e,digest(e),now);assert.equal(o.canIssue,false);for(const k of ['authorityEpoch','expectedCandidateSqlSha256','imageSha256','registrationRef'])assert.throws(()=>validateEpochEnvelope({...e,hostAttestation:{...e.hostAttestation,[k]:'WRONG'}},digest(e),now));assert.throws(()=>validateEpochEnvelope({...e,hostAttestation:{...e.hostAttestation,schema:'seoul-preopen-host-attestation-v1'}},digest(e),now));});
test('fresh real journal shape binds original fixed scope without authorization',()=>{const e=envelope('2');const b=bindEpochObservation(e,digest(e),event(e),at(-1000),now);assert.equal(b.manifest.approvalManifestSha256,digest(e));assert.equal(b.manifest.sessionPid,4567);assert.equal(b.authorityEpoch,'2');assert.equal(b.canStart,false);assert.equal(b.nativeApprovalVerified,false);assert.throws(()=>bindEpochObservation(e,digest(e),event(e),at(-90001),now));assert.throws(()=>bindEpochObservation(e,digest(e),event(envelope()),at(-1000),now));});
test('guard order, one immutable insert, exact prior and source checks, permanent rollback',()=>{for(const e of [envelope(),envelope('2')]){const out=render(e);const marks=["REVIEW_ONLY_UNBOUND_PREOPEN_EPOCH","PREOPEN_TICKET_REVIEW_TARGET_OR_WRITER","PREOPEN_EPOCH_NATIVE_ACTUAL_490_H0_REQUIRED","review_preopen_epoch_issuer_checkpoint","PREOPEN_EPOCH_NATIVE_PRIOR_DRIFT","assert_preopen_epoch_issuer_sources","insert into world_v2.preopen_epoch_ticket","preopen_epoch_scope_current","rollback;"];let p=-1;for(const k of marks){const at=out.sql.indexOf(k,p+1);assert(at>p,k);p=at;}assert.equal((out.sql.match(/insert into world_v2.preopen_epoch_ticket/g)||[]).length,1);assert.doesNotMatch(out.sql,/\bcommit\s*;|grant world_v2|grant create on schema/i);assert.equal(out.canIssue,false);}});
test('reject wrong predecessor, old run reuse, candidate drift and stale checkpoint',()=>{const e=envelope('2'),run=(s=snapshot(e),id='1235',c=candidate)=>renderEpochIssueReview(e,digest(e),event(e),at(-1000),s,id,c,now);for(const s of [{...snapshot(e),prior:null},{...snapshot(e),prior:{...snapshot(e).prior,fencingToken:'2'}},{...snapshot(e),observedAt:at(-90001)}])assert.throws(()=>run(s));assert.throws(()=>run(snapshot(e),'7'));assert.throws(()=>run(snapshot(e),'1234'));assert.throws(()=>run(snapshot(e),'1235',candidate+' '));});

test('post-commit reconciliation is bound to exact native permit and previous registered fence; no replay',()=>{for(const e of [envelope(),envelope('2')]){const out=render(e),r=out.readback;assert.equal(r.read_only,true);assert.equal(r.neverReplay,true);assert.equal(r.sha256,hash(r.sql));assert.match(r.sql,/^select world_v2\.verify_preopen_epoch_issued_permit_full\(/);assert(r.sql.includes(digest(e)));assert(r.sql.includes("'"+e.intent.registrationRef+"'"));assert(r.sql.includes(',1235,'));assert.doesNotMatch(r.sql,/\binsert\b|\bupdate\b|\bdelete\b|\bcommit\b/i);assert(r.sql.includes(e.intent.authorityEpoch==='1'?'null::jsonb':'"fencingToken":"1"'));}});

import {reviewEpochProtectedRun,reviewEpochSignedProtectedHandoff} from './preopen-epoch-native-run-review.mjs';
import {createHandoffChallenge,sealWriterHandoff} from './preopen-ticket-encrypted-handoff-review.mjs';
import {validateProtection} from './check-world-v2-season1-install-protection.mjs';
const runData=(e)=>{
 const manifest=digest(e),wf='.github/workflows/release-world-v2-schema.yml',owner=258837680,dispatcher=134145263,repoId=1308370230,envId=29683682828;
 const env={name:'supabase-production',id:envId,can_admins_bypass:false,deployment_branch_policy:{protected_branches:false,custom_branch_policies:true},protection_rules:[
 {id:1,type:'required_reviewers',prevent_self_review:true,reviewers:[{type:'User',reviewer:{id:owner,login:'samuelq800'}}]},
 {id:2,type:'branch_policy'}]};
 const branchPolicies={total_count:1,branch_policies:[{id:3,name:'main',type:'branch'}]};
 const base={run_attempt:1,repository:{id:repoId},head_repository:{id:repoId},head_sha:e.intent.osCommit,head_branch:'main',event:'workflow_dispatch',path:wf,actor:{id:dispatcher},triggering_actor:{id:dispatcher}};
 const approval=[{environments:[{id:envId,name:'supabase-production'}],state:'approved',user:{id:owner}}];
 const context={repository:'samuelq800/econmind-os',ref:'refs/heads/main',event:'workflow_dispatch',attempt:'1',sha:e.intent.osCommit,actorId:String(dispatcher),workflowRef:'samuelq800/econmind-os/'+wf+'@refs/heads/main',job:'season1-native-epoch-protected',runId:'1235',osCheckout:e.intent.osCommit,worldCheckout:e.intent.worldCommit,preflightProtection:validateProtection(env,branchPolicies,{environmentId:envId})};
 const evidence={osMain:e.intent.osCommit,worldMain:e.intent.worldCommit,run:{...base,id:1235,status:'in_progress',display_title:'Season 1 native PREOPEN epoch issuance '+manifest},priorLogin:{...base,id:1234,status:'completed',conclusion:'success',display_title:'Season 1 native PREOPEN machine login enrollment '+e.intent.priorLoginManifestSha256},approvals:approval,priorLoginApprovals:approval,environment:env,branchPolicies};
 return {context,evidence,manifest};
};
test('native gate rejects v1 authorization, stale head, wrong reviewer and run attempt',()=>{
 const e=envelope('2'),{context,evidence,manifest}=runData(e);
 const verify=(c=context,v=evidence)=>reviewEpochProtectedRun(e,manifest,c,v,now);
 assert.equal(verify().canIssue,false);
 for(const c of [{...context,attempt:'2'},{...context,job:'season1-native-ticket-protected'},{...context,runId:'1234'},{...context,worldCheckout:'c'.repeat(39)+'d'}])assert.throws(()=>verify(c));
 for(const v of [{...evidence,worldMain:'f'.repeat(40)},{...evidence,approvals:[{...evidence.approvals[0],user:{id:134145263}}]},{...evidence,run:{...evidence.run,display_title:'Season 1 native PREOPEN ticket issuance '+manifest}},{...evidence,priorLogin:{...evidence.priorLogin,repository:{id:1}}},{...evidence,environment:{...evidence.environment,can_admins_bypass:true}}])assert.throws(()=>verify(context,v));
});
test('v2 exact native run binds signed one-use host handoff, never executes SQL',()=>{
 const e=envelope('2'),{context,evidence,manifest}=runData(e),g=reviewEpochProtectedRun(e,manifest,context,evidence,now);
 const c=createHandoffChallenge({runId:context.runId,intentSha256:manifest,hostKeySha256:g.hostKeySha256,expiresAt:at(120000)},now);
 const raw=sealWriterHandoff(c.challenge,event(e),at(-1000),privateKey,now),handoff={...c,raw};
 const consumed=new Set(),call=(h=handoff)=>reviewEpochSignedProtectedHandoff(e,manifest,context,evidence,h,snapshot(e),candidate,consumed,now);
 const result=call();assert.equal(result.canIssue,false);assert.equal(result.rendered.canStart,false);assert.match(result.rendered.sql,/REVIEW_ONLY_UNBOUND_PREOPEN_EPOCH/);assert.equal(result.rendered.readback.neverReplay,true);assert.throws(()=>call());
 const plan=sealEpochExecutionReview(result,context.runId);
 assert.equal(plan.binding.intentSha256,manifest);
 assert.equal(classifyEpochReconciliation(plan,{bindingSha256:plan.bindingSha256,writes:1,writeOutcome:'TRANSPORT_UNKNOWN',readback:{querySha256:plan.binding.readbackSha256,readOnly:true,outcome:'HTTP_OK',rows:[{exact_permit:true}]}}).exactPermit,true);
 assert.throws(()=>sealEpochExecutionReview(result,'1236'));
 assert.throws(()=>call({...handoff,challenge:{...c.challenge,runId:'9999'}}));
});

test('V1 cutover guard never queries restricted raw V1 history; retains visible ticket, pinned old mutation catalog and existing locked epoch checkpoint',()=>{
 for(const e of [envelope(),envelope('2')]){
 const out=render(e);assert.match(out.sql,/begin isolation level read committed;/);assert.doesNotMatch(out.sql,/select\s+(?:\*\s+)?from\s+world_v2\.preopen_(?:registration|lease_fact)\b/i);
 assert.match(out.sql,/exists\(select from world_v2\.preopen_ticket\)/);assert.match(out.sql,/preopen_ticket_v2_cutover_no_insert/);assert.match(out.sql,/cd7681ec8b48902a20359ece95d96d2d472e3355b09446dcc89cdff35e8ff2f6/);assert.match(out.sql,/review_preopen_epoch_issuer_checkpoint/);assert.match(out.sql,/REVIEW_ONLY_UNBOUND_PREOPEN_EPOCH/);assert.match(out.sql,/rollback;\n$/);assert.equal(out.canIssue,false);assert.doesNotMatch(out.readback.sql,/SELECT FROM world_v2\.preopen_(?:registration|lease_fact)/i);
 }
});
