import { createHash } from 'node:crypto';

const HEX = /^[a-f0-9]{64}$/;
const SHA = /^[a-f0-9]{40}$/;
const ID = /^[A-Z][A-Z0-9_-]{0,255}$/;
const HOLDER = /^[A-Z][A-Z0-9]*([_-][A-Z0-9]+)*$/;
const TS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3,6}Z$/;
const fixed = Object.freeze({
  worldId: 'WORLD_POSTWAR_GCU_OPENING_20261029_V1',
  batchId: 'DUALADMIN_4577973B3CFCAF9B1337A0FF935418D4AAAFFBC07707FAB71356D40A235C7A0F',
  admissionRef: 'ADMISSION_AF850F6576EE68BB0621AB0F40F9C515EA5B88F0B4E28E968E7571EAF3667D7F',
  targetSha256: 'f19109e34a8f2683159d903443bc840c739d6b5d2cbd582debb4e16b72100da7',
  releaseSha256: '175fb405e6c05953dae9859b301db8efa047a179c2660cf005ab5f0a984c05bd',
  witnessSha256: '8da3f8e3713f8b5219d20b87dddc4cb71c24aed862b5c5a4741296d62b327620',
  login: 'world_v2_preopen_writer',
  revision: 0,
  ttlMs: 30000,
});
const digest = v => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const fail = s => { throw new Error('PREOPEN_TICKET_REVIEW_' + s); };
const goodHex = v => typeof v === 'string' && HEX.test(v) && !/^0+$/.test(v);
// PostgreSQL reports 3–6 fractional digits. Preserve all microseconds for
// boundary comparisons; Date.parse alone normalizes impossible dates.
function timestampMicros(value) {
  if (typeof value !== 'string' || !TS.test(value)) return null;
  const [base, fractionZ] = value.split('.');
  const micros = fractionZ.slice(0, -1).padEnd(6, '0');
  const canonical = base + '.' + micros.slice(0, 3) + 'Z';
  const ms = Date.parse(canonical);
  if (!Number.isFinite(ms) || new Date(ms).toISOString() !== canonical) return null;
  return BigInt(ms) * 1000n + BigInt(micros.slice(3));
}
const integer = (v, max) => Number.isSafeInteger(v) && v > 0 && v <= max;

