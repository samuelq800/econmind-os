import{readFileSync}from'node:fs';import test from'node:test';import assert from'node:assert/strict';import{reviewFullEpochPostinstall}from'./preopen-epoch-full-postinstall-review.mjs';
import{resolve}from'node:path';const root=process.env.PREOPEN_BASELINE_FIXTURE_DIR;if(!root)throw Error('EXACT_BASELINE_FIXTURE_DIR_REQUIRED');const legacy=readFileSync(resolve(root,'registered-preopen.sql'),'utf8'),candidate=readFileSync(resolve(root,'preopen-epoch-owner-review-candidate.sql'),'utf8');
test('exact reviewed sources pin all 16 bodies, never install/issue',()=>{
 const p=reviewFullEpochPostinstall({legacy,candidate});assert.equal(p.functions.length,16);assert.equal(p.canInstall,false);assert.equal(p.canIssue,false);assert.equal(p.canStart,false);assert.match(p.readOnlySql,/READ ONLY/);assert.doesNotMatch(p.readOnlySql,/CREATE TABLE|CREATE ROLE|INSERT INTO/i);assert.throws(()=>reviewFullEpochPostinstall({legacy,candidate:candidate+' '}),/EXACT_EPOCH/);
});
