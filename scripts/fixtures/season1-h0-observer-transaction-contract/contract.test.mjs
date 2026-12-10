import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {describeCandidate,evidenceBytes,verifyCandidate} from './contract.mjs';
const hash=x=>createHash('sha256').update(x).digest('hex');
const template=readFileSync(process.argv[2]), now=Date.parse('2026-12-10T16:00:00Z');
const iso=diff=>new Date(now+diff).toISOString();
const tx=generateKeyPairSync('ed25519'), au=generateKeyPairSync('ed25519');
const pem=k=>k.publicKey.export({type:'spki',format:'pem'});
const orig={worldMerge:'c809a0e2b5ddb54ac577faada9c19f729e4e6a53',sourceScopeSha256:hash('scope'),
 approvedRunSha256:hash('run'),originalManifestSha256:hash('old-manifest'),nativeApprovalSha256:hash('native-review'),
 targetSha256:hash('target'),observerBindingSha256:hash('observer-binding'),installTicketId:'f66c5081-3366-4aaa-96e7-70c7880440d4',
 registrarOid:71,expiresAt:iso(60_000)};
orig.programSha256=hash(template.toString('utf8').replace(/@([A-Z_]+)@/gu,(_,k)=>String({
 REGISTRAR_OID:orig.registrarOid,TARGET:orig.targetSha256,OBSERVER_BINDING:orig.observerBindingSha256,EXPIRES_AT:orig.expiresAt}[k])));
const policy={transactionPublicKey:pem(tx),auditPublicKey:pem(au),targetSha256:orig.targetSha256,
 auditPolicySha256:hash('audit-policy'),transportBindingSha256:hash('pinned-transport'),
 secretProviderBindingSha256:hash('installer-provider'),readerProviderBindingSha256:hash('independent-reader-vault')};
const args={now,template,verifiedOriginal:orig,policy};
const manifest=describeCandidate(args);
const envelope=(kind,payload,keys)=>({payload,signature:sign(null,evidenceBytes(kind,payload),keys.privateKey).toString('base64url')});
const signedAction=envelope('action',manifest,tx), audit={
 action:manifest.action,targetSha256:orig.targetSha256,auditPolicySha256:policy.auditPolicySha256,
 transportBindingSha256:policy.transportBindingSha256,actionManifestSha256:hash(evidenceBytes('action',manifest)),
 evidenceSha256:hash('synthetic local evidence not suitable for deployment'),observedAt:iso(-1000),validUntil:iso(120000),
 verifiedLayers:['protected-runner','postgres-core','managed-pooler','provider-observability','nested-ddl-audit'],
 parameterAndErrorLogging:'NO_SECRET_RECORDED'};
const signedAudit=envelope('audit',audit,au);
const input={...args,signedAction,signedAudit};
assert.deepEqual(verifyCandidate(input),{status:'CONTRACT_VERIFIED_NOT_EXECUTABLE',actionManifestSha256:audit.actionManifestSha256});
for(const mutation of [
 {policy:null},{signedAudit:null},{signedAction:null},{now:now+60001},
 {template:Buffer.concat([template,Buffer.from('SELECT 1;')])},
 {policy:{...policy,auditPublicKey:pem(tx)}},
 {policy:{...policy,readerProviderBindingSha256:policy.secretProviderBindingSha256}},
 {policy:{...policy,targetSha256:hash('another-target')}},
 {verifiedOriginal:{...orig,programSha256:hash('tamper')}},
 {verifiedOriginal:{...orig,installTicketId:'d4e06588-6230-4e97-a62b-dc7a97b02bbe'}},
 {verifiedOriginal:{...orig,nativeApprovalSha256:hash('other-native')}},
 {signedAction:envelope('action',{...manifest,program:'select arbitrary'},tx)},
 {signedAction:envelope('action',manifest,au)},
 {signedAudit:envelope('audit',audit,tx)},
 {signedAudit:envelope('audit',{...audit,validUntil:iso(59999)},au)},
 {signedAudit:envelope('audit',{...audit,observedAt:iso(1)},au)},
 {signedAudit:envelope('audit',{...audit,verifiedLayers:['postgres-core']},au)},
 {signedAudit:envelope('audit',{...audit,transportBindingSha256:hash('other-transport')},au)},
 {signedAudit:envelope('audit',{...audit,evidenceSha256:'not-a-hash'},au)},
])assert.throws(()=>verifyCandidate({...input,...mutation}),/H0_OBSERVER_SCRAM_CONTRACT_UNVERIFIED/);
console.log('PASS: fixed pinned template and independent signed envelopes; 19 fail-closed cases; no execution or credential access.');
