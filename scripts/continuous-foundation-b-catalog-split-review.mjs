/** Exact B catalog-only supplement for C. No raw history table reads, no
 * new privilege, and no installation/issuance/start authority. The locked
 * checkpoint is a distinct existing narrow RPC for the atomic transaction,
 * never a Management read_only request. */
import{createHash}from'node:crypto';
const sha=s=>createHash('sha256').update(s).digest('hex');
const frameSha='c6fbcef1c2979bae99821afa0dc4977b93c33470f97b64d0f67b1db5528b09ad';
const querySha='ffe11f4118e619c2242f4833d2abf3567ec90b06dda3a359711492a5a920f8bb';
const expected=Object.freeze({epoch_function_exact_count:16,epoch_function_acl_count:16,old_scope_exact_grants_count:2,scope_owner_membership_restored_count:2,epoch_table_owner_acl_count:4,permit_column_acl_exact:true,history_columns_no_extra:true,ordinary_no_raw_epoch:true,narrow_ledger_edges_exact:true,owner_isolated:true,immutable_epoch_triggers:4,cutover_exact:true});
const lit=s=>"'"+s.replaceAll("'","''")+"'";
export function splitFullBEpochCatalogForFoundation(frame){
 if(typeof frame!=='string'||sha(frame)!==frameSha)throw Error('C_B_SPLIT_EXACT_FRAME');
 const m=frame.match(/^BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;\n([\s\S]*);\nROLLBACK;\n$/);
 if(!m||sha(m[1])!==querySha||m[1].includes(';'))throw Error('C_B_SPLIT_EXACT_QUERY');
 let q=m[1];
 // Exact original source digest precedes the three explicitly scoped removals.
 // Raw H0/runtime/ticket/lease stay covered by C's existing target/baseline;
 // private V2 registration state is checked under the existing locked RPC.
 for(const k of ['h0','history_empty','runtime_empty']){
 const re=new RegExp("^ +?'"+k+"',[^\\n]+\\n",'gm');
 const hits=[...q.matchAll(re)];if(hits.length!==1)throw Error('C_B_SPLIT_FIELD_'+k);
 q=q.replace(re,'');
 }
 q=q.replace(/,\n\) AS epoch_full_postinstall_review;?$/,'\n) AS epoch_full_postinstall_review');
 if(q===m[1]||q.includes("'history_empty'")||q.includes("'runtime_empty'")||q.includes("'h0'")||/SELECT FROM world_v2\./i.test(q)||!q.endsWith(') AS epoch_full_postinstall_review'))throw Error('C_B_SPLIT_UNEXPECTED_RAW_QUERY');
 const catalogPredicate="(select epoch_full_postinstall_review-'read_only' from ("+q+") bcat) = "+lit(JSON.stringify(expected))+"::jsonb";
 const firstCheckpointPredicate="(WITH ck AS MATERIALIZED (SELECT world_v2.review_preopen_epoch_issuer_checkpoint('WORLD_POSTWAR_GCU_OPENING_20261029_V1',1) AS j) SELECT coalesce((SELECT count(*) FROM jsonb_object_keys(j))=4 AND j->>'authorityEpoch'='1' AND j->'prior'='null'::jsonb AND j->'expiredAttempt'='null'::jsonb AND jsonb_typeof(j->'observedAt')='string',false) FROM ck)";
 return Object.freeze({classification:'C_B_CATALOG_SPLIT_REVIEW_ONLY',frameSha,querySha,catalogQuery:q,catalogSha256:sha(q),catalogPredicate,catalogPredicateSha256:sha(catalogPredicate),firstCheckpointPredicate,checkpointPredicateSha256:sha(firstCheckpointPredicate),canInstall:false,canIssue:false,canStart:false,requiresExistingBaseline:true,requiresIndependentNativeBReceipt:true,requiresAtomicReadCommittedCheckpoint:true,readOnlyCheckpointForbidden:true});
}
