import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import {renderEpochInstallCatalogReview,verifyEpochInstalledCatalogReview} from './preopen-epoch-install-catalog-review.mjs';
const names=['register_preopen_epoch','revoke_preopen_epoch','extend_preopen_epoch_held','read_preopen_epoch_fact','read_preopen_epoch_current','review_preopen_epoch_issuer_checkpoint','assert_preopen_epoch_issuer_sources','verify_preopen_epoch_issued_permit_full','inspect_continuous_preopen_epoch_predecessor','consume_continuous_preopen_epoch_predecessor'];
const hash=x=>createHash('sha256').update(x).digest('hex');
const candidate='-- REVIEW CANDIDATE ONLY.\n-- preopen_ticket_v2_cutover_no_insert\n'+names.map(n=>'create function world_v2.'+n+'(p_world text) returns bool language sql as $$select false /* '+n+' */$$;').join('\n');
test('pins exact function bodies, ACL, isolated owner, cutover, H0 and no permits',()=>{
 const p=renderEpochInstallCatalogReview(candidate,hash(candidate));assert.equal(p.bodyPins.length,10);assert.equal(p.bodyPins[0].sha256,hash('select false /* register_preopen_epoch */'));assert.equal(p.readback.read_only,true);assert(p.readback.sql.includes('pg_proc'));assert(p.readback.sql.includes('tgtype=6'));assert(p.readback.sql.includes('aclexplode'));assert.equal(p.canInstall,false);
 const row={exact_functions:true,isolated_owner:true,exact_v1_cutover:true,no_ticket:true,no_lease:true,h0:true};
 assert.equal(verifyEpochInstalledCatalogReview(p,[row]).exactInstalledH0,true);
 for(const k of Object.keys(row))assert.equal(verifyEpochInstalledCatalogReview(p,[{...row,[k]:false}]).exactInstalledH0,false);
 assert.equal(verifyEpochInstalledCatalogReview(p,[{...row,extra:true}]).exactInstalledH0,false);
 assert.throws(()=>renderEpochInstallCatalogReview(candidate+' ',hash(candidate)));assert.throws(()=>renderEpochInstallCatalogReview(candidate.replace('register_preopen_epoch','not_found'),hash(candidate.replace('register_preopen_epoch','not_found'))));
});
