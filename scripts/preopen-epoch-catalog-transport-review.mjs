import {createHash} from 'node:crypto';
const sha=s=>createHash('sha256').update(s).digest('hex');
const exact=(r,keys)=>r!==null&&typeof r==='object'&&Object.getPrototypeOf(r)===Object.prototype&&Object.keys(r).sort().join(',')===keys.slice().sort().join(',');
const pins=Object.freeze({
 pre:Object.freeze({frame:'040dfa4918405b1103365ea57b4a8b68956ba826257128408e7011d55b6785cc',query:'43c2cbddfc521cf6428c760874d1366beb9bd64df2d7e7f3e6de48bdf9355386',alias:'epoch_install_baseline_review',counts:Object.freeze({legacy_function_exact_count:12,legacy_function_acl_count:12,old_scope_owner_baseline_count:2,fixed_login_count:4,legacy_table_owner_count:7,legacy_immutable_count:2}),bools:Object.freeze(['read_only','h0','old_preopen_owner_isolated','legacy_empty','runtime_empty','epoch_targets_absent'])}),
 post:Object.freeze({frame:'c6fbcef1c2979bae99821afa0dc4977b93c33470f97b64d0f67b1db5528b09ad',query:'ffe11f4118e619c2242f4833d2abf3567ec90b06dda3a359711492a5a920f8bb',alias:'epoch_full_postinstall_review',counts:Object.freeze({epoch_function_exact_count:16,epoch_function_acl_count:16,old_scope_exact_grants_count:2,scope_owner_membership_restored_count:2,epoch_table_owner_acl_count:4,immutable_epoch_triggers:4}),bools:Object.freeze(['read_only','h0','permit_column_acl_exact','history_columns_no_extra','ordinary_no_raw_epoch','narrow_ledger_edges_exact','owner_isolated','cutover_exact','history_empty','runtime_empty'])})
});
/** Exact source-only, one read-only catalog statement; no transport or install authority.
 * Run/intent pinning is a local review binding, not trusted native approval or target identity.
 * The protected native route must independently verify the real production identity. */
export function sealEpochCatalogRead(kind,frame,runId,intentSha256){
 const p=pins[kind];
 if(!p||typeof frame!=='string'||sha(frame)!==p.frame||typeof runId!=='string'||!/^[1-9][0-9]{0,15}$/.test(runId)||typeof intentSha256!=='string'||!/^[a-f0-9]{64}$/.test(intentSha256))throw Error('EXACT_B_CATALOG_REQUIRED');
 const m=frame.match(/^BEGIN(?: TRANSACTION)? ISOLATION LEVEL REPEATABLE READ READ ONLY;\n([\s\S]*);\nROLLBACK;\n$/);
 if(!m||m[1].includes(';')||!/^WITH\b/.test(m[1])||sha(m[1])!==p.query)throw Error('EXACT_B_READ_REQUIRED');
 const binding=Object.freeze({kind,runId,intentSha256,frameSha256:p.frame,querySha256:p.query,rowAlias:p.alias});
 return Object.freeze({classification:'B_EPOCH_CATALOG_READ_ONLY_REVIEW',binding,bindingSha256:sha(JSON.stringify(binding)),request:Object.freeze({query:m[1],read_only:true}),neverReplay:true,canInstall:false,canIssue:false,canStart:false});
}
export function classifyEpochCatalogRead(plan,transcript){
 const b=plan?.binding,p=pins[b?.kind];
 if(plan?.classification!=='B_EPOCH_CATALOG_READ_ONLY_REVIEW'||!p||!exact(b,['kind','runId','intentSha256','frameSha256','querySha256','rowAlias'])||!/^[1-9][0-9]{0,15}$/.test(b.runId)||!/^[a-f0-9]{64}$/.test(b.intentSha256)||sha(JSON.stringify(b))!==plan.bindingSha256||b.frameSha256!==p.frame||b.querySha256!==p.query||b.rowAlias!==p.alias||!exact(plan.request,['query','read_only'])||typeof plan.request.query!=='string'||sha(plan.request.query)!==p.query||plan.request.read_only!==true||plan.neverReplay!==true||plan.canInstall!==false||plan.canIssue!==false||plan.canStart!==false)throw Error('EXACT_B_READ_PLAN_REQUIRED');
 if(!exact(transcript,['bindingSha256','querySha256','readOnlyRequested','outcome','rows'])||transcript.bindingSha256!==plan.bindingSha256||transcript.querySha256!==p.query||transcript.readOnlyRequested!==true||!['HTTP_OK','HTTP_REJECTED','TRANSPORT_UNKNOWN'].includes(transcript.outcome))throw Error('EXACT_B_READ_TRANSCRIPT_REQUIRED');
 const r=transcript.outcome==='HTTP_OK'&&Array.isArray(transcript.rows)&&transcript.rows.length===1&&exact(transcript.rows[0],[p.alias])?transcript.rows[0][p.alias]:null;
 const exactCatalog=exact(r,[...Object.keys(p.counts),...p.bools])&&Object.entries(p.counts).every(([k,v])=>r[k]===v)&&p.bools.every(k=>r[k]===true);
 return Object.freeze({classification:exactCatalog?'EXACT_CATALOG_WITNESS_ONLY':'HOLD_UNKNOWN_OR_MISMATCH',exactCatalog,neverReplay:true,canInstall:false,canIssue:false,canStart:false,productionIdentityVerified:false});
}
