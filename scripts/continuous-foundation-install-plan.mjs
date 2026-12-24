/** Source-only C fresh foundation transaction candidate. No executable route or approval.
 * Native protected transport must independently verify exact World head, source review,
 * B installation receipt and current production baseline before invoking any write.
 */
import {createHash} from 'node:crypto';
import {FIXED} from './season1-dual-admin-atomic-import.mjs';
import {RECOVERY} from './season1-dual-admin-recovery.mjs';
import {canonical} from './season1-dual-admin-atomic-import.mjs';
import {renderEpochInstallCatalogReview} from './preopen-epoch-install-catalog-review.mjs';
import {reviewFullEpochPostinstall} from './preopen-epoch-full-postinstall-review.mjs';
import {bindScopedBEpochCatalogForFoundation,firstEpochCheckpointPredicate} from './continuous-foundation-b-catalog-review.mjs';
import {sealCatalogReadReview} from './native-catalog-transport-review.mjs';
const hash=x=>createHash('sha256').update(x).digest('hex');
const need=(x,c)=>{if(!x)throw Error('NATIVE_C_FOUNDATION_'+c)};
const h=/^[a-f0-9]{64}$/,g=/^[a-f0-9]{40}$/;
const lit=x=>"'"+String(x).replaceAll("'","''")+"'";
const fixedBody='f39dadde1fd0ad0c3c8681088e34e64ea70185bd0425bdb67c17226d43c64093';
const fixedReview='cb6e66048b99e07d19afdc5785c8784a5acbe850b75448f818f455b7eb3f9a77';
const fixedB='fdaedd54b74a720d61dc09b3805b067cc5fb7732599b8d8a400a0e87655bbe8a';
const frame="-- REVIEW ONLY: full fresh foundation candidate. No activation or ticket authority.\nbegin;\ndo $review$ begin raise exception 'CONTINUOUS_EPOCH_FOUNDATION_REVIEW_ONLY'; end $review$;\n";
const suffix='\nrollback;\n';
const expected={h0:true,tables_count:17,function_bodies_count:27,function_acl_owner_and_definer_count:27,tables_rls_and_raw_acl:true,all_empty:true};
const exact=(x,ks)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).sort().join(',')===ks.slice().sort().join(',');
export function validateFreshFoundationManifest(manifest,manifestSha256,now=Date.now()){
 need(exact(manifest,['purpose','osCommit','worldCommit','worldReviewHead','admissionRef','capacitySha256','protection','expiresAt','priorEpochRunId','priorEpochManifestSha256'])&&manifest.purpose==='INSTALL_WORLD_SEASON1_NATIVE_CONTINUOUS_FOUNDATION'&&[manifest.osCommit,manifest.worldCommit,manifest.worldReviewHead].every(x=>g.test(x))&&[manifest.capacitySha256,manifest.protection,manifest.priorEpochManifestSha256].every(x=>h.test(x))&&/^[1-9][0-9]{0,15}$/.test(manifest.priorEpochRunId)&&/^ADMISSION_[A-F0-9]{64}$/.test(manifest.admissionRef)&&Number.isFinite(Date.parse(manifest.expiresAt))&&new Date(Date.parse(manifest.expiresAt)).toISOString()===manifest.expiresAt&&Date.parse(manifest.expiresAt)>now&&Date.parse(manifest.expiresAt)<=now+3600000&&hash(canonical(manifest))===manifestSha256,'MANIFEST');
 return manifest;
}
export function renderFreshFoundationNativeCandidate({manifest,manifestSha256,foundationReviewSql,preflight,postflight,bOwnerSql,bLegacySql},now=Date.now()){
 validateFreshFoundationManifest(manifest,manifestSha256,now);
 need(hash(foundationReviewSql)===fixedReview&&foundationReviewSql.startsWith(frame)&&foundationReviewSql.endsWith(suffix),'EXACT_REVIEW');
 const body=foundationReviewSql.slice(frame.length,-suffix.length);need(hash(body)===fixedBody,'BODY_PIN');
 need(hash(bOwnerSql)===fixedB,'B_EXACT_SOURCE');
 const b=renderEpochInstallCatalogReview(bOwnerSql,fixedB).readback.sql;
 const bCatalog=bindScopedBEpochCatalogForFoundation(reviewFullEpochPostinstall({legacy:bLegacySql,candidate:bOwnerSql}).readOnlySql);
 const a=sealCatalogReadReview('foundationPre',preflight,manifest.priorEpochRunId,manifestSha256).request.query;
 const z=sealCatalogReadReview('foundationPost',postflight,manifest.priorEpochRunId,manifestSha256).request.query;
 const w=lit(FIXED.worldId),target=`exists(select from pg_control_system() where not pg_is_in_recovery() and inet_server_addr() is not null and encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),(select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex')=${lit(RECOVERY.target)})`;
 const baseline=`exists(select from world_v2.world_head h join world_v2.runtime_opening_admission a using(world_id) join world_v2.opening_seed_simulation_source s using(world_id)
 where h.world_id=${w} and h.world_version=0 and h.event_sequence=0 and a.admission_ref=${lit(manifest.admissionRef)}
 and a.seed_fingerprint=${lit(FIXED.seedFingerprint)} and s.seed_fingerprint=${lit(FIXED.seedFingerprint)}
 and s.native_run_id=51081383307 and s.target_sha256=${lit(RECOVERY.target)} and octet_length(s.rows_jsonl)=2255861 and encode(sha256(convert_to(s.rows_jsonl,'UTF8')),'hex')=${lit(FIXED.data)})
 and not exists(select from world_v2.preopen_ticket) and not exists(select from world_v2.preopen_epoch_ticket) and not exists(select from world_v2.world_writer_lease)
 and not exists(select from world_v2.command_submission where world_id=${w}) and not exists(select from world_v2.authoritative_event where world_id=${w})
 and not exists(select from world_v2.runtime_read_seat where world_id=${w}) and not exists(select from world_v2.world_command_execution_registration where world_id=${w})`;
 const bExact=`((select to_jsonb(q) from (${b}) q) = '{"exact_functions":true,"isolated_owner":true,"exact_v1_cutover":true,"no_ticket":true,"no_lease":true,"h0":true}'::jsonb and (${bCatalog.atomicPredicate}))`;
 const preExact=`(select fresh_core_preflight-'read_only' from (${a}) p) = '{"h0":true,"tables_absent":true,"functions_absent":true,"epoch_bridge_present":true}'::jsonb`;
 const postExact=`(select fresh_core_postflight-'read_only' from (${z}) p) = ${lit(JSON.stringify(expected))}::jsonb`;
 const guard=`begin isolation level read committed;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='3s'; set local statement_timeout='90s';
select pg_advisory_xact_lock(hashtextextended('econmind.preopen.epoch:'||${w},0));
lock table world_v2.world_head in share row exclusive mode;
do $foundation_install_guard$ begin
 if session_user<>'postgres' or current_user<>session_user or current_setting('role')<>'none' or (${target}) is not true or (${baseline}) is not true
 or (${bExact}) is not true or (${preExact}) is not true then raise exception 'C_FOUNDATION_ACTUAL_B_BASELINE_REQUIRED';end if;
end $foundation_install_guard$;
do $first_epoch_checkpoint$ begin
 if ${firstEpochCheckpointPredicate} is not true then raise exception 'C_FIRST_EPOCH_CHECKPOINT_NOT_EMPTY';end if;
end $first_epoch_checkpoint$;
select world_v2.assert_preopen_epoch_issuer_sources(${w},${lit(manifest.admissionRef)},${lit(manifest.capacitySha256)});
`;
 const tail=`
do $foundation_install_after$ begin
 if (${target}) is not true or (${baseline}) is not true or (${bExact}) is not true or (${postExact}) is not true then raise exception 'C_FOUNDATION_ATOMIC_CATALOG_MISMATCH';end if;
end $foundation_install_after$;
commit;
`;
 const sql=guard+body+tail;
 const readback=`select p.fresh_core_postflight, current_setting('transaction_read_only')='on' as read_only, (${target}) as target, (${baseline}) as baseline, (${bExact}) as exact_b from (${z}) p`;
 const precheck=`select p.fresh_core_preflight, current_setting('transaction_read_only')='on' as read_only, (${target}) as target, (${baseline}) as baseline, (${bExact}) as exact_b from (${a}) p`;
 return Object.freeze({classification:'C_FOUNDATION_NATIVE_TRANSACTION_CANDIDATE_NO_AUTHORITY',manifestSha256,bodySha256:fixedBody,sql,sqlSha256:hash(sql),readback,readbackSha256:hash(readback),precheck,precheckSha256:hash(precheck),canInstall:false,canIssue:false,canStart:false,neverReplay:true,missingPrerequisites:['industry first-day source','source revocation fence','work publication','work due']});
}
export function classifyFoundationReadback(p,rows){
 need(p?.classification==='C_FOUNDATION_NATIVE_TRANSACTION_CANDIDATE_NO_AUTHORITY'&&p.canInstall===false&&p.neverReplay===true&&hash(p.readback)===p.readbackSha256,'PLAN');
 const row=Array.isArray(rows)&&rows.length===1?rows[0]:null;
 const r=row?.fresh_core_postflight;
 const ok=Boolean(exact(row,['fresh_core_postflight','read_only','target','baseline','exact_b'])&&row.read_only===true&&row.target===true&&row.baseline===true&&row.exact_b===true&&exact(r,['read_only',...Object.keys(expected)])&&r.read_only===true&&Object.entries(expected).every(([k,v])=>r[k]===v));
 return Object.freeze({exactInstalledH0:ok,neverReplay:true,canInstall:false,canStart:false});
}

