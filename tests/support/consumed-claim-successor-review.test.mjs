import { canonical,digest,reviewConsumedClaimSuccessor } from '../../scripts/preopen-recovery/consumed-claim-successor-review.mjs';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
function fixture() {
 const now=1700000000000, keys=Array.from({length:3},()=>generateKeyPairSync('ed25519'));
 const h=n=>String(n).repeat(64);
 const p={oldRun:'12',failedRun:'13',failedManifest:h(1),oldTypedTicket:h(2),target:h(3),query:h(4),failedLog:h(5),hostKey:digest(keys[0].publicKey.export({format:'der',type:'spki'})),databaseKey:digest(keys[1].publicKey.export({format:'der',type:'spki'})),nativeKey:digest(keys[2].publicKey.export({format:'der',type:'spki'})),failedAt:now-50000,intent:h(9),authorityUntil:now+300000,intentUntil:now+300000,worldCommit:'a'.repeat(40),osCommit:'b'.repeat(40)};
 const c={oldRun:p.oldRun,failedRun:p.failedRun,failedManifest:p.failedManifest,oldTypedTicket:p.oldTypedTicket,target:p.target,intent:p.intent,observedAt:now};
 const payload=[
 {...c,schema:'successor-host-review-v1',predecessorSha:h(6),runSha:h(6),intentSha:h(6),readySha:h(7),readySignatureVerified:true,spentAbsent:true,filesImmutable:true},
 {...c,schema:'successor-db-review-v1',query:p.query,exactInstalledH0:true,soleExpiredTicket:true,failedRunTicketCount:0,registrationCount:0,leaseCount:0,factCount:0,stateCount:0,runtimeRowCount:0,sourceVerifierPassed:true,primaryTargetVerified:true,readOnly:true},
 {...c,schema:'successor-native-review-v1',logSha:p.failedLog,terminalFailure:true,completeLog:true,issueBoundaryCount:0,registerBoundaryCount:0,originalAttempt:1}
 ];
 const wrap=(x,i)=>({payload:x,publicKey:keys[i].publicKey.export({format:'der',type:'spki'}).toString('base64'),signature:sign(null,Buffer.from(canonical(x)),keys[i].privateKey).toString('base64')});
 const evidence=()=>Object.fromEntries(['host','database','native'].map((k,i)=>[k,wrap(payload[i],i)]));
 return {now,p,payload,evidence};
}
let passed=0;
function good(fn){const f=fixture(); fn(f); passed++}
function bad(fn){const f=fixture();fn(f);assert.throws(()=>reviewConsumedClaimSuccessor(f.p,f.evidence(),f.now),/SUCCESSOR_REVIEW_HOLD/);passed++}
good(f=>{const r=reviewConsumedClaimSuccessor(f.p,f.evidence(),f.now);assert.equal(r.canClaim,false);assert.equal(r.canIssue,false);assert.equal(r.canRegister,false);assert.equal(r.canStart,false);assert.equal(r.classification,'CONSUMED_CLAIM_SUCCESSOR_REVIEW_ONLY');f.p.intent='8'.repeat(64);f.payload.forEach(p=>p.intent=f.p.intent);const r2=reviewConsumedClaimSuccessor(f.p,f.evidence(),f.now);assert.equal(r.slot,r2.slot);assert.notEqual(r.evidenceSha256,r2.evidenceSha256)});
for(const k of ['failedRunTicketCount','registrationCount','leaseCount','factCount','stateCount','runtimeRowCount'])bad(f=>{f.payload[1][k]=1});
for(const k of ['exactInstalledH0','soleExpiredTicket','sourceVerifierPassed','primaryTargetVerified','readOnly'])bad(f=>{f.payload[1][k]=false});
for(const k of ['readySignatureVerified','spentAbsent','filesImmutable'])bad(f=>{f.payload[0][k]=false});
for(const k of ['terminalFailure','completeLog'])bad(f=>{f.payload[2][k]=false});
for(const k of ['issueBoundaryCount','registerBoundaryCount'])bad(f=>{f.payload[2][k]=1});
bad(f=>{f.payload[0].runSha='9'.repeat(64)});
bad(f=>{f.payload[1].observedAt=f.now-16000});
bad(f=>{f.payload[2].failedRun='14'});
bad(f=>{f.p.intentUntil=f.now+1000});
bad(f=>{f.p.hostKey=f.p.databaseKey});
good(f=>{const e=f.evidence();e.database.payload.failedRunTicketCount=1;assert.throws(()=>reviewConsumedClaimSuccessor(f.p,e,f.now),/SUCCESSOR_REVIEW_HOLD/)});
good(f=>{const e=f.evidence();delete e.native;assert.throws(()=>reviewConsumedClaimSuccessor(f.p,e,f.now),/SUCCESSOR_REVIEW_HOLD/)});
console.log('SOURCE_REVIEW_ONLY_PASS',passed);
