/** Protected source-publication plan only; exact A/B and C-install lineage.
 * No connection, credential, new role, DDL or season start. */
import {createHash} from 'node:crypto';
import {FIXED,canonical} from './season1-dual-admin-atomic-import.mjs';
import {RECOVERY} from './season1-dual-admin-recovery.mjs';
import {validateCSourceInstallManifest,confirmation as install,reviewedC} from './season1-native-c-source-plan.mjs';
export const publish='PUBLISH_WORLD_SEASON1_NATIVE_C_FINANCE_SOCIAL_SOURCE';
export const sourceManifestSha='646fd1a8288bec44cdcbb80ba5df544cc151e6eeb154cf259e48dde5e7379499';
const sha=x=>createHash('sha256').update(x).digest('hex');
const hex=/^[a-f0-9]{64}$/u;
const countries=Array.from({length:70},(_,i)=>'COUNTRY_'+String(i+1).padStart(2,'0'));
const need=(ok,code)=>{if(!ok)throw Error('NATIVE_C_PUBLICATION_'+code);};
export function validatePublicationManifest(m,now=Date.now()){
 need(m&&Object.keys(m).length===21&&m.schemaVersion==='season1-native-c-source-publication-v1'&&m.purpose===publish&&
   /^[1-9][0-9]{0,15}$/u.test(m.cInstallNativeRunId??'')&&Number.isSafeInteger(Number(m.cInstallNativeRunId))&&
   hex.test(m.cInstallManifestSha256??'')&&m.sourceManifestSha256===sourceManifestSha&&hex.test(m.planSha256??''),'MANIFEST');
 const {cInstallNativeRunId,cInstallManifestSha256,sourceManifestSha256,planSha256,...base}=m;
 validateCSourceInstallManifest({...base,schemaVersion:'season1-native-c-source-install-v1',purpose:install},now);
 return m;
}
const roleNames=['world_v2_finance_budget_source_owner','world_v2_social_source_owner',
 'world_v2_finance_budget_source_publisher','world_v2_social_source_publisher'];
const nameList=roleNames.map(x=>"'"+x+"'").join(',');
function roleGuard(label){return `DO $roles$ DECLARE r record;BEGIN
 IF session_user<>'postgres' OR current_user<>'postgres' OR current_setting('role')<>'none'
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='postgres' AND rolcreaterole AND rolbypassrls AND NOT rolsuper)
 OR (SELECT count(*) FROM pg_roles WHERE rolname IN(${nameList}))<>4
 THEN RAISE EXCEPTION 'NATIVE_C_PUBLISH_${label}_ROLES_REQUIRED';END IF;
 FOR r IN SELECT * FROM pg_roles WHERE rolname IN(${nameList}) LOOP
 IF r.rolcanlogin OR r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication
 OR (SELECT count(*) FROM pg_auth_members m WHERE m.roleid=r.oid AND m.member='postgres'::regrole)<>1
 OR NOT EXISTS(SELECT FROM pg_auth_members m WHERE m.roleid=r.oid AND m.member='postgres'::regrole AND m.grantor='supabase_admin'::regrole AND m.admin_option AND NOT m.set_option AND NOT m.inherit_option)
 OR pg_has_role('postgres',r.oid,'SET') OR pg_has_role('postgres',r.oid,'USAGE') OR has_schema_privilege(r.oid,'world_v2','CREATE')
 THEN RAISE EXCEPTION 'NATIVE_C_PUBLISH_${label}_ROLE_DRIFT';END IF;END LOOP;END $roles$;\n`;}
