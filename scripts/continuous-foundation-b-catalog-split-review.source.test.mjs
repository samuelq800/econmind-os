import test from'node:test';import assert from'node:assert/strict';import{readFileSync}from'node:fs';import{splitFullBEpochCatalogForFoundation}from'./continuous-foundation-b-catalog-split-review.mjs';
const frame=readFileSync(process.env.B_FULL_CATALOG_REVIEW_FRAME,'utf8');
test('exact full source yields no raw history catalog query and separates existing locked checkpoint',()=>{
 const p=splitFullBEpochCatalogForFoundation(frame);assert.equal(p.canInstall,false);assert.equal(p.canIssue,false);assert.equal(p.readOnlyCheckpointForbidden,true);
 assert.equal(p.catalogSha256,'2b8d03382775f6f12905056f1675563537a62e059252a73b369cdfa49fdbe4f2');
 assert.doesNotMatch(p.catalogQuery,/SELECT FROM world_v2\.|(?<!')world_v2\.review_preopen_epoch_issuer_checkpoint\(/i);
 assert.match(p.catalogPredicate,/"epoch_function_exact_count":16/);assert.match(p.catalogPredicate,/"epoch_table_owner_acl_count":4/);
 assert.match(p.firstCheckpointPredicate,/review_preopen_epoch_issuer_checkpoint\('WORLD_POSTWAR_GCU_OPENING_20261029_V1',1\)/);
 assert.match(p.firstCheckpointPredicate,/jsonb_object_keys/);assert.match(p.firstCheckpointPredicate,/'prior'='null'::jsonb/);assert.match(p.firstCheckpointPredicate,/'expiredAttempt'='null'::jsonb/);
 assert.throws(()=>splitFullBEpochCatalogForFoundation(frame+' '));assert.throws(()=>splitFullBEpochCatalogForFoundation(frame.replace('history_empty','skip_history')));
});
