// Source-only review helper. It cannot issue a permit, authenticate a reviewer,
 // talk to a database, open a season, or change a protected workflow.
import {createHash} from 'node:crypto';
const hash=s=>createHash('sha256').update(s).digest('hex');
const hex=/^[a-f0-9]{64}$/;
const commit=/^[a-f0-9]{40}$/;
const ident=/^[A-Z][A-Z0-9_-]{0,255}$/;
const purpose='ISSUE_ONE_PREOPEN_EPOCH_NO_START';
const world='WORLD_POSTWAR_GCU_OPENING_20261029_V1';
const fail=c=>{throw Error('PREOPEN_EPOCH_INTENT_'+c)};
const keys=['purpose','worldId','registrationRef','holderId','osCommit','worldCommit','imageSha256','nodeConfigSha256','hostAttestationSha256','capacityBindingSha256','instanceSha256','priorLoginRunId','priorLoginManifestSha256','expiresAt','authorityEpoch','authorityUntil','priorRegistrationRef','priorAuthoritySha256','priorNativeRunId','priorFence','expectedCandidateSqlSha256','priorUnregisteredAttemptRef','priorUnregisteredAttemptSha256','priorUnregisteredAttemptRunId'].sort();
const validHash=x=>typeof x==='string'&&hex.test(x)&&!/^0+$/.test(x);
const nat=x=>typeof x==='string'&&/^[1-9][0-9]{0,18}$/.test(x)&&BigInt(x)<=9223372036854775807n;
const utc=x=>{if(typeof x!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(x))fail('TIME');const t=Date.parse(x);if(!Number.isFinite(t)||new Date(t).toISOString()!==x)fail('TIME');return t;};
const exact=(x,k)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).sort().join(',')===k.join(',');
export function reviewEpochIntent(intent,now=Date.now()){
 if(!exact(intent,keys))fail('FIELDS');
 if(intent.purpose!==purpose||intent.worldId!==world||typeof intent.registrationRef!=='string'||typeof intent.holderId!=='string'||!ident.test(intent.registrationRef)||!ident.test(intent.holderId))fail('IDENTITY');
 for(const k of ['imageSha256','nodeConfigSha256','hostAttestationSha256','capacityBindingSha256','instanceSha256','priorLoginManifestSha256','expectedCandidateSqlSha256'])if(!validHash(intent[k]))fail(k);
 for(const k of ['osCommit','worldCommit'])if(typeof intent[k]!=='string'||!commit.test(intent[k])||/^0+$/.test(intent[k]))fail(k);
 if(!nat(intent.priorLoginRunId)||!nat(intent.authorityEpoch))fail('INTEGER');
 const e=BigInt(intent.authorityEpoch);
 if(e===1n){if(intent.priorRegistrationRef!==null||intent.priorAuthoritySha256!==null||intent.priorNativeRunId!==null||intent.priorFence!==null)fail('FIRST_PRIOR');}
 else if(typeof intent.priorRegistrationRef!=='string'||!ident.test(intent.priorRegistrationRef)||intent.priorRegistrationRef===intent.registrationRef||!validHash(intent.priorAuthoritySha256)||!nat(intent.priorNativeRunId)||!nat(intent.priorFence)||BigInt(intent.priorFence)!==e-1n)fail('EXACT_PRIOR');
 const attempted=[intent.priorUnregisteredAttemptRef,intent.priorUnregisteredAttemptSha256,intent.priorUnregisteredAttemptRunId];
 if(!attempted.every(x=>x===null)&&(typeof attempted[0]!=='string'||!ident.test(attempted[0])||attempted[0]===intent.registrationRef||attempted[0]===intent.priorRegistrationRef||!validHash(attempted[1])||!nat(attempted[2])||attempted[2]===intent.priorNativeRunId))fail('UNREGISTERED_ATTEMPT');
 const expires=utc(intent.expiresAt),until=utc(intent.authorityUntil);
 if(!Number.isSafeInteger(now)||expires-now<30000||expires-now>3600000||until<expires||until-now>86400000)fail('WINDOW');
 const canonical=JSON.stringify(Object.fromEntries(keys.map(k=>[k,intent[k]])));
 return Object.freeze({classification:'SOURCE_ONLY_NATIVE_EPOCH_INTENT',canonical,intentSha256:hash(canonical),epoch:intent.authorityEpoch,expiresAt:intent.expiresAt,authorityUntil:intent.authorityUntil,nativeApprovalVerified:false,hostProvenanceVerified:false,canIssue:false,canRegister:false,canStart:false});
}
// A previously read authoritative record is NOT proof of a protected approval.
// This comparison must be repeated inside the exact protected issuer transaction.
export function reviewEpochPrior(intent,prior,now=Date.now()){
 const reviewed=reviewEpochIntent(intent,now);
 if(intent.authorityEpoch==='1'){if(prior!==null)fail('UNEXPECTED_PRIOR');return reviewed;}
 const pkeys=['authorityEpoch','authoritySha256','fencingToken','nativeRunId','registrationRef'].sort();
 if(!exact(prior,pkeys)||prior.authorityEpoch!==intent.priorFence||prior.fencingToken!==intent.priorFence||prior.authoritySha256!==intent.priorAuthoritySha256||prior.nativeRunId!==intent.priorNativeRunId||prior.registrationRef!==intent.priorRegistrationRef)fail('PRIOR_MISMATCH');
 return reviewed;
}

// A retry of an expired, never-registered permit is a NEW native approval,
// same next fence, with immutable predecessor attempt bound into its digest.
export function reviewExpiredAttempt(intent,attempt,now=Date.now()){
 const reviewed=reviewEpochIntent(intent,now);
 if(intent.priorUnregisteredAttemptRef===null){if(attempt!==null)fail('UNEXPECTED_ATTEMPT');return reviewed;}
 const akeys=['authorityEpoch','authoritySha256','nativeRunId','registered','registrationRef','validUntil'].sort();
 if(!exact(attempt,akeys)||attempt.authorityEpoch!==intent.authorityEpoch||attempt.authoritySha256!==intent.priorUnregisteredAttemptSha256||attempt.nativeRunId!==intent.priorUnregisteredAttemptRunId||attempt.registrationRef!==intent.priorUnregisteredAttemptRef||attempt.registered!==false||utc(attempt.validUntil)>now)fail('ATTEMPT_NOT_EXPIRED_UNREGISTERED');
 return reviewed;
}