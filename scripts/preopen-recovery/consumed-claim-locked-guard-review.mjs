// Review-only adapter for a separately protected successor controller.
// Never accept a post-compiled transaction or caller SQL for execution.
import {createHash} from 'node:crypto';
import {failedRunAbsencePredicate} from './consumed-claim-database-readonly.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const need=x=>{if(!x)throw Error('SUCCESSOR_LOCKED_GUARD_HOLD')};
const id=x=>typeof x==='string'&&/^[1-9][0-9]{0,15}$/.test(x);
const h=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const marker=' lock table world_v2.preopen_epoch_ticket in share row exclusive mode;\n';
const check='PREOPEN_RECOVERY_LOCKED_PREDECESSOR';
const insert=' insert into world_v2.preopen_epoch_ticket(';
// Input is the locally built original reviewed plan before its sealing/compiler,
// with World checkpoint and exact predecessor/catalog guards already present.
export function reviewSuccessorLockedGuard(original, reviewedOriginalSha, failedRun) {
 need(typeof original==='string'&&h(reviewedOriginalSha)&&sha(original)===reviewedOriginalSha&&id(failedRun));
 need(original.split(marker).length===2&&original.split(check).length===2&&original.split(insert).length===2);
 const lockAt=original.indexOf(marker),checkAt=original.indexOf(check),insertAt=original.indexOf(insert);
 need(lockAt<checkAt&&checkAt<insertAt&&original.includes('review_preopen_epoch_issuer_checkpoint')&&!original.includes('PREOPEN_SUCCESSOR_FAILED_RUN_PRESENT'));
 const guard=' if ('+failedRunAbsencePredicate(failedRun)+') is not true then raise exception \'PREOPEN_SUCCESSOR_FAILED_RUN_PRESENT\'; end if;\n';
 const sql=original.replace(marker,()=>marker+guard);
 // The separately protected implementation must rerun original review and
 // sealing over these exact bytes before compiling the sole transaction, and
 // compare this fragment against its independently approved code.
 return Object.freeze({classification:'SUCCESSOR_LOCKED_GUARD_REVIEW_ONLY',reviewSql:sql,reviewSqlSha256:sha(sql),canIssue:false,canRegister:false,canStart:false});
}
