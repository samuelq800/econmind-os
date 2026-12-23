import assert from 'node:assert/strict';
import test from 'node:test';
import {FIXED} from './season1-dual-admin-atomic-import.mjs';
import {integrated,verifyIntegratedWorldC,worldEvidenceRoute} from './season1-native-integrated-world-review.mjs';
const main='a'.repeat(40),merged=integrated.normalMerge,repo='/repos/samuelq800/econmind-os-world-simulation';
function fixture(){
 const p={merged:true,base:{ref:'main'},head:{sha:integrated.head},merge_commit_sha:merged};
 const head={sha:integrated.head,tree:{sha:integrated.tree},parents:[{sha:integrated.schemaFix},{sha:integrated.normalBase}]};
 const schemaFix={sha:integrated.schemaFix,tree:{sha:integrated.schemaFixTree},parents:[{sha:integrated.originalReview}]};
 const originalReview={sha:integrated.originalReview,tree:{sha:integrated.originalReviewTree},parents:[{sha:integrated.sourceMerge}]};
 const normalMerge={sha:integrated.normalMerge,tree:{sha:integrated.tree},parents:[{sha:integrated.normalBase}]};
 const orig={sha:integrated.sourceMerge,tree:{sha:integrated.sourceTree},parents:integrated.parents.map(sha=>({sha}))};
 const reviews=[{id:10,user:{id:FIXED.reviewerId},state:'APPROVED',commit_id:integrated.head}];
 const ci={workflow_runs:integrated.workflows.map((name,i)=>({name,id:i+1,head_sha:integrated.head,event:'pull_request',status:'completed',conclusion:'success'}))};
 const ancestor={behind_by:0,status:'ahead'};
 const get=async route=>{
  assert.ok(worldEvidenceRoute(route),route);
  if(route===repo+'/pulls/281')return p;
  if(route.endsWith('/reviews?per_page=100'))return reviews;
  if(route===repo+'/git/commits/'+integrated.head)return head;
  if(route===repo+'/git/commits/'+integrated.sourceMerge)return orig;
  if(route===repo+'/git/commits/'+integrated.schemaFix)return schemaFix;
  if(route===repo+'/git/commits/'+integrated.originalReview)return originalReview;
  if(route===repo+'/git/commits/'+integrated.normalMerge)return normalMerge;
  if(route.includes('/actions/runs?'))return ci;
  if(route===repo+'/compare/'+merged+'...'+main)return ancestor;
  throw Error('unexpected route '+route);
 };
 return {p,head,orig,schemaFix,originalReview,normalMerge,reviews,ci,ancestor,get};
}
test('only exact integrated review with all checks, immutable source parents, normal main ancestry qualifies',async()=>{
 const f=fixture();assert.equal(await verifyIntegratedWorldC({worldCommit:main},f.get),true);
 f.p.merged=false;assert.equal(await verifyIntegratedWorldC({worldCommit:main},f.get),false);
 f.p.merged=true;f.p.head.sha='c'.repeat(40);await assert.rejects(verifyIntegratedWorldC({worldCommit:main},f.get),/EXACT_NORMAL_MERGE/);
});
test('wrong review, source blob tree, ancestry or partial/latest failing check never qualifies',async()=>{
 let f=fixture();f.reviews[0].commit_id='f'.repeat(40);await assert.rejects(verifyIntegratedWorldC({worldCommit:main},f.get),/INDEPENDENT_EXACT_APPROVAL/);
 f=fixture();f.reviews.push({id:11,user:{id:FIXED.reviewerId},state:'CHANGES_REQUESTED',commit_id:integrated.head});await assert.rejects(verifyIntegratedWorldC({worldCommit:main},f.get),/INDEPENDENT_EXACT_APPROVAL/);
 f=fixture();f.orig.parents.pop();await assert.rejects(verifyIntegratedWorldC({worldCommit:main},f.get),/EXACT_SOURCE_TREE_AND_PARENTS/);
 f=fixture();f.ancestor.behind_by=1;await assert.rejects(verifyIntegratedWorldC({worldCommit:main},f.get),/NORMAL_MERGE_ANCESTRY/);
 f=fixture();f.ci.workflow_runs.pop();await assert.rejects(verifyIntegratedWorldC({worldCommit:main},f.get),/EXACT_CHECKS_REQUIRED/);
 f=fixture();f.ci.workflow_runs.push({...f.ci.workflow_runs[0],id:999,conclusion:'failure'});await assert.rejects(verifyIntegratedWorldC({worldCommit:main},f.get),/EXACT_CHECKS_REQUIRED/);
});

test('pins both later review commits, exact normal squash tree and base, plus current 15 checks',async()=>{
 assert.equal(integrated.workflows.length,15);
 let f=fixture();f.p.merge_commit_sha='0'.repeat(40);await assert.rejects(verifyIntegratedWorldC({worldCommit:main},f.get),/EXACT_NORMAL_MERGE/);
 f=fixture();f.head.parents.reverse();await assert.rejects(verifyIntegratedWorldC({worldCommit:main},f.get),/EXACT_SOURCE_TREE_AND_PARENTS/);
 f=fixture();f.schemaFix.tree.sha='0'.repeat(40);await assert.rejects(verifyIntegratedWorldC({worldCommit:main},f.get),/EXACT_SOURCE_TREE_AND_PARENTS/);
 f=fixture();f.originalReview.parents[0].sha='0'.repeat(40);await assert.rejects(verifyIntegratedWorldC({worldCommit:main},f.get),/EXACT_SOURCE_TREE_AND_PARENTS/);
 f=fixture();f.normalMerge.tree.sha='0'.repeat(40);await assert.rejects(verifyIntegratedWorldC({worldCommit:main},f.get),/EXACT_SQUASH_TREE_AND_PARENT/);
 f=fixture();f.normalMerge.parents[0].sha='0'.repeat(40);await assert.rejects(verifyIntegratedWorldC({worldCommit:main},f.get),/EXACT_SQUASH_TREE_AND_PARENT/);
 for(const name of ['Season 1 fixed H0 review','Office connection contracts and client regressions']){
  f=fixture();f.ci.workflow_runs.splice(f.ci.workflow_runs.findIndex(x=>x.name===name),1);await assert.rejects(verifyIntegratedWorldC({worldCommit:main},f.get),/EXACT_CHECKS_REQUIRED/);
 }
 f=fixture();f.ci.workflow_runs.push({...f.ci.workflow_runs[0],id:999,status:'in_progress',conclusion:null});await assert.rejects(verifyIntegratedWorldC({worldCommit:main},f.get),/EXACT_CHECKS_REQUIRED/);
});
