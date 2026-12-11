/** Review candidate only. No network, SQL execution, or live registration. */
import { createHash, createPublicKey, verify } from 'node:crypto';

const action = 'FULL_WORLD_H0_OBSERVER_SCRAM_FIRST_INSTALL_V1';
const worldMerge = 'c809a0e2b5ddb54ac577faada9c19f729e4e6a53';
const templateHash = '31f5023aa546a14b90c9d1fb77d918a1f97b2ff8aa86baa92474c794aeae4d71';
const boot = 'world_v2_h0_observer_bootstrap';
const observer = 'world_v2_season1_h0_observer';
const anchor = 'create role world_v2_season1_h0_writer login';
const bind = 'select pg_temp.activate_observer($1::text)';
const drop = 'drop function pg_temp.activate_observer(text);';
const helper = `create function pg_temp.activate_observer(verifier text) returns void
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $body$
begin
 if current_user <> '${boot}' or verifier is null or verifier !~ '^SCRAM-SHA-256[$]4096:[A-Za-z0-9+/]{22}==[$][A-Za-z0-9+/]{43}=:[A-Za-z0-9+/]{43}=$' then raise exception 'OBSERVER_CREDENTIAL_INPUT_REJECTED'; end if;
 execute format('ALTER ROLE ${observer} PASSWORD %L',verifier);
exception when others then raise exception 'OBSERVER_CREDENTIAL_INPUT_REJECTED'; end $body$;`;
const digest = (value) => createHash('sha256').update(value).digest('hex');
const hex = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value);
const ticketId = (value) => typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u.test(value);
const deny = () => new Error('H0_OBSERVER_SCRAM_CONTRACT_UNVERIFIED');
const must = (condition) => { if (!condition) throw deny(); };
const ordered = (obj) => {
  if (Array.isArray(obj)) return obj.map(ordered);
  if (obj !== null && typeof obj === 'object')
    return Object.fromEntries(Object.keys(obj).sort().map((k) => [k, ordered(obj[k])]));
  return obj;
};
const same = (left,right) => JSON.stringify(ordered(left)) === JSON.stringify(ordered(right));
const domains = Object.freeze({
  action: 'EconMindOS/H0ObserverScram/transaction-action/v1\n',
  audit: 'EconMindOS/H0ObserverScram/managed-log-attestation/v1\n',
});
export function evidenceBytes(kind, payload) {
  must(Object.hasOwn(domains, kind));
  return Buffer.from(domains[kind] + JSON.stringify(ordered(payload)));
}
function publicKey(pem) {
  try {
    const key = createPublicKey(pem);
    must(key.asymmetricKeyType === 'ed25519');
    return key;
  } catch { throw deny(); }
}
function checkEnvelope(kind, pinnedKey, expected, signed) {
  must(signed && same(Object.keys(signed).sort(), ['payload','signature']) &&
    same(signed.payload,expected) && typeof signed.signature === 'string');
  const sig = Buffer.from(signed.signature, 'base64url');
  must(sig.length === 64 && sig.toString('base64url') === signed.signature &&
    verify(null, evidenceBytes(kind,expected), pinnedKey, sig));
}
function time(value) {
  const date = Date.parse(value);
  must(Number.isFinite(date) && new Date(date).toISOString() === value);
  return date;
}

/** verifiedOriginal must be assembled inside the protected process from the
 * existing World/source, native approval and immutable ticket verifier, never
 * accepted as a public request/body. This candidate does not add that host. */
