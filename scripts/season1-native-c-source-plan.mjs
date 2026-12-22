/** Source-only protected native C install planner. Existing release environment,
 * exact first-run actor, two-admin approval and merged World source verification
 * are separate mandatory dispatch checks. No DB driver, network, credentials,
 * role enrollment, execution switch, economic grant or Season 1 start here. */
import { createHash } from "node:crypto";
import { FIXED, canonical } from "./season1-dual-admin-atomic-import.mjs";
import { RECOVERY } from "./season1-dual-admin-recovery.mjs";

export const confirmation = "INSTALL_WORLD_SEASON1_NATIVE_C_FINANCE_SOCIAL_SOURCE";
export const reviewedC = Object.freeze({
  sourceKind: "273-278-finance-social",
  worldReviewHead: "c8d8258f77358522be0459102a3cff11cae3e9cc",
  wrappedSqlSha256: "499610ad10be6457ee57da4ac445d68a90f964c1db6c26053170a0d798cd2244",
});
const sha = (x) => createHash("sha256").update(x).digest("hex");
const hex = /^[a-f0-9]{64}$/u, commit = /^[a-f0-9]{40}$/u;
const runId = (x) => /^[1-9][0-9]{0,15}$/u.test(x??"") && Number.isSafeInteger(Number(x));
const required = (ok,code) => {if (!ok) throw Error("NATIVE_C_SOURCE_"+code);};

export function validateCSourceInstallManifest(m,now=Date.now()){
  required(m && Object.keys(m).length===17 && m.schemaVersion==="season1-native-c-source-install-v1" && m.purpose===confirmation &&
    m.sourceKind===reviewedC.sourceKind && m.worldReviewHead===reviewedC.worldReviewHead && m.wrappedSqlSha256===reviewedC.wrappedSqlSha256 &&
    [m.osCommit,m.worldCommit].every(x=>commit.test(x??"")&&!/^0+$/u.test(x)) &&
    [m.sourceNativeRunId,m.admissionNativeRunId,m.financeNativeRunId].every(runId) &&
    [m.sourceAuthorizationSha256,m.admissionManifestSha256,m.financeManifestSha256,m.capacityDigest,m.protection].every(x=>hex.test(x??"")) &&
    /^ADMISSION_[A-F0-9]{64}$/u.test(m.admissionRef??"") &&
    typeof m.expiresAt==="string" && Number.isFinite(Date.parse(m.expiresAt)) && new Date(Date.parse(m.expiresAt)).toISOString()===m.expiresAt &&
    Date.parse(m.expiresAt)>now && Date.parse(m.expiresAt)<=now+3600000,"EXACT_MANIFEST_REQUIRED");
  return m;
}

