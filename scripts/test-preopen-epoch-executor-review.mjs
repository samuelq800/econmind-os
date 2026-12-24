import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import {sealEpochExecutionReview,classifyEpochReconciliation} from './preopen-epoch-executor-review.mjs';
const h='a'.repeat(64),hash=x=>createHash('sha256').update(x).digest('hex');
const sql="begin;\ndo $review$ begin raise exception 'REVIEW_ONLY_UNBOUND_PREOPEN_EPOCH'; end $review$;\nrollback;";
const read="select world_v2.verify_preopen_epoch_issued_permit_full('WORLD',2,'R',1235,'"+h+"',null::jsonb) as exact_permit";
const rendered={classification:'ROLLBACK_ONLY_NATIVE_EPOCH_REVIEW',intentSha256:h,manifestSha256:h,candidateSha256:h,sql,reviewSqlSha256:hash(sql),readback:{sql:read,sha256:hash(read),read_only:true,neverReplay:true},canIssue:false,canRegister:false,canStart:false};
const proof={classification:'PROTECTED_RUN_SIGNED_HANDOFF_REVIEW_ONLY',challengeSha256:h,protection:h,rendered,canIssue:false,canRegister:false,canStart:false};
const plan=sealEpochExecutionReview(proof,'1235');
const transcript=(outcome='HTTP_OK',rows=[{exact_permit:true}],writeOutcome='HTTP_OK')=>({bindingSha256:plan.bindingSha256,writes:1,writeOutcome,readback:{querySha256:plan.binding.readbackSha256,readOnly:true,outcome,rows}});
test('all responses require one exact readback; false/malformed/unknown is HOLD, never repeat write',()=>{
 for(const w of ['HTTP_OK','HTTP_REJECTED','TRANSPORT_UNKNOWN']){
 const good=classifyEpochReconciliation(plan,transcript('HTTP_OK',[{exact_permit:true}],w));
 assert.equal(good.exactPermit,true);assert.equal(good.mayWriteAgain,false);assert.equal(good.canRegister,false);
 for(const rows of [[],null,[{exact_permit:false}],[{exact_permit:'true'}],[{exact_permit:true,extra:true}],[{exact_permit:true},{exact_permit:true}]])assert.equal(classifyEpochReconciliation(plan,transcript('HTTP_OK',rows,w)).classification,'HOLD_UNKNOWN_OR_MISMATCH');
 assert.equal(classifyEpochReconciliation(plan,transcript('TRANSPORT_UNKNOWN',null,w)).neverReplay,true);
 }
});
test('wrong run, drifted digest, second write, unprotected review and writable readback rejected',()=>{
 assert.throws(()=>sealEpochExecutionReview(proof,'1236'));
 assert.throws(()=>sealEpochExecutionReview({...proof,canIssue:true},'1235'));
 assert.throws(()=>sealEpochExecutionReview({...proof,rendered:{...rendered,sql:sql.replace('rollback;','commit;')}},'1235'));
 const t=transcript();assert.throws(()=>classifyEpochReconciliation(plan,{...t,writes:2}));
 assert.throws(()=>classifyEpochReconciliation(plan,{...t,bindingSha256:'b'.repeat(64)}));
 assert.throws(()=>classifyEpochReconciliation(plan,{...t,readback:{...t.readback,readOnly:false}}));
 assert.throws(()=>classifyEpochReconciliation(plan,{...t,readback:{...t.readback,querySha256:'b'.repeat(64)}}));
});
