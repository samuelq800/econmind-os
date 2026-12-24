// Source-only review adapter, no SQL execution, network, credentials, installation or authorization.
import {reviewTicketManifest} from './preopen-ticket-native-review.mjs';
const fail=x=>{throw Error('PREOPEN_FULL_PERMIT_REVIEW_'+x)};
const H=/^[a-f0-9]{64}$/u;
const native=x=>typeof x==='string'&&/^[1-9][0-9]{0,15}$/u.test(x)&&Number.isSafeInteger(Number(x));
const epoch=x=>typeof x==='string'&&/^[1-9][0-9]{0,18}$/u.test(x)&&BigInt(x)<=9223372036854775807n;
const ref=x=>typeof x==='string'&&/^[A-Z][A-Z0-9_-]{0,255}$/u.test(x);
const hex=x=>typeof x==='string'&&H.test(x)&&!/^0+$/u.test(x);
const ms=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))&&new Date(Date.parse(x)).toISOString()===x?Date.parse(x):fail('TIME');
const exact=(o,keys)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).sort().join(',')===keys.slice().sort().join(',');
export function prepareFullPermitReadbackReview(bound,prior,nativeRunId,issuanceReviewTime){
 // Call only before protected issuance, using already independently validated, signed handoff values.
 // Reconciliation may occur after expiry; never rebuild expected values from the stored permit.
 const m=bound?.manifest, r=reviewTicketManifest(m,issuanceReviewTime);
 if(bound.canIssue!==false||bound.canStart!==false||bound.manifestSha256!==r.manifestSha256||
   !hex(bound.intentSha256)||bound.intentSha256!==m.approvalManifestSha256||
   !native(nativeRunId)||nativeRunId===m.priorLoginRunId||!epoch(bound.authorityEpoch))fail('BINDING');
 const from=ms(m.validFrom),until=ms(m.validUntil),authority=ms(bound.authorityUntil);
 if(authority<until||authority-from>86400000)fail('AUTHORITY_HORIZON');
 if(bound.authorityEpoch==='1'){if(prior!==null)fail('FIRST_PRIOR');}
 else if(!exact(prior,['authorityEpoch','authoritySha256','fencingToken','nativeRunId','registrationRef'])||
   !epoch(prior.authorityEpoch)||BigInt(prior.authorityEpoch)+1n!==BigInt(bound.authorityEpoch)||
   prior.fencingToken!==prior.authorityEpoch||!hex(prior.authoritySha256)||!native(prior.nativeRunId)||
   prior.nativeRunId===nativeRunId||!ref(prior.registrationRef)||prior.registrationRef===m.registrationRef)fail('PRIOR');
 const expected=Object.freeze({
   world_id:m.worldId,authority_epoch:bound.authorityEpoch,registration_ref:m.registrationRef,
   native_run_id:nativeRunId,authority_sha256:bound.intentSha256,holder_id:m.holderId,
   batch_id:m.batchId,admission_ref:m.admissionRef,capacity_binding_sha256:m.capacityBindingSha256,
   target_sha256:m.targetSha256,release_sha256:m.releaseSha256,witness_sha256:m.witnessSha256,
   instance_sha256:m.instanceSha256,login_oid:m.loginOid,session_pid:m.sessionPid,
   server_start:m.serverStart,backend_start:m.backendStart,revision:m.revision,ttl_ms:m.ttlMs,
   valid_from:m.validFrom,valid_until:m.validUntil,authority_until:bound.authorityUntil,
 });
 const priorPin=prior===null?null:Object.freeze({...prior});
 return Object.freeze({
   classification:'SOURCE_ONLY_EXACT_FULL_PERMIT_RECONCILIATION_REVIEW',
   sql:'select world_v2.verify_preopen_epoch_issued_permit_full($1,$2,$3,$4,$5,$6,$7) as exact_permit',
   // Keep these parameters internal to the authenticated protected runner. Never log or publish them.
   parameters:Object.freeze([m.worldId,bound.authorityEpoch,m.registrationRef,nativeRunId,bound.intentSha256,priorPin,expected]),
   expected,readOnly:true,neverReplay:true,canIssue:false,canRegister:false,canStart:false,
 });
}
