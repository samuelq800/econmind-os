// Source-only companion for independently reviewed full readback.
// No network, execution, production proof, dispatch or authorization.
import {createHash} from 'node:crypto';
import {prepareFullPermitReadbackReview} from './preopen-epoch-full-permit-readback-review.mjs';
const hash=s=>createHash('sha256').update(s).digest('hex');
const H=/^[a-f0-9]{64}$/u;
const fail=x=>{throw Error('FULL_EPOCH_EXECUTOR_REVIEW_'+x)};
const exact=(x,k)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).sort().join(',')===k.slice().sort().join(',');
const canonical=x=>JSON.stringify(x,(_,v)=>v&&Object.getPrototypeOf(v)===Object.prototype?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const q=x=>"'"+String(x).replaceAll("'","''")+"'";
export function sealFullReadbackReview(reviewPlan,bound,prior,runId,now){
 const a=reviewPlan?.binding,old=reviewPlan?.readback;
 if(reviewPlan?.classification!=='PROTECTED_EPOCH_EXECUTOR_PLAN_REVIEW_ONLY'||reviewPlan.canIssue!==false||reviewPlan.canRegister!==false||reviewPlan.canStart!==false||reviewPlan.maxWriteAttempts!==1||
 !a||a.runId!==runId||a.intentSha256!==bound?.intentSha256||a.manifestSha256!==bound?.manifestSha256||
 hash(JSON.stringify(a))!==reviewPlan.bindingSha256||!H.test(a.challengeSha256)||!H.test(a.protection)||!H.test(a.candidateSha256)||!H.test(a.reviewSqlSha256)||
 old?.read_only!==true||old.neverReplay!==true||hash(old.sql)!==a.readbackSha256)fail('BASE_REVIEW');
 const full=prepareFullPermitReadbackReview(bound,prior,runId,now),[w,e,ref,n,sha,prev]=full.parameters;
 const exactIdentityQuery="select world_v2.verify_preopen_epoch_issued_permit("+q(w)+","+e+","+q(ref)+","+n+","+q(sha)+","+(prev===null?"null::jsonb":q(JSON.stringify(prev))+'::jsonb')+") as exact_permit";
 // Previous review's exact identity and prior must match the independent pre-write body.
 if(old.sql!==exactIdentityQuery)fail('IDENTITY_OR_PRIOR');
 const binding=Object.freeze({...a,identityReadbackSha256:a.readbackSha256,fullReadbackSqlSha256:hash(full.sql),expectedParametersSha256:hash(canonical(full.parameters))});
 return Object.freeze({classification:'PROTECTED_EPOCH_FULL_READBACK_SEAL_REVIEW_ONLY',binding,bindingSha256:hash(canonical(binding)),readback:full,maxWriteAttempts:1,canIssue:false,canRegister:false,canStart:false});
}
export function classifyFullReadbackReview(plan,transcript){
 const a=plan?.binding,r=plan?.readback;
 if(plan?.classification!=='PROTECTED_EPOCH_FULL_READBACK_SEAL_REVIEW_ONLY'||plan.canIssue!==false||plan.canStart!==false||plan.maxWriteAttempts!==1||
 !a||hash(canonical(a))!==plan.bindingSha256||r?.readOnly!==true||r.neverReplay!==true||r.canIssue!==false||
 hash(r.sql)!==a.fullReadbackSqlSha256||hash(canonical(r.parameters))!==a.expectedParametersSha256)fail('PLAN');
 if(!exact(transcript,['bindingSha256','writes','writeOutcome','readback'])||transcript.bindingSha256!==plan.bindingSha256||transcript.writes!==1||!['HTTP_OK','HTTP_REJECTED','TRANSPORT_UNKNOWN'].includes(transcript.writeOutcome))fail('TRANSCRIPT');
 const x=transcript.readback;
 if(!exact(x,['querySha256','parametersSha256','readOnly','outcome','rows'])||x.querySha256!==a.fullReadbackSqlSha256||x.parametersSha256!==a.expectedParametersSha256||x.readOnly!==true||!['HTTP_OK','HTTP_REJECTED','TRANSPORT_UNKNOWN'].includes(x.outcome))fail('READBACK');
 const proven=x.outcome==='HTTP_OK'&&Array.isArray(x.rows)&&x.rows.length===1&&exact(x.rows[0],['exact_permit'])&&x.rows[0].exact_permit===true;
 return Object.freeze({classification:proven?'EXACT_FULL_PERMIT_REVIEW':'HOLD_UNKNOWN_OR_MISMATCH',exactPermit:proven,neverReplay:true,mayWriteAgain:false,canIssue:false,canRegister:false,canStart:false});
}