function h0Guard(m){
  return `SET LOCAL search_path=pg_catalog,pg_temp;
 LOCK TABLE world_v2.world_head IN SHARE ROW EXCLUSIVE MODE;
 DO $actual_source$ BEGIN
 IF session_user<>'postgres' OR current_user<>session_user OR current_setting('transaction_isolation') IS DISTINCT FROM 'read committed'
 OR NOT EXISTS(SELECT FROM pg_control_system() WHERE NOT pg_is_in_recovery() AND inet_server_addr() IS NOT NULL
   AND encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),(select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex')='${RECOVERY.target}')
 OR NOT EXISTS(SELECT FROM world_v2.runtime_opening_admission a JOIN world_v2.opening_seed_simulation_source s USING(world_id)
 JOIN world_v2.opening_seed_payload_manifest m ON m.world_id=a.world_id AND m.seed_fingerprint=a.seed_fingerprint AND s.seed_fingerprint=a.seed_fingerprint
 JOIN world_v2.world_head h ON h.world_id=a.world_id
 JOIN world_v2.runtime_admission_publication_permit q ON q.world_id=a.world_id AND 'ADMISSION_'||upper(q.authorization_sha256)=a.admission_ref
 WHERE a.world_id='${FIXED.worldId}' AND a.seed_id='${FIXED.seedId}' AND a.seed_fingerprint='${FIXED.seedFingerprint}'
 AND a.admission_ref='${m.admissionRef}' AND a.authorization_kind='DUAL_ADMIN_NATIVE'
 AND s.native_run_id=${m.sourceNativeRunId} AND s.authorization_manifest_sha256='${m.sourceAuthorizationSha256}'
 AND m.native_run_id=s.native_run_id AND m.authorization_manifest_sha256=s.authorization_manifest_sha256 AND m.canonical_sha256='fda043f64940ef8429ac98cc04c5f803fa5e93b84475509e43e8311cf06493f4' AND m.chunk_count=60 AND m.canonical_bytes=125315740
 AND h.world_version=0 AND h.event_sequence=0 AND encode(sha256(convert_to(s.rows_jsonl,'UTF8')),'hex')='${FIXED.data}'
 AND q.seed_id=a.seed_id AND q.seed_fingerprint=a.seed_fingerprint AND q.replay_binding=a.replay_binding AND q.model_version=a.model_version AND q.authorization_kind=a.authorization_kind
 AND a.admitted_at_real>=q.valid_from AND a.admitted_at_real<q.valid_until
 AND NOT EXISTS(SELECT FROM world_v2.runtime_admission_publication_revocation r WHERE r.authorization_id=q.authorization_id))
 OR EXISTS(SELECT FROM world_v2.world_writer_lease WHERE world_id='${FIXED.worldId}')
 OR EXISTS(SELECT FROM world_v2.command_submission WHERE world_id='${FIXED.worldId}')
 OR EXISTS(SELECT FROM world_v2.authoritative_event WHERE world_id='${FIXED.worldId}')
 OR EXISTS(SELECT FROM world_v2.runtime_read_seat WHERE world_id='${FIXED.worldId}')
 THEN RAISE EXCEPTION 'NATIVE_C_SOURCE_ACTUAL_H0_REQUIRED';END IF;
 IF NOT EXISTS(SELECT 1 FROM world_v2.finance_budget_capacity_original c WHERE c.world_id='${FIXED.worldId}' GROUP BY c.world_id
 HAVING count(*)=70 AND array_agg(c.country_id ORDER BY c.country_id)=ARRAY(SELECT 'COUNTRY_'||lpad(i::text,2,'0') FROM generate_series(1,70)i)
 AND bool_and(c.admission_ref='${m.admissionRef}' AND c.seed_fingerprint='${FIXED.seedFingerprint}' AND c.canonical_seed_sha256='fda043f64940ef8429ac98cc04c5f803fa5e93b84475509e43e8311cf06493f4' AND c.source_sha256=encode(sha256(convert_to(c.source_text,'UTF8')),'hex'))
 AND encode(sha256(convert_to(jsonb_agg(jsonb_build_array(c.country_id,c.source_sha256) ORDER BY c.country_id)::text,'UTF8')),'hex')='${m.capacityDigest}')
 OR EXISTS(SELECT FROM world_v2.finance_budget_capacity_revocation r JOIN world_v2.finance_budget_capacity_original c USING(capacity_ref) WHERE c.world_id='${FIXED.worldId}')
 THEN RAISE EXCEPTION 'NATIVE_C_SOURCE_EXACT_EXISTING_B_CAPACITY_REQUIRED';END IF;
 -- Do not accept a partially installed or altered ACL.
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='world_v2.social_operating_source_registration'::regclass AND tgfoid=to_regprocedure('world_v2.guard_chunked_legacy_source_publication()') AND tgenabled='O')
 OR (SELECT count(*) FROM pg_proc WHERE oid IN (to_regprocedure('world_v2.publish_postwar_finance_source_bounded(text)'),to_regprocedure('world_v2.publish_postwar_social_source_bounded(text)')) AND prosecdef)<>2
 OR (SELECT proowner FROM pg_proc WHERE oid=to_regprocedure('world_v2.publish_postwar_finance_source_bounded(text)')) IS DISTINCT FROM 'world_v2_finance_budget_source_owner'::regrole
 OR (SELECT proowner FROM pg_proc WHERE oid=to_regprocedure('world_v2.publish_postwar_social_source_bounded(text)')) IS DISTINCT FROM 'world_v2_social_source_owner'::regrole
 OR NOT has_function_privilege('world_v2_finance_budget_source_publisher','world_v2.publish_postwar_finance_source_bounded(text)','EXECUTE')
 OR NOT has_function_privilege('world_v2_social_source_publisher','world_v2.publish_postwar_social_source_bounded(text)','EXECUTE')
 OR has_function_privilege('anon','world_v2.publish_postwar_finance_source_bounded(text)','EXECUTE')
 OR has_function_privilege('authenticated','world_v2.publish_postwar_social_source_bounded(text)','EXECUTE')
 THEN RAISE EXCEPTION 'NATIVE_C_PUBLICATION_INSTALL_REQUIRED';END IF;
 END $actual_source$;\n`;}
