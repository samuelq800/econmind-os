import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {readFileSync} from 'node:fs';
import {canonical} from './season1-dual-admin-atomic-import.mjs';
import {renderNativeEpochInstallCandidate} from './preopen-epoch-install-review.mjs';
import {installPlanDigest,renderExactInstallPlan,runInstallOnce} from './preopen-epoch-install-native.mjs';
const candidate=readFileSync(process.env.EPOCH_REVIEW_CANDIDATE,'utf8');
const h=x=>createHash('sha256').update(x).digest('hex'),now=Date.parse('2026-12-25T00:00:00Z');
const install={purpose:'INSTALL_WORLD_SEASON1_NATIVE_PREOPEN_EPOCH_V2',osCommit:'a'.repeat(40),worldCommit:'b'.repeat(40),candidateSha256:h(candidate),admissionRef:'ADMISSION_'+'A'.repeat(64),capacitySha256:'c'.repeat(64),expiresAt:new Date(now+600000).toISOString(),protection:'a'.repeat(64)};
const m={install,worldReviewHead:'e'.repeat(40),priorLoginRunId:'100',priorLoginManifestSha256:'d'.repeat(64),planSha256:installPlanDigest(renderNativeEpochInstallCandidate(install,candidate,h(canonical(install)),now))};
const plan=()=>renderExactInstallPlan(m,h(canonical(m)),candidate,now);
const before={read_only:true,target:true,absent:true,empty:true,h0:true},after={read_only:true,target:true,exact_functions:true,isolated_owner:true,exact_v1_cutover:true,no_ticket:true,no_lease:true,h0:true};
test('strict one-shot consumes plan before first await, including concurrent callers',async()=>{
 const p=plan();let release;const gate=new Promise(r=>release=r);let pre=0,writes=0,post=0;
 const mock=async(sql,ro)=>{if(!ro){writes++;return []} if(sql.includes(' as absent')){pre++;await gate;return [before]}post++;return [after]};
 const a=runInstallOnce(p,mock),b=runInstallOnce(p,mock);const results=Promise.allSettled([a,b]);release();
 const r=await results;console.log('ISOLATED_CONCURRENT_MOCK_COUNTS',JSON.stringify({pre,writes,post}));assert.equal(pre,1);assert.equal(writes,1);assert.equal(post,1);assert.equal(r.filter(x=>x.status==='fulfilled').length,1);
});
test('failed preflight also consumes sealed run, no manual retry',async()=>{
 const p=plan();let calls=0;const mock=async()=>{calls++;return [{...before,absent:false}]};
 await assert.rejects(runInstallOnce(p,mock));await assert.rejects(runInstallOnce(p,mock));assert.equal(calls,1);
});
