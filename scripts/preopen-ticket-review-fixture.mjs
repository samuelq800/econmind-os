import {fixed,renderTicketReview} from './preopen-ticket-native-review.mjs';
import {writeFileSync} from 'node:fs';
const now=Date.now();
const iso=n=>new Date(n).toISOString();
const h='a'.repeat(64);
const input={...fixed,registrationRef:'ISOLATED_TEST',holderId:'ISOLATED_HOST',capacityBindingSha256:h,
  instanceSha256:h,hostAttestationSha256:h,loginOid:13000,sessionPid:200,
  serverStart:iso(now-60000),backendStart:iso(now-30000),observedAt:iso(now-4000),
  validFrom:iso(now-2000),validUntil:iso(now+120000),osCommit:'b'.repeat(40),worldCommit:'c'.repeat(40),
  priorLoginRunId:'123',priorLoginManifestSha256:h,approvalManifestSha256:h};
const r=renderTicketReview(input,now);
if(r.canIssue||r.canStart||r.canRegister) throw Error('REVIEW_AUTHORITY_ESCAPED');
writeFileSync(process.argv[2],r.sql,{flag:'wx'});
