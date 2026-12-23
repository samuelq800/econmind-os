/** Source-only Social opening plan. Native publication requires separately
 * verified A/B/C, Office H0 documents and actual protected release receipts.
 * Does not create economic events, a clock, a seat, a lease or a login. */
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import path from "node:path";
import {FIXED,canonical} from "./season1-dual-admin-atomic-import.mjs";
import {RECOVERY} from "./season1-dual-admin-recovery.mjs";
const sha=x=>createHash("sha256").update(x).digest("hex");
const hex=/^[a-f0-9]{64}$/u,git=/^[a-f0-9]{40}$/u,id=/^[1-9][0-9]{0,15}$/u;
const need=(v,c)=>{if(!v)throw Error("NATIVE_SOCIAL_"+c);};
export const action="INSTALL_WORLD_SEASON1_NATIVE_SOCIAL_SOURCE";
export const sourcePins=Object.freeze({
 "273-social-startup":"65a468e95884fee5a765e95e227344b0279942013ca29887f206675e07a7ac0f",
 "274-social-prefix":"d25a26ac50d10032c716fd1abe25ad5ac8189510135f90021b1169410f634418",
 "276-social-licence":"84c08341530784be2054e2e0f593bc90e8e2da6d147bcbb052b014bf6db8433f",
 "277-social-match":"4804bcf890ca3833dfed770db4b6ebd807be84ba86fe182b097fea552128afa6",
});
const roster=Array.from({length:70},(_,i)=>"COUNTRY_"+String(i+1).padStart(2,"0"));
const operating="SOURCE_POSTWAR_OPERATING_V1",payload="sha256:ba9ad8f6117d8bb8535cd6572b9092d25779add30e8050b35186606ec860e1cc";
const roles={
 financeOwner:"world_v2_finance_budget_source_owner",socialOwner:"world_v2_social_source_owner",socialPublisher:"world_v2_social_source_publisher",projectionOwner:"world_v2_postwar_projection_owner",projectionPublisher:"world_v2_postwar_projection_publisher"
};
export const licencePinSha="c474a836aa62f9f0e437c15a9c6e5298a1f71ab2f1152d9bae8f74d4f290e666";
export function validateSocialManifest(m,now=Date.now()){
 need(m&&Object.keys(m).length===20&&m.schemaVersion==="season1-native-social-source-v1"&&m.purpose===action&&
 [m.osCommit,m.worldCommit].every(x=>git.test(x??"")&&!/^0+$/u.test(x))&&[m.sourceNativeRunId,m.admissionNativeRunId,m.financeNativeRunId,m.cPublicationNativeRunId,m.projectionPublicationNativeRunId].every(x=>id.test(x??"")&&Number.isSafeInteger(Number(x)))&&
 [m.sourceAuthorizationSha256,m.admissionManifestSha256,m.financeManifestSha256,m.cPublicationManifestSha256,m.projectionPublicationManifestSha256,m.capacityDigest,m.sourceBundleSha256,m.planSha256,m.protection].every(x=>hex.test(x??""))&&
 /^ADMISSION_[A-F0-9]{64}$/u.test(m.admissionRef??"")&&typeof m.expiresAt==="string"&&Number.isFinite(Date.parse(m.expiresAt))&&new Date(Date.parse(m.expiresAt)).toISOString()===m.expiresAt&&Date.parse(m.expiresAt)>now&&Date.parse(m.expiresAt)<=now+3600000,"EXACT_MANIFEST");
 return m;
}
export function verifyLicenceDocs(rawPins,rawDocs){
 need(sha(rawPins)===licencePinSha,"EXACT_LICENCE_PINS");
 const p=JSON.parse(rawPins),docs=JSON.parse(rawDocs);
 need(p.worldId===FIXED.worldId&&p.seedId===FIXED.seedId&&p.seedFingerprint===FIXED.seedFingerprint&&p.canonicalSeedSha256===RECOVERY.seedSha256&&Array.isArray(docs)&&docs.length===70&&p.countries?.length===70,"LICENCE_SOURCE_BOUNDARY");
 const out=docs.map((d,i)=>{
  const pin=p.countries[i];
  need(d.countryId===roster[i]&&pin.countryId===d.countryId&&d.sha256===sha(d.text)&&d.sha256===pin.sha256&&String(Buffer.byteLength(d.text))===pin.bytes&&String(d.licences?.length)===pin.licences&&Buffer.byteLength(d.text)<=160000&&!d.text.includes("$social_licence$")&&Array.isArray(d.licences),"EXACT_LICENCE_COUNTRY_"+i);
  const actual=JSON.parse(d.text).countries;
  need(actual?.length===1&&actual[0]?.countryId===d.countryId&&actual[0]?.npcUsageLicenses?.length===d.licences.length,"EXACT_SOURCE_LICENCE_ROSTER");
  for(const [j,v] of d.licences.entries())need(typeof v.id==="string"&&sha(v.canonical)===v.sha256&&JSON.parse(v.canonical).licenseId===v.id&&canonical(actual[0].npcUsageLicenses[j])===v.canonical,"EXACT_LICENCE_ORIGINAL");
  return d;
 });
 need(out.reduce((n,d)=>n+d.licences.length,0)===122,"EXACT_122_LICENCES");
 return out;
}
export async function renderSourceWrappers(root){
 const b=path.join(root,"database/proposals"),config=path.join(root,"config/postwar-genesis"),read=f=>readFile(path.join(b,f),"utf8");
 const load=f=>import(pathToFileURL(path.join(b,"helpers",f)).href);
 const {renderProtectedCSourceReview}=await load("wrap-reviewed-c-source.mjs");
 const {renderPostwarSocialStartupChunked}=await load("render-postwar-social-startup-chunked.mjs");
 const {renderPostwarSocialPrefixChunked}=await load("render-postwar-social-prefix-chunked.mjs");
 const {renderPostwarSocialLicenceChunked}=await load("render-postwar-social-licence-chunked.mjs");
 const {renderSocialMatchRegistrationChunked}=await load("render-social-match-registration-chunked.mjs");
 const raw=[
 ["273-social-startup",renderPostwarSocialStartupChunked(await read("postwar-social-startup-seed-header.sql"))],
 ["274-social-prefix",renderPostwarSocialPrefixChunked(await read("postwar-social-current-prefix-read.sql"),await read("social-prefix-compact-source-bridge.sql"))],
 ["276-social-licence",renderPostwarSocialLicenceChunked(await read("postwar-social-employment-creation.sql"),await readFile(path.join(config,"social-employment-creation-chunked-pins.v1.json")))],
 ["277-social-match",renderSocialMatchRegistrationChunked(await read("social-operating-match-publisher.sql"),await readFile(path.join(config,"social-match-day-zero-chunked-pins.v1.json")))]
 ];
 return raw.map(([kind,source])=>{const sql=renderProtectedCSourceReview(kind,source);need(sha(sql)===sourcePins[kind]&&sql.startsWith("BEGIN;\n")&&sql.endsWith("COMMIT;"),"EXACT_REVIEWED_WRAPPER_"+kind);return {kind,sql};});
}
function baseline(names){
 const list=names.map(r=>"'"+r+"'").join(",");
 return `DO $social_roles$ DECLARE r record;BEGIN IF session_user<>'postgres' OR current_user<>session_user OR current_setting('role')<>'none'
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='postgres' AND rolcreaterole AND rolbypassrls AND NOT rolsuper)
 OR (SELECT count(*) FROM pg_roles WHERE rolname IN(${list}))<>${names.length} THEN RAISE EXCEPTION 'NATIVE_SOCIAL_ROLE_BASELINE';END IF;
 FOR r IN SELECT * FROM pg_roles WHERE rolname IN(${list}) LOOP IF
 r.rolcanlogin OR r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication
 OR (SELECT count(*) FROM pg_auth_members WHERE roleid=r.oid AND member='postgres'::regrole)<>1
 OR NOT EXISTS(SELECT FROM pg_auth_members WHERE roleid=r.oid AND member='postgres'::regrole AND grantor='supabase_admin'::regrole AND admin_option AND NOT inherit_option AND NOT set_option)
 OR pg_has_role('postgres',r.oid,'SET') OR pg_has_role('postgres',r.oid,'USAGE') OR has_schema_privilege(r.oid,'world_v2','CREATE')
 THEN RAISE EXCEPTION 'NATIVE_SOCIAL_ROLE_EDGE_DRIFT';END IF;END LOOP;END $social_roles$;\n`;
}
function protectedOwners(names,publisherNames=[]){
 const all=[...names,...publisherNames];
 return {start:baseline(all)+names.map(r=>`GRANT ${r} TO postgres WITH ADMIN FALSE,INHERIT TRUE,SET TRUE GRANTED BY postgres;\n`).join("")+publisherNames.map(r=>`GRANT ${r} TO postgres WITH ADMIN FALSE,INHERIT FALSE,SET TRUE GRANTED BY postgres;\n`).join(""),
 end:all.slice().reverse().map(r=>`REVOKE ${r} FROM postgres GRANTED BY postgres;\n`).join("")+baseline(all)};
}
function actual(m){
 return `SET LOCAL search_path=pg_catalog,pg_temp;
LOCK TABLE world_v2.world_head IN SHARE ROW EXCLUSIVE MODE;
DO $social_actual$ BEGIN IF session_user<>'postgres' OR current_user<>session_user OR current_setting('transaction_isolation') IS DISTINCT FROM 'read committed'
 OR NOT EXISTS(SELECT FROM pg_control_system() WHERE NOT pg_is_in_recovery() AND inet_server_addr() IS NOT NULL AND encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),(select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex')='${RECOVERY.target}')
 OR NOT EXISTS(SELECT FROM world_v2.runtime_opening_admission a JOIN world_v2.opening_seed_simulation_source s USING(world_id)
 JOIN world_v2.opening_seed_payload_manifest m ON m.world_id=a.world_id AND m.seed_fingerprint=a.seed_fingerprint AND s.seed_fingerprint=a.seed_fingerprint
 JOIN world_v2.world_head h ON h.world_id=a.world_id JOIN world_v2.runtime_admission_publication_permit q ON q.world_id=a.world_id AND 'ADMISSION_'||upper(q.authorization_sha256)=a.admission_ref
 WHERE a.world_id='${FIXED.worldId}' AND a.seed_id='${FIXED.seedId}' AND a.seed_fingerprint='${FIXED.seedFingerprint}' AND a.authorization_kind='DUAL_ADMIN_NATIVE' AND a.admission_ref='${m.admissionRef}'
 AND s.native_run_id=${m.sourceNativeRunId} AND s.authorization_manifest_sha256='${m.sourceAuthorizationSha256}'
 AND m.native_run_id=s.native_run_id AND m.authorization_manifest_sha256=s.authorization_manifest_sha256 AND m.canonical_sha256='${RECOVERY.seedSha256}' AND m.chunk_count=60 AND m.canonical_bytes=125315740
 AND h.world_version=0 AND h.event_sequence=0 AND encode(sha256(convert_to(s.rows_jsonl,'UTF8')),'hex')='${FIXED.data}'
 AND q.seed_id=a.seed_id AND q.seed_fingerprint=a.seed_fingerprint AND q.replay_binding=a.replay_binding AND q.model_version=a.model_version AND q.authorization_kind=a.authorization_kind
 AND q.source_bundle_sha256='${m.sourceBundleSha256}' AND a.admitted_at_real>=q.valid_from AND a.admitted_at_real<q.valid_until AND NOT EXISTS(SELECT FROM world_v2.runtime_admission_publication_revocation r WHERE r.authorization_id=q.authorization_id))
 OR EXISTS(SELECT FROM world_v2.world_writer_lease WHERE world_id='${FIXED.worldId}')
 OR EXISTS(SELECT FROM world_v2.command_submission WHERE world_id='${FIXED.worldId}')
 OR EXISTS(SELECT FROM world_v2.authoritative_event WHERE world_id='${FIXED.worldId}')
 OR EXISTS(SELECT FROM world_v2.runtime_read_seat WHERE world_id='${FIXED.worldId}')
 THEN RAISE EXCEPTION 'NATIVE_SOCIAL_ACTUAL_H0_REQUIRED';END IF;END $social_actual$;\n`;
}
function originalGuard(m){
 const w=FIXED.worldId;
 return `DO $original$ BEGIN
 IF NOT EXISTS(SELECT FROM world_v2.finance_budget_capacity_original WHERE world_id='${w}' GROUP BY world_id HAVING count(*)=70
 AND array_agg(country_id ORDER BY country_id)=ARRAY(SELECT 'COUNTRY_'||lpad(i::text,2,'0') FROM generate_series(1,70)i)
 AND bool_and(admission_ref='${m.admissionRef}' AND seed_fingerprint='${FIXED.seedFingerprint}' AND source_sha256=encode(sha256(convert_to(source_text,'UTF8')),'hex'))
 AND encode(sha256(convert_to(jsonb_agg(jsonb_build_array(country_id,source_sha256) ORDER BY country_id)::text,'UTF8')),'hex')='${m.capacityDigest}')
 OR EXISTS(SELECT FROM world_v2.finance_budget_capacity_revocation r JOIN world_v2.finance_budget_capacity_original c USING(capacity_ref) WHERE c.world_id='${w}')
 OR (SELECT count(*) FROM world_v2.finance_budget_mixed_social_original WHERE world_id='${w}' AND admission_ref='${m.admissionRef}' AND seed_fingerprint='${FIXED.seedFingerprint}' AND source_sha256=encode(sha256(convert_to(source_text,'UTF8')),'hex') AND scope_sha256=encode(sha256(convert_to(scope_document,'UTF8')),'hex'))<>70
 OR (SELECT count(*) FROM world_v2.social_operating_source_registration WHERE world_id='${w}' AND admission_ref='${m.admissionRef}' AND seed_fingerprint='${FIXED.seedFingerprint}' AND source_id='${operating}' AND source_payload_hash='${payload}' AND issuer_role='${roles.socialPublisher}')<>70
 OR EXISTS(SELECT FROM world_v2.social_operating_source_revocation r JOIN world_v2.social_operating_source_registration s USING(registration_ref) WHERE s.world_id='${w}')
 OR (SELECT count(*) FROM world_v2.postwar_office_projection_document WHERE world_id='${w}' AND admission_ref='${m.admissionRef}' AND seed_fingerprint='${FIXED.seedFingerprint}' AND source_bundle_sha256='${m.sourceBundleSha256}' AND world_version=0 AND event_sequence=0)<>1120
 THEN RAISE EXCEPTION 'NATIVE_SOCIAL_EXISTING_B_C_PROJECTION_ORIGINALS_REQUIRED';END IF;END $original$;\n`;
}
function fresh(){
 return `DO $social_fresh$ BEGIN
 IF to_regprocedure('world_v2.lock_social_startup_seed_header(text,text)') IS NOT NULL OR to_regclass('world_v2.postwar_social_prefix_scope') IS NOT NULL OR to_regclass('world_v2.postwar_social_employment_creation_licence') IS NOT NULL OR to_regclass('world_v2.social_operating_match_publisher') IS NOT NULL OR to_regprocedure('world_v2.read_postwar_office_projection_v1_page(text,text,text,integer,integer,text)') IS NOT NULL
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('world_v2.read_postwar_office_projection_page(text,text,text,integer,integer,text)') AND p.proowner='world_v2_postwar_projection_owner'::regrole AND p.prosecdef AND encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='ce4477def490cd613dd615cc7c53668fecce08077bdbaf707bd53b2140cc7303')
 THEN RAISE EXCEPTION 'NATIVE_SOCIAL_FRESH_RECONCILE_REQUIRED';END IF;END $social_fresh$;\n`;
}
const head="BEGIN ISOLATION LEVEL READ COMMITTED;\n",tail="COMMIT;";
const allOwners=[roles.financeOwner,roles.socialOwner,roles.projectionOwner];
export async function renderSocialSourcePlan(root,rawPins,rawDocs,m,now=Date.now()){
 validateSocialManifest(m,now);const docs=verifyLicenceDocs(rawPins,rawDocs),wrappers=await renderSourceWrappers(root);
 const access=protectedOwners(allOwners),initial=head+actual(m)+access.start+originalGuard(m)+fresh()+access.end+
 wrappers.map(x=>x.sql.slice("BEGIN;\n".length,-"COMMIT;".length)).join("\n")+tail;
 const rows=docs.flatMap(d=>d.licences.map(x=>[d.countryId,x.id,x.sha256]));
 const make=(id,sql)=>({id,sql,sha256:sha(sql)}),transactions=[make("INSTALL",initial)];
 const scopeAccess=protectedOwners(allOwners);
 const scopeSql=head+actual(m)+scopeAccess.start+originalGuard(m)+
 `DO $scope_fresh$ BEGIN IF EXISTS(SELECT FROM world_v2.postwar_social_prefix_scope WHERE world_id='${FIXED.worldId}') THEN RAISE EXCEPTION 'NATIVE_SOCIAL_PREFIX_RECONCILE_REQUIRED';END IF; END $scope_fresh$;\n`+
 `SET LOCAL ROLE ${roles.projectionOwner};SELECT world_v2.prepare_postwar_social_prefix_scopes('${FIXED.worldId}');RESET ROLE;
 DO $scopes$ BEGIN IF (SELECT count(*) FROM world_v2.postwar_social_prefix_scope WHERE world_id='${FIXED.worldId}')<>70 OR EXISTS(SELECT FROM world_v2.finance_budget_mixed_social_original c LEFT JOIN world_v2.postwar_social_prefix_scope s USING(world_id,country_id) WHERE c.world_id='${FIXED.worldId}' AND (s.country_id IS NULL OR s.scope_document IS DISTINCT FROM c.scope_document OR s.scope_sha256 IS DISTINCT FROM c.scope_sha256)) THEN RAISE EXCEPTION 'NATIVE_SOCIAL_EXACT_70_PREFIX_REQUIRED';END IF;END $scopes$;\n`+scopeAccess.end+tail;
 transactions.push(make("PREFIX_SCOPES",scopeSql));
 const pubAccess=protectedOwners(allOwners,[roles.projectionPublisher,roles.socialPublisher]);
 for(let i=0;i<docs.length;i+=5){
  const batch=docs.slice(i,i+5);
  const calls=batch.map(d=>`SELECT world_v2.prepare_postwar_social_employment_creation_licences_bounded('${FIXED.worldId}','${d.countryId}',$social_licence$${d.text}$social_licence$);`).join("\n");
  const match=batch.map(d=>`SELECT count(*) FROM world_v2.register_social_operating_match_publisher('${FIXED.worldId}','${d.countryId}');`).join("\n");
  const previousLicences=docs.slice(0,i).reduce((n,d)=>n+d.licences.length,0);
  const sql=head+actual(m)+pubAccess.start+originalGuard(m)+`DO $social_batch$ BEGIN IF (SELECT count(*) FROM world_v2.postwar_social_employment_creation_licence WHERE world_id='${FIXED.worldId}')<>${previousLicences} OR (SELECT count(*) FROM world_v2.social_operating_match_publisher WHERE world_id='${FIXED.worldId}')<>${i} THEN RAISE EXCEPTION 'NATIVE_SOCIAL_PARTIAL_RECONCILE_REQUIRED';END IF;END $social_batch$;\nSET LOCAL ROLE ${roles.projectionPublisher};\n${calls}\nRESET ROLE;\nSET LOCAL ROLE ${roles.socialPublisher};\n${match}\nRESET ROLE;\n`+pubAccess.end+tail;
  need(Buffer.byteLength(sql)<1000000,"BOUNDED_COUNTRY_BATCH");transactions.push(make(batch[0].countryId+"_"+batch.at(-1).countryId,sql));
 }
 const values=rows.map(([c,l,h])=>`('${c}','${l.replaceAll("'","''")}','${h}')`).join(",");
 const readback=head+actual(m)+scopeAccess.start+originalGuard(m)+`DO $social_final$ BEGIN
 IF (SELECT count(*) FROM world_v2.postwar_social_prefix_scope WHERE world_id='${FIXED.worldId}')<>70
 OR (SELECT count(*) FROM world_v2.postwar_social_employment_creation_licence WHERE world_id='${FIXED.worldId}')<>122
 OR EXISTS(SELECT FROM world_v2.finance_budget_mixed_social_original c LEFT JOIN world_v2.postwar_social_prefix_scope s USING(world_id,country_id) WHERE c.world_id='${FIXED.worldId}' AND (s.country_id IS NULL OR s.scope_document IS DISTINCT FROM c.scope_document OR s.scope_sha256 IS DISTINCT FROM c.scope_sha256))
 OR EXISTS(SELECT FROM (VALUES ${values}) e(country_id,licence_ref,licence_sha) LEFT JOIN world_v2.postwar_social_employment_creation_licence l ON l.world_id='${FIXED.worldId}' AND l.country_id=e.country_id AND l.licence_ref=e.licence_ref WHERE l.licence_ref IS NULL OR l.seed_fingerprint IS DISTINCT FROM '${FIXED.seedFingerprint}' OR l.admission_ref IS DISTINCT FROM '${m.admissionRef}' OR l.source_id IS DISTINCT FROM '${operating}' OR l.source_payload_hash IS DISTINCT FROM '${payload}' OR l.licence_sha256 IS DISTINCT FROM e.licence_sha OR l.licence_sha256 IS DISTINCT FROM encode(sha256(convert_to(l.canonical_licence,'UTF8')),'hex'))
 OR (SELECT count(*) FROM world_v2.social_operating_match_publisher WHERE world_id='${FIXED.worldId}' AND admission_ref='${m.admissionRef}' AND rule_version='SOCIAL_JOB_MATCH_RULE_V1' AND valid_from_day=0 AND valid_until_day=1 AND revision=1)<>70
 OR EXISTS(SELECT FROM world_v2.social_operating_match_publisher g JOIN world_v2.social_operating_source_registration s USING(registration_ref) CROSS JOIN LATERAL (SELECT encode(sha256(convert_to(jsonb_build_array(g.world_id,g.country_id,g.registration_ref,'SOCIAL_JOB_MATCH_RULE_V1')::text,'UTF8')),'hex') h)x WHERE g.world_id='${FIXED.worldId}' AND (g.country_id IS DISTINCT FROM s.country_id OR g.grant_ref IS DISTINCT FROM 'SOCIAL_MATCH_GRANT_'||upper(x.h) OR g.actor_id IS DISTINCT FROM 'ACTOR_SOCIAL_MATCH_'||upper(x.h) OR g.auth_subject IS DISTINCT FROM (substr(x.h,1,8)||'-'||substr(x.h,9,4)||'-4'||substr(x.h,14,3)||'-a'||substr(x.h,18,3)||'-'||substr(x.h,21,12))::uuid OR g.issuer_role IS DISTINCT FROM 'world_v2_social_source_publisher'::name))
 OR EXISTS(SELECT FROM world_v2.social_operating_match_publisher_revocation) OR EXISTS(SELECT FROM world_v2.social_operating_match_publication)
 THEN RAISE EXCEPTION 'NATIVE_SOCIAL_FINAL_READBACK_REQUIRED';END IF;END $social_final$;\n`+scopeAccess.end+tail;
 return {purpose:action,transactions,readback,readbackSha256:sha(readback)};
}
export function sealSocialSourcePlan(plan,m){
 need(sha(canonical(plan))===m.planSha256&&plan.purpose===action&&sha(plan.readback)===plan.readbackSha256&&plan.transactions.every(t=>sha(t.sql)===t.sha256),"APPROVED_PLAN_DIGEST_REQUIRED");
 return plan;
}
