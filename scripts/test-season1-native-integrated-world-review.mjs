import assert from 'node:assert/strict';
import test from 'node:test';
import {FIXED} from './season1-dual-admin-atomic-import.mjs';
import {integrated,verifyIntegratedWorldC,worldEvidenceRoute} from './season1-native-integrated-world-review.mjs';
const main='a'.repeat(40),merged='b'.repeat(40),repo='/repos/samuelq800/econmind-os-world-simulation';
function fixture(){
 const p={merged:true,base:{ref:'main'},head:{sha:integrated.head},merge_commit_sha:merged};
 const head={sha:integrated.head,tree:{sha:integrated.tree},parents:[{sha:integrated.sourceMerge}]};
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
  if(route.includes('/actions/runs?'))return ci;
  if(route===repo+'/compare/'+merged+'...'+main)return ancestor;
  throw Error('unexpected route '+route);
 };
 return {p,head,orig,reviews,ci,ancestor,get};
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
