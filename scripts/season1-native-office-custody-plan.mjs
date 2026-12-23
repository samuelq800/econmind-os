/** Protected schema-only CB OMO / Captain source custody. No source adoption,
 * publication, operational login, new membership, ticket, lease or launch. */
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import path from "node:path";
import {FIXED} from "./season1-dual-admin-atomic-import.mjs";
import {RECOVERY} from "./season1-dual-admin-recovery.mjs";
const sha=x=>createHash("sha256").update(x).digest("hex");
const need=(ok,c)=>{if(!ok)throw Error("NATIVE_OFFICE_CUSTODY_"+c);};
const hex=/^[a-f0-9]{64}$/u,commit=/^[a-f0-9]{40}$/u,runId=x=>/^[1-9][0-9]{0,15}$/u.test(x??"")&&Number.isSafeInteger(Number(x));
export const officeActions=Object.freeze({
 INSTALL_WORLD_SEASON1_NATIVE_CB_OMO_CUSTODY:Object.freeze({kind:"CB OMO",pr:286,head:"56c24ed22ca42f52871986a93fc456e3b17be459",renderer:"render-cb-omo-fresh-owner-review.mjs",rendererSha:"a66ec8ed455c7cbb08d9055c3ebde24ee9871ed9dbd2512588651a4ef6ecf263",ci:"Central Bank OMO CHUNKED source review (isolated)",owner:"world_v2_cb_omo_source_owner",reader:"world_v2_cb_omo_source_reader",publisher:"world_v2_cb_omo_source_publisher",tables:["central_bank_omo_adoption","central_bank_omo_quote_adoption","central_bank_omo_original","central_bank_omo_quote","central_bank_omo_revocation"],entry:"publish_central_bank_omo_originals(text,text,text)",readEntry:"lock_central_bank_omo_startup_header(text,text)",sentinel:"REVIEW_ONLY_UNBOUND_CB_OMO"}),
 INSTALL_WORLD_SEASON1_NATIVE_CAPTAIN_CUSTODY:Object.freeze({kind:"Captain",pr:287,head:"2214e4e19ed9c17703b788ee60cf7c56493e0529",renderer:"render-captain-fresh-owner-review.mjs",rendererSha:"768c933594591a8471b4cfe5557bb5cc4d8423e98906f54fdb7d808fe291383c",ci:"Captain fresh owner source review (isolated)",owner:"world_v2_captain_source_owner",reader:"world_v2_captain_source_reader",publisher:"world_v2_admission_release",tables:["captain_operating_source_adoption","captain_operating_original","captain_operating_source_revocation","captain_source_publication_registry"],entry:"register_captain_source_publication(text,text)",readEntry:"lock_captain_operating_originals(text,text,text,text,timestamptz,uuid)",sentinel:"REVIEW_ONLY_UNBOUND_CAPTAIN"})
});
export function validateOfficeCustodyManifest(m,now=Date.now()){
 const c=Object.hasOwn(officeActions,m?.purpose)?officeActions[m.purpose]:null;
 need(m&&Object.keys(m).length===13&&m.schemaVersion==="season1-native-office-custody-v1"&&c&&m.worldReviewHead===c.head&&[m.osCommit,m.worldCommit].every(x=>commit.test(x??"")&&!/^0+$/u.test(x))&&[m.sourceNativeRunId,m.admissionNativeRunId].every(runId)&&[m.sourceAuthorizationSha256,m.admissionManifestSha256,m.planSqlSha256,m.protection].every(x=>hex.test(x??""))&&/^ADMISSION_[A-F0-9]{64}$/u.test(m.admissionRef??"")&&typeof m.expiresAt==="string"&&Number.isFinite(Date.parse(m.expiresAt))&&new Date(Date.parse(m.expiresAt)).toISOString()===m.expiresAt&&Date.parse(m.expiresAt)>now&&Date.parse(m.expiresAt)<=now+3600000,"EXACT_MANIFEST");
 return m;
}
function h0(m){
 return `SET LOCAL search_path=pg_catalog,pg_temp;
 LOCK TABLE world_v2.world_head IN SHARE ROW EXCLUSIVE MODE;
 DO $office_h0$ BEGIN IF session_user<>'postgres' OR current_user<>session_user OR current_setting('transaction_isolation') IS DISTINCT FROM 'read committed'
 OR NOT EXISTS(SELECT FROM pg_control_system() WHERE NOT pg_is_in_recovery() AND inet_server_addr() IS NOT NULL
 AND encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),(select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex')='${RECOVERY.target}')
 OR NOT EXISTS(SELECT FROM world_v2.runtime_opening_admission a JOIN world_v2.opening_seed_simulation_source s USING(world_id)
 JOIN world_v2.opening_seed_payload_manifest m ON m.world_id=a.world_id AND m.seed_fingerprint=a.seed_fingerprint AND s.seed_fingerprint=a.seed_fingerprint
 JOIN world_v2.opening_seed o ON o.world_id=a.world_id AND o.seed_id=a.seed_id AND o.seed_fingerprint=a.seed_fingerprint
 JOIN world_v2.world_head h ON h.world_id=a.world_id
 JOIN world_v2.runtime_admission_publication_permit q ON q.world_id=a.world_id AND 'ADMISSION_'||upper(q.authorization_sha256)=a.admission_ref
 WHERE a.world_id='${FIXED.worldId}' AND a.seed_id='${FIXED.seedId}' AND a.seed_fingerprint='${FIXED.seedFingerprint}'
 AND a.admission_ref='${m.admissionRef}' AND a.authorization_kind='DUAL_ADMIN_NATIVE' AND o.payload_storage='CHUNKED' AND o.canonical_payload IS NULL
 AND s.native_run_id=${m.sourceNativeRunId} AND s.authorization_manifest_sha256='${m.sourceAuthorizationSha256}'
 AND m.native_run_id=s.native_run_id AND m.authorization_manifest_sha256=s.authorization_manifest_sha256 AND m.canonical_sha256='${RECOVERY.seedSha256}' AND m.chunk_count=60 AND m.canonical_bytes=125315740
 AND h.world_version=0 AND h.event_sequence=0 AND encode(sha256(convert_to(s.rows_jsonl,'UTF8')),'hex')='${FIXED.data}'
 AND q.seed_id=a.seed_id AND q.seed_fingerprint=a.seed_fingerprint AND q.replay_binding=a.replay_binding AND q.model_version=a.model_version AND q.authorization_kind=a.authorization_kind
 AND a.admitted_at_real>=q.valid_from AND a.admitted_at_real<q.valid_until AND NOT EXISTS(SELECT FROM world_v2.runtime_admission_publication_revocation r WHERE r.authorization_id=q.authorization_id))
 OR EXISTS(SELECT FROM world_v2.world_writer_lease WHERE world_id='${FIXED.worldId}')
 OR EXISTS(SELECT FROM world_v2.command_submission WHERE world_id='${FIXED.worldId}')
 OR EXISTS(SELECT FROM world_v2.authoritative_event WHERE world_id='${FIXED.worldId}')
 OR EXISTS(SELECT FROM world_v2.runtime_read_seat WHERE world_id='${FIXED.worldId}')
 THEN RAISE EXCEPTION 'NATIVE_OFFICE_ACTUAL_A_ADMISSION_H0_REQUIRED';END IF;END $office_h0$;\n`;
}
function catalog(c,empty=false){
 const tableList=c.tables.map(t=>"to_regclass('world_v2."+t+"')").join(",");
 const noPublic=[c.entry,c.readEntry].map(f=>["anon","authenticated","service_role"].map(r=>`NOT has_function_privilege('${r}','world_v2.${f}','EXECUTE')`).join(" AND ")).join(" AND ");
 const funcs=[c.entry,c.readEntry].map(f=>`EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('world_v2.${f}') AND p.proowner='${c.owner}'::regrole AND p.prosecdef)`).join(" AND ");
 const deniedRoles=[c.publisher,c.reader,"anon","authenticated","service_role"].map(r=>"('"+r+"')").join(",");
 const noDirect=`NOT EXISTS(SELECT FROM pg_class d CROSS JOIN (VALUES ${deniedRoles}) AS principals(role_name) WHERE d.oid IN(${tableList}) AND (has_table_privilege(principals.role_name,d.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') OR has_any_column_privilege(principals.role_name,d.oid,'SELECT,INSERT,UPDATE,REFERENCES')))`;
 const checks=`(SELECT count(*) FROM pg_class c WHERE c.oid IN(${tableList}) AND c.relowner='${c.owner}'::regrole)=${c.tables.length} AND ${funcs} AND ${noPublic}
 AND has_function_privilege('${c.publisher}','world_v2.${c.entry}','EXECUTE')
 AND NOT has_function_privilege('${c.reader}','world_v2.${c.entry}','EXECUTE') AND has_function_privilege('${c.reader}','world_v2.${c.readEntry}','EXECUTE')
 AND ${noDirect} AND NOT has_table_privilege('${c.owner}','world_v2.opening_seed_payload_manifest','SELECT') AND NOT has_any_column_privilege('${c.owner}','world_v2.opening_seed_payload_manifest','SELECT')`;
 return checks+(empty?" AND "+c.tables.map(t=>`NOT EXISTS(SELECT FROM world_v2.${t})`).join(" AND "):"");
}
export function officeCustodyReadback(m){
 const c=officeActions[validateOfficeCustodyManifest(m).purpose];
 const roles=[c.owner,c.reader,...(c.kind==="CB OMO"?[c.publisher]:[])];
 return `select (${catalog(c)}) AS catalog,(select count(*) from pg_roles where rolname in(${roles.map(r=>"'"+r+"'").join(",")}) and not(rolcanlogin or rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication))=${roles.length} as nologin,
 not has_schema_privilege('${c.owner}','world_v2','CREATE') as no_create,exists(select from world_v2.world_head where world_id='${FIXED.worldId}' and world_version=0 and event_sequence=0) as h0,
 not exists(select from world_v2.world_writer_lease where world_id='${FIXED.worldId}') as no_lease,not exists(select from world_v2.command_submission where world_id='${FIXED.worldId}') as no_commands,not exists(select from world_v2.authoritative_event where world_id='${FIXED.worldId}') as no_events,not exists(select from world_v2.runtime_read_seat where world_id='${FIXED.worldId}') as no_seats`;
}
export function bindOfficeCustodyReview(review,m){
 const c=officeActions[validateOfficeCustodyManifest(m).purpose];
 const sentinel=`DO $review_only$ BEGIN RAISE EXCEPTION '${c.sentinel}';END $review_only$;\n`;
 const restore=c.kind==="CB OMO"?`REVOKE ${c.owner} FROM postgres GRANTED BY postgres;\n`:`revoke ${c.owner} from postgres granted by postgres;\n`;
 need(review.startsWith("BEGIN ISOLATION LEVEL READ COMMITTED;\n"+sentinel)&&review.endsWith("COMMIT;")&&review.split(sentinel).length===2&&review.split(restore).length===2,"EXACT_REVIEW_SENTINEL_AND_RESTORE");
 const fresh=`DO $office_fresh$ BEGIN IF ${c.tables.map(t=>"to_regclass('world_v2."+t+"') IS NOT NULL").join(" OR ")} OR to_regprocedure('world_v2.${c.entry}') IS NOT NULL THEN RAISE EXCEPTION 'NATIVE_OFFICE_FRESH_REQUIRED';END IF;END $office_fresh$;\n`;
 const post=`DO $office_catalog$ BEGIN IF NOT(${catalog(c,true)}) THEN RAISE EXCEPTION 'NATIVE_OFFICE_EMPTY_EXACT_CATALOG_REQUIRED';END IF;END $office_catalog$;\n`;
 return review.replace(sentinel,()=>h0(m)+fresh).replace(restore,()=>post+restore).replace(/COMMIT;$/,()=>h0(m)+"COMMIT;");
}
export async function renderOfficeCustodyInstall(root,m){
 const c=officeActions[validateOfficeCustodyManifest(m).purpose],base=path.join(root,"database/proposals");
 const load=async(f,digest)=>{const b=await readFile(path.join(base,f),"utf8");need(sha(b)===digest,"EXACT_SOURCE_BYTES");return b;};
 const importPinned=async(f,digest)=>{await load("helpers/"+f,digest);return import(pathToFileURL(path.join(base,"helpers",f)).href);};
 const helper=await importPinned(c.renderer,c.rendererSha);
 if(c.kind==="Captain")return bindOfficeCustodyReview(helper.renderCaptainFreshReview(await load("captain-operating-custody.sql","80764e1fa83387a53966a530f573d500aa6b309ef84d0e93329a44a52db33b52"),await load("postwar-captain-source-publication.sql","95a23461cc7a70352ca3f0fffec20484e45d464e6ce0e20fb038de6abafd8094")),m);
 const {renderCentralBankOmoChunked}=await importPinned("render-central-bank-omo-chunked.mjs","a6056f6b3968cd530bdfcc586b22aefb56fc8a6b3ce611383536fca365f97771");
 const {renderProtectedCSourceReview}=await importPinned("wrap-reviewed-c-source.mjs","15c216531fd2027b55de93a2c2f70d0cb5c8d72321e33e727b507b8759b55b0e");
 const orig=await load("central-bank-omo-custody.sql","2df239e731e3686524dcb60764906b6e4900266bf5d8d5d326fbf2a8c994a764");
 const header=await readFile(path.join(base,"central-bank-omo-chunked-opening-header.sql"),"utf8");
 const wrapped=renderProtectedCSourceReview("271-omo",renderCentralBankOmoChunked(orig,header));
 return bindOfficeCustodyReview(helper.renderFreshOmoReview(wrapped),m);
}
