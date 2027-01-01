import assert from 'node:assert/strict';
import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {canonical} from '../../scripts/season1-dual-admin-atomic-import.mjs';
import {reviewEpochIntent} from '../../scripts/epoch-issuer-intent-review.mjs';
import {fixed} from '../../scripts/preopen-ticket-native-review.mjs';
import {old} from '../../scripts/preopen-recovery/evidence.mjs';
import {createHandoffChallenge,hostKeySha256} from '../../scripts/preopen-ticket-encrypted-handoff-review.mjs';
import {successorParse} from '../../scripts/preopen-recovery/consumed-claim-successor-context.mjs';
import {successorHost,successorObserve,successorBundleBound} from '../../scripts/preopen-recovery/consumed-claim-successor-host.mjs';
const enc=x=>Buffer.from(JSON.stringify(x)),sha=x=>createHash('sha256').update(x).digest('hex'),h=x=>x.repeat(64),g=x=>x.repeat(40),now=Date.now();
const keys=generateKeyPairSync('ed25519'),pub=keys.publicKey.export({type:'spki',format:'der'}).toString('base64'),hostKey=hostKeySha256(pub);
const oldAt=now-1000,typed=h('b'),failedRun='4567';
function recovery(reg,osCommit,at){
 const i={purpose:'ISSUE_ONE_PREOPEN_EPOCH_NO_START',worldId:fixed.worldId,registrationRef:reg,holderId:'TEST_HOLDER',osCommit,worldCommit:g('c'),imageSha256:h('d'),nodeConfigSha256:h('e'),instanceSha256:h('f'),capacityBindingSha256:h('a'),hostAttestationSha256:h('a'),priorLoginRunId:'1234',priorLoginManifestSha256:h('a'),expiresAt:new Date(at+300000).toISOString(),authorityEpoch:'1',authorityUntil:new Date(at+3600000).toISOString(),priorRegistrationRef:null,priorAuthoritySha256:null,priorNativeRunId:null,priorFence:null,expectedCandidateSqlSha256:'fdaedd54b74a720d61dc09b3805b067cc5fb7732599b8d8a400a0e87655bbe8a',priorUnregisteredAttemptRef:'EXPIRED_FIXTURE',priorUnregisteredAttemptSha256:old.sha,priorUnregisteredAttemptRunId:old.run};
 const a={schema:'seoul-preopen-host-attestation-v2',hostPublicKey:pub};for(const k of ['worldId','registrationRef','holderId','osCommit','worldCommit','imageSha256','nodeConfigSha256','instanceSha256','authorityEpoch','expectedCandidateSqlSha256'])a[k]=i[k];i.hostAttestationSha256=sha(canonical(a));
 const B={runId:'1235',manifestSha256:h('a'),osCommit:g('c'),worldCommit:g('c'),receiptSha256:h('a')};
 const cEnvelope={manifest:{worldReviewHead:'30f633014e1babf5ee42fa89c28713f29ab365ad',priorEpochRunId:B.runId,priorEpochManifestSha256:B.manifestSha256,osCommit:B.osCommit,worldCommit:B.worldCommit,capacitySha256:i.capacityBindingSha256,admissionRef:fixed.admissionRef,protection:h('a')},planSha256:h('a')};
 const cClaimed=sha(canonical(cEnvelope)),C={...B,runId:'1236',manifestSha256:cClaimed};
 return {purpose:'RECOVER_EXPIRED_PREOPEN_EPOCH1_REGISTER_NO_START',envelope:{intent:i,hostAttestation:a},claimed:reviewEpochIntent(i,at).intentSha256,B,C,cEnvelope,cClaimed,typedTicketSha256:typed,protection:h('a')};
}
const original=recovery('FAILED_FIXTURE',g('d'),oldAt),oldManifest=Buffer.from(canonical(original));
const oldH=createHandoffChallenge({runId:failedRun,intentSha256:sha(oldManifest),hostKeySha256:hostKey,expiresAt:new Date(oldAt+175000).toISOString()},oldAt),oldArm={armedAt:oldAt,challenge:oldH.challenge},oldArmBytes=enc(oldArm),proof=(kind,blob)=>enc({schema:'preopen-recovery-claim-v1',kind,manifest:sha(oldManifest),run:failedRun,predecessor:typed,arm:sha(oldArmBytes),blob:sha(blob)});
const claim=sign(null,proof('claim',Buffer.alloc(0)),keys.privateKey),claimedAt=now-500,ready=enc({claimedAt,ready:sign(null,proof('durable',enc(claimedAt)),keys.privateKey).toString('base64')});
const actualBound=successorBundleBound(Buffer.alloc(3944),Buffer.alloc(483),{predecessor:Buffer.alloc(64),run:Buffer.alloc(64),intent:Buffer.alloc(64),ready:Buffer.alloc(126)});assert.ok(actualBound.gzipBound<=8192&&actualBound.wireBound<=30000);assert.throws(()=>successorBundleBound(Buffer.alloc(20000),Buffer.alloc(1024),{predecessor:Buffer.alloc(64),run:Buffer.alloc(64),intent:Buffer.alloc(64),ready:Buffer.alloc(126)}));
const next=recovery('SUCCESSOR_FIXTURE',g('e'),now);
const outer={purpose:'RECOVER_CONSUMED_PREOPEN_CLAIM_SUCCESSOR_NO_START',recovery:next,recoverySha256:sha(canonical(next)),failedRun,failedJobId:'7654',failedOsCommit:original.envelope.intent.osCommit,failedManifest:sha(oldManifest),failedLogSha256:h('a'),oldArmSha256:sha(oldArmBytes),oldReadySha256:sha(ready),oldClaimSha256:sha(claim)};
const body=canonical(outer),a=successorParse(body,sha(body),'8765',now);
if(process.platform==='win32'){console.log('POSIX durable fixture skipped on Windows');process.exit(0)}
const root=fs.mkdtempSync(path.join(os.tmpdir(),'successor-claim-TEST-ONLY-'));
try{
for(const [n,b] of Object.entries({['predecessor-'+old.run]:claim,['run-'+failedRun]:claim,['intent-'+original.claimed]:claim,['predecessor-'+old.run+'-ready']:ready}))fs.writeFileSync(path.join(root,n),b,{mode:0o600,flag:'wx'});
const before=Object.fromEntries(fs.readdirSync(root).map(n=>[n,fs.readFileSync(path.join(root,n))]));
const h1=createHandoffChallenge({runId:a.runId,intentSha256:a.manifest,hostKeySha256:hostKey,expiresAt:new Date(now+175000).toISOString()},now),arm={armedAt:now,challenge:h1.challenge};
assert.equal(successorHost('claim',root,keys.privateKey,a,arm,oldManifest,oldArmBytes,null),'SUCCESSOR_CLAIM_DURABLE');
const journal=enc({event:'PREOPEN_SESSION_AWAITING_REGISTRATION',worldId:a.i.worldId,holder:a.i.holderId,registrationRef:a.i.registrationRef,writerSession:{login:'world_v2_preopen_writer',effective_login:'world_v2_preopen_writer',auth:'scram-sha-256:world_v2_preopen_writer',login_oid:'123',session_pid:456,server_start:'2027-01-01 00:00:00+00',backend_start:'2027-01-01 00:00:01+00',read_only:'off'},clockStarted:false}),wire=Buffer.from(successorHost('seal',root,keys.privateKey,a,arm,oldManifest,oldArmBytes,journal));
const consumed=new Set,o=successorObserve(a,arm,wire,h1.recipientPrivateKey,consumed);assert.ok(o.observation.journal.equals(journal));assert.throws(()=>successorObserve(a,arm,wire,h1.recipientPrivateKey,consumed));
assert.throws(()=>successorHost('claim',root,keys.privateKey,a,arm,oldManifest,oldArmBytes,null),{code:'EEXIST'});assert.throws(()=>successorHost('seal',root,keys.privateKey,a,arm,oldManifest,oldArmBytes,journal),{code:'EEXIST'});
const b=successorParse(body,sha(body),'8766',now),h2=createHandoffChallenge({runId:b.runId,intentSha256:b.manifest,hostKeySha256:hostKey,expiresAt:new Date(now+175000).toISOString()},now);
assert.throws(()=>successorHost('claim',root,keys.privateKey,b,{armedAt:now,challenge:h2.challenge},oldManifest,oldArmBytes,null),{code:'EEXIST'});
for(const [n,v] of Object.entries(before))assert.ok(fs.readFileSync(path.join(root,n)).equals(v));
const tampered=JSON.parse(wire);tampered.signature=Buffer.alloc(64).toString('base64');assert.throws(()=>successorObserve(a,arm,enc(tampered),h1.recipientPrivateKey,new Set));
assert.throws(()=>successorParse(body,sha(body),failedRun,now));
console.log('EXACT_SUCCESSOR_ENVELOPE_AND_HOST_CRYPTO_FIXTURE_PASS');
} finally{fs.rmSync(root,{recursive:true,force:true})}
