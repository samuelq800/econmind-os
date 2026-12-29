import {legacyV1ClosedCatalogPredicate} from './preopen-v1-cutover-catalog-review.mjs';
import {prepareFullPermitReadbackReview} from './preopen-epoch-full-permit-readback-review.mjs';
import {createHash} from 'node:crypto';
import {reviewEpochIntent,reviewEpochPrior,reviewExpiredAttempt} from './epoch-issuer-intent-review.mjs';
import {normalizeWriterJournal} from './preopen-ticket-writer-observation-review.mjs';
import {reviewTicketManifest,renderTicketReview,fixed} from './preopen-ticket-native-review.mjs';
import {hostKeySha256} from './preopen-ticket-encrypted-handoff-review.mjs';
const hash=x=>createHash('sha256').update(x).digest('hex');
const fail=c=>{throw Error('PREOPEN_NATIVE_EPOCH_REVIEW_'+c)};
const exact=(o,k)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).sort().join(',')===k.slice().sort().join(',');
const canonical=o=>JSON.stringify(Object.fromEntries(Object.keys(o).sort().map(k=>[k,o[k]])));
const time=x=>{if(typeof x!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(x))fail('TIME');const n=Date.parse(x);if(!Number.isFinite(n)||new Date(n).toISOString()!==x)fail('TIME');return n;};
const runId=x=>typeof x==='string'&&/^[1-9][0-9]{0,15}$/.test(x)&&Number.isSafeInteger(Number(x));
const q=x=>"'"+String(x).replaceAll("'","''")+"'";
const json=x=>q(JSON.stringify(x))+'::jsonb';
// V2 is a separate native purpose and digest; a V1 approval can never authorize it.
// This source-only module grants no authority and never accesses a network or database.
export function validateEpochEnvelope(envelope,claimed,now=Date.now()){
 if(!exact(envelope,['intent','hostAttestation']))fail('ENVELOPE');
 const {intent,hostAttestation:a}=envelope,reviewed=reviewEpochIntent(intent,now);
 const fields=['worldId','registrationRef','holderId','osCommit','worldCommit','imageSha256','nodeConfigSha256','instanceSha256','authorityEpoch','expectedCandidateSqlSha256'];
 if(!exact(a,['schema','hostPublicKey',...fields])||a.schema!=='seoul-preopen-host-attestation-v2')fail('ATTESTATION');
 for(const k of fields)if(a[k]!==intent[k])fail('HOST_'+k);
 if(hash(canonical(a))!==intent.hostAttestationSha256||reviewed.intentSha256!==claimed)fail('DIGEST');
 return Object.freeze({intentSha256:reviewed.intentSha256,hostKeySha256:hostKeySha256(a.hostPublicKey),nativeApprovalVerified:false,hostProvenanceVerified:false,canIssue:false,canRegister:false,canStart:false});
}
export function bindEpochObservation(envelope,claimed,rawJournal,observedAt,now=Date.now()){
 const verified=validateEpochEnvelope(envelope,claimed,now),intent=envelope.intent,observed=time(observedAt);
 if(observed>now||now-observed>90000)fail('STALE_OBSERVATION');
 const normalized=normalizeWriterJournal(rawJournal,{worldId:intent.worldId,registrationRef:intent.registrationRef,holderId:intent.holderId});
 const validUntil=new Date(Math.min(now+120000,time(intent.expiresAt),time(intent.authorityUntil)-fixed.ttlMs)).toISOString();
 const manifest={...fixed,registrationRef:intent.registrationRef,holderId:intent.holderId,
  capacityBindingSha256:intent.capacityBindingSha256,instanceSha256:intent.instanceSha256,
  hostAttestationSha256:intent.hostAttestationSha256,loginOid:normalized.loginOid,sessionPid:normalized.sessionPid,
  serverStart:normalized.serverStart,backendStart:normalized.backendStart,observedAt,validFrom:new Date(now).toISOString(),validUntil,
  osCommit:intent.osCommit,worldCommit:intent.worldCommit,priorLoginRunId:intent.priorLoginRunId,
  priorLoginManifestSha256:intent.priorLoginManifestSha256,approvalManifestSha256:verified.intentSha256};
 const m=reviewTicketManifest(manifest,now);
 return Object.freeze({...verified,manifest:Object.freeze(manifest),manifestSha256:m.manifestSha256,journalSha256:normalized.journalSha256,authorityEpoch:intent.authorityEpoch,authorityUntil:intent.authorityUntil});
}
export function reviewEpochSnapshot(intent,snapshot,now=Date.now()){
 if(!exact(snapshot,['authorityEpoch','prior','expiredAttempt','observedAt'])||snapshot.authorityEpoch!==intent.authorityEpoch)fail('SNAPSHOT');
 const observed=time(snapshot.observedAt);if(observed>now||now-observed>90000)fail('STALE_SNAPSHOT');
 reviewEpochPrior(intent,snapshot.prior,now);reviewExpiredAttempt(intent,snapshot.expiredAttempt,now);
 if(snapshot.expiredAttempt!==null&&time(snapshot.expiredAttempt.validUntil)>observed)fail('ATTEMPT_OBSERVED_BEFORE_EXPIRY');
 return Object.freeze({prior:snapshot.prior,expiredAttempt:snapshot.expiredAttempt});
}
// SQL review only. Leading abort and terminal rollback are mandatory. Native caller
// must separately prove GitHub protected approval, exact heads, signed one-use host
// handoff, native-run ID, actual DB target and same-transaction source locks.
export function renderEpochIssueReview(envelope,claimed,rawJournal,observedAt,snapshot,nativeRunId,candidateSql,now=Date.now()){
 const bound=bindEpochObservation(envelope,claimed,rawJournal,observedAt,now),i=envelope.intent,m=bound.manifest,prior=reviewEpochSnapshot(i,snapshot,now);
 if(!runId(nativeRunId)||[i.priorLoginRunId,i.priorNativeRunId,i.priorUnregisteredAttemptRunId].includes(nativeRunId))fail('NATIVE_RUN');
 if(typeof candidateSql!=='string'||hash(candidateSql)!==i.expectedCandidateSqlSha256)fail('CANDIDATE_DIGEST');
 const review=renderTicketReview(m,now);
 const first="do $issue_review$\ndeclare current_timepoint timestamptz := clock_timestamp();\nbegin\n";
 const end="  if not exists(select from world_v2.world_head where";
 const st=review.sql.indexOf(first),en=review.sql.indexOf(end,st);
 if(st<0||en<=st||review.sql.indexOf(first,st+first.length)>=0)fail('SESSION_GUARD');
 const originalSession=review.sql.slice(st+first.length,en);
 const w=q(m.worldId),ref=q(m.registrationRef),epoch=i.authorityEpoch;
 const sql=`begin isolation level read committed;
do $review$ begin raise exception 'REVIEW_ONLY_UNBOUND_PREOPEN_EPOCH'; end $review$;
set local timezone='UTC'; set local search_path=pg_catalog,pg_temp;
set local lock_timeout='3s'; set local statement_timeout='20s';
do $epoch_issue_review$
declare current_timepoint timestamptz:=clock_timestamp(); actual jsonb;
begin
${originalSession}
 if exists(select from world_v2.preopen_ticket) or ${legacyV1ClosedCatalogPredicate} is not true
   or exists(select from world_v2.command_submission where world_id=${w})
   or exists(select from world_v2.authoritative_event where world_id=${w})
   or exists(select from world_v2.runtime_read_seat where world_id=${w})
   or exists(select from world_v2.world_command_execution_registration where world_id=${w})
   or (select count(*)=1 and bool_and(seed_fingerprint='sha256:cd6cd0825fd8b15c13dab28f030e2df24b804d5675e132ff77715a20ec67056a'
    and target_sha256=${q(m.targetSha256)} and release_manifest_sha256=${q(m.releaseSha256)}
    and native_run_id=51081383307 and authorization_manifest_sha256='4577973b3cfcaf9b1337a0ff935418d4aaaffbc07707fab71356d40a235c7a0f'
    and octet_length(rows_jsonl)=2255861 and length(rows_jsonl)-length(replace(rows_jsonl,chr(10),''))=490
    and encode(sha256(convert_to(rows_jsonl,'UTF8')),'hex')='8c2e002caeab7a59c866e653f29be039bbbd78e2b6f9911658db82c9c39c86ee')
    from world_v2.opening_seed_simulation_source where world_id=${w}) is not true
 then raise exception 'PREOPEN_EPOCH_NATIVE_ACTUAL_490_H0_REQUIRED'; end if;
 actual:=world_v2.review_preopen_epoch_issuer_checkpoint(${w},${epoch});
 if actual->'prior' is distinct from ${json(prior.prior)} or actual->'expiredAttempt' is distinct from ${json(prior.expiredAttempt)}
   or actual->>'authorityEpoch' is distinct from ${q(epoch)}
 then raise exception 'PREOPEN_EPOCH_NATIVE_PRIOR_DRIFT'; end if;
 perform world_v2.assert_preopen_epoch_issuer_sources(${w},${q(m.admissionRef)},${q(m.capacityBindingSha256)});
 -- A separate authenticated protected native executor must bind this exact intent.
 insert into world_v2.preopen_epoch_ticket(world_id,registration_ref,holder_id,batch_id,admission_ref,
 capacity_binding_sha256,target_sha256,release_sha256,witness_sha256,instance_sha256,login_oid,session_pid,
 server_start,backend_start,revision,ttl_ms,valid_from,valid_until,authority_epoch,native_run_id,authority_sha256,authority_until)
 values(${w},${ref},${q(m.holderId)},${q(m.batchId)},${q(m.admissionRef)},${q(m.capacityBindingSha256)},
 ${q(m.targetSha256)},${q(m.releaseSha256)},${q(m.witnessSha256)},${q(m.instanceSha256)},${m.loginOid}::oid,${m.sessionPid},
 ${q(m.serverStart)},${q(m.backendStart)},0,30000,${q(m.validFrom)},${q(m.validUntil)},${epoch},${nativeRunId},${q(claimed)},${q(i.authorityUntil)});
 if world_v2.preopen_epoch_scope_current(${w},${epoch},${ref},true) is not true
   or (select count(*)=1 and bool_and(native_run_id=${nativeRunId} and authority_sha256=${q(claimed)} and session_pid=${m.sessionPid}
   and login_oid=${m.loginOid}::oid and revision=0) from world_v2.preopen_epoch_ticket where world_id=${w} and authority_epoch=${epoch} and registration_ref=${ref}) is not true
   or not exists(select from world_v2.world_head where world_id=${w} and world_version=0 and event_sequence=0)
 then raise exception 'PREOPEN_EPOCH_NATIVE_READBACK'; end if;
end $epoch_issue_review$;
rollback;
`;
 if(!sql.includes("raise exception 'REVIEW_ONLY_UNBOUND_PREOPEN_EPOCH'")||!sql.trimEnd().endsWith('rollback;')||/\bcommit\s*;|grant create on schema|grant world_v2_admission_owner/i.test(sql))fail('SAFETY');
 // Reconciliation is selected and rendered before any native write; it is read-only,
 // remains usable after expiry, and false/unknown never authorizes a write replay.
 const full=prepareFullPermitReadbackReview(bound,prior.prior,nativeRunId,now);
 const readbackSql="select world_v2.verify_preopen_epoch_issued_permit_full("+w+","+epoch+","+ref+","+nativeRunId+","+q(claimed)+","+(prior.prior===null?"null::jsonb":json(prior.prior))+","+json(full.expected)+") as exact_permit";
 return Object.freeze({readback:Object.freeze({sql:readbackSql,sha256:hash(readbackSql),read_only:true,neverReplay:true}),classification:'ROLLBACK_ONLY_NATIVE_EPOCH_REVIEW',intentSha256:claimed,manifestSha256:bound.manifestSha256,candidateSha256:i.expectedCandidateSqlSha256,reviewSqlSha256:hash(sql),sql,canIssue:false,canRegister:false,canStart:false,nativeApprovalVerified:false,hostProvenanceVerified:false});
}
