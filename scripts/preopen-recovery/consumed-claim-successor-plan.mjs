// Separate successor plan; retained original exact reviewed predicates.
import {failedRunAbsencePredicate} from './consumed-claim-database-readonly.mjs';
import { old, sha, need } from './evidence.mjs';
import { fixed } from '../preopen-ticket-native-review.mjs';
import {
  sealFreshFoundationPlan,
  classifyFoundationReadback,
} from '../continuous-foundation-install-plan.mjs';
import { openWriterHandoff } from '../preopen-ticket-encrypted-handoff-review.mjs';
import {
  bindEpochObservation,
  renderEpochIssueReview,
  reviewEpochSnapshot,
} from '../preopen-epoch-native-issuer-review.mjs';
import { sealEpochExecutionReview } from '../preopen-epoch-executor-review.mjs';
import { compileVirginEpochTransaction } from '../preopen-first-epoch-native-issuer.mjs';
const q = (x) => "'" + String(x).replaceAll("'", "''") + "'";
const w = q(fixed.worldId);
const fk = `exists(select from pg_constraint k
 where k.conrelid='world_v2.preopen_epoch_revocation'::regclass
 and k.confrelid='world_v2.preopen_epoch_registration'::regclass
 and k.contype='f' and k.convalidated and not k.condeferrable
 and k.conkey=array[1,2]::smallint[] and k.confkey=array[1,2]::smallint[]
 and (select count(*)=4 and bool_and(t.tgenabled='O') from pg_trigger t where t.tgconstraint=k.oid))`;
const pin = `t.world_id=${w} and t.authority_epoch=1 and t.native_run_id=${old.run}
 and t.authority_sha256=${q(old.sha)} and t.revision=0 and t.ttl_ms=30000
 and t.valid_from=${q(old.from)} and t.valid_until=${q(old.until)} and t.authority_until=${q(old.authority)}
 and t.target_sha256=${q(fixed.targetSha256)} and t.admission_ref=${q(fixed.admissionRef)}
 and t.batch_id=${q(fixed.batchId)} and t.release_sha256=${q(fixed.releaseSha256)} and t.witness_sha256=${q(fixed.witnessSha256)}
 and t.valid_until<=statement_timestamp()
 and not exists(select from pg_stat_activity where pid=t.session_pid and backend_start=t.backend_start and pg_postmaster_start_time()=t.server_start)`;