// Production authority is intentionally outside this module. A later protected
// runner must verify native run and approval before calling this pure transport.
const sealed=new WeakSet(),consumed=new WeakSet();
export const foundationPlanDigest=p=>hash(canonical({sqlSha256:p.sqlSha256,precheckSha256:p.precheckSha256,readbackSha256:p.readbackSha256}));
export function sealFreshFoundationPlan(envelope,claimed,sources,now=Date.now()){
 need(exact(envelope,['manifest','planSha256'])&&h.test(envelope.planSha256)&&hash(canonical(envelope))===claimed,'ENVELOPE');
 const plan=renderFreshFoundationNativeCandidate({...sources,manifest:envelope.manifest,manifestSha256:hash(canonical(envelope.manifest))},now);
 need(foundationPlanDigest(plan)===envelope.planSha256,'PLAN_DIGEST');
 sealed.add(plan);return plan;
}
function exactFoundationPrecheck(rows){
 const row=Array.isArray(rows)&&rows.length===1?rows[0]:null;
 const r=row?.fresh_core_preflight;
 return exact(row,['fresh_core_preflight','read_only','target','baseline','exact_b'])&&['read_only','target','baseline','exact_b'].every(k=>row[k]===true)&&exact(r,['read_only','h0','tables_absent','functions_absent','epoch_bridge_present'])&&Object.values(r).every(v=>v===true);
}
export async function runSealedFreshFoundationOnce(plan,transport){
 need(sealed.has(plan)&&!consumed.has(plan)&&plan.canInstall===false&&plan.neverReplay===true&&typeof transport==='function'&&hash(plan.sql)===plan.sqlSha256&&hash(plan.precheck)===plan.precheckSha256&&hash(plan.readback)===plan.readbackSha256,'ONE_SHOT_PLAN');
 // Reserve synchronously before the first await; even failed preflight or
 // ambiguous write burns this in-process attempt. No write retry.
 consumed.add(plan);
 const pre=await transport(plan.precheck,true);need(exactFoundationPrecheck(pre),'BASELINE');
 let writeOutcome='HTTP_OK';try{await transport(plan.sql,false)}catch{writeOutcome='TRANSPORT_UNKNOWN_OR_REJECTED'}
 let rows;try{rows=await transport(plan.readback,true)}catch{rows=null}
 return Object.freeze({...classifyFoundationReadback(plan,rows),writeOutcome});
}
