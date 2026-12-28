import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {canonical} from './season1-dual-admin-atomic-import.mjs';
import {reviewEpochIntent} from './epoch-issuer-intent-review.mjs';
import {spawnSync} from 'node:child_process';
import {parseNativeEpochInputs,waitForHandoffRef,nativeEpochFailureCode} from './preopen-first-epoch-native-controller.mjs';
const hash=x=>createHash('sha256').update(x).digest('hex'),now=Date.parse('2026-12-25T13:00:00Z'),at=n=>new Date(now+n).toISOString(),h='a'.repeat(64),g='b'.repeat(40);
function fixture(){
 const {publicKey}=generateKeyPairSync('ed25519');
 const i={purpose:'ISSUE_ONE_PREOPEN_EPOCH_NO_START',worldId:'WORLD_POSTWAR_GCU_OPENING_20261029_V1',registrationRef:'TEST_REG_1',holderId:'TEST_HOLDER_1',osCommit:g,worldCommit:g,imageSha256:h,nodeConfigSha256:h,instanceSha256:h,capacityBindingSha256:h,hostAttestationSha256:h,priorLoginRunId:'1234',priorLoginManifestSha256:h,expiresAt:at(300000),authorityEpoch:'1',authorityUntil:at(3600000),priorRegistrationRef:null,priorAuthoritySha256:null,priorNativeRunId:null,priorFence:null,expectedCandidateSqlSha256:'fdaedd54b74a720d61dc09b3805b067cc5fb7732599b8d8a400a0e87655bbe8a',priorUnregisteredAttemptRef:null,priorUnregisteredAttemptSha256:null,priorUnregisteredAttemptRunId:null};
 const a={schema:'seoul-preopen-host-attestation-v2',hostPublicKey:publicKey.export({format:'der',type:'spki'}).toString('base64')};
 for(const k of ['worldId','registrationRef','holderId','osCommit','worldCommit','imageSha256','nodeConfigSha256','instanceSha256','authorityEpoch','expectedCandidateSqlSha256'])a[k]=i[k];
 i.hostAttestationSha256=hash(canonical(a));
 const B={runId:'1235',manifestSha256:h,osCommit:g,worldCommit:g,receiptSha256:h};
 const cEnvelope={manifest:{worldReviewHead:'30f633014e1babf5ee42fa89c28713f29ab365ad',priorEpochRunId:B.runId,priorEpochManifestSha256:B.manifestSha256,osCommit:g,worldCommit:g},planSha256:h};
 const cClaimed=hash(canonical(cEnvelope)),C={...B,runId:'1236',manifestSha256:cClaimed};
 return {x:{envelope:{intent:i,hostAttestation:a},B,C,cEnvelope,cClaimed},claimed:reviewEpochIntent(i,now).intentSha256};
}
test('controller input enforces canonical virgin and exact run-bound chain',()=>{
 const {x,claimed}=fixture(),p=parseNativeEpochInputs(canonical(x),claimed,'1237',now);
 assert.equal(p.binding.issuerRunId,'1237');assert.equal(p.binding.B.runId,'1235');assert.equal(p.binding.C.runId,'1236');assert.equal(p.binding.issuerOsCommit,g);
 for(const wrong of ['1234','1235','1236','0','abc'])assert.throws(()=>parseNativeEpochInputs(canonical(x),claimed,wrong,now));
 assert.throws(()=>parseNativeEpochInputs(canonical(x)+' ',claimed,'1237',now));
 assert.throws(()=>parseNativeEpochInputs(canonical({...x,extra:true}),claimed,'1237',now));
 assert.throws(()=>parseNativeEpochInputs(canonical(x),h,'1237',now));
 const v=structuredClone(x);v.cEnvelope.manifest.priorEpochRunId='1240';assert.throws(()=>parseNativeEpochInputs(canonical(v),claimed,'1237',now));
 const w=structuredClone(x);w.cEnvelope.planSha256='c'.repeat(64);assert.throws(()=>parseNativeEpochInputs(canonical(w),claimed,'1237',now));
});
test('workflow carries exactly one protected write step; no secret before protected execution',()=>{
 const s=readFileSync('.github/workflows/release-world-v2-schema.yml','utf8');
 const block=s.slice(s.indexOf('  season1-native-epoch-preflight:'),s.indexOf('  season1-native-epoch-install-preflight:'));
 assert.match(block,/inputs\.confirmation == 'ISSUE_ONE_PREOPEN_EPOCH_NO_START'/);
 assert.match(block,/environment: \$\{\{ needs\.season1-native-epoch-preflight\.outputs\.environment \}\}/);
 assert.equal((block.match(/SUPABASE_ACCESS_TOKEN:/g)||[]).length,1);
 assert(block.indexOf('SUPABASE_ACCESS_TOKEN:')>block.indexOf('upload-artifact'));
 assert.match(block,/path: \$\{\{ runner\.temp \}\}\/first-epoch-handoff\/challenge\.json/);
 assert.equal((block.match(/native-controller\.mjs execute/g)||[]).length,1);
 assert.match(s,/Season 1 native PREOPEN epoch issuance \{0\}/);
 assert.doesNotMatch(block,/launch\/start|contents: write|continue-on-error:/);
});