export function describeCandidate({ template, verifiedOriginal: original, policy, now=Date.now() }) {
  must(policy && [policy.auditPolicySha256, policy.transportBindingSha256,
    policy.secretProviderBindingSha256, policy.readerProviderBindingSha256].every(hex) &&
    policy.secretProviderBindingSha256 !== policy.readerProviderBindingSha256);
  const txKey = publicKey(policy.transactionPublicKey);
  const auditKey = publicKey(policy.auditPublicKey);
  must(!txKey.export({type:'spki',format:'der'}).equals(auditKey.export({type:'spki',format:'der'})));
  must(Buffer.isBuffer(template) && digest(template)===templateHash &&
    original?.worldMerge===worldMerge && hex(original.sourceScopeSha256) &&
    hex(original.approvedRunSha256) && hex(original.originalManifestSha256) &&
    hex(original.nativeApprovalSha256) && hex(original.observerBindingSha256) &&
    hex(original.targetSha256) && hex(original.programSha256) &&
    original.targetSha256===policy.targetSha256 &&
    ticketId(original.installTicketId) && Number.isInteger(original.registrarOid) &&
    original.registrarOid>0 && original.registrarOid<=4294967295 &&
    time(original.expiresAt)>now && time(original.expiresAt)-now<=900_000);
  const values = {REGISTRAR_OID:original.registrarOid,TARGET:original.targetSha256,
    OBSERVER_BINDING:original.observerBindingSha256,EXPIRES_AT:original.expiresAt};
  const rendered=template.toString('utf8').replace(/@([A-Z_]+)@/gu,(_,k)=>{
    must(Object.hasOwn(values,k)); return String(values[k]);
  });
  must(digest(rendered)===original.programSha256 && /\ncommit;\s*$/u.test(rendered));
  const parts=rendered.replace(/\ncommit;\s*$/u,'').split(anchor);
  must(parts.length===2);
  const actionManifest = Object.freeze({
    action, worldMerge, templateHash, sourceScopeSha256:original.sourceScopeSha256,
    originalManifestSha256:original.originalManifestSha256,
    nativeApprovalSha256:original.nativeApprovalSha256, programSha256:original.programSha256,
    approvedRunSha256:original.approvedRunSha256, installTicketId:original.installTicketId,
    targetSha256:original.targetSha256, registrarOid:original.registrarOid,
    observerBindingSha256:original.observerBindingSha256,
    role:observer, expiresAt:original.expiresAt,
    frontSha256:digest(parts[0]+helper), bindSha256:digest(bind),
    tailSha256:digest(drop+anchor+parts[1]), commitSha256:digest('commit'),
    auditPolicySha256:policy.auditPolicySha256, transportBindingSha256:policy.transportBindingSha256,
    secretProviderBindingSha256:policy.secretProviderBindingSha256,
    readerProviderBindingSha256:policy.readerProviderBindingSha256,
  });
  return actionManifest;
}

/** Metadata/authorization only. No credentials, SQL, callback or execution
 * plan is released by this candidate; an eventual host is an independent
 * review and enrollment. Do not pass private keys into the host. */
export function verifyCandidate({template, verifiedOriginal, policy, signedAction, signedAudit, now=Date.now()}) {
  const manifest=describeCandidate({template,verifiedOriginal,policy,now});
  checkEnvelope('action',publicKey(policy.transactionPublicKey),manifest,signedAction);
  const audit=signedAudit?.payload;
  must(audit && time(audit.observedAt)<=now && time(audit.validUntil)>=time(manifest.expiresAt) &&
    time(audit.validUntil)>now && time(audit.validUntil)-time(audit.observedAt)<=86_400_000 &&
    hex(audit.evidenceSha256));
  const authoritativeAudit = {
    action, targetSha256:manifest.targetSha256, auditPolicySha256:manifest.auditPolicySha256,
    transportBindingSha256:manifest.transportBindingSha256,
    actionManifestSha256:digest(evidenceBytes('action',manifest)),
    evidenceSha256:audit.evidenceSha256, observedAt:audit.observedAt, validUntil:audit.validUntil,
    verifiedLayers:['protected-runner','postgres-core','managed-pooler','provider-observability','nested-ddl-audit'],
    parameterAndErrorLogging:'NO_SECRET_RECORDED',
  };
  checkEnvelope('audit',publicKey(policy.auditPublicKey),authoritativeAudit,signedAudit);
  return Object.freeze({status:'CONTRACT_VERIFIED_NOT_EXECUTABLE',
    actionManifestSha256:digest(evidenceBytes('action',manifest))});
}
