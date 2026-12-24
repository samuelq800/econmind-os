import test from 'node:test';
import assert from 'node:assert/strict';
import {fixed,reviewTicketManifest} from './preopen-ticket-native-review.mjs';
// Exact public source authorization digest also used by the original protected
// initial import/epoch issuer guard. This is not an approval or a data write.
const expectedAuthorization='4577973b3cfcaf9b1337a0ff935418d4aaaffbc07707fab71356d40a235c7a0f';
test('fixed opening batch reference matches exact existing authorized source digest and original World DDL',()=>{
 assert.match(fixed.batchId,/^DUALADMIN_[A-F0-9]{64}$/);
 assert.equal(fixed.batchId,'DUALADMIN_'+expectedAuthorization.toUpperCase());
 assert.match(fixed.admissionRef,/^ADMISSION_[A-F0-9]{64}$/);
});
test('review rejects truncated batch reference even with otherwise valid test manifest',()=>{
 const now=Date.parse('2026-01-01T00:00:00.000Z'),at=n=>new Date(now+n).toISOString(),h='a'.repeat(64);
 const m={...fixed,registrationRef:'FIXTURE_REG',holderId:'FIXTURE_HOLDER',capacityBindingSha256:h,instanceSha256:h,hostAttestationSha256:h,loginOid:123,sessionPid:456,serverStart:at(-60000),backendStart:at(-20000),observedAt:at(-1000),validFrom:at(0),validUntil:at(120000),osCommit:'b'.repeat(40),worldCommit:'c'.repeat(40),priorLoginRunId:'10',priorLoginManifestSha256:h,approvalManifestSha256:h};
 assert.equal(reviewTicketManifest(m,now).canIssue,false);
 assert.throws(()=>reviewTicketManifest({...m,batchId:fixed.batchId.slice(0,-1)},now));
});
