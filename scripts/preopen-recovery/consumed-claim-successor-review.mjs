// Source review only: this module never reads a secret, claims a slot, issues,
// registers, or authorizes START. A protected collector must independently
// establish every pin and observation before any future execution adapter.
import { createHash, createPublicKey, verify } from 'node:crypto';
const fail = () => { throw Error('SUCCESSOR_REVIEW_HOLD'); };
const need = (x) => { if (!x) fail(); };
const h = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x) && !/^0+$/.test(x);
const id = x => typeof x === 'string' && /^[1-9][0-9]{0,15}$/.test(x);
const exact = (o, names) => !!o && Object.getPrototypeOf(o) === Object.prototype &&
 Object.keys(o).sort().join('|') === [...names].sort().join('|');
export const canonical = x => x === null || typeof x !== 'object' ? JSON.stringify(x) :
 Array.isArray(x) ? '['+x.map(canonical).join(',')+']' :
 '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';
export const digest = x => createHash('sha256').update(x).digest('hex');
const bytes = s => { need(typeof s === 'string'); const b=Buffer.from(s,'base64'); need(b.toString('base64')===s); return b; };
function signed(envelope, keySha, keys, now, after) {
 need(h(keySha)&&exact(envelope,['payload','publicKey','signature']));
 const der=bytes(envelope.publicKey), sig=bytes(envelope.signature);
 const key=createPublicKey({key:der,format:'der',type:'spki'});
 need(key.asymmetricKeyType==='ed25519'&&digest(der)===keySha&&sig.length===64);
 const p=envelope.payload;
 need(exact(p,keys)&&Number.isSafeInteger(p.observedAt)&&p.observedAt>=after&&p.observedAt<=now&&now-p.observedAt<=15000);
 need(verify(null, Buffer.from(canonical(p)),key,sig));
 return p;
}
// Input pins are *not* trusted merely because the object fits this type;
// actual protected code must derive pins from approved immutable sources.
export function reviewConsumedClaimSuccessor(pins, evidence, now=Date.now()) {
 need(Number.isSafeInteger(now)&&exact(pins,['oldRun','failedRun','failedManifest','oldTypedTicket','target','query','failedLog','hostKey','databaseKey','nativeKey','failedAt','intent','authorityUntil','intentUntil','worldCommit','osCommit']));
 const {oldRun,failedRun,failedManifest,oldTypedTicket,target,query,failedLog,hostKey,databaseKey,nativeKey,failedAt,intent,authorityUntil,intentUntil,worldCommit,osCommit}=pins;
 need(id(oldRun)&&id(failedRun)&&oldRun!==failedRun&&[failedManifest,oldTypedTicket,target,query,failedLog,hostKey,databaseKey,nativeKey,intent].every(h)&&new Set([hostKey,databaseKey,nativeKey]).size===3);
 need([worldCommit,osCommit].every(x=>typeof x==='string'&&/^[0-9a-f]{40}$/.test(x)));
 need(Number.isSafeInteger(failedAt)&&failedAt<now&&Number.isSafeInteger(authorityUntil)&&Number.isSafeInteger(intentUntil)&&authorityUntil>now+130000&&intentUntil>now+120000&&intent!==failedManifest);
 need(exact(evidence,['host','database','native']));
 const common=['schema','oldRun','failedRun','failedManifest','oldTypedTicket','target','intent','observedAt'];
 const host=signed(evidence.host,hostKey,[...common,'predecessorSha','runSha','intentSha','readySha','readySignatureVerified','spentAbsent','filesImmutable'],now,failedAt);
 const db=signed(evidence.database,databaseKey,[...common,'query','exactInstalledH0','soleExpiredTicket','failedRunTicketCount','registrationCount','leaseCount','factCount','stateCount','runtimeRowCount','sourceVerifierPassed','primaryTargetVerified','readOnly'],now,failedAt);
 const gh=signed(evidence.native,nativeKey,[...common,'logSha','terminalFailure','completeLog','issueBoundaryCount','registerBoundaryCount','originalAttempt'],now,failedAt);
 for(const [p,schema] of [[host,'successor-host-review-v1'],[db,'successor-db-review-v1'],[gh,'successor-native-review-v1']]) {
  need(p.schema===schema&&p.oldRun===oldRun&&p.failedRun===failedRun&&p.failedManifest===failedManifest&&p.oldTypedTicket===oldTypedTicket&&p.target===target&&p.intent===intent);
 }
 need([host.predecessorSha,host.runSha,host.intentSha,host.readySha].every(h)&&host.predecessorSha===host.runSha&&host.runSha===host.intentSha&&host.readySignatureVerified===true&&host.spentAbsent===true&&host.filesImmutable===true);
 need(db.query===query&&db.exactInstalledH0===true&&db.soleExpiredTicket===true&&db.sourceVerifierPassed===true&&db.primaryTargetVerified===true&&db.readOnly===true);
 need([db.failedRunTicketCount,db.registrationCount,db.leaseCount,db.factCount,db.stateCount,db.runtimeRowCount].every(x=>x===0));
 need(gh.logSha===failedLog&&gh.terminalFailure===true&&gh.completeLog===true&&gh.issueBoundaryCount===0&&gh.registerBoundaryCount===0&&gh.originalAttempt===1);
 // Stable across manifests/attempts; fresh intent must never open more slots
 // for the same consumed predecessor. Future implementation must persist wx
 // and independently lock the DB before rechecking. No actual claim here.
 const slot=digest(canonical({schema:'consumed-predecessor-successor-review-v1',oldRun,oldTypedTicket,target}));
 const evidenceSha256=digest(canonical({pins,evidence}));
 return Object.freeze({classification:'CONSUMED_CLAIM_SUCCESSOR_REVIEW_ONLY',slot,evidenceSha256,canClaim:false,canIssue:false,canRegister:false,canStart:false});
}
