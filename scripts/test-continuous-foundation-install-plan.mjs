import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {canonical} from './season1-dual-admin-atomic-import.mjs';
import {renderFreshFoundationNativeCandidate,classifyFoundationReadback} from './continuous-foundation-install-plan.mjs';
const root=process.env.WORLD_EPOCH_REVIEW_ROOT;
assert.ok(root,'exact World checkout required');
const dir=path.resolve(root,'docs/reviews/preopen-recovery-20261224');
const {readFoundationSources,renderContinuousEpochFoundationReview}=await import(pathToFileURL(path.join(dir,'continuous-epoch-foundation-renderer.mjs')));
const {reviewFreshContinuousFoundationCatalog}=await import(pathToFileURL(path.join(dir,'continuous-fresh-core-catalog-review.mjs')));
const inputs=readFoundationSources(root);
const {clock:clockHead,...parts}=inputs.parts;
const catalog=reviewFreshContinuousFoundationCatalog({...inputs.base,clockHead,...parts});
const foundationReviewSql=renderContinuousEpochFoundationReview(inputs).sql;
const bOwnerSql=readFileSync(path.join(dir,'preopen-epoch-owner-review-candidate.sql'),'utf8');
const now=Date.parse('2026-12-25T00:00:00Z');
const manifest={purpose:'INSTALL_WORLD_SEASON1_NATIVE_CONTINUOUS_FOUNDATION',osCommit:'a'.repeat(40),worldCommit:'b'.repeat(40),worldReviewHead:'c'.repeat(40),admissionRef:'ADMISSION_'+'D'.repeat(64),capacitySha256:'e'.repeat(64),protection:'f'.repeat(64),expiresAt:new Date(now+60000).toISOString(),priorEpochRunId:'123456',priorEpochManifestSha256:'1'.repeat(64)};
const h=x=>createHash('sha256').update(x).digest('hex');
const args={manifest,manifestSha256:h(canonical(manifest)),foundationReviewSql,preflight:catalog.preflight,postflight:catalog.postflight,bOwnerSql};
test('actual pinned 17/27 candidate with exact B, H0, target and atomic postcheck',()=>{
 const p=renderFreshFoundationNativeCandidate(args,now);
 assert.equal(p.canInstall,false);assert.equal(p.canStart,false);assert.equal(p.neverReplay,true);
 assert.match(p.sql,/begin isolation level read committed;/);
 assert.match(p.sql,/pg_advisory_xact_lock/);
 assert.match(p.sql,/C_FOUNDATION_ACTUAL_B_BASELINE_REQUIRED/);
 assert.match(p.sql,/C_FOUNDATION_ATOMIC_CATALOG_MISMATCH/);
 assert.doesNotMatch(p.sql,/CONTINUOUS_EPOCH_FOUNDATION_REVIEW_ONLY/);
 assert.match(p.sql,/commit;\n$/);
 assert.equal(p.sqlSha256,h(p.sql));assert.equal(p.readbackSha256,h(p.readback));
 assert.equal(p.precheck.includes(';'),false);assert.equal(p.readback.includes(';'),false);
 assert.equal(p.missingPrerequisites.length,4);
 console.log('C_SOURCE_NATIVE_CANDIDATE',p.sqlSha256,p.readbackSha256);
});
test('source, catalog and authorization-bound manifest tampering denied',()=>{
 for(const k of ['foundationReviewSql','preflight','postflight','bOwnerSql'])assert.throws(()=>renderFreshFoundationNativeCandidate({...args,[k]:args[k]+' '},now));
 for(const patch of [{purpose:'START'},{expiresAt:new Date(now-1).toISOString()},{priorEpochRunId:'0'},{worldReviewHead:'invalid'}]){
  const m={...manifest,...patch};assert.throws(()=>renderFreshFoundationNativeCandidate({...args,manifest:m,manifestSha256:h(canonical(m))},now),/MANIFEST/);
 }
 assert.throws(()=>renderFreshFoundationNativeCandidate({...args,manifestSha256:'0'.repeat(64)},now),/MANIFEST/);
});
test('readback exact 17/27 and empty, target B and H0 required; no replay/start',()=>{
 const p=renderFreshFoundationNativeCandidate(args,now);
 const r={read_only:true,target:true,baseline:true,exact_b:true,fresh_core_postflight:{read_only:true,h0:true,tables_count:17,function_bodies_count:27,function_acl_owner_and_definer_count:27,tables_rls_and_raw_acl:true,all_empty:true}};
 assert.equal(classifyFoundationReadback(p,[r]).exactInstalledH0,true);
 for(const k of ['read_only','target','baseline','exact_b'])assert.equal(classifyFoundationReadback(p,[{...r,[k]:false}]).exactInstalledH0,false);
 for(const [k,v] of Object.entries(r.fresh_core_postflight))assert.equal(classifyFoundationReadback(p,[{...r,fresh_core_postflight:{...r.fresh_core_postflight,[k]:typeof v==='boolean'?!v:v-1}}]).exactInstalledH0,false);
 assert.equal(classifyFoundationReadback(p,[r,r]).exactInstalledH0,false);
 assert.throws(()=>classifyFoundationReadback({...p,readback:p.readback+' '},[r]),/PLAN/);
});

