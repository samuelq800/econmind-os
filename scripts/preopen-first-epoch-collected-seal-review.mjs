/** Source-only composed review; never executes, dispatches or grants anything.
 * A copied or hand-assembled evidence object cannot reach the composed seal.
 * The legacy review-only API remains a non-authority fixture path.
 */
import {createHash} from 'node:crypto';
import {isCollectedFirstEpochReadOnlyReview} from './preopen-first-epoch-readonly-native-evidence.mjs';
import {reviewEpochSignedProtectedHandoff} from './preopen-epoch-native-run-review.mjs';
import {sealEpochExecutionReview} from './preopen-epoch-executor-review.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const canonical=x=>JSON.stringify(x,(_k,v)=>v&&Object.getPrototypeOf(v)===Object.prototype?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const need=(x,c)=>{if(!x)throw Error('FIRST_EPOCH_COLLECTED_SEAL_'+c)};
const H=/^[a-f0-9]{64}$/;
const used=new WeakSet();
const collectedRollbackSql=new WeakMap();
export function sealCollectedFirstEpochReview({collection,envelope,claimed,context,currentEvidence,handoff,snapshot,candidateSql,consumed},now=Date.now()){
 need(isCollectedFirstEpochReadOnlyReview(collection)&&!used.has(collection)&&collection.canIssue===false&&collection.canStart===false,'PROVENANCE');
 need(envelope?.intent?.authorityEpoch==='1'&&envelope.intent.priorUnregisteredAttemptRef===null,'VIRGIN_EPOCH_ONLY');
 const b=collection.firstEpochInstallBinding;
 need(b.issuerRunId===context?.runId&&b.issuerOsCommit===envelope.intent.osCommit&&b.issuerWorldCommit===envelope.intent.worldCommit&&H.test(collection.catalogQuerySha256)&&H.test(b.catalogReceiptSha256)&&!Object.hasOwn(currentEvidence??{},'firstEpochInstallBinding')&&!Object.hasOwn(currentEvidence??{},'firstEpochInstallEvidence'),'EXACT_BINDING');
 // Burn the source-review attempt synchronously, including a later mismatch.
 used.add(collection);
 const evidence={...currentEvidence,firstEpochInstallBinding:b,firstEpochInstallEvidence:collection.firstEpochInstallEvidence};
 // The virgin snapshot is an expected checkpoint derived only from genuine
 // fresh server-time catalog evidence, not a claim that raw history was read.
 // The locked checkpoint in the rollback-only review SQL must still verify null.
 const cat=collection.firstEpochInstallEvidence?.catalog;
 need(cat?.H0===true&&cat.noPermit===true&&cat.noLease===true&&cat.noRuntime===true&&cat.read_only===true&&
   cat.targetVerified===true&&sha(canonical(cat))===b.catalogReceiptSha256&&
   typeof cat.observedAt==='string'&&Number.isFinite(Date.parse(cat.observedAt))&&new Date(cat.observedAt).toISOString()===cat.observedAt&&
   Date.parse(cat.observedAt)<=now&&now-Date.parse(cat.observedAt)<=90000,'VIRGIN_CATALOG');
 const expectedSnapshot=Object.freeze({authorityEpoch:'1',prior:null,expiredAttempt:null,observedAt:cat.observedAt});
 need(snapshot===undefined||canonical(snapshot)===canonical(expectedSnapshot),'SNAPSHOT_NOT_COLLECTED');
 const signed=reviewEpochSignedProtectedHandoff(envelope,claimed,context,evidence,handoff,expectedSnapshot,candidateSql,consumed,now);
 need(signed.firstEpochInstallChain&&canonical(signed.firstEpochInstallChain)===canonical(collection.chain),'CHAIN_DRIFT');
 const plan=sealEpochExecutionReview(signed,context.runId);
 const binding=Object.freeze({intentSha256:claimed,runId:context.runId,installChainSha256:sha(canonical(collection.chain)),catalogQuerySha256:collection.catalogQuerySha256,catalogReceiptSha256:b.catalogReceiptSha256,reviewPlanSha256:plan.bindingSha256,challengeSha256:signed.challengeSha256});
 const result=Object.freeze({classification:'FIRST_EPOCH_COLLECTED_SIGNED_SEAL_REVIEW_ONLY',binding,bindingSha256:sha(canonical(binding)),plan,canIssue:false,canRegister:false,canStart:false});
 collectedRollbackSql.set(result,signed.rendered.sql);return result;
}

// Extraction is still a rollback-only review; it grants no authority. One use.
export function consumeCollectedFirstEpochRollbackSql(seal){
 need(collectedRollbackSql.has(seal),'ROLLBACK_SQL_PROVENANCE');
 const sql=collectedRollbackSql.get(seal);collectedRollbackSql.delete(seal);
 need(sha(sql)===seal.plan.binding.reviewSqlSha256,'ROLLBACK_SQL_DIGEST');return sql;
}
