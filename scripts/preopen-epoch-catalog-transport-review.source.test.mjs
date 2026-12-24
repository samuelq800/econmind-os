import test from 'node:test';import assert from 'node:assert/strict';import{readFileSync}from'node:fs';
import{reviewEpochInstallBaseline}from'./preopen-epoch-baseline-catalog-review.mjs';import{reviewFullEpochPostinstall}from'./preopen-epoch-full-postinstall-review.mjs';import{sealEpochCatalogRead,classifyEpochCatalogRead}from'./preopen-epoch-catalog-transport-review.mjs';
const legacy=readFileSync(process.env.EPOCH_REVIEW_LEGACY??new URL('registered-preopen.sql',import.meta.url),'utf8'),candidate=readFileSync(process.env.EPOCH_REVIEW_CANDIDATE??new URL('preopen-epoch-owner-review-candidate.sql',import.meta.url),'utf8');
const pre=reviewEpochInstallBaseline({legacy,candidate}),post=reviewFullEpochPostinstall({legacy,candidate});
const okPre={read_only:true,h0:true,legacy_function_exact_count:12,legacy_function_acl_count:12,old_scope_owner_baseline_count:2,fixed_login_count:4,old_preopen_owner_isolated:true,legacy_table_owner_count:7,legacy_empty:true,runtime_empty:true,legacy_immutable_count:2,epoch_targets_absent:true};
const okPost={read_only:true,h0:true,epoch_function_exact_count:16,epoch_function_acl_count:16,old_scope_exact_grants_count:2,scope_owner_membership_restored_count:2,epoch_table_owner_acl_count:4,permit_column_acl_exact:true,history_columns_no_extra:true,ordinary_no_raw_epoch:true,narrow_ledger_edges_exact:true,owner_isolated:true,immutable_epoch_triggers:4,cutover_exact:true,history_empty:true,runtime_empty:true};
for(const [kind,p,row] of [['pre',pre,okPre],['post',post,okPost]])test(kind+' exact source and strict catalog witness',()=>{
 const plan=sealEpochCatalogRead(kind,p.readOnlySql,'123','a'.repeat(64));
 assert.equal(plan.request.read_only,true);assert.doesNotMatch(plan.request.query,/BEGIN|ROLLBACK|;/i);
 const t={bindingSha256:plan.bindingSha256,querySha256:plan.binding.querySha256,readOnlyRequested:true,outcome:'HTTP_OK',rows:[{[plan.binding.rowAlias]:row}]};
 assert.deepEqual(classifyEpochCatalogRead(plan,t),{classification:'EXACT_CATALOG_WITNESS_ONLY',exactCatalog:true,neverReplay:true,canInstall:false,canIssue:false,canStart:false,productionIdentityVerified:false});
 for(const r of [{...row,read_only:false},{...row,h0:'true'},{...row,extra:true},Object.fromEntries(Object.entries(row).slice(1)),{...row,[Object.keys(row).find(k=>typeof row[k]==='number')]:String(Object.values(row).find(v=>typeof v==='number'))}])assert.equal(classifyEpochCatalogRead(plan,{...t,rows:[{[plan.binding.rowAlias]:r}]}).exactCatalog,false);
 for(const result of [{...t,outcome:'HTTP_REJECTED'},{...t,outcome:'TRANSPORT_UNKNOWN'},{...t,rows:[]},{...t,rows:[...t.rows,...t.rows]}])assert.equal(classifyEpochCatalogRead(plan,result).exactCatalog,false);
 assert.throws(()=>classifyEpochCatalogRead(plan,{...t,bindingSha256:'b'.repeat(64)}));assert.throws(()=>classifyEpochCatalogRead({...plan,request:{...plan.request,read_only:false}},t));assert.throws(()=>sealEpochCatalogRead(kind,p.readOnlySql+' ','123','a'.repeat(64)));
});
