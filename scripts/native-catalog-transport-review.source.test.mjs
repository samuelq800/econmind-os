import {readFileSync}from'node:fs';import test from'node:test';import assert from'node:assert/strict';
import{sealCatalogReadReview,classifyCatalogReadReview}from'./native-catalog-transport-review.mjs';
const runId='12345678',intent='a'.repeat(64),fixtures=JSON.parse(readFileSync(new URL('native-catalog-transport-review.fixtures.json',import.meta.url),'utf8')),r=k=>fixtures[k];
const plans=Object.fromEntries(['foundationPre','foundationPost','industryPre','industryPost'].map(k=>[k,sealCatalogReadReview(k,r(k),runId,intent)]));
const tableNames=['world_v2.industry_source_admission','world_v2.postwar_industry_original','world_v2.postwar_industry_original_revocation','world_v2.runtime_opening_admission','world_v2.world_head','world_v2.world_writer_lease','world_v2.command_submission','world_v2.command_queue','world_v2.command_receipt'];
const roleNames=['world_v2_industry_source_owner','world_v2_industry_source_publisher','world_v2_industry_source_reader'];
const valid={
 foundationPre:{read_only:true,h0:true,tables_absent:true,functions_absent:true,epoch_bridge_present:true},
 foundationPost:{read_only:true,h0:true,tables_count:17,function_bodies_count:27,function_acl_owner_and_definer_count:27,tables_rls_and_raw_acl:true,all_empty:true},
 industryPre:{read_only:true,h0:true,prerequisite_tables:Object.fromEntries(tableNames.map(t=>[t,true])),target_tables_absent:true,target_functions_absent:true,fixed_roles:Object.fromEntries(roleNames.map(t=>[t,true])),fence_owner_exists:false,fence_owner_safe:false,owner_can_create:false},
 industryPost:{read_only:true,h0:true,function_exact_count:12,function_acl_count:12,table_exact_count:4,fixed_roles_safe:true,owner_create_revoked:true,new_business_tables_empty:true,fence_seed_exact:true,fence_trigger_coverage:true}
};
const t=(p,body)=>({bindingSha256:p.bindingSha256,querySha256:p.binding.querySha256,readOnlyRequested:true,outcome:'HTTP_OK',rows:[{[p.binding.rowAlias]:body}]});
test('four exact source frames only, never installation or dispatch',()=>{
 for(const[k,p]of Object.entries(plans)){
  assert.equal(p.request.read_only,true);assert.equal(p.canInstall,false);assert.equal(p.canStart,false);assert.doesNotMatch(p.request.query,/;/);
  assert.throws(()=>sealCatalogReadReview(k,r(k)+'\n',runId,intent),/EXACT_REVIEWED/);
  assert.throws(()=>sealCatalogReadReview(k,r(k).replace('READ ONLY','READ WRITE'),runId,intent),/EXACT_REVIEWED/);
 }
 assert.throws(()=>sealCatalogReadReview('foundationPre',r('industryPre'),runId,intent),/EXACT_REVIEWED/);
});
test('strict exact booleans/counts; duplicate/missing/nested/extra rows and transport unknown never authorize',()=>{
 for(const [k,p]of Object.entries(plans)){
  const x=t(p,valid[k]);assert.equal(classifyCatalogReadReview(p,x).exactCatalog,true);
  for(const rows of [[],[x.rows[0],x.rows[0]],[[x.rows[0]]],[{...x.rows[0],extra:1}],[{[p.binding.rowAlias]:{...valid[k],read_only:'true'}}],[{[p.binding.rowAlias]:{...valid[k],extra:true}}]])assert.equal(classifyCatalogReadReview(p,{...x,rows}).exactCatalog,false);
  assert.equal(classifyCatalogReadReview(p,{...x,outcome:'TRANSPORT_UNKNOWN'}).exactCatalog,false);
  assert.throws(()=>classifyCatalogReadReview(p,{...x,readOnlyRequested:false}),/EXACT_READBACK/);
 }
 assert.equal(classifyCatalogReadReview(plans.industryPre,t(plans.industryPre,valid.industryPre)).requiresSeparateFenceRoleApproval,true);
 assert.equal(classifyCatalogReadReview(plans.foundationPost,t(plans.foundationPost,{...valid.foundationPost,tables_count:'17'})).exactCatalog,false);
});
