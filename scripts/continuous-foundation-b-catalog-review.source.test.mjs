import test from 'node:test';import assert from 'node:assert/strict';import{readFileSync}from'node:fs';import{createHash}from'node:crypto';import{bindFullBEpochCatalogForFoundation}from'./continuous-foundation-b-catalog-review.mjs';
const h=s=>createHash('sha256').update(s).digest('hex');
const frame=readFileSync(process.env.B_FULL_CATALOG_REVIEW_FRAME,'utf8');
test('exact full B catalog supplement binds immutable bytes and all non-read-only witnesses',()=>{
 const p=bindFullBEpochCatalogForFoundation(frame);
 assert.equal(p.frameSha,h(frame));assert.equal(p.predicateSha256,h(p.atomicPredicate));assert.equal(p.canInstall,false);assert.equal(p.canStart,false);
 assert.match(p.atomicPredicate,/epoch_full_postinstall_review-'read_only'/);assert.match(p.atomicPredicate,/"epoch_function_exact_count":16/);assert.match(p.atomicPredicate,/"epoch_table_owner_acl_count":4/);assert.match(p.atomicPredicate,/"narrow_ledger_edges_exact":true/);assert.match(p.atomicPredicate,/"ordinary_no_raw_epoch":true/);assert.match(p.atomicPredicate,/"immutable_epoch_triggers":4/);assert.doesNotMatch(p.atomicPredicate,/;|\bBEGIN\b|\bROLLBACK\b/);
 assert.throws(()=>bindFullBEpochCatalogForFoundation(frame+' '));assert.throws(()=>bindFullBEpochCatalogForFoundation(frame.replace('history_empty','history_ignore')));
});
