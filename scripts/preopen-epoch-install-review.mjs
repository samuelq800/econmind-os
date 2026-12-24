import {renderEpochInstallCatalogReview} from './preopen-epoch-install-catalog-review.mjs';
import {createHash} from 'node:crypto';
import {FIXED} from './season1-dual-admin-atomic-import.mjs';
import {RECOVERY} from './season1-dual-admin-recovery.mjs';
const hash=x=>createHash('sha256').update(x).digest('hex');
const fail=c=>{throw Error('NATIVE_PREOPEN_EPOCH_INSTALL_REVIEW_'+c)};
const H=/^[a-f0-9]{64}$/;
const G=/^[a-f0-9]{40}$/;
const P='INSTALL_WORLD_SEASON1_NATIVE_PREOPEN_EPOCH_V2';
const keys=['purpose','osCommit','worldCommit','candidateSha256','admissionRef','capacitySha256','expiresAt','protection'];
const canonical=x=>JSON.stringify(Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])));
const q=x=>"'"+String(x).replaceAll("'","''")+"'";
function buildEpochInstall(manifest,candidate,claimed,now,review){
 if(!manifest||Object.getPrototypeOf(manifest)!==Object.prototype||Object.keys(manifest).sort().join(',')!==keys.slice().sort().join(',')||
    manifest.purpose!==P||![manifest.osCommit,manifest.worldCommit].every(x=>G.test(x))||
    ![manifest.candidateSha256,manifest.capacitySha256,manifest.protection].every(x=>H.test(x))||
    !/^ADMISSION_[A-F0-9]{64}$/.test(manifest.admissionRef)||
    typeof manifest.expiresAt!=='string'||!Number.isFinite(Date.parse(manifest.expiresAt))||
    new Date(Date.parse(manifest.expiresAt)).toISOString()!==manifest.expiresAt||
    Date.parse(manifest.expiresAt)<=now||Date.parse(manifest.expiresAt)>now+3600000||
    hash(canonical(manifest))!==claimed)fail('MANIFEST');
 if(typeof candidate!=='string'||hash(candidate)!==manifest.candidateSha256||
    !candidate.startsWith('-- REVIEW CANDIDATE ONLY.')||!candidate.includes('\nbegin;\n')||
    !candidate.trimEnd().endsWith('commit;')||(candidate.match(/^commit;$/gm)||[]).length!==1)fail('CANDIDATE');
 const w=q(FIXED.worldId),a=q(manifest.admissionRef),c=q(manifest.capacitySha256);
 const guard=`begin;
${review?"do $review$ begin raise exception 'REVIEW_ONLY_UNBOUND_PREOPEN_EPOCH_INSTALL'; end $review$;\n":''}set local search_path=pg_catalog,pg_temp;
set local lock_timeout='3s'; set local statement_timeout='90s';
select pg_advisory_xact_lock(hashtextextended('econmind.preopen.epoch:'||${w},0));
lock table world_v2.world_head in share row exclusive mode;
do $epoch_install_guard$ begin
 if session_user<>'postgres' or current_user<>session_user or current_setting('role')<>'none'
   or not exists(select from pg_control_system() where not pg_is_in_recovery() and inet_server_addr() is not null
    and encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),(select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex')=${q(RECOVERY.target)})
   or not exists(select from world_v2.world_head h join world_v2.runtime_opening_admission a using(world_id)
    join world_v2.opening_seed_simulation_source s using(world_id)
    where h.world_id=${w} and h.world_version=0 and h.event_sequence=0 and a.admission_ref=${a}
     and a.seed_fingerprint=${q(FIXED.seedFingerprint)} and s.seed_fingerprint=${q(FIXED.seedFingerprint)}
     and s.native_run_id=51081383307 and s.target_sha256=${q(RECOVERY.target)}
     and octet_length(s.rows_jsonl)=2255861 and encode(sha256(convert_to(s.rows_jsonl,'UTF8')),'hex')=${q(FIXED.data)})
   or exists(select from world_v2.preopen_ticket) or exists(select from world_v2.world_writer_lease)
   or exists(select from world_v2.command_submission where world_id=${w})
   or exists(select from world_v2.authoritative_event where world_id=${w})
   or exists(select from world_v2.runtime_read_seat where world_id=${w})
   or exists(select from world_v2.world_command_execution_registration where world_id=${w})
   or to_regclass('world_v2.preopen_epoch_ticket') is not null
   or to_regrole('world_v2_preopen_epoch_owner') is not null
   or (select count(*)=4 and bool_and(rolcanlogin and not(rolinherit or rolsuper or rolcreaterole or rolcreatedb or rolreplication or rolbypassrls))
       from pg_roles where rolname in ('world_v2_preopen_release','world_v2_preopen_writer','world_v2_preopen_fact','world_v2_preopen_state')) is not true
   or exists(select from pg_auth_members where member in ('world_v2_preopen_release'::regrole,'world_v2_preopen_writer'::regrole,'world_v2_preopen_fact'::regrole,'world_v2_preopen_state'::regrole))
 then raise exception 'PREOPEN_EPOCH_INSTALL_ACTUAL_BASELINE'; end if;
end $epoch_install_guard$;
`;
 const tail=`select world_v2.assert_preopen_epoch_issuer_sources(${w},${a},${c});
select world_v2.review_preopen_epoch_issuer_checkpoint(${w},1);
${review?'rollback;':'commit;'}`;
 const sql=candidate.replace('\nbegin;\n',()=> '\n'+guard).replace(/commit;\s*$/u,()=>tail);
 const catalog=renderEpochInstallCatalogReview(candidate,manifest.candidateSha256);
 if(review){
  if(!sql.includes('REVIEW_ONLY_UNBOUND_PREOPEN_EPOCH_INSTALL')||!sql.trimEnd().endsWith('rollback;')||/^commit;$/m.test(sql))fail('SAFETY');
  return Object.freeze({catalog,classification:'ROLLBACK_ONLY_NATIVE_EPOCH_INSTALL_REVIEW',purpose:P,manifestSha256:claimed,candidateSha256:manifest.candidateSha256,reviewSqlSha256:hash(sql),sql,canInstall:false,canIssue:false,canStart:false});
 }
 if(sql.includes('REVIEW_ONLY_UNBOUND_PREOPEN_EPOCH_INSTALL')||!sql.trimEnd().endsWith('commit;')||(sql.match(/^commit;$/gm)||[]).length!==1)fail('TRANSACTION_FRAME');
 return Object.freeze({catalog,classification:'NATIVE_INSTALL_TRANSACTION_CANDIDATE_NO_AUTHORITY',purpose:P,manifestSha256:claimed,candidateSha256:manifest.candidateSha256,sqlSha256:hash(sql),sql,canInstall:false,canIssue:false,canStart:false});
}
export function renderEpochInstallReview(manifest,candidate,claimed,now=Date.now()){
 return buildEpochInstall(manifest,candidate,claimed,now,true);
}
// This is a separate transaction renderer, not a conversion of the abort-only artifact.
// Only the exact independently reviewed World owner candidate can enter the native runner.
export function renderNativeEpochInstallCandidate(manifest,candidate,claimed,now=Date.now()){
 if(manifest?.candidateSha256!=='fdaedd54b74a720d61dc09b3805b067cc5fb7732599b8d8a400a0e87655bbe8a')fail('PINNED_SOURCE_ONLY');
 return buildEpochInstall(manifest,candidate,claimed,now,false);
}