export function reviewTicketManifest(input, now = Date.now()) {
  const fields = [...Object.keys(fixed), 'registrationRef','holderId','capacityBindingSha256',
    'instanceSha256','hostAttestationSha256','loginOid','sessionPid','serverStart','backendStart',
    'observedAt','validFrom','validUntil','osCommit','worldCommit','priorLoginRunId',
    'priorLoginManifestSha256','approvalManifestSha256'].sort();
  if (!input || Object.getPrototypeOf(input) !== Object.prototype ||
      Object.keys(input).sort().join(',') !== fields.join(',')) fail('FIELDS');
  for (const [k,v] of Object.entries(fixed)) if (input[k] !== v) fail(k);
  if (!/^DUALADMIN_[A-F0-9]{64}$/.test(input.batchId) || !/^ADMISSION_[A-F0-9]{64}$/.test(input.admissionRef)) fail('FIXED_SOURCE_REFERENCE');
  if (typeof input.registrationRef !== 'string' || !ID.test(input.registrationRef) || typeof input.holderId !== 'string' || !HOLDER.test(input.holderId)) fail('IDENTITY');
  for (const k of ['capacityBindingSha256','instanceSha256','hostAttestationSha256',
    'priorLoginManifestSha256','approvalManifestSha256']) if (!goodHex(input[k])) fail(k);
  for (const k of ['osCommit','worldCommit']) if (typeof input[k] !== 'string' || (!SHA.test(input[k]) || /^0+$/.test(input[k]))) fail(k);
  if (!integer(input.loginOid,4294967295)||!integer(input.sessionPid,2147483647)||
      typeof input.priorLoginRunId !== 'string'||!/^[1-9][0-9]{0,15}$/.test(input.priorLoginRunId)||!Number.isSafeInteger(Number(input.priorLoginRunId))) fail('SESSION');
  const times = ['serverStart','backendStart','observedAt','validFrom','validUntil'].map(k=>{
    const value=timestampMicros(input[k]); if(value===null) fail(k); return value;
  });
  if (!Number.isSafeInteger(now)) fail('WINDOW');
  const [s,b,o,f,u]=times, n=BigInt(now)*1000n;
  if(s>b||b>o||o>n||n-o>90000000n||f<o||f>n||u<=n||u-f>300000000n||u-n<BigInt(input.ttlMs)*1000n) fail('WINDOW');
  // Structural review only: neither a hash nor this result proves approval or live database state.
  return Object.freeze({classification:'SOURCE_ONLY_REVIEW_NOT_AUTHORITY', manifestSha256:digest(Object.fromEntries(fields.map(k=>[k,input[k]]))),
    requiredLiveChecks:Object.freeze(['exact protected approval and successful prior login enrollment','current database target, actual 490 witness and admission/capacity','original owner FOR SHARE revocation locks held through issuance; no grants or lock bypass','live writer session and host attestation','zero ticket/registration/lease, H0','atomic single immutable ticket and unchanged registration/lease']),
    canIssue:false, canRegister:false, canStart:false});
}
// A source-review artifact only: the leading fail-closed sentinel and terminal
// rollback are permanent. A separate protected production release must bind
// authentic approval, native login evidence and live writer attestation.
export function renderTicketReview(input, now = Date.now()) {
  const review = reviewTicketManifest(input, now);
  const q = v => "'" + String(v).replaceAll("'", "''") + "'";
  const t = input;
  const w = q(t.worldId);
  const a = q(t.admissionRef);
  const sql = `begin;
do $review$ begin raise exception 'REVIEW_ONLY_UNBOUND_PREOPEN_TICKET'; end $review$;
set local timezone='UTC';
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='3s';
set local statement_timeout='20s';
lock table world_v2.preopen_ticket in share row exclusive mode;
do $issue_review$
declare current_timepoint timestamptz := clock_timestamp();
begin
  if current_user <> 'postgres' or session_user <> 'postgres'
    or current_setting('role') <> 'none' or pg_is_in_recovery()
    or current_timepoint < ${q(t.validFrom)}::timestamptz
    or current_timepoint + interval '30 seconds' > ${q(t.validUntil)}::timestamptz
    or current_timepoint - ${q(t.observedAt)}::timestamptz > interval '90 seconds'
    or ${q(t.observedAt)}::timestamptz > current_timepoint
  then raise exception 'PREOPEN_TICKET_REVIEW_SESSION_OR_WINDOW'; end if;
  if not exists (select from pg_control_system() where encode(sha256(convert_to(
    jsonb_build_array(system_identifier::text,current_database(),(select oid::text from pg_database
      where datname=current_database()))::text,'UTF8')),'hex')=${q(t.targetSha256)})
    or pg_postmaster_start_time() <> ${q(t.serverStart)}::timestamptz
    or not exists (select from pg_stat_activity where pid=${t.sessionPid}
      and usesysid=${t.loginOid}::oid and usename='world_v2_preopen_writer'
      and backend_start=${q(t.backendStart)}::timestamptz and datname=current_database()
      and backend_type='client backend')
    or not exists (select from pg_roles r where r.oid=${t.loginOid}::oid
      and r.rolname='world_v2_preopen_writer' and r.rolcanlogin
      and not(r.rolinherit or r.rolsuper or r.rolcreaterole or r.rolcreatedb or r.rolreplication or r.rolbypassrls)
      and not exists(select from pg_auth_members m where m.member=r.oid))
    then raise exception 'PREOPEN_TICKET_REVIEW_TARGET_OR_WRITER'; end if;
  if not exists(select from world_v2.world_head where world_id=${w} and world_version=0 and event_sequence=0)
    or exists(select from world_v2.preopen_ticket)
    or exists(select from world_v2.preopen_registration)
    or exists(select from world_v2.preopen_lease_fact)
    or exists(select from world_v2.world_writer_lease)
    then raise exception 'PREOPEN_TICKET_REVIEW_PRIOR_LINEAGE'; end if;
  if not exists(select from world_v2.runtime_opening_admission a
    join world_v2.runtime_admission_publication_permit p on
      (p.world_id,p.seed_id,p.seed_fingerprint,p.model_version,p.replay_binding)=
      (a.world_id,a.seed_id,a.seed_fingerprint,a.model_version,a.replay_binding)
    where a.world_id=${w} and a.admission_ref=${a} and 'ADMISSION_'||upper(p.authorization_sha256)=${a}
      and a.seed_id='SEED_POSTWAR_GCU_OPENING_20261029_V1'
      and a.seed_fingerprint='sha256:cd6cd0825fd8b15c13dab28f030e2df24b804d5675e132ff77715a20ec67056a'
      and a.admitted_at_real>=p.valid_from and a.admitted_at_real<p.valid_until
      and not exists(select from world_v2.runtime_admission_publication_revocation r where r.authorization_id=p.authorization_id))
    then raise exception 'PREOPEN_TICKET_REVIEW_ADMISSION'; end if;
  if exists(select from world_v2.finance_budget_capacity_revocation r
       join world_v2.finance_budget_capacity_original c using(capacity_ref) where c.world_id=${w})
    or (select count(*)=70 and count(distinct country_id)=70
       and bool_and(country_id in(select 'COUNTRY_'||lpad(i::text,2,'0') from generate_series(1,70) i))
       and bool_and(admission_ref=${a} and seed_fingerprint='sha256:cd6cd0825fd8b15c13dab28f030e2df24b804d5675e132ff77715a20ec67056a')
       and encode(sha256(convert_to(jsonb_agg(jsonb_build_array(country_id,source_sha256) order by country_id)::text,'UTF8')),'hex')=${q(t.capacityBindingSha256)}
       from world_v2.finance_budget_capacity_original where world_id=${w}) is not true
    then raise exception 'PREOPEN_TICKET_REVIEW_CAPACITY'; end if;
  -- The above reads alone do not establish revocation serialization.
  -- An independently reviewed protected signer must bind the original
  -- admission/capacity owner FOR SHARE locks in this transaction before
  -- the insert. The review artifact never changes role membership or ACL.
  raise exception 'REVIEW_ONLY_OWNER_REVOCATION_LOCKS_UNBOUND';
  insert into world_v2.preopen_ticket(world_id,registration_ref,holder_id,batch_id,admission_ref,
    capacity_binding_sha256,target_sha256,release_sha256,witness_sha256,instance_sha256,
    login_oid,session_pid,server_start,backend_start,revision,ttl_ms,valid_from,valid_until)
    values(${w},${q(t.registrationRef)},${q(t.holderId)},${q(t.batchId)},${a},
    ${q(t.capacityBindingSha256)},${q(t.targetSha256)},${q(t.releaseSha256)},${q(t.witnessSha256)},${q(t.instanceSha256)},
    ${t.loginOid}::oid,${t.sessionPid},${q(t.serverStart)},${q(t.backendStart)},0,30000,${q(t.validFrom)},${q(t.validUntil)});
  if world_v2.preopen_scope_current(${w},true) is not true
    or (select count(*) from world_v2.preopen_ticket)<>1
    or exists(select from world_v2.preopen_registration)
    or exists(select from world_v2.preopen_lease_fact)
    or exists(select from world_v2.world_writer_lease)
    then raise exception 'PREOPEN_TICKET_REVIEW_READBACK'; end if;
end $issue_review$;
rollback;
`;
  return Object.freeze({...review, sql, reviewSqlSha256:createHash('sha256').update(sql).digest('hex')});
}
export {fixed};
