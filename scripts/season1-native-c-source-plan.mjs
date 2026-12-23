/** Source-only protected native C install planner. Existing release environment,
 * exact first-run actor, two-admin approval and merged World source verification
 * are separate mandatory dispatch checks. No DB driver, network, credentials,
 * role enrollment, execution switch, economic grant or Season 1 start here. */
import { createHash } from "node:crypto";
import { FIXED, canonical } from "./season1-dual-admin-atomic-import.mjs";
import { RECOVERY } from "./season1-dual-admin-recovery.mjs";
import { legacyActivationPredicate } from "./season1-native-legacy-source-plan.mjs";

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

// Exact table-only segment of World finance-budget-mixed-source.sql (SHA below).
// Do not install the old INLINE publisher or widen the existing owner ACL.
export const mixedSourceSha256="71518240416db8afa9afd2b4a2ffb40cfaacc78c371596ee212d0ccd2513e510";
const mixedTableDdl=`create table world_v2.finance_budget_mixed_social_original(
 world_id text not null,country_id text not null,source_ref text not null unique,
 seed_fingerprint text not null,admission_ref text not null,canonical_seed_sha256 text not null,
 source_text text not null check(octet_length(source_text)<=262144),
 source_sha256 text not null check(source_sha256=encode(sha256(convert_to(source_text,'UTF8')),'hex')),
 scope_document text not null check(octet_length(scope_document)<=262144),
 scope_sha256 text not null check(scope_sha256=encode(sha256(convert_to(scope_document,'UTF8')),'hex')),
 primary key(world_id,country_id),foreign key(world_id,seed_fingerprint)references world_v2.opening_seed(world_id,seed_fingerprint)
);
alter table world_v2.finance_budget_mixed_social_original owner to world_v2_finance_budget_source_owner;
revoke all on world_v2.finance_budget_mixed_social_original from public,world_v2_finance_budget_source_reader,world_v2_finance_budget_source_publisher;
create trigger budget_mixed_original_immutable before update or delete on world_v2.finance_budget_mixed_social_original for each row execute function world_v2.finance_budget_original_immutable();
create trigger budget_mixed_original_truncate_immutable before truncate on world_v2.finance_budget_mixed_social_original for each statement execute function world_v2.finance_budget_original_immutable();
`;
export function verifyMixedTableSource(source){
 required(typeof source==="string"&&sha(source)===mixedSourceSha256&&source.includes(mixedTableDdl),"EXACT_REVIEWED_MIXED_SOURCE_REQUIRED");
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
 IF NOT(${legacyActivationPredicate()})
 OR to_regclass('world_v2.finance_budget_mixed_social_original') IS NOT NULL
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('world_v2.finance_budget_original_immutable()') AND p.proowner='postgres'::regrole AND NOT p.prosecdef AND encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='d523b7d69cacda668d6bb2769f4ff8e8b35ef22761e408a65f9f7ecefb667081')
 OR EXISTS(SELECT FROM world_v2.social_operating_source_registration WHERE world_id='${FIXED.worldId}')
 OR to_regprocedure('world_v2.publish_postwar_finance_source_bounded(text)') IS NOT NULL
 OR to_regprocedure('world_v2.publish_postwar_social_source_bounded(text)') IS NOT NULL
 THEN RAISE EXCEPTION 'NATIVE_C_SOURCE_FRESH_CATALOG_OR_GUARD_REQUIRED';END IF;
 END $actual_source$;
${mixedTableDdl}
REVOKE ALL ON world_v2.finance_budget_mixed_social_original FROM anon,authenticated,service_role;
`;
  const after=`DO $actual_c_readback$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM world_v2.finance_budget_capacity_original c WHERE c.world_id='${FIXED.worldId}' GROUP BY c.world_id
 HAVING count(*)=70 AND array_agg(c.country_id ORDER BY c.country_id)=ARRAY(SELECT 'COUNTRY_'||lpad(i::text,2,'0') FROM generate_series(1,70)i)
 AND bool_and(c.admission_ref='${m.admissionRef}' AND c.seed_fingerprint='${FIXED.seedFingerprint}' AND c.source_sha256=encode(sha256(convert_to(c.source_text,'UTF8')),'hex'))
 AND encode(sha256(convert_to(jsonb_agg(jsonb_build_array(c.country_id,c.source_sha256) ORDER BY c.country_id)::text,'UTF8')),'hex')='${m.capacityDigest}')
 OR EXISTS(SELECT FROM world_v2.finance_budget_mixed_social_original WHERE world_id='${FIXED.worldId}')
 OR EXISTS(SELECT FROM world_v2.social_operating_source_registration WHERE world_id='${FIXED.worldId}')
 OR NOT EXISTS(SELECT FROM pg_class c WHERE c.oid=to_regclass('world_v2.finance_budget_mixed_social_original') AND c.relowner='world_v2_finance_budget_source_owner'::regrole AND NOT EXISTS(SELECT FROM aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a WHERE a.grantee<>c.relowner))
 OR (SELECT count(*) FROM pg_trigger t WHERE t.tgrelid=to_regclass('world_v2.finance_budget_mixed_social_original') AND t.tgfoid=to_regprocedure('world_v2.finance_budget_original_immutable()') AND NOT t.tgisinternal AND t.tgenabled='O' AND ((t.tgname='budget_mixed_original_immutable' AND t.tgtype=27) OR (t.tgname='budget_mixed_original_truncate_immutable' AND t.tgtype=34)))<>2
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
