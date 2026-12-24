/** Protected adopted day-one FX only. Exact signed policy/receipt and Core
 * quotes from A, no new economic values, identities, lease or clock. */
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import path from "node:path";
import {FIXED} from "./season1-dual-admin-atomic-import.mjs";
import {RECOVERY} from "./season1-dual-admin-recovery.mjs";
const sha=x=>createHash("sha256").update(x).digest("hex");
const hex=/^[a-f0-9]{64}$/u, commit=/^[a-f0-9]{40}$/u;
const runId=x=>/^[1-9][0-9]{0,15}$/u.test(x??"")&&Number.isSafeInteger(Number(x));
const need=(ok,c)=>{if(!ok)throw Error("NATIVE_FX_"+c);};
export const install="INSTALL_WORLD_SEASON1_NATIVE_DAY_ONE_FX";
export const publish="PUBLISH_WORLD_SEASON1_NATIVE_DAY_ONE_FX";
export const reviewHead="d45a946eff140f42af4872ce62721edc0ee96f22";
export const wrappedSourceSha="14b3bfb8aba10e4e6d9008332f77bacdeb4f9176ae7f42cb7b1cbd781b3bd80c";
export const publicationSha="002f1a605c12157c87a8c62e9798c9fc7add7969aabbdb48f1c91ee35d9de8a6";
const owner="world_v2_day_one_fx_source_owner",publisher="world_v2_day_one_fx_source_publisher",reader="world_v2_day_one_fx_source_reader";
const tables=["postwar_day_one_fx_source_original","postwar_day_one_fx_quote_original","postwar_day_one_fx_source_revocation","postwar_day_one_fx_quote_revocation"];
export function validateFxManifest(m,now=Date.now()){
 const pub=m?.purpose===publish;
 need(m&&Object.keys(m).length===(pub?16:13)&&m.schemaVersion==="season1-native-day-one-fx-v1"&&[install,publish].includes(m.purpose)&&m.worldReviewHead===reviewHead&&
 [m.osCommit,m.worldCommit].every(x=>commit.test(x??"")&&!/^0+$/u.test(x))&&[m.sourceNativeRunId,m.admissionNativeRunId].every(runId)&&
 [m.sourceAuthorizationSha256,m.admissionManifestSha256,m.planSqlSha256,m.protection].every(x=>hex.test(x??""))&&
 /^ADMISSION_[A-F0-9]{64}$/u.test(m.admissionRef??"")&&(!pub||(runId(m.fxInstallNativeRunId)&&hex.test(m.fxInstallManifestSha256??"")&&m.publicationSha256===publicationSha))&&
 typeof m.expiresAt==="string"&&Number.isFinite(Date.parse(m.expiresAt))&&new Date(Date.parse(m.expiresAt)).toISOString()===m.expiresAt&&Date.parse(m.expiresAt)>now&&Date.parse(m.expiresAt)<=now+3600000,"EXACT_MANIFEST");
 return m;
}
function h0(m){
 return `SET LOCAL search_path=pg_catalog,pg_temp;
 LOCK TABLE world_v2.world_head IN SHARE ROW EXCLUSIVE MODE;
 DO $actual_fx$ BEGIN IF session_user<>'postgres' OR current_user<>session_user OR current_setting('transaction_isolation') IS DISTINCT FROM 'read committed'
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
 THEN RAISE EXCEPTION 'NATIVE_FX_ACTUAL_A_ADMISSION_H0_REQUIRED';END IF;END $actual_fx$;\n`;
}
function catalog(){
 return `(SELECT count(*) FROM pg_class c WHERE c.oid IN(${tables.map(t=>"to_regclass('world_v2."+t+"')").join(",")}) AND c.relowner='${owner}'::regrole AND c.relrowsecurity AND c.relforcerowsecurity)=4
 AND EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('world_v2.publish_postwar_day_one_fx_originals(text)') AND p.proowner='${owner}'::regrole AND p.prosecdef)
 AND has_function_privilege('${publisher}','world_v2.publish_postwar_day_one_fx_originals(text)','EXECUTE')
 AND NOT has_function_privilege('${reader}','world_v2.publish_postwar_day_one_fx_originals(text)','EXECUTE')
 AND NOT has_function_privilege('anon','world_v2.publish_postwar_day_one_fx_originals(text)','EXECUTE')
 AND NOT has_function_privilege('authenticated','world_v2.publish_postwar_day_one_fx_originals(text)','EXECUTE')
 AND NOT has_function_privilege('service_role','world_v2.publish_postwar_day_one_fx_originals(text)','EXECUTE')`;
}
export function bindFxInstall(wrapped,m,now=Date.now()){
 validateFxManifest(m,now);
 const marker="GRANT CREATE ON SCHEMA world_v2 TO "+owner+";\n",restore="REVOKE CREATE ON SCHEMA world_v2 FROM "+owner+";\n";
 need(m.purpose===install&&sha(wrapped)===wrappedSourceSha&&wrapped.startsWith("BEGIN;\n")&&wrapped.endsWith("COMMIT;")&&wrapped.split(marker).length===2&&wrapped.split(restore).length===2,"EXACT_WRAPPED_SOURCE");
 const fresh=`DO $fresh_fx$ BEGIN IF ${tables.map(t=>"to_regclass('world_v2."+t+"') IS NOT NULL").join(" OR ")}
 OR to_regprocedure('world_v2.publish_postwar_day_one_fx_originals(text)') IS NOT NULL
 THEN RAISE EXCEPTION 'NATIVE_FX_FRESH_SOURCE_REQUIRED';END IF;END $fresh_fx$;\n`;
 const after=`DO $fx_catalog$ BEGIN IF NOT(${catalog()})
 OR EXISTS(SELECT FROM world_v2.postwar_day_one_fx_source_original)
 OR EXISTS(SELECT FROM world_v2.postwar_day_one_fx_quote_original)
 THEN RAISE EXCEPTION 'NATIVE_FX_EMPTY_EXACT_INSTALL_REQUIRED';END IF;END $fx_catalog$;\n`;
 // The existing reviewed custody SQL creates these exact roles if absent,
 // but its protective wrapper used to require them before reaching that SQL.
 // Fresh installation only: existing/partial role sets require reconciliation.
 const baseline=`DO $fx_fresh_roles$ BEGIN
 IF session_user<>'postgres' OR current_user<>session_user OR current_setting('role')<>'none'
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='postgres' AND rolcreaterole AND rolbypassrls AND NOT rolsuper)
 OR NOT EXISTS(SELECT FROM pg_roles WHERE oid=10 AND rolname='supabase_admin' AND rolsuper)
 OR EXISTS(SELECT FROM pg_roles WHERE rolname IN('${owner}','${publisher}','${reader}'))
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='world_v2_admission_owner' AND NOT (rolcanlogin OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication))
 OR (SELECT count(*) FROM pg_auth_members WHERE roleid='world_v2_admission_owner'::regrole AND member='postgres'::regrole)<>1
 OR NOT EXISTS(SELECT FROM pg_auth_members WHERE roleid='world_v2_admission_owner'::regrole AND member='postgres'::regrole AND grantor='supabase_admin'::regrole AND admin_option AND NOT inherit_option AND NOT set_option)
 OR pg_has_role('postgres','world_v2_admission_owner','SET') OR pg_has_role('postgres','world_v2_admission_owner','USAGE') OR has_schema_privilege('world_v2_admission_owner','world_v2','CREATE')
 OR (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='world_v2' AND c.relname IN('runtime_admission_publication_permit','runtime_admission_publication_revocation') AND c.relowner='world_v2_admission_owner'::regrole AND c.relkind='r' AND NOT c.relrowsecurity AND NOT c.relforcerowsecurity)<>2
 THEN RAISE EXCEPTION 'NATIVE_FX_FRESH_ROLE_OR_ADMISSION_OWNER_BASELINE' USING ERRCODE='42501';END IF;END $fx_fresh_roles$;
`;
 const roles=`SET LOCAL createrole_self_grant='';
${[owner,publisher,reader].map(n=>`CREATE ROLE ${n} NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;`).join("\n")}
`;
 const combined=`grant select on world_v2.world_head,world_v2.opening_seed,world_v2.runtime_opening_admission,world_v2.runtime_admission_publication_permit,world_v2.runtime_admission_publication_revocation,world_v2.current_commit_authorization,world_v2.runtime_read_seat,world_v2.projection_entitlement to ${owner};`;
 const column=`grant update(authorization_id)on world_v2.runtime_admission_publication_permit to ${owner};`;
 need(wrapped.split(combined).length===2&&wrapped.split(column).length===2,"EXACT_ADMISSION_OWNER_GRANTS");
 const split=`grant select on world_v2.world_head,world_v2.opening_seed,world_v2.runtime_opening_admission,world_v2.current_commit_authorization,world_v2.runtime_read_seat,world_v2.projection_entitlement to ${owner};
 GRANT world_v2_admission_owner TO postgres WITH ADMIN FALSE,INHERIT FALSE,SET TRUE GRANTED BY postgres;
 SET LOCAL ROLE world_v2_admission_owner;
 grant select on world_v2.runtime_admission_publication_permit,world_v2.runtime_admission_publication_revocation to ${owner};
 ${column}
 RESET ROLE;
 REVOKE world_v2_admission_owner FROM postgres GRANTED BY postgres;
 DO $fx_admission_restored$ BEGIN IF (SELECT count(*) FROM pg_auth_members WHERE roleid='world_v2_admission_owner'::regrole AND member='postgres'::regrole)<>1 OR pg_has_role('postgres','world_v2_admission_owner','SET') OR pg_has_role('postgres','world_v2_admission_owner','USAGE') OR NOT has_table_privilege('${owner}','world_v2.runtime_admission_publication_permit','SELECT') OR NOT has_table_privilege('${owner}','world_v2.runtime_admission_publication_revocation','SELECT') OR NOT has_column_privilege('${owner}','world_v2.runtime_admission_publication_permit','authorization_id','UPDATE') THEN RAISE EXCEPTION 'NATIVE_FX_ADMISSION_OWNER_RESTORE';END IF;END $fx_admission_restored$;`;
 return wrapped.replace(/^BEGIN;/,()=>"BEGIN ISOLATION LEVEL READ COMMITTED;\n"+h0(m)+fresh+baseline+roles+roleGuard()).replace(column,"").replace(combined,()=>split).replace(marker,()=>marker+h0(m)+fresh).replace(restore,()=>after+h0(m)+restore).replace(/COMMIT;$/,()=>roleGuard()+"COMMIT;");
}
function roleGuard(){
 return `DO $fx_role$ DECLARE r record;BEGIN IF session_user<>'postgres' OR current_user<>'postgres' OR current_setting('role')<>'none'
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='postgres' AND rolcreaterole AND rolbypassrls AND NOT rolsuper)
 OR (SELECT count(*) FROM pg_roles WHERE rolname IN('${owner}','${publisher}','${reader}'))<>3
 THEN RAISE EXCEPTION 'NATIVE_FX_ROLE_BASELINE';END IF;
 FOR r IN SELECT * FROM pg_roles WHERE rolname IN('${owner}','${publisher}','${reader}') LOOP IF
 r.rolcanlogin OR r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication
 OR (SELECT count(*) FROM pg_auth_members WHERE roleid=r.oid AND member='postgres'::regrole)<>1
 OR NOT EXISTS(SELECT FROM pg_auth_members WHERE roleid=r.oid AND member='postgres'::regrole AND grantor='supabase_admin'::regrole AND admin_option AND NOT inherit_option AND NOT set_option)
 OR pg_has_role('postgres',r.oid,'SET') OR pg_has_role('postgres',r.oid,'USAGE') OR has_schema_privilege(r.oid,'world_v2','CREATE')
 THEN RAISE EXCEPTION 'NATIVE_FX_ROLE_EDGE_DRIFT';END IF;END LOOP;END $fx_role$;\n`;
}
export function bindFxPublication(doc,m,now=Date.now()){
 validateFxManifest(m,now);
 need(m.purpose===publish&&typeof doc==="string"&&sha(doc)===publicationSha&&Buffer.byteLength(doc)===119788&&!doc.includes("$fx_doc$"),"EXACT_ADOPTED_PUBLICATION");
 const d=JSON.parse(doc);
 need(d.worldId===FIXED.worldId&&d.seedId===FIXED.seedId&&d.seedFingerprint===FIXED.seedFingerprint&&d.canonicalSeedSha256===RECOVERY.seedSha256&&d.quotes?.length===70,"DOCUMENT_BINDING");
 const quotes=d.quotes.map(x=>JSON.parse(x.quoteText));
 need(quotes.every((x,i)=>x.countryId==="COUNTRY_"+String(i+1).padStart(2,"0")&&/^[A-Z0-9_]+$/u.test(x.quoteRef)),"QUOTE_ROSTER");
 const literal="$fx_doc$"+doc+"$fx_doc$",refs=quotes.map((q,i)=>"('"+q.countryId+"','"+q.quoteRef+"','"+sha(d.quotes[i].quoteText)+"')").join(",");
 return "BEGIN ISOLATION LEVEL READ COMMITTED;\n"+roleGuard()+
 `GRANT ${owner} TO postgres WITH ADMIN FALSE,INHERIT TRUE,SET TRUE GRANTED BY postgres;
 GRANT ${publisher} TO postgres WITH ADMIN FALSE,INHERIT FALSE,SET TRUE GRANTED BY postgres;\n`+h0(m)+
 `DO $fresh$ BEGIN IF NOT(${catalog()}) OR EXISTS(SELECT FROM world_v2.postwar_day_one_fx_source_original)
 OR EXISTS(SELECT FROM world_v2.postwar_day_one_fx_quote_original) THEN RAISE EXCEPTION 'NATIVE_FX_INSTALL_OR_PARTIAL_RECONCILE_REQUIRED';END IF;END $fresh$;
 SET LOCAL ROLE ${publisher}; SELECT * FROM world_v2.publish_postwar_day_one_fx_originals(${literal}); RESET ROLE;
 DO $readback$ BEGIN IF NOT EXISTS(SELECT FROM world_v2.postwar_day_one_fx_source_original s WHERE s.world_id='${FIXED.worldId}' AND s.seed_id='${FIXED.seedId}' AND s.seed_fingerprint='${FIXED.seedFingerprint}' AND s.admission_ref='${m.admissionRef}' AND s.canonical_seed_sha256='${RECOVERY.seedSha256}'
 AND s.publication_text=${literal} AND s.publication_sha256='${publicationSha}' AND s.issuer_role='${publisher}'
 AND s.registration_ref='FX_REG_'||upper(encode(sha256(convert_to(s.world_id||chr(10)||s.seed_fingerprint||chr(10)||s.admission_ref||chr(10)||s.publication_sha256,'UTF8')),'hex')))
 OR (SELECT count(*) FROM world_v2.postwar_day_one_fx_quote_original WHERE world_id='${FIXED.worldId}')<>70
 OR EXISTS(SELECT FROM (VALUES ${refs}) p(country_id,quote_ref,quote_sha) LEFT JOIN world_v2.postwar_day_one_fx_quote_original q ON q.world_id='${FIXED.worldId}' AND q.country_id=p.country_id
 WHERE q.country_id IS NULL OR q.quote_ref IS DISTINCT FROM p.quote_ref OR q.quote_text_sha256 IS DISTINCT FROM p.quote_sha OR q.quote_text_sha256 IS DISTINCT FROM encode(sha256(convert_to(q.quote_text,'UTF8')),'hex') OR q.source_revision IS DISTINCT FROM 'FX_REV_'||upper(p.quote_sha))
 OR EXISTS(SELECT FROM world_v2.postwar_day_one_fx_source_revocation) OR EXISTS(SELECT FROM world_v2.postwar_day_one_fx_quote_revocation)
 THEN RAISE EXCEPTION 'NATIVE_FX_EXACT_70_READBACK_REQUIRED';END IF;END $readback$;\n`+h0(m)+
 `REVOKE ${publisher} FROM postgres GRANTED BY postgres;
 REVOKE ${owner} FROM postgres GRANTED BY postgres;\n`+roleGuard()+"COMMIT;";
}
export async function renderFxInstall(root,m,now=Date.now()){
 const base=path.join(root,"database/proposals");
 const {renderPostwarDayOneFxChunked}=await import(pathToFileURL(path.join(base,"helpers/render-postwar-day-one-fx-chunked.mjs")).href);
 const {renderProtectedCSourceReview}=await import(pathToFileURL(path.join(base,"helpers/wrap-reviewed-c-source.mjs")).href);
 const sql=renderPostwarDayOneFxChunked(await readFile(path.join(base,"postwar-day-one-fx-custody.sql"),"utf8"),await readFile(path.join(base,"postwar-day-one-fx-chunked-source-proof.sql"),"utf8"));
 return bindFxInstall(renderProtectedCSourceReview("272-fx",sql),m,now);
}
