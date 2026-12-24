import test from 'node:test';
import assert from 'node:assert/strict';
import {fixed,reviewTicketManifest} from './preopen-ticket-native-review.mjs';
const now=Date.parse('2026-12-24T02:00:00.000Z');
const h='a'.repeat(64);
const good={...fixed,registrationRef:'TEST_TICKET',holderId:'TEST_HOST',capacityBindingSha256:h,
instanceSha256:h,hostAttestationSha256:h,loginOid:13000,sessionPid:200,serverStart:'2026-12-24T01:00:00.000Z',
backendStart:'2026-12-24T01:59:20.000Z',observedAt:'2026-12-24T01:59:50.000Z',validFrom:'2026-12-24T01:59:51.000Z',validUntil:'2026-12-24T02:01:30.000Z',osCommit:'b'.repeat(40),worldCommit:'c'.repeat(40),priorLoginRunId:'123',priorLoginManifestSha256:h,approvalManifestSha256:h};
test('review is deterministic and never confers authority',()=>{const r=reviewTicketManifest(good,now);assert.equal(r.canIssue,false);assert.equal(r.canStart,false);assert.equal(r.manifestSha256,reviewTicketManifest({...good},now).manifestSha256)});
for(const [name,value] of Object.entries({worldId:'WRONG',witnessSha256:'b'.repeat(64),targetSha256:'b'.repeat(64),login:'postgres',revision:1,ttlMs:1,loginOid:0,sessionPid:-1,capacityBindingSha256:'0'.repeat(64),validUntil:'2026-12-24T01:59:59.000Z',observedAt:'2026-12-24T01:58:01.000Z',priorLoginRunId:'0',registrationRef:"X';DROP",holderId:'not-valid',extra:true})) test('reject '+name,()=>assert.throws(()=>reviewTicketManifest({...good,[name]:value},now)));
test('reject coerced identity arrays',()=>{assert.throws(()=>reviewTicketManifest({...good,holderId:[good.holderId]},now));assert.throws(()=>reviewTicketManifest({...good,registrationRef:[good.registrationRef]},now));});
test('render is permanently fail-closed, exact single table and rollback',async()=>{const {renderTicketReview}=await import('./preopen-ticket-native-review.mjs');const r=renderTicketReview(good,now);assert.equal(r.canIssue,false);assert.ok(r.sql.indexOf('REVIEW_ONLY_UNBOUND_PREOPEN_TICKET')<r.sql.indexOf('lock table'));assert.equal((r.sql.match(/insert into world_v2\./g)||[]).length,1);assert.match(r.sql,/insert into world_v2\.preopen_ticket/);assert.match(r.sql,/preopen_scope_current\(.*true\)/);assert.match(r.sql,/rollback;\s*$/);assert.doesNotMatch(r.sql,/\b(grant|alter role|register_preopen|commit)\b/i);});