const windowForRef={branch:'test-handoff',challengeExpiresAt:at(175000),intentExpiresAt:at(300000)};
const matchingRef={ref:'refs/heads/test-handoff',object:{sha:g}};
function simulatedWait(read,window=windowForRef){
 let elapsed=0,reads=0;
 const tick=ms=>{elapsed+=ms;};
 const start=()=>waitForHandoffRef(window,async()=>{reads++;return read(elapsed,tick);},()=>now+elapsed,tick);
 return {start,stats:()=>({elapsed,reads})};
}
test('a matching ref after 119s is read before the signed challenge expires',async()=>{
 const w=simulatedWait(t=>t>=119093?matchingRef:null);
 assert.equal(await w.start(),matchingRef);
 assert.deepEqual(w.stats(),{elapsed:120000,reads:81});
});
test('a missing ref stops at the challenge reserve or the original intent reserve, whichever comes first',async()=>{
 for(const [intentMs,deadline] of [[300000,130000],[150000,60000],[90000,0]]){
  const w=simulatedWait(()=>null,{...windowForRef,intentExpiresAt:at(intentMs)});
  await assert.rejects(w.start(),/NATIVE_EPOCH_CONTROLLER_HANDOFF_TIMEOUT/);
  assert.deepEqual(w.stats(),{elapsed:deadline,reads:Math.ceil(deadline/1500)});
 }
});
test('an in-flight match crossing the cutoff and an invalid deadline cannot bind a ref',async()=>{
 const late=simulatedWait((t,tick)=>{tick(130000);return matchingRef;});
 await assert.rejects(late.start(),/HANDOFF_TIMEOUT/);
 assert.equal(late.stats().reads,1);
 const invalid=simulatedWait(()=>matchingRef,{...windowForRef,challengeExpiresAt:'invalid'});
 await assert.rejects(invalid.start(),/HANDOFF_WINDOW/);
 assert.equal(invalid.stats().reads,0);
});
test('only an absent ref can be polled again',async()=>{
 for(const read of [()=>({...matchingRef,ref:'refs/heads/other'}),()=>({...matchingRef,object:{sha:'bad'}}),()=>{throw Error('NATIVE_EPOCH_CONTROLLER_HANDOFF_HTTP');}]){
  const w=simulatedWait(read);
  await assert.rejects(w.start(),/NATIVE_EPOCH_CONTROLLER_HANDOFF_(REF|HTTP)/);
  assert.deepEqual(w.stats(),{elapsed:0,reads:1});
 }
});
test('CLI rejects a rerun explicitly before inputs or any remote operation',()=>{
 for(const mode of ['preflight','challenge','execute']){
  const r=spawnSync(process.execPath,['scripts/preopen-first-epoch-native-controller.mjs',mode],{encoding:'utf8',env:{GITHUB_RUN_ATTEMPT:'2'}});
  assert.equal(r.status,1);assert.equal(r.stdout,'');
  assert.equal(r.stderr.trim(),'NATIVE_EPOCH_CONTROLLER_FIRST_ATTEMPT_REQUIRED');
 }
});
test('only fixed failure codes reach logs, never raw errors or unexpected suffixes',()=>{
 for(const code of ['NATIVE_EPOCH_CONTROLLER_HANDOFF_REF','FIRST_EPOCH_HTTP_CATALOG_RESPONSE','FIRST_EPOCH_COLLECTOR_ACTUAL_CATALOG','PREOPEN_HANDOFF_EXPIRY','NATIVE_VIRGIN_EPOCH_ACTUAL_READBACK_PREFLIGHT','NATIVE_EPOCH_CONTROLLER_RECONCILE_NEVER_REPLAY']){
  assert.equal(nativeEpochFailureCode(Error(code)),code);
 }
 for(const e of [null,Error('unstructured response'),Error('NATIVE_EPOCH_CONTROLLER_UNEXPECTED_TEXT'),Error('FIRST_EPOCH_HTTP_CATALOG_RESPONSE extra'),Error('PREOPEN_HANDOFF_EXPIRY\nextra')]){
  assert.equal(nativeEpochFailureCode(e),'NATIVE_EPOCH_CONTROLLER_FAILED_CLOSED');
 }
});
test('fixed stage markers separate source checks, read-only preflight and the single attempt',()=>{
 const s=readFileSync('scripts/preopen-first-epoch-native-issuer.mjs','utf8');
 const steps=['await collectMeasuredProtectedFirstEpochNativeContext(', 'FIRST_EPOCH_CURRENT_EVIDENCE_VERIFIED',
  'sealMeasuredAuthenticatedFirstEpochContext({','FIRST_EPOCH_SIGNED_CONTEXT_SEALED','FIRST_EPOCH_READ_ONLY_PREFLIGHT_BEGIN',
  'await readPermit(10000)','verifyVirginReadbackPreflight(before);','FIRST_EPOCH_SINGLE_ATTEMPT_BOUNDARY',
  'query:compiled.transaction,','await readPermit(20000)','const reconciliation=classifyEpochReconciliation('];
 let prev=-1;
 for(const token of steps){
  const offset=s.indexOf(token);assert(offset>prev,token);assert.equal(s.lastIndexOf(token),offset,token);prev=offset;
 }
});

