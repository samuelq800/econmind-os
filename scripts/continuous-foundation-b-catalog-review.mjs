/** Source-only C foundation guard supplement. These exact B full-catalog
 * predicates are for atomic pre/post inspection, never standalone authority. */
import {createHash} from 'node:crypto';
const sha=s=>createHash('sha256').update(s).digest('hex');
const frameSha='c6fbcef1c2979bae99821afa0dc4977b93c33470f97b64d0f67b1db5528b09ad';
const querySha='ffe11f4118e619c2242f4833d2abf3567ec90b06dda3a359711492a5a920f8bb';
const expected=Object.freeze({h0:true,epoch_function_exact_count:16,epoch_function_acl_count:16,old_scope_exact_grants_count:2,scope_owner_membership_restored_count:2,epoch_table_owner_acl_count:4,permit_column_acl_exact:true,history_columns_no_extra:true,ordinary_no_raw_epoch:true,narrow_ledger_edges_exact:true,owner_isolated:true,immutable_epoch_triggers:4,cutover_exact:true,history_empty:true,runtime_empty:true});
const lit=s=>"'"+s.replaceAll("'","''")+"'";
export function bindFullBEpochCatalogForFoundation(frame){
 if(typeof frame!=='string'||sha(frame)!==frameSha)throw Error('C_FULL_B_EXACT_FRAME');
 const m=frame.match(/^BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;\n([\s\S]*);\nROLLBACK;\n$/);
 if(!m||m[1].includes(';')||sha(m[1])!==querySha||!/^WITH\b/.test(m[1]))throw Error('C_FULL_B_EXACT_QUERY');
 // During an independently approved atomic DDL transaction read_only is OFF;
 // retain all B catalog invariants and strip only the read-only indicator.
 // Native preflight/reconciliation still separately require SQL witnesses
 // transaction_read_only=on and correct target.
 const atomicPredicate="(select epoch_full_postinstall_review-'read_only' from ("+m[1]+") bfull) = "+lit(JSON.stringify(expected))+"::jsonb";
 return Object.freeze({classification:'C_FULL_B_CATALOG_GUARD_REVIEW_ONLY',frameSha,querySha,atomicPredicate,predicateSha256:sha(atomicPredicate),canInstall:false,canStart:false,canIssue:false});
}

// Non-superuser postgres cannot read the raw V1/V2 registration/fact tables.
// The independently pinned full source is checked before removing precisely
// the unavailable history field. Never grant raw ACL; retain the separate
// native B receipt, H0, no ticket/no lease and runtime guards.
export function bindScopedBEpochCatalogForFoundation(frame){
 const full=bindFullBEpochCatalogForFoundation(frame);
 const m=frame.match(/^BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;\n([\s\S]*);\nROLLBACK;\n$/);
 const history=m[1].match(/^ 'history_empty',[^\n]+\n/gm);
 if(history?.length!==1)throw Error('C_B_HISTORY_FIELD');
 const query=m[1].replace(history[0],'');
 const scoped={...expected};delete scoped.history_empty;
 const atomicPredicate="(select epoch_full_postinstall_review-'read_only' from ("+query+") bfull) = "+lit(JSON.stringify(scoped))+"::jsonb";
 return Object.freeze({classification:'C_SCOPED_B_CATALOG_GUARD_REVIEW_ONLY',frameSha:full.frameSha,querySha:sha(query),atomicPredicate,predicateSha256:sha(atomicPredicate),rawHistoryRead:false,canInstall:false,canStart:false,canIssue:false});
}

// Existing narrow locked RPC: first-epoch empty/no expired attempt witness.
// Never include it in a Management read-only query or use it for recovery.
export const firstEpochCheckpointPredicate="(WITH ck AS MATERIALIZED (SELECT world_v2.review_preopen_epoch_issuer_checkpoint('WORLD_POSTWAR_GCU_OPENING_20261029_V1',1) AS j) SELECT coalesce((SELECT count(*) FROM jsonb_object_keys(j))=4 AND j->>'authorityEpoch'='1' AND j->'prior'='null'::jsonb AND j->'expiredAttempt'='null'::jsonb AND jsonb_typeof(j->'observedAt')='string',false) FROM ck)";
