import assert from 'node:assert/strict';
import fs from 'node:fs';import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
const worldRoot=process.env.WORLD_C_REVIEW_ROOT;assert.ok(path.isAbsolute(worldRoot??''));
const {renderProtectedCSourceReview}=await import(pathToFileURL(path.join(worldRoot,'database/proposals/helpers/wrap-reviewed-c-source.mjs')).href);
const {renderFinanceSocialCapacityCompatible}=await import(pathToFileURL(path.join(worldRoot,'database/proposals/helpers/render-finance-social-capacity-compatible.mjs')).href);
import {bindCSourceInstall,validateCSourceInstallManifest,confirmation,reviewedC,readCSourceInstallManifest} from './season1-native-c-source-plan.mjs';
import {canonical} from './season1-dual-admin-atomic-import.mjs';
const h=x=>createHash('sha256').update(x).digest('hex');
const read=p=>fs.readFileSync(path.join(worldRoot,p),'utf8');
const now=Date.now(),raw=renderFinanceSocialCapacityCompatible(read('database/proposals/postwar-finance-social-source-publication.sql'),read('database/proposals/postwar-finance-social-chunked-opening-header.sql'),read('config/postwar-genesis/world-bc-capacity-codec-pins.v1.json')),wrapped=renderProtectedCSourceReview(reviewedC.sourceKind,raw);
assert.equal(h(wrapped),reviewedC.wrappedSqlSha256);
const m={schemaVersion:'season1-native-c-source-install-v1',purpose:confirmation,sourceKind:reviewedC.sourceKind,worldReviewHead:reviewedC.worldReviewHead,wrappedSqlSha256:h(wrapped),osCommit:'1'.repeat(40),worldCommit:'2'.repeat(40),sourceNativeRunId:'51081383307',admissionNativeRunId:'100',financeNativeRunId:'101',sourceAuthorizationSha256:'4577973b3cfcaf9b1337a0ff935418d4aaaffbc07707fab71356d40a235c7a0f',admissionManifestSha256:'3'.repeat(64),financeManifestSha256:'4'.repeat(64),capacityDigest:'5'.repeat(64),protection:'6'.repeat(64),admissionRef:'ADMISSION_'+'A'.repeat(64),expiresAt:new Date(now+300000).toISOString()};
assert.deepEqual(validateCSourceInstallManifest(m,now),m);
assert.deepEqual(readCSourceInstallManifest(canonical(m),h(canonical(m)),now),m);
const plan=bindCSourceInstall(wrapped,m,now);
assert.ok(plan.indexOf('NATIVE_C_SOURCE_ACTUAL_H0_REQUIRED')>plan.indexOf('GRANT CREATE ON SCHEMA world_v2 TO world_v2_social_source_owner'));
assert.ok(plan.indexOf('NATIVE_C_SOURCE_ACTUAL_H0_REQUIRED')<plan.indexOf('create function world_v2.finance_social_exact_chunked_opening_sha'));
assert.ok(plan.includes('NATIVE_C_SOURCE_EXACT_EXISTING_B_CAPACITY_REQUIRED')&&plan.includes('NATIVE_C_SOURCE_FRESH_CATALOG_OR_GUARD_REQUIRED')&&plan.includes('C_SOURCE_PROTECTED_RESTORED_OWNER_DRIFT'));
assert.throws(()=>bindCSourceInstall(wrapped+' ',m,now),/EXACT_REVIEWED_WRAPPED_SOURCE_REQUIRED/);
for(const patch of [{worldReviewHead:'f'.repeat(40)},{admissionRef:'x'},{financeNativeRunId:'0'},{expiresAt:new Date(now-1).toISOString()},{capacityDigest:'oops'},{extra:true}]){
 assert.throws(()=>bindCSourceInstall(wrapped,{...m,...patch},now),/EXACT_MANIFEST_REQUIRED/);
}
assert.throws(()=>readCSourceInstallManifest(canonical(m),'0'.repeat(64),now),/CANONICAL_MANIFEST_DIGEST/);
console.log('REVIEW_ONLY_C_INSTALL_PLAN_EXACT_WRAPPER_SOURCE_B_CAPACITY_GUARD_VALIDATION_PASS',Buffer.byteLength(plan));
