/** Exact, source-only native Office opening projection planner.
 * Requires independently verified live catalog pins and actual admission.
 * No network, credential, database connection, role enrollment or start. */
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import path from "node:path";
import {FIXED,canonical} from "./season1-dual-admin-atomic-import.mjs";
import {RECOVERY} from "./season1-dual-admin-recovery.mjs";
const sha=x=>createHash("sha256").update(x).digest("hex");
const need=(x,c)=>{if(!x)throw Error("NATIVE_PROJECTION_"+c);};
const hex=/^[a-f0-9]{64}$/u,git=/^[a-f0-9]{40}$/u,id=/^[1-9][0-9]{0,15}$/u;
export const purpose="INSTALL_WORLD_SEASON1_NATIVE_PROJECTION_SOURCE";
export const pins=Object.freeze({
 "d5edd7eb5ee8eff8eff5455a45b99a3d680a2963773e9efcc7330a9944190037":"fce1a6917c5814c0e1f44c9abeb8f5edf55e38642c683d9ab4b727e7707acc07",
 "111412723943d36aebce870374cd4d7b728b291119e17e5bad50371730beb800":"cbfe5ad4be53adf783e53ddd45519da0dd87695a392bd5ad45fac943491484f6",
});
export const derivativeGuardBodySha256="213292296fcf06df42c5179713c6f8072c6fea81cc6596a401b6d7dfa08412fc";
export const legacyGuardBodySha256="4f15066a1d5deac30004261cb0d1c91e9ef9083848305f72b83037cf0762b087";
export const capsuleSha="61dab2933e422daab4e1bdb9fe210b52506be15de6f56548a4fbcb0251d6f6ef";
const owner="world_v2_postwar_projection_owner";
const scopePairs=[
 ["CAPTAIN","public-service-summary"],["CAPTAIN","regional-source-capacity"],
 ["CENTRAL_BANK","bank-loans"],["CENTRAL_BANK","cb-categories"],["CENTRAL_BANK","cb-holdings"],["CENTRAL_BANK","currency-fx"],["CENTRAL_BANK","opening-financial-legs"],
 ["FINANCE","currency-fx"],["FINANCE","opening-financial-legs"],
 ["INDUSTRY","opening-inventory-entries"],["INDUSTRY","regional-source-capacity"],
 ["SOCIAL","minimum-wage"],["SOCIAL","offers"],["SOCIAL","positions"],["SOCIAL","service-pools"],
 ["TRADE","opening-inventory-entries"],
];
const roster=Array.from({length:70},(_,i)=>"COUNTRY_"+String(i+1).padStart(2,"0")).flatMap(c=>scopePairs.map(([o,d])=>[c,o,d]));
export const catalogQuery=`BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT p.oid::regprocedure::text AS function_name,pg_get_userbyid(p.proowner) AS owner,p.prosecdef,p.proconfig,
encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') AS body_sha256
FROM pg_proc p WHERE p.oid IN(
to_regprocedure('world_v2.guard_opening_seed_derivative_manifest()'),
to_regprocedure('world_v2.publish_postwar_office_projection(text,text,text,text,text,text,text,text)'),
to_regprocedure('world_v2.reject_unconverted_chunked_publication()')) ORDER BY function_name;
SELECT t.tgname,t.tgenabled,t.tgtype,t.tgfoid::regprocedure::text AS target
FROM pg_trigger t WHERE t.tgrelid=to_regclass('world_v2.postwar_office_projection_document') AND t.tgname='aa_chunked_projection_preactivation_guard';
ROLLBACK;`;
export function validateManifest(m,now=Date.now()){
 need(m&&Object.keys(m).length===15&&m.schemaVersion==="season1-native-projection-source-v1"&&m.purpose===purpose&&
 [m.osCommit,m.worldCommit].every(x=>git.test(x??"")&&!/^0+$/u.test(x))&&[m.sourceNativeRunId,m.admissionNativeRunId].every(x=>id.test(x??"")&&Number.isSafeInteger(Number(x)))&&
 [m.sourceAuthorizationSha256,m.admissionManifestSha256,m.protection,m.planSha256].every(x=>hex.test(x??""))&&
 /^ADMISSION_[A-F0-9]{64}$/u.test(m.admissionRef??"")&&Object.hasOwn(pins,m.publisherBodySha256??"")&&m.derivativeSha256===pins[m.publisherBodySha256]&&m.capsuleSha256===capsuleSha&&
 typeof m.expiresAt==="string"&&Number.isFinite(Date.parse(m.expiresAt))&&new Date(Date.parse(m.expiresAt)).toISOString()===m.expiresAt&&Date.parse(m.expiresAt)>now&&Date.parse(m.expiresAt)<=now+3600000,"MANIFEST");
 return m;
}
export function verifyArtifacts(manifestText,raw,m){
 need(typeof raw==="string"&&sha(raw)===capsuleSha&&Buffer.byteLength(raw)===4538697&&raw.endsWith("\n"),"ACTUAL_CAPSULE_BYTES");
 const meta=JSON.parse(manifestText);
 need(meta.kind==="OFFICE_PROJECTION_CAPSULES"&&meta.canonicalSha256===RECOVERY.seedSha256&&meta.recordCount===1120&&meta.derivativeSha256===m.derivativeSha256&&sha(meta.derivativePayload)===m.derivativeSha256&&meta.capsuleJsonlSha256===capsuleSha&&meta.liveProjectionBodySha256===m.publisherBodySha256,"DERIVATIVE_BINDING");
 const payload=JSON.parse(meta.derivativePayload);
 need(payload.schemaVersion==="office-projection-capsules-v1"&&payload.kind===meta.kind&&payload.worldId===FIXED.worldId&&payload.canonicalSha256===RECOVERY.seedSha256&&payload.livePublisherBodySha256===m.publisherBodySha256&&JSON.stringify(payload.expectedRows)===JSON.stringify(meta.expectedRows),"DERIVATIVE_DOCUMENT");
 const rows=raw.slice(0,-1).split("\n");
 need(rows.length===1120&&meta.expectedRows.length===1120,"EXACT_1120_ROSTER");
 let items=0;
 const verified=rows.map((text,i)=>{
  const x=JSON.parse(text),r=roster[i],digest=sha(text),bytes=Buffer.byteLength(text);
  need(canonical([x.countryId,x.officeId,x.dataset])===canonical(r)&&JSON.stringify(meta.expectedRows[i])===JSON.stringify([...r,bytes,digest])&&bytes>0&&bytes<=48000&&x.canonicalSeedSha256===RECOVERY.seedSha256&&x.seedFingerprint===FIXED.seedFingerprint&&Array.isArray(x.items)&&!text.includes("$projection_doc$"),"EXACT_SCOPE_"+i);
  items+=x.items.length;return {country:r[0],office:r[1],dataset:r[2],text,digest,bytes};
 });
 need(items===12268&&Math.max(...verified.map(x=>x.bytes))===30935&&!meta.derivativePayload.includes("$projection_manifest$"),"EXACT_SOURCE_ITEM_COUNTS");
 return {meta,verified};
}
function h0(m){
 return `SET LOCAL search_path=pg_catalog,pg_temp;
LOCK TABLE world_v2.world_head IN SHARE ROW EXCLUSIVE MODE;
DO $projection_h0$ BEGIN
IF session_user<>'postgres' OR current_user<>session_user OR current_setting('transaction_isolation') IS DISTINCT FROM 'read committed'
 OR NOT EXISTS(SELECT FROM pg_control_system() WHERE NOT pg_is_in_recovery() AND inet_server_addr() IS NOT NULL
 AND encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),(select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex')='${RECOVERY.target}')
 OR NOT EXISTS(SELECT FROM world_v2.runtime_opening_admission a JOIN world_v2.opening_seed_simulation_source s USING(world_id)
 JOIN world_v2.opening_seed_payload_manifest m ON m.world_id=a.world_id AND m.seed_fingerprint=a.seed_fingerprint AND s.seed_fingerprint=a.seed_fingerprint
 JOIN world_v2.opening_seed o ON o.world_id=a.world_id AND o.seed_id=a.seed_id AND o.seed_fingerprint=a.seed_fingerprint
 JOIN world_v2.world_head h ON h.world_id=a.world_id JOIN world_v2.runtime_admission_publication_permit q ON q.world_id=a.world_id AND 'ADMISSION_'||upper(q.authorization_sha256)=a.admission_ref
 WHERE a.world_id='${FIXED.worldId}' AND a.seed_id='${FIXED.seedId}' AND a.seed_fingerprint='${FIXED.seedFingerprint}' AND a.admission_ref='${m.admissionRef}' AND a.authorization_kind='DUAL_ADMIN_NATIVE'
 AND o.payload_storage='CHUNKED' AND o.canonical_payload IS NULL AND s.native_run_id=${m.sourceNativeRunId} AND s.authorization_manifest_sha256='${m.sourceAuthorizationSha256}'
 AND m.native_run_id=s.native_run_id AND m.authorization_manifest_sha256=s.authorization_manifest_sha256 AND m.canonical_sha256='${RECOVERY.seedSha256}' AND m.chunk_count=60 AND m.canonical_bytes=125315740
 AND (SELECT count(*) FROM world_v2.opening_seed_payload_chunk c WHERE c.world_id=m.world_id)=60
 AND NOT EXISTS(SELECT FROM jsonb_array_elements(m.expected_chunks)x(v) WHERE NOT EXISTS(SELECT FROM world_v2.opening_seed_payload_chunk c WHERE c.world_id=m.world_id AND c.ordinal=(v->>0)::int AND c.chunk_sha256=v->>2))
 AND h.world_version=0 AND h.event_sequence=0 AND encode(sha256(convert_to(s.rows_jsonl,'UTF8')),'hex')='${FIXED.data}'
 AND q.seed_id=a.seed_id AND q.seed_fingerprint=a.seed_fingerprint AND q.replay_binding=a.replay_binding AND q.model_version=a.model_version AND q.authorization_kind=a.authorization_kind
 AND a.admitted_at_real>=q.valid_from AND a.admitted_at_real<q.valid_until AND NOT EXISTS(SELECT FROM world_v2.runtime_admission_publication_revocation r WHERE r.authorization_id=q.authorization_id))
 OR EXISTS(SELECT FROM world_v2.world_writer_lease WHERE world_id='${FIXED.worldId}')
 OR EXISTS(SELECT FROM world_v2.command_submission WHERE world_id='${FIXED.worldId}')
 OR EXISTS(SELECT FROM world_v2.authoritative_event WHERE world_id='${FIXED.worldId}')
 OR EXISTS(SELECT FROM world_v2.runtime_read_seat WHERE world_id='${FIXED.worldId}')
 THEN RAISE EXCEPTION 'NATIVE_PROJECTION_ACTUAL_A_ADMISSION_H0_REQUIRED';END IF;
END $projection_h0$;\n`;
}
function manifestGuard(m){
 return `DO $projection_manifest_guard$ BEGIN IF NOT EXISTS(SELECT FROM world_v2.opening_seed_derivative_manifest WHERE world_id='${FIXED.worldId}' AND kind='OFFICE_PROJECTION_CAPSULES' AND canonical_sha256='${RECOVERY.seedSha256}' AND derivative_sha256='${m.derivativeSha256}' AND record_count=1120 AND encode(sha256(convert_to(derivative_payload,'UTF8')),'hex')=derivative_sha256)
 OR NOT EXISTS(SELECT FROM pg_trigger t WHERE t.tgrelid=to_regclass('world_v2.postwar_office_projection_document') AND t.tgname='aa_chunked_projection_preactivation_guard' AND t.tgtype=7 AND t.tgenabled='O' AND t.tgfoid=to_regprocedure('world_v2.guard_verified_chunked_projection_document()'))
 THEN RAISE EXCEPTION 'NATIVE_PROJECTION_EXACT_INSTALLED_MANIFEST_REQUIRED';END IF;END $projection_manifest_guard$;\n`;
}
export async function renderProjectionPlan(root,manifestText,raw,m,now=Date.now()){
 validateManifest(m,now);const {meta,verified}=verifyArtifacts(manifestText,raw,m);
 const base=path.join(root,"database/proposals"),{renderOfficeProjectionAdapter}=await import(pathToFileURL(path.join(base,"helpers/render-office-projection-capsules.mjs")).href);
 const template=await readFile(path.join(base,"chunked-opening-office-projection-adapter.template.sql"),"utf8");
 need(sha(template)==="39498c8463f27f34f568091ee6a9614c14059ee7db3dffecee02bf99613097cc"&&sha(await readFile(path.join(base,"helpers/render-office-projection-capsules.mjs")))==="8cf398ab048e0ab30915e8f949bfa52ac5c5f84ef9d59df776cf859a0f5e6134","EXACT_REVIEWED_TEMPLATE");
 const ddl=renderOfficeProjectionAdapter(template,{publisherBodySha256:m.publisherBodySha256,derivativeGuardBodySha256,legacyGuardBodySha256});
 const fresh=`DO $fresh$ BEGIN IF to_regclass('world_v2.opening_office_projection_capsule') IS NOT NULL OR EXISTS(SELECT FROM world_v2.opening_seed_derivative_manifest WHERE world_id='${FIXED.worldId}' AND kind='OFFICE_PROJECTION_CAPSULES') THEN RAISE EXCEPTION 'NATIVE_PROJECTION_FRESH_OR_RECONCILE_REQUIRED';END IF;END $fresh$;\n`;
 const manifestLiteral="$projection_manifest$"+meta.derivativePayload+"$projection_manifest$";
 const head="BEGIN ISOLATION LEVEL READ COMMITTED;\n",tail="COMMIT;";
 const first=head+h0(m)+fresh+ddl+"\n"+`INSERT INTO world_v2.opening_seed_derivative_manifest(world_id,kind,canonical_sha256,derivative_sha256,record_count,derivative_payload,expected_rows)
 VALUES('${FIXED.worldId}','OFFICE_PROJECTION_CAPSULES','${RECOVERY.seedSha256}','${m.derivativeSha256}',1120,${manifestLiteral},(${manifestLiteral}::jsonb)->'expectedRows');\n`+manifestGuard(m)+tail;
 const make=(id,sql)=>({id,sql,sha256:sha(sql)});
 const transactions=[make("INSTALL_MANIFEST",first)];
 for(let offset=0;offset<1120;offset+=80){
  const slice=verified.slice(offset,offset+80);
  const values=slice.map(r=>`('${FIXED.worldId}','${r.country}','${r.office}','${r.dataset}','${RECOVERY.seedSha256}',$projection_doc$${r.text}$projection_doc$,'${r.digest}')`).join(",\n");
  const exactCount=n=>`DO $count_guard$ BEGIN IF (SELECT count(*) FROM world_v2.opening_office_projection_capsule WHERE world_id='${FIXED.worldId}')<>${n} THEN RAISE EXCEPTION 'NATIVE_PROJECTION_PARTIAL_RECONCILE_REQUIRED';END IF;END $count_guard$;\n`;
  const sql=head+h0(m)+manifestGuard(m)+exactCount(offset)+
  "INSERT INTO world_v2.opening_office_projection_capsule(world_id,country_id,office_id,dataset,canonical_sha256,capsule_text,capsule_sha256) VALUES\n"+values+";\n"+exactCount(offset+80)+tail;
  need(Buffer.byteLength(sql)<1000000,"BOUNDED_CHUNK");
  transactions.push(make(slice[0].country+"_"+slice.at(-1).country,sql));
 }
 const readback=head+h0(m)+manifestGuard(m)+`DO $projection_readback$ BEGIN IF (SELECT count(*) FROM world_v2.opening_office_projection_capsule WHERE world_id='${FIXED.worldId}')<>1120 OR EXISTS(SELECT FROM world_v2.opening_seed_derivative_manifest d CROSS JOIN LATERAL jsonb_array_elements(d.expected_rows)x(v) WHERE d.world_id='${FIXED.worldId}' AND d.kind='OFFICE_PROJECTION_CAPSULES' AND NOT EXISTS(SELECT FROM world_v2.opening_office_projection_capsule c WHERE c.world_id=d.world_id AND c.country_id=v->>0 AND c.office_id=v->>1 AND c.dataset=v->>2 AND octet_length(c.capsule_text)=(v->>3)::int AND c.capsule_sha256=v->>4 AND c.capsule_sha256=encode(sha256(convert_to(c.capsule_text,'UTF8')),'hex'))) THEN RAISE EXCEPTION 'NATIVE_PROJECTION_EXACT_1120_READBACK_REQUIRED';END IF;END $projection_readback$;\n`+tail;
 need(transactions.length===15,"EXACT_BOUNDED_ROSTER");
 return {purpose,transactions,readback,readbackSha256:sha(readback)};
}

