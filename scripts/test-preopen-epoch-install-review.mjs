import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import {renderEpochInstallReview} from './preopen-epoch-install-review.mjs';
import {FIXED} from './season1-dual-admin-atomic-import.mjs';
import {RECOVERY} from './season1-dual-admin-recovery.mjs';
const hash=x=>createHash('sha256').update(x).digest('hex'),now=Date.parse('2026-12-24T15:20:00.000Z');
const names=['register_preopen_epoch','revoke_preopen_epoch','extend_preopen_epoch_held','read_preopen_epoch_fact','read_preopen_epoch_current','review_preopen_epoch_issuer_checkpoint','assert_preopen_epoch_issuer_sources','verify_preopen_epoch_issued_permit_full','inspect_continuous_preopen_epoch_predecessor','consume_continuous_preopen_epoch_predecessor'];
const candidate='-- REVIEW CANDIDATE ONLY.\nbegin;\n-- preopen_ticket_v2_cutover_no_insert\nselect 1;\n'+names.map(n=>'create function world_v2.'+n+'(p_world text) returns bool language sql as $$select false$$;').join('\n')+'\ncommit;\n';
const manifest={purpose:'INSTALL_WORLD_SEASON1_NATIVE_PREOPEN_EPOCH_V2',osCommit:'a'.repeat(40),worldCommit:'b'.repeat(40),candidateSha256:hash(candidate),admissionRef:'ADMISSION_'+'A'.repeat(64),capacitySha256:'c'.repeat(64),expiresAt:new Date(now+600000).toISOString(),protection:'d'.repeat(64)};
const digest=m=>hash(JSON.stringify(Object.fromEntries(Object.keys(m).sort().map(k=>[k,m[k]]))));
const render=(m=manifest,src=candidate)=>renderEpochInstallReview(m,src,digest(m),now);
test('install review pins actual production target/H0/four logins and original source locks; no write plan',()=>{
 const out=render();const marks=['REVIEW_ONLY_UNBOUND_PREOPEN_EPOCH_INSTALL','pg_advisory_xact_lock','PREOPEN_EPOCH_INSTALL_ACTUAL_BASELINE','select 1;','assert_preopen_epoch_issuer_sources','review_preopen_epoch_issuer_checkpoint','rollback;'];
 let p=-1;for(const mark of marks){const at=out.sql.indexOf(mark,p+1);assert(at>p,mark);p=at;}
 assert(out.sql.includes(FIXED.data));assert(out.sql.includes(RECOVERY.target));assert.equal(out.canInstall,false);assert.equal(out.catalog.bodyPins.length,10);assert.equal(out.catalog.readback.read_only,true);assert.equal(out.canStart,false);assert.doesNotMatch(out.sql,/^commit;$/m);
});
test('reject v1 purpose, wrong candidate digest, expired intent, extra transaction, wrong source',()=>{
 assert.throws(()=>render({...manifest,purpose:'INSTALL_WORLD_SEASON1_NATIVE_PREOPEN'}));
 assert.throws(()=>render({...manifest,expiresAt:new Date(now).toISOString()}));
 assert.throws(()=>render(manifest,candidate+' '));const bad=candidate+'commit;\n';assert.throws(()=>render({...manifest,candidateSha256:hash(bad)},bad));
 assert.throws(()=>renderEpochInstallReview(manifest,candidate,'a'.repeat(64),now));
});
