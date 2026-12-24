import{createHash}from'node:crypto';
const sha=s=>createHash('sha256').update(s).digest('hex');
const plain=r=>r!==null&&typeof r==='object'&&Object.getPrototypeOf(r)===Object.prototype;
const exact=(r,k)=>plain(r)&&Object.keys(r).sort().join(',')===k.slice().sort().join(',');
const pins=Object.freeze({
 foundationPre:['fb9dc71dd42ab039fd59db51aeaa7a12fae7992aacef649a2f7a3f9bed4cb84b','1a818e2f0f22bba769cebf281ce8050f49b481969429f2c3666972bd60b76422','fresh_core_preflight'],
 foundationPost:['cce7d20a5f3526189d50dad22301d907615004b37159ad948efb33d50345d85f','5be49a8bb68da0b1d86d8ca937957a8c381853e2b67877d25219e9c080d2c32a','fresh_core_postflight'],
 industryPre:['cdb1a01101ebc8d0da04fe545dc180acf8a2538adc5137dfeaeaf2e78bda257b','c8ed5327f99af36a21826772983786500c825d802965a406046b4e54215a9179','industry_foundation_preflight'],
 industryPost:['6afbdd9b29682ccdc039bac41f8f63859301068de24ae1474a7d3e0fc1fab0dc','8e43c2d96800de8895275bf0d943cce5e5b5c1337183c0eb85d4f5926b70946b','industry_foundation_postflight']
});
const tables=['world_v2.industry_source_admission','world_v2.postwar_industry_original','world_v2.postwar_industry_original_revocation','world_v2.runtime_opening_admission','world_v2.world_head','world_v2.world_writer_lease','world_v2.command_submission','world_v2.command_queue','world_v2.command_receipt'];
const roles=['world_v2_industry_source_owner','world_v2_industry_source_publisher','world_v2_industry_source_reader'];
const bools=(r,keys)=>exact(r,keys)&&keys.every(k=>r[k]===true);
function check(kind,r){
 if(kind==='foundationPre')return bools(r,['read_only','h0','tables_absent','functions_absent','epoch_bridge_present']);
 if(kind==='foundationPost')return exact(r,['read_only','h0','tables_count','function_bodies_count','function_acl_owner_and_definer_count','tables_rls_and_raw_acl','all_empty'])&&r.read_only===true&&r.h0===true&&r.tables_count===17&&r.function_bodies_count===27&&r.function_acl_owner_and_definer_count===27&&r.tables_rls_and_raw_acl===true&&r.all_empty===true;
 if(kind==='industryPre')return exact(r,['read_only','h0','prerequisite_tables','target_tables_absent','target_functions_absent','fixed_roles','fence_owner_exists','fence_owner_safe','owner_can_create'])&&r.read_only===true&&r.h0===true&&bools(r.prerequisite_tables,tables)&&bools(r.fixed_roles,roles)&&r.target_tables_absent===true&&r.target_functions_absent===true&&r.owner_can_create===false&&typeof r.fence_owner_exists==='boolean'&&r.fence_owner_safe===r.fence_owner_exists;
 if(kind==='industryPost')return exact(r,['read_only','h0','function_exact_count','function_acl_count','table_exact_count','fixed_roles_safe','owner_create_revoked','new_business_tables_empty','fence_seed_exact','fence_trigger_coverage'])&&r.read_only===true&&r.h0===true&&r.function_exact_count===12&&r.function_acl_count===12&&r.table_exact_count===4&&['fixed_roles_safe','owner_create_revoked','new_business_tables_empty','fence_seed_exact','fence_trigger_coverage'].every(k=>r[k]===true);
 return false;
}
/** Source-only review of the exact reviewed read-only SQL, NOT a network
 * transport or approval. Existing manual BEGIN READ ONLY/ROLLBACK remains
 * untouched. A single SELECT or WITH...SELECT is a single statement snapshot;
 * the management API request MUST separately carry read_only:true, and the
 * returned witness must prove transaction_read_only=on. API compatibility
 * itself is untested. Never transform any mutation or installer. */
export function sealCatalogReadReview(kind,reviewedTransaction,runId,intentSha256){
 const p=pins[kind];
 if(!p||typeof reviewedTransaction!=='string'||sha(reviewedTransaction)!==p[0]||typeof runId!=='string'||!/^[1-9][0-9]{0,15}$/.test(runId)||!/^[a-f0-9]{64}$/.test(intentSha256))throw Error('EXACT_REVIEWED_CATALOG_REQUIRED');
 const m=reviewedTransaction.match(/^BEGIN(?: TRANSACTION)? ISOLATION LEVEL REPEATABLE READ READ ONLY;\n([\s\S]*);\nROLLBACK;\n$/);
 if(!m||m[1].includes(';')||sha(m[1])!==p[1]||!(/^(SELECT|WITH)\b/i.test(m[1])))throw Error('SINGLE_EXACT_READ_REQUIRED');
 const binding=Object.freeze({kind,runId,intentSha256,transactionSha256:p[0],querySha256:p[1],rowAlias:p[2]});
 return Object.freeze({classification:'CATALOG_TRANSPORT_REVIEW_ONLY',binding,bindingSha256:sha(JSON.stringify(binding)),request:Object.freeze({query:m[1],read_only:true}),neverReplay:true,canInstall:false,canIssue:false,canStart:false});
}
export function classifyCatalogReadReview(plan,transcript){
 const b=plan?.binding,p=pins[b?.kind];
 if(plan?.classification!=='CATALOG_TRANSPORT_REVIEW_ONLY'||!p||plan.canInstall!==false||plan.neverReplay!==true||sha(JSON.stringify(b))!==plan.bindingSha256||b.transactionSha256!==p[0]||b.querySha256!==p[1]||b.rowAlias!==p[2]||sha(plan.request?.query??'')!==p[1]||plan.request.read_only!==true)throw Error('EXACT_REVIEW_PLAN_REQUIRED');
 if(!exact(transcript,['bindingSha256','querySha256','readOnlyRequested','outcome','rows'])||transcript.bindingSha256!==plan.bindingSha256||transcript.querySha256!==b.querySha256||transcript.readOnlyRequested!==true||!['HTTP_OK','HTTP_REJECTED','TRANSPORT_UNKNOWN'].includes(transcript.outcome))throw Error('EXACT_READBACK_TRANSCRIPT_REQUIRED');
 const r=transcript.outcome==='HTTP_OK'&&Array.isArray(transcript.rows)&&transcript.rows.length===1&&exact(transcript.rows[0],[b.rowAlias])?transcript.rows[0][b.rowAlias]:null;
 const ok=check(b.kind,r);
 return Object.freeze({classification:ok?'EXACT_CATALOG_READBACK_REVIEW_ONLY':'HOLD_UNKNOWN_OR_MISMATCH',exactCatalog:ok,requiresSeparateFenceRoleApproval:b.kind==='industryPre'&&ok&&r.fence_owner_exists===false,neverReplay:true,canInstall:false,canIssue:false,canStart:false});
}