const marker="GRANT CREATE ON SCHEMA world_v2 TO world_v2_social_source_owner;\n";
const restoreMarker="REVOKE CREATE ON SCHEMA world_v2 FROM world_v2_finance_budget_source_owner;\n";
export function bindCSourceInstall(sql,m,now=Date.now()){
  validateCSourceInstallManifest(m,now);
  required(typeof sql==="string"&&sha(sql)===m.wrappedSqlSha256&&sql.startsWith("BEGIN;\n")&&sql.endsWith("COMMIT;")&&sql.split(marker).length===2&&sql.split(restoreMarker).length===2,"EXACT_REVIEWED_WRAPPED_SOURCE_REQUIRED");
  // The reviewed #280 wrapper has already established two exact, temporary
  // owner edges at this anchor; the guard below needs no new raw grant.
  const guard=`SET LOCAL search_path=pg_catalog,pg_temp;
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
 -- Existing compact legacy forward guard must actually have been installed;
 -- never disable or replace it to activate the new bounded sources.
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='world_v2.social_operating_source_registration'::regclass
   AND tgfoid=to_regprocedure('world_v2.guard_chunked_legacy_source_publication()') AND tgenabled='O')
 OR to_regprocedure('world_v2.read_opening_social_roster_v2(text,text)') IS NULL
 OR EXISTS(SELECT FROM world_v2.finance_budget_mixed_social_original WHERE world_id='${FIXED.worldId}')
 OR EXISTS(SELECT FROM world_v2.social_operating_source_registration WHERE world_id='${FIXED.worldId}')
 OR to_regprocedure('world_v2.publish_postwar_finance_source_bounded(text)') IS NOT NULL
 OR to_regprocedure('world_v2.publish_postwar_social_source_bounded(text)') IS NOT NULL
 THEN RAISE EXCEPTION 'NATIVE_C_SOURCE_FRESH_CATALOG_OR_GUARD_REQUIRED';END IF;
 END $actual_source$;
`;
  const after=`DO $actual_c_readback$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM world_v2.finance_budget_capacity_original c WHERE c.world_id='${FIXED.worldId}' GROUP BY c.world_id
 HAVING count(*)=70 AND array_agg(c.country_id ORDER BY c.country_id)=ARRAY(SELECT 'COUNTRY_'||lpad(i::text,2,'0') FROM generate_series(1,70)i)
 AND bool_and(c.admission_ref='${m.admissionRef}' AND c.seed_fingerprint='${FIXED.seedFingerprint}' AND c.source_sha256=encode(sha256(convert_to(c.source_text,'UTF8')),'hex'))
 AND encode(sha256(convert_to(jsonb_agg(jsonb_build_array(c.country_id,c.source_sha256) ORDER BY c.country_id)::text,'UTF8')),'hex')='${m.capacityDigest}')
 OR EXISTS(SELECT FROM world_v2.finance_budget_mixed_social_original WHERE world_id='${FIXED.worldId}')
 OR EXISTS(SELECT FROM world_v2.social_operating_source_registration WHERE world_id='${FIXED.worldId}')
 OR (SELECT count(*) FROM pg_proc WHERE oid IN ('world_v2.publish_postwar_finance_source_bounded(text)'::regprocedure,'world_v2.publish_postwar_social_source_bounded(text)'::regprocedure) AND prosecdef)<>2
 OR (SELECT proowner FROM pg_proc WHERE oid='world_v2.publish_postwar_finance_source_bounded(text)'::regprocedure) IS DISTINCT FROM 'world_v2_finance_budget_source_owner'::regrole
 OR (SELECT proowner FROM pg_proc WHERE oid='world_v2.publish_postwar_social_source_bounded(text)'::regprocedure) IS DISTINCT FROM 'world_v2_social_source_owner'::regrole
 OR NOT has_function_privilege('world_v2_finance_budget_source_publisher','world_v2.publish_postwar_finance_source_bounded(text)','EXECUTE')
 OR NOT has_function_privilege('world_v2_social_source_publisher','world_v2.publish_postwar_social_source_bounded(text)','EXECUTE')
 OR has_function_privilege('world_v2_finance_budget_source_reader','world_v2.publish_postwar_finance_source_bounded(text)','EXECUTE')
 OR has_function_privilege('world_v2_social_source_reader','world_v2.publish_postwar_social_source_bounded(text)','EXECUTE')
 OR has_function_privilege('anon','world_v2.publish_postwar_finance_source_bounded(text)','EXECUTE')
 OR has_function_privilege('authenticated','world_v2.publish_postwar_social_source_bounded(text)','EXECUTE')
 THEN RAISE EXCEPTION 'NATIVE_C_SOURCE_EXACT_INSTALL_READBACK_REQUIRED';END IF;
 END $actual_c_readback$;
`;
  return sql.replace(/^BEGIN;/,'BEGIN ISOLATION LEVEL READ COMMITTED;').replace(marker,()=>marker+guard).replace(restoreMarker,()=>after+restoreMarker);
}
export function readCSourceInstallManifest(raw,digest,now=Date.now()){
 const m=validateCSourceInstallManifest(JSON.parse(raw),now);
 required(raw===canonical(m)&&sha(raw)===digest,"CANONICAL_MANIFEST_DIGEST");
 return m;
}