export const publicationPurpose="PUBLISH_WORLD_SEASON1_NATIVE_PROJECTION_DOCUMENTS";
export function validateProjectionPublicationManifest(m,now=Date.now()){
 need(m&&Object.keys(m).length===18&&m.purpose===publicationPurpose&&id.test(m.projectionNativeRunId??"")&&Number.isSafeInteger(Number(m.projectionNativeRunId))&&hex.test(m.projectionManifestSha256??"")&&hex.test(m.sourceBundleSha256??""),"PUBLICATION_MANIFEST");
 const {projectionNativeRunId,projectionManifestSha256,sourceBundleSha256,...base}=m;
 validateManifest({...base,purpose},now);
 return m;
}
const publisher="world_v2_postwar_projection_publisher",reader="world_v2_postwar_projection_reader";
function roleGuard(){
 return `DO $projection_roles$ DECLARE r record;BEGIN IF session_user<>'postgres' OR current_user<>session_user OR current_setting('role')<>'none'
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='postgres' AND rolcreaterole AND rolbypassrls AND NOT rolsuper)
 OR (SELECT count(*) FROM pg_roles WHERE rolname IN('${owner}','${publisher}'))<>2
 THEN RAISE EXCEPTION 'NATIVE_PROJECTION_ROLE_BASELINE';END IF;
 FOR r IN SELECT * FROM pg_roles WHERE rolname IN('${owner}','${publisher}') LOOP IF
 r.rolcanlogin OR r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication
 OR (SELECT count(*) FROM pg_auth_members WHERE roleid=r.oid AND member='postgres'::regrole)<>1
 OR NOT EXISTS(SELECT FROM pg_auth_members WHERE roleid=r.oid AND member='postgres'::regrole AND grantor='supabase_admin'::regrole AND admin_option AND NOT inherit_option AND NOT set_option)
 OR pg_has_role('postgres',r.oid,'SET') OR pg_has_role('postgres',r.oid,'USAGE') OR has_schema_privilege(r.oid,'world_v2','CREATE')
 THEN RAISE EXCEPTION 'NATIVE_PROJECTION_ROLE_EDGE_DRIFT';END IF;END LOOP;
 IF pg_has_role('${publisher}','${owner}','MEMBER') OR pg_has_role('${reader}','${owner}','MEMBER') OR pg_has_role('${reader}','${publisher}','MEMBER')
 THEN RAISE EXCEPTION 'NATIVE_PROJECTION_ROLE_SEPARATION_REQUIRED';END IF;
 END $projection_roles$;\n`;
}
const grantRoles=`GRANT ${owner} TO postgres WITH ADMIN FALSE,INHERIT TRUE,SET TRUE GRANTED BY postgres;
GRANT ${publisher} TO postgres WITH ADMIN FALSE,INHERIT FALSE,SET TRUE GRANTED BY postgres;\n`;
const restoreRoles=`REVOKE ${publisher} FROM postgres GRANTED BY postgres;
REVOKE ${owner} FROM postgres GRANTED BY postgres;\n`;
function publicationGuard(m){
 return `DO $projection_pub_guard$ BEGIN
 IF (SELECT count(*) FROM world_v2.opening_office_projection_capsule WHERE world_id='${FIXED.worldId}')<>1120
 OR NOT EXISTS(SELECT FROM world_v2.runtime_opening_admission a JOIN world_v2.runtime_admission_publication_permit p ON 'ADMISSION_'||upper(p.authorization_sha256)=a.admission_ref WHERE a.world_id='${FIXED.worldId}' AND a.admission_ref='${m.admissionRef}' AND p.source_bundle_sha256='${m.sourceBundleSha256}')
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('world_v2.publish_postwar_office_projection(text,text,text,text,text,text,text,text)') AND p.proowner='${owner}'::regrole AND p.prosecdef AND p.proconfig=ARRAY['search_path=pg_catalog']::text[])
 OR NOT has_function_privilege('${publisher}','world_v2.publish_postwar_office_projection(text,text,text,text,text,text,text,text)','EXECUTE')
 OR has_function_privilege('${reader}','world_v2.publish_postwar_office_projection(text,text,text,text,text,text,text,text)','EXECUTE')
 OR has_function_privilege('anon','world_v2.publish_postwar_office_projection(text,text,text,text,text,text,text,text)','EXECUTE')
 OR has_function_privilege('authenticated','world_v2.publish_postwar_office_projection(text,text,text,text,text,text,text,text)','EXECUTE')
 OR has_function_privilege('service_role','world_v2.publish_postwar_office_projection(text,text,text,text,text,text,text,text)','EXECUTE')
 THEN RAISE EXCEPTION 'NATIVE_PROJECTION_EXACT_PUBLICATION_BOUNDARY_REQUIRED';END IF;END $projection_pub_guard$;\n`;
}
function docsReadback(m,condition,expected){
 return `DO $projection_docs$ BEGIN
 IF (SELECT count(*) FROM world_v2.postwar_office_projection_document d WHERE d.world_id='${FIXED.worldId}' ${condition})<>${expected}
 OR EXISTS(SELECT FROM world_v2.postwar_office_projection_document d
 LEFT JOIN world_v2.opening_office_projection_capsule c ON c.world_id=d.world_id AND c.country_id=d.country_id AND c.office_id=d.office_id AND c.dataset=d.dataset
 WHERE d.world_id='${FIXED.worldId}' ${condition}
 AND (c.country_id IS NULL OR d.admission_ref IS DISTINCT FROM '${m.admissionRef}' OR d.seed_fingerprint IS DISTINCT FROM '${FIXED.seedFingerprint}' OR d.canonical_seed_sha256 IS DISTINCT FROM '${RECOVERY.seedSha256}' OR d.source_bundle_sha256 IS DISTINCT FROM '${m.sourceBundleSha256}'
 OR d.document_sha256 IS DISTINCT FROM encode(sha256(convert_to((c.capsule_text::jsonb->'items')::text,'UTF8')),'hex')
 OR d.total_rows IS DISTINCT FROM jsonb_array_length(c.capsule_text::jsonb->'items')
 OR d.page_count IS DISTINCT FROM (SELECT count(*)::int FROM world_v2.postwar_office_projection_page p WHERE p.document_ref=d.document_ref)
 OR d.total_rows IS DISTINCT FROM (SELECT coalesce(sum(p.row_count),0)::int FROM world_v2.postwar_office_projection_page p WHERE p.document_ref=d.document_ref)
 OR EXISTS(SELECT FROM world_v2.postwar_office_projection_page p WHERE p.document_ref=d.document_ref AND (p.page_sha256 IS DISTINCT FROM encode(sha256(convert_to(p.rows_text,'UTF8')),'hex') OR p.row_count IS DISTINCT FROM jsonb_array_length(p.rows_text::jsonb) OR p.row_count>100 OR octet_length(p.rows_text)>48000))
 OR (c.capsule_text::jsonb->'items') IS DISTINCT FROM (SELECT coalesce(jsonb_agg(v ORDER BY page_index,ord),'[]'::jsonb) FROM world_v2.postwar_office_projection_page p CROSS JOIN LATERAL jsonb_array_elements(p.rows_text::jsonb) WITH ORDINALITY x(v,ord) WHERE p.document_ref=d.document_ref)
 OR EXISTS(SELECT FROM world_v2.postwar_office_projection_revocation r WHERE r.document_ref=d.document_ref)))
 THEN RAISE EXCEPTION 'NATIVE_PROJECTION_EXACT_DOCUMENT_PAGE_READBACK_REQUIRED';END IF;END $projection_docs$;\n`;
}
export function renderProjectionPublication(manifestText,raw,m,now=Date.now()){
 validateProjectionPublicationManifest(m,now);const {verified}=verifyArtifacts(manifestText,raw,m);
 const head="BEGIN ISOLATION LEVEL READ COMMITTED;\n",tail="COMMIT;";
 const start=head+h0(m)+manifestGuard(m)+roleGuard()+grantRoles+publicationGuard(m);
 const finish=restoreRoles+roleGuard()+tail;
 const transactions=[];
 for(let offset=0;offset<1120;offset+=16){
  const rows=verified.slice(offset,offset+16),country=rows[0].country;
  const condition="AND d.country_id='"+country+"'";
  const current=`DO $projection_fresh_country$ BEGIN IF (SELECT count(*) FROM world_v2.postwar_office_projection_document WHERE world_id='${FIXED.worldId}')<>${offset} OR EXISTS(SELECT FROM world_v2.postwar_office_projection_document WHERE world_id='${FIXED.worldId}' AND country_id='${country}') THEN RAISE EXCEPTION 'NATIVE_PROJECTION_PARTIAL_RECONCILE_REQUIRED';END IF;END $projection_fresh_country$;\n`;
  const calls=rows.map(r=>`SELECT count(*) FROM world_v2.publish_postwar_office_projection('${FIXED.worldId}','${r.country}','${r.office}','${r.dataset}','${FIXED.seedFingerprint}','${RECOVERY.seedSha256}','${m.sourceBundleSha256}','${m.admissionRef}');`).join("\n");
  const sql=start+current+"SET LOCAL ROLE "+publisher+";\n"+calls+"\nRESET ROLE;\n"+docsReadback(m,condition,16)+finish;
  transactions.push({id:country,sql,sha256:sha(sql)});
 }
 const readback=start+docsReadback(m,"",1120)+finish;
 need(transactions.length===70&&transactions.every(t=>Buffer.byteLength(t.sql)<100000),"EXACT_NATIVE_COUNTRY_PLAN");
 return {purpose:publicationPurpose,transactions,readback,readbackSha256:sha(readback)};
}
export function sealProjectionPlan(plan,m){
 need(sha(canonical(plan))===m.planSha256&&plan.purpose===m.purpose&&sha(plan.readback)===plan.readbackSha256&&plan.transactions.every(t=>sha(t.sql)===t.sha256),"APPROVED_PLAN_DIGEST_REQUIRED");
 return plan;
}