const typed = "encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex')";
const observed = `to_char(statement_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
const ro =
  "BEGIN ISOLATION LEVEL READ COMMITTED READ ONLY; SET LOCAL timezone='UTC'; SET LOCAL datestyle='ISO, YMD'; SET LOCAL search_path=pg_catalog,pg_temp; SET LOCAL statement_timeout='10s'; ";
const single = '(select count(*)=1 from world_v2.preopen_epoch_ticket)';
const verifier =
  'world_v2.verify_preopen_epoch_issued_permit(t.world_id,1,t.registration_ref,t.native_run_id,t.authority_sha256,null::jsonb)';
const target = `exists(select from pg_control_system() where not pg_is_in_recovery() and inet_server_addr() is not null and encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),(select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex')=${q(fixed.targetSha256)})`;
export const discovery =
  ro +
  `
select t.registration_ref,t.native_run_id::text,t.authority_sha256,${typed} as typed_ticket_sha256,
 ${observed} as observed_at
from world_v2.preopen_epoch_ticket t where ${pin} and ${single}
 and current_user='postgres' and session_user=current_user and ${target}
 and ${fk} and ${verifier};
ROLLBACK;`;
// Registration and lease facts are covered by the existing RO verifier. The
// non-deferrable validated FK rules out revocation without registration. No
// raw history grants. Issuer checkpoint rechecks both under the World lock.
const predecessor = (
  a,
) => `(${single} and ${fk} and exists(select from world_v2.preopen_epoch_ticket t where ${pin}
 and t.capacity_binding_sha256=${q(a.i.capacityBindingSha256)}
 and t.registration_ref=${q(a.i.priorUnregisteredAttemptRef)} and ${typed}=${q(a.typedTicketSha256)}))`;
function once(s, a, b) {
  need(s.split(a).length === 2, 'SQL_SHAPE');
  return s.replace(a, () => b);
}
export function catalogPlan(a, sources, created) {
  const original = sealFreshFoundationPlan(a.cEnvelope, a.cClaimed, sources, Date.parse(created));
  // Only these two V2 absence predicates differ. Preserve V1 closure, the
  // original B and C bodies, ACLs, ownership, H0 and runtime absence checks.
  const empty = 'not exists(select from world_v2.preopen_epoch_ticket)';
  need(original.readback.split(empty).length === 3, 'CATALOG_SHAPE');
  let sql = original.readback.replaceAll(empty, () => predecessor(a));
  sql = once(once(sql, ' as no_ticket,', ' as sole_expired,'), '"no_ticket":true', '"sole_expired":true');
  need(!sql.includes(';') && !sql.includes('no_ticket'), 'CATALOG_FRAME');
  const plan = Object.freeze({ ...original, readback: sql, readbackSha256: sha(sql) });
  const query =
    ro +
    `select c.*, jsonb_build_object('authorityEpoch',t.authority_epoch::text,'prior',null,
  'observedAt',${observed},'expiredAttempt',jsonb_build_object('authorityEpoch',t.authority_epoch::text,
  'authoritySha256',t.authority_sha256,'nativeRunId',t.native_run_id::text,'registered',false,
  'registrationRef',t.registration_ref,'validUntil',to_char(t.valid_until at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))) as snapshot
 from (${sql}) c cross join world_v2.preopen_epoch_ticket t where ${pin} and ${verifier}
 and current_user='postgres' and session_user=current_user; ROLLBACK;`;
  const lock = `BEGIN ISOLATION LEVEL READ COMMITTED; SET LOCAL lock_timeout='2s'; SET LOCAL statement_timeout='8s';
 SELECT world_v2.review_preopen_epoch_issuer_checkpoint(${w},1) as checkpoint,
 world_v2.assert_preopen_epoch_issuer_sources(${w},${q(fixed.admissionRef)},${q(a.i.capacityBindingSha256)}) as sources; ROLLBACK;`;
  return Object.freeze({ query, lock, plan });
}
export function checkSnapshot(a, s, now = Date.now()) {
  reviewEpochSnapshot(a.i, s, now);
  need(s.expiredAttempt.validUntil === old.until && now - Date.parse(s.observedAt) <= 15000, 'OLD_WINDOW');
  return s;
}
export function fresh(a, c, rows, now = Date.now()) {
  need(Array.isArray(rows) && rows.length === 1, 'SOLE_TICKET');
  const { snapshot, ...rest } = rows[0];
  need(classifyFoundationReadback(c.plan, [rest]).exactInstalledH0, 'FRESH_CATALOG');
  return checkSnapshot(a, snapshot, now);
}
export function signedObservation(a, h, raw, consumed, now = Date.now()) {
  need(
    h.challenge.runId === a.runId &&
      h.challenge.intentSha256 === a.manifest &&
      h.challenge.hostKeySha256 === a.hostKeySha256,
    'HANDOFF',
  );
  const o = openWriterHandoff(
    raw,
    h.challenge,
    h.recipientPrivateKey,
    a.envelope.hostAttestation.hostPublicKey,
    consumed,
    now,
  );
  return o;
}
export function compile(a, c, gate, o, candidate, snapshot, armedAt, claimedAt, now = Date.now()) {
  need(
    gate.classification === 'NATIVE_RUN_EVIDENCE_REVIEW_ONLY' &&
      gate.protection === a.protection &&
      gate.intentSha256 === a.claimed &&
      gate.hostKeySha256 === o.hostKeySha256 &&
      o.intentSha256 === a.manifest,
    'RUN_GATE',
  );
  const m = bindEpochObservation(a.envelope, a.claimed, o.journal, o.observedAt, now).manifest;
  need(
    claimedAt >= armedAt &&
      Date.parse(m.backendStart) > claimedAt &&
      Date.parse(m.observedAt) >= armedAt &&
      now - Date.parse(m.observedAt) <= 30000,
    'WRITER_AGE',
  );
  checkSnapshot(a, snapshot, now);
  const r = renderEpochIssueReview(
    a.envelope,
    a.claimed,
    o.journal,
    o.observedAt,
    snapshot,
    a.runId,
    candidate,
    now,
  );
  const after = ' perform world_v2.assert_preopen_epoch_issuer_sources(';
  // Take the per-World lock via the original checkpoint first. Hold a table
  // lock through commit to exclude non-cooperating inserts, too. Revalidate
  // the typed row under UTC and the full scoped catalog before insertion.
  const guard = ` lock table world_v2.preopen_epoch_ticket in share row exclusive mode;
 if (${predecessor(a)}) is not true
 or (${failedRunAbsencePredicate(a.outer.failedRun)}) is not true
 or exists(select from world_v2.preopen_epoch_ticket t where (t.session_pid,t.server_start,t.backend_start)
 = (${m.sessionPid},${q(m.serverStart)}::timestamptz,${q(m.backendStart)}::timestamptz))
 or (select c.target and c.baseline and c.exact_b and
 (c.fresh_core_postflight-'read_only')='{"h0":true,"tables_count":17,"function_bodies_count":27,"function_acl_owner_and_definer_count":27,"tables_rls_and_raw_acl":true,"all_empty":true}'::jsonb
 from (${c.plan.readback}) c) is not true
 then raise exception 'PREOPEN_RECOVERY_LOCKED_PREDECESSOR'; end if;
`;
  let sql = once(r.sql, after, guard + after);
  sql = once(sql, "set local timezone='UTC';", "set local timezone='UTC'; set local datestyle='ISO, YMD';");
  sql = once(
    sql,
    ' insert into world_v2.preopen_epoch_ticket(',
    ` if clock_timestamp()+interval '30 seconds'>least(${q(m.validUntil)}::timestamptz,${q(new Date(armedAt + 120000).toISOString())}::timestamptz)
 then raise exception 'PREOPEN_RECOVERY_TOO_LATE'; end if;
 insert into world_v2.preopen_epoch_ticket(`,
  );
  const rendered = { ...r, sql, reviewSqlSha256: sha(sql) };
  const plan = sealEpochExecutionReview(
    {
      ...gate,
      classification: 'PROTECTED_RUN_SIGNED_HANDOFF_REVIEW_ONLY',
      challengeSha256: o.challengeSha256,
      rendered,
    },
    a.runId,
  );
  // The shared compiler strips only the known sentinel and rollback markers.
  // Never call issueVirginEpochOnce or supply an external plan/SQL.
  const compiled = compileVirginEpochTransaction(plan, sql, a.runId);
  return Object.freeze({ plan, compiled, validUntil: Date.parse(m.validUntil) });
}
