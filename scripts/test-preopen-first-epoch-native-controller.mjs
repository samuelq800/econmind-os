import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {canonical} from './season1-dual-admin-atomic-import.mjs';
import {reviewEpochIntent} from './epoch-issuer-intent-review.mjs';
import {parseNativeEpochInputs} from './preopen-first-epoch-native-controller.mjs';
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
