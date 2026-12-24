import {createHash} from 'node:crypto';
const hash=s=>createHash('sha256').update(s).digest('hex');
const fail=c=>{throw Error('PREOPEN_EPOCH_EXECUTOR_REVIEW_'+c)};
const exact=(a,keys)=>a&&Object.getPrototypeOf(a)===Object.prototype&&Object.keys(a).sort().join(',')===keys.slice().sort().join(',');
const H=/^[a-f0-9]{64}$/;
const ID=/^[1-9][0-9]{0,15}$/;
// Input is the pure, same-run protected review result. This module has no
// network, credentials, dispatch, mutation or capability to execute SQL.
export function sealEpochExecutionReview(protectedReview,runId){
 if(!protectedReview||protectedReview.classification!=='PROTECTED_RUN_SIGNED_HANDOFF_REVIEW_ONLY'||
 protectedReview.canIssue!==false||protectedReview.canRegister!==false||protectedReview.canStart!==false||
 !H.test(protectedReview.challengeSha256)||!H.test(protectedReview.protection)||!ID.test(runId))fail('PROTECTED_REVIEW');
 const p=protectedReview.rendered,r=p?.readback;
 if(!p||p.canIssue!==false||p.canRegister!==false||p.canStart!==false||
 p.classification!=='ROLLBACK_ONLY_NATIVE_EPOCH_REVIEW'||!H.test(p.intentSha256)||!H.test(p.manifestSha256)||!H.test(p.candidateSha256)||
 hash(p.sql)!==p.reviewSqlSha256||!p.sql.includes("raise exception 'REVIEW_ONLY_UNBOUND_PREOPEN_EPOCH'")||
 !p.sql.trimEnd().endsWith('rollback;')||/\bcommit\s*;/i.test(p.sql)||
 !exact(r,['sql','sha256','read_only','neverReplay'])||r.read_only!==true||r.neverReplay!==true||hash(r.sql)!==r.sha256||
 !r.sql.startsWith('select world_v2.verify_preopen_epoch_issued_permit_full(')||!r.sql.endsWith(') as exact_permit')||
 !r.sql.includes(','+runId+',')||!r.sql.includes("'"+p.intentSha256+"'")||/;|\b(insert|update|delete|commit|grant)\b/i.test(r.sql))fail('EXACT_REVIEW');
 const binding={runId,intentSha256:p.intentSha256,challengeSha256:protectedReview.challengeSha256,protection:protectedReview.protection,
 candidateSha256:p.candidateSha256,manifestSha256:p.manifestSha256,reviewSqlSha256:p.reviewSqlSha256,readbackSha256:r.sha256};
 return Object.freeze({classification:'PROTECTED_EPOCH_EXECUTOR_PLAN_REVIEW_ONLY',binding:Object.freeze(binding),bindingSha256:hash(JSON.stringify(binding)),readback:Object.freeze({...r}),maxWriteAttempts:1,canIssue:false,canRegister:false,canStart:false});
}
// Decision table for an already attempted request: even a 2xx is never proof
// of a durable permit. Never send a second write after any outcome, including
// timeout/reset, 403, 5xx or malformed response. Only exact readback may resolve.
export function classifyEpochReconciliation(plan,transcript){
 if(plan?.classification!=='PROTECTED_EPOCH_EXECUTOR_PLAN_REVIEW_ONLY'||plan.canIssue!==false||
 plan.maxWriteAttempts!==1||hash(JSON.stringify(plan.binding))!==plan.bindingSha256||
 hash(plan.readback.sql)!==plan.binding.readbackSha256||plan.readback.read_only!==true||plan.readback.neverReplay!==true)fail('PLAN');
 if(!exact(transcript,['bindingSha256','writes','writeOutcome','readback'])||transcript.bindingSha256!==plan.bindingSha256||
 transcript.writes!==1||!['HTTP_OK','HTTP_REJECTED','TRANSPORT_UNKNOWN'].includes(transcript.writeOutcome))fail('TRANSCRIPT');
 const r=transcript.readback;
 if(!exact(r,['querySha256','readOnly','outcome','rows'])||r.querySha256!==plan.binding.readbackSha256||r.readOnly!==true||
 !['HTTP_OK','HTTP_REJECTED','TRANSPORT_UNKNOWN'].includes(r.outcome))fail('READBACK');
 const proven=r.outcome==='HTTP_OK'&&Array.isArray(r.rows)&&r.rows.length===1&&exact(r.rows[0],['exact_permit'])&&r.rows[0].exact_permit===true;
 return Object.freeze({classification:proven?'EXACT_PERMIT_READBACK_REVIEW':'HOLD_UNKNOWN_OR_MISMATCH',bindingSha256:plan.bindingSha256,
 exactPermit:proven,neverReplay:true,mayWriteAgain:false,canIssue:false,canRegister:false,canStart:false});
}