function validateDocs(rawManifest,docs){
 need(sha(rawManifest)===sourceManifestSha,'EXACT_SOURCE_MANIFEST');
 const p=JSON.parse(rawManifest);
 need(Array.isArray(docs)&&docs.length===70&&p.countries.length===70,'ROSTER');
 const byId=new Map(docs.map(d=>[d.countryId,d]));
 return countries.map(countryId=>{
  const d=byId.get(countryId),pin=p.countries.find(x=>x.countryId===countryId);
  need(d&&pin&&d.derivedSha256===pin.derivedSha256&&sha(d.derivedText)===pin.derivedSha256&&Buffer.byteLength(d.derivedText)<262144&&!d.derivedText.includes('$c_doc$'),'EXACT_COUNTRY_'+countryId);
  const v=JSON.parse(d.derivedText);
  need(v.countryId===countryId&&v.worldId===FIXED.worldId&&v.seedId===FIXED.seedId&&v.seedFingerprint===FIXED.seedFingerprint&&v.canonicalSeedSha256===p.canonicalSeedSha256,'BINDING');
  return d;
 });
}
const grants=roleNames.map((r,i)=>`GRANT ${r} TO postgres WITH ADMIN FALSE,INHERIT ${i<2?'TRUE':'FALSE'},SET TRUE GRANTED BY postgres;`).join('\n');
const restore=roleNames.map(r=>`REVOKE ${r} FROM postgres GRANTED BY postgres;`).join('\n');
function countrySql(d,m,index){
 const world=FIXED.worldId,id=d.countryId,literal='$c_doc$'+d.derivedText+'$c_doc$';
 // Fail closed on partial progress unless a later reviewed reconciliation plan is approved.
 const sequence=`DO $sequence$ BEGIN IF
 (SELECT count(*) FROM world_v2.finance_budget_mixed_social_original WHERE world_id='${world}')<>${index}
 OR (SELECT count(*) FROM world_v2.social_operating_source_registration WHERE world_id='${world}')<>${index}
 OR EXISTS(SELECT FROM world_v2.finance_budget_mixed_social_original WHERE world_id='${world}' AND country_id>='${id}')
 OR EXISTS(SELECT FROM world_v2.social_operating_source_registration WHERE world_id='${world}' AND country_id>='${id}')
 THEN RAISE EXCEPTION 'NATIVE_C_PUBLICATION_PARTIAL_RECONCILE';END IF;END $sequence$;\n`;
 const verify=`DO $result$ DECLARE d jsonb; q record;scope_text text; scope_hash text; body text;BEGIN
 d:=${literal}::jsonb;
 SELECT source_bundle_sha256 INTO STRICT q FROM world_v2.runtime_admission_publication_permit WHERE 'ADMISSION_'||upper(authorization_sha256)='${m.admissionRef}';
 scope_text:=world_v2.canonical_json(d->'scope');scope_hash:=encode(sha256(convert_to(scope_text,'UTF8')),'hex');
 body:=world_v2.canonical_json(jsonb_build_object('schemaVersion','finance-budget-mixed-social-source-v1','worldId',d->>'worldId','countryId',d->>'countryId','seedId',d->>'seedId','seedFingerprint',d->>'seedFingerprint','admissionRef','${m.admissionRef}','canonicalSeedSha256','sha256:'||(d->>'canonicalSeedSha256'),'sourceBundleSha256',q.source_bundle_sha256,'operatingSourceId',d->>'operatingSourceId','operatingSourcePayloadHash',d->>'operatingSourcePayloadHash','state',d->'state','offers',d->'offers','fundingAccounts',d->'fundingAccounts','scopeSha256',scope_hash));
 IF NOT EXISTS(SELECT FROM world_v2.finance_budget_mixed_social_original x WHERE x.world_id='${world}' AND x.country_id='${id}' AND x.seed_fingerprint=d->>'seedFingerprint' AND x.admission_ref='${m.admissionRef}' AND x.canonical_seed_sha256=d->>'canonicalSeedSha256' AND x.scope_document=scope_text AND x.scope_sha256=scope_hash AND x.source_text=body AND x.source_sha256=encode(sha256(convert_to(body,'UTF8')),'hex') AND x.source_ref='BUDGET_MIXED_SOCIAL_'||upper(encode(sha256(convert_to((d->>'seedFingerprint')||chr(10)||(d->>'countryId'),'UTF8')),'hex')))
 OR NOT EXISTS(SELECT FROM world_v2.social_operating_source_registration x WHERE x.world_id='${world}' AND x.country_id='${id}' AND x.seed_fingerprint=d->>'seedFingerprint' AND x.admission_ref='${m.admissionRef}' AND x.source_id=d->>'operatingSourceId' AND x.source_payload_hash=d->>'operatingSourcePayloadHash' AND x.issuer_role='world_v2_social_source_publisher' AND x.registration_ref='SOCIAL_REG_'||upper(encode(sha256(convert_to(jsonb_build_array(d->>'worldId',d->>'countryId',d->>'seedFingerprint',d->>'operatingSourceId')::text,'UTF8')),'hex')))
 THEN RAISE EXCEPTION 'NATIVE_C_PUBLICATION_EXACT_COUNTRY_READBACK';END IF;
 END $result$;\n`;
 return 'BEGIN ISOLATION LEVEL READ COMMITTED;\n'+roleGuard('BASELINE')+grants+'\n'+h0Guard(m)+sequence+
 `SET LOCAL ROLE world_v2_finance_budget_source_publisher;SELECT source_ref,source_sha256 FROM world_v2.publish_postwar_finance_source_bounded(${literal});RESET ROLE;
 SET LOCAL ROLE world_v2_social_source_publisher;SELECT source_ref,source_sha256 FROM world_v2.publish_postwar_social_source_bounded(${literal});RESET ROLE;\n`+
 verify+h0Guard(m)+restore+'\n'+roleGuard('RESTORED')+'COMMIT;';
}
function finalReadback(ordered,m){
 const expected=ordered.map(d=>{
   const v=JSON.parse(d.derivedText);
   need(/^[A-Z0-9_]{1,100}$/u.test(v.operatingSourceId)&&/^sha256:[a-f0-9]{64}$/u.test(v.operatingSourcePayloadHash),'SOCIAL_SOURCE_IDENTITY');
   return "('"+d.countryId+"','"+sha(JSON.stringify(v.scope))+"','"+v.operatingSourceId+"','"+v.operatingSourcePayloadHash+"')";
 }).join(',');
 // Production postgres has no direct SELECT on these private originals.
 // Use the exact existing temporary owner edges within this one transaction,
 // perform only comparisons, then restore the original ADMIN-only graph.
 const verify=`DO $all_c$ BEGIN
 IF (SELECT count(*) FROM world_v2.finance_budget_mixed_social_original WHERE world_id='${FIXED.worldId}')<>70
 OR (SELECT count(*) FROM world_v2.social_operating_source_registration WHERE world_id='${FIXED.worldId}')<>70
 OR EXISTS(SELECT FROM (VALUES ${expected}) p(country_id,scope_sha,source_id,payload_sha)
 LEFT JOIN world_v2.finance_budget_mixed_social_original f ON f.world_id='${FIXED.worldId}' AND f.country_id=p.country_id
 LEFT JOIN world_v2.social_operating_source_registration s ON s.world_id='${FIXED.worldId}' AND s.country_id=p.country_id
 WHERE f.country_id IS NULL OR s.country_id IS NULL OR f.seed_fingerprint IS DISTINCT FROM '${FIXED.seedFingerprint}' OR s.seed_fingerprint IS DISTINCT FROM '${FIXED.seedFingerprint}'
 OR f.admission_ref IS DISTINCT FROM '${m.admissionRef}' OR s.admission_ref IS DISTINCT FROM '${m.admissionRef}'
 OR f.scope_sha256 IS DISTINCT FROM p.scope_sha OR f.scope_sha256 IS DISTINCT FROM encode(sha256(convert_to(f.scope_document,'UTF8')),'hex')
 OR f.source_sha256 IS DISTINCT FROM encode(sha256(convert_to(f.source_text,'UTF8')),'hex')
 OR f.source_text::jsonb->>'scopeSha256' IS DISTINCT FROM p.scope_sha
 OR f.source_text::jsonb->>'operatingSourceId' IS DISTINCT FROM p.source_id OR f.source_text::jsonb->>'operatingSourcePayloadHash' IS DISTINCT FROM p.payload_sha
 OR s.source_id IS DISTINCT FROM p.source_id OR s.source_payload_hash IS DISTINCT FROM p.payload_sha
 OR s.issuer_role IS DISTINCT FROM 'world_v2_social_source_publisher')
 THEN RAISE EXCEPTION 'NATIVE_C_PUBLICATION_FINAL_70_READBACK_REQUIRED';END IF;
 END $all_c$;\n`;
 return 'BEGIN ISOLATION LEVEL READ COMMITTED;\n'+roleGuard('BASELINE')+grants+'\n'+h0Guard(m)+verify+restore+'\n'+roleGuard('RESTORED')+'COMMIT;';
}
export function renderPublication(rawManifest,docs,m,now=Date.now()){
 validatePublicationManifest(m,now);
 const ordered=validateDocs(rawManifest,docs);
 return {purpose:publish,transactions:ordered.map((d,i)=>{const sql=countrySql(d,m,i);return {id:d.countryId,sha256:sha(sql),sql};}),
  readback:finalReadback(ordered,m)};
}
export function approvedPublicationPlan(rawManifest,docs,m,now=Date.now()){
 const result=renderPublication(rawManifest,docs,m,now);
 need(sha(canonical(result))===m.planSha256,'EXACT_PLAN_DIGEST');return result;
}