test('measured source and recheck boundaries log fixed literals only',()=>{
 const s=readFileSync('scripts/preopen-first-epoch-protected-readonly-http.mjs','utf8');
 const labels=['CURRENT_GITHUB','PRIOR_LOGIN','CATALOG_REQUEST','CATALOG_VALIDATE','INSTALL_HISTORY',
  'CHECKOUT','OWNER_SOURCE','OWNER_RECHECK','SIGNED_HANDOFF'];
 assert.deepEqual(s.split('\n').filter(line=>line.includes('console.')).map(line=>line.trim()),
  labels.map(label=>"console.log('FIRST_EPOCH_"+label+"_BEGIN');"));
 let pos=-1;
 for(const token of ['FIRST_EPOCH_CHECKOUT_BEGIN','const checkouts=measureFirstEpochNativeCheckouts(',
  'FIRST_EPOCH_OWNER_SOURCE_BEGIN','const candidate=readMeasuredFirstEpochOwnerCandidate(checkouts',
  'await collectProtectedFirstEpochNativeContext(','FIRST_EPOCH_OWNER_RECHECK_BEGIN',
  'const candidate=readMeasuredFirstEpochOwnerCandidate(source','FIRST_EPOCH_SIGNED_HANDOFF_BEGIN',
  'const seal=sealAuthenticatedFirstEpochContext(']){
  assert(s.indexOf(token)>pos,token);pos=s.indexOf(token);
 }
 for(const code of ['FIRST_EPOCH_CHECKOUT_GIT_ROOT','FIRST_EPOCH_CHECKOUT_OWNER_CANDIDATE_SHA256',
  'FIRST_EPOCH_CHECKOUT_DIRTY_OR_WRONG_HEAD','PREOPEN_EPOCH_NATIVE_GATE_HANDOFF_BINDING']){
  assert.equal(nativeEpochFailureCode(Error(code)),code);
  assert.equal(nativeEpochFailureCode(Error(code+'\nsecret')),'NATIVE_EPOCH_CONTROLLER_FAILED_CLOSED');
 }
});
