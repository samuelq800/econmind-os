/** Source-only exact beneficial rent native schema preflight plan.
 * The first statement always aborts, no credentials or dispatch. */
import { createHash } from "node:crypto";
const H = (x) => createHash("sha256").update(x).digest("hex");
const exact =
  "eba62b23fe5646d3d26d81241d783ec806094df5e94c9dd6add610041ab3c17b";
const start =
  "BEGIN ISOLATION LEVEL READ COMMITTED;\nDO $review_only$ BEGIN RAISE EXCEPTION 'BENEFICIAL_RENT_FRESH_OWNER_REVIEW_ONLY_UNBOUND'; END $review_only$;\n";
const w = "WORLD_POSTWAR_GCU_OPENING_20261029_V1",
  seed = "SEED_POSTWAR_GCU_OPENING_20261029_V1";
const fp =
    "sha256:cd6cd0825fd8b15c13dab28f030e2df24b804d5675e132ff77715a20ec67056a",
  a = "4577973b3cfcaf9b1337a0ff935418d4aaaffbc07707fab71356d40a235c7a0f";
const admission =
  "ADMISSION_AF850F6576EE68BB0621AB0F40F9C515EA5B88F0B4E28E968E7571EAF3667D7F";
const target =
  "session_user='postgres' AND current_user=session_user AND current_setting('transaction_isolation')='read committed' AND EXISTS(SELECT FROM pg_control_system() WHERE NOT pg_is_in_recovery() AND inet_server_addr() IS NOT NULL AND encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),(select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex')='f19109e34a8f2683159d903443bc840c739d6b5d2cbd582debb4e16b72100da7')";
const source = `EXISTS(SELECT FROM world_v2.runtime_opening_admission a JOIN world_v2.opening_seed_simulation_source s USING(world_id) JOIN world_v2.opening_seed_payload_manifest m ON m.world_id=a.world_id AND m.seed_fingerprint=a.seed_fingerprint AND s.seed_fingerprint=a.seed_fingerprint JOIN world_v2.opening_seed o ON o.world_id=a.world_id AND o.seed_id=a.seed_id AND o.seed_fingerprint=a.seed_fingerprint JOIN world_v2.runtime_admission_publication_permit q ON q.world_id=a.world_id AND 'ADMISSION_'||upper(q.authorization_sha256)=a.admission_ref
 WHERE a.world_id='${w}' AND a.seed_id='${seed}' AND a.seed_fingerprint='${fp}' AND a.admission_ref='${admission}' AND a.authorization_kind='DUAL_ADMIN_NATIVE' AND o.payload_storage='CHUNKED' AND o.canonical_payload IS NULL AND s.native_run_id=51081383307 AND s.authorization_manifest_sha256='${a}' AND m.native_run_id=s.native_run_id AND m.authorization_manifest_sha256=s.authorization_manifest_sha256 AND m.release_manifest_sha256='175fb405e6c05953dae9859b301db8efa047a179c2660cf005ab5f0a984c05bd' AND m.canonical_sha256='fda043f64940ef8429ac98cc04c5f803fa5e93b84475509e43e8311cf06493f4' AND m.chunk_count=60 AND m.canonical_bytes=125315740 AND encode(sha256(convert_to(s.rows_jsonl,'UTF8')),'hex')='8c2e002caeab7a59c866e653f29be039bbbd78e2b6f9911658db82c9c39c86ee' AND q.seed_id=a.seed_id AND q.seed_fingerprint=a.seed_fingerprint AND q.replay_binding=a.replay_binding AND q.model_version=a.model_version AND q.authorization_kind=a.authorization_kind AND a.admitted_at_real>=q.valid_from AND a.admitted_at_real<q.valid_until AND NOT EXISTS(SELECT FROM world_v2.runtime_admission_publication_revocation r WHERE r.authorization_id=q.authorization_id))`;
const h0 = `EXISTS(SELECT FROM world_v2.world_head WHERE world_id='${w}' AND world_version=0 AND event_sequence=0) AND NOT EXISTS(SELECT FROM world_v2.world_writer_lease WHERE world_id='${w}') AND NOT EXISTS(SELECT FROM world_v2.command_submission WHERE world_id='${w}') AND NOT EXISTS(SELECT FROM world_v2.authoritative_event WHERE world_id='${w}') AND NOT EXISTS(SELECT FROM world_v2.runtime_read_seat WHERE world_id='${w}')`;
const guard = () =>
  `DO $rent_native_target$ BEGIN IF NOT(${target} AND ${source} AND ${h0}) THEN RAISE EXCEPTION 'BENEFICIAL_RENT_NATIVE_EXACT_TARGET_SOURCE_H0_REQUIRED'; END IF; END $rent_native_target$;\n`;
export function renderRentNativeReview(original) {
  if (
    H(original) !== exact ||
    !original.startsWith(start) ||
    !original.endsWith("\nCOMMIT;")
  )
    throw Error("BENEFICIAL_RENT_NATIVE_EXACT_REVIEW");
  const secure = original.match(
    /do \$rent_final\$ begin if not\(([\s\S]*?)\) then raise exception 'BENEFICIAL_RENT_FRESH_FINAL_CATALOG_REQUIRED';end if;end \$rent_final\$;\nCOMMIT;$/,
  );
  if (!secure) throw Error("BENEFICIAL_RENT_NATIVE_FINAL_CATALOG_ANCHOR");
  // Private original tables are owned by the isolated NOLOGIN source owner.
  // Their exact emptiness is already checked before the reviewed temporary
  // owner edge is restored. Do not introduce a new postgres SELECT grant or
  // attempt to impersonate the owner in the independent post-commit readback.
  const originalTables = [
    "postwar_beneficial_rent_source",
    "postwar_beneficial_rent_revocation",
    "postwar_beneficial_rent_publication",
    "postwar_beneficial_rent_publication_revocation",
  ];
  const beforeRestore = original.match(
    /do \$rent_empty\$ begin if not\([\s\S]*?\) then raise exception 'BENEFICIAL_RENT_FRESH_EMPTY_CATALOG_REQUIRED';end if;end \$rent_empty\$;\nrevoke world_v2_beneficial_rent_source_owner from postgres granted by postgres;/,
  );
  if (
    !beforeRestore ||
    !originalTables.every((t) =>
      beforeRestore[0].includes("exists(select from world_v2." + t + ")"),
    )
  )
    throw Error("BENEFICIAL_RENT_NATIVE_PRIVATE_EMPTY_BEFORE_RESTORE_REQUIRED");
  const empty =
    "NOT EXISTS(SELECT FROM world_v2.beneficial_rent_compact_scope)";
  // Supabase's existing postgres -> pg_read_all_data membership gives the
  // admin effective SELECT even on owner-only tables. Verify the actual ACL,
  // not the inherited platform entitlement. No role edges or grants change.
  const noPrivateRead = originalTables
    .map((t) =>
      "EXISTS(SELECT FROM pg_class c WHERE c.oid='world_v2." +
      t +
      "'::regclass AND c.relowner='world_v2_beneficial_rent_source_owner'::regrole AND NOT EXISTS(SELECT FROM aclexplode(CASE WHEN c.relacl IS NULL THEN acldefault('r',c.relowner) WHEN cardinality(c.relacl)>0 THEN c.relacl ELSE NULL END) acl WHERE acl.grantee<>c.relowner OR acl.grantor<>c.relowner) AND NOT EXISTS(SELECT FROM pg_attribute a CROSS JOIN LATERAL aclexplode(CASE WHEN cardinality(a.attacl)>0 THEN a.attacl ELSE NULL END) acl WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped AND (acl.grantee<>c.relowner OR acl.grantor<>c.relowner)))",
    )
    .join(" AND ");
  const readback = `SELECT (${secure[1]}) AS secure_catalog,(${empty}) AS empty_compact,(${noPrivateRead}) AS original_private_acl,(${source}) AS exact_source,(${h0}) AS h0_no_start;`;
  const sql =
    start +
    "SET LOCAL search_path=pg_catalog,pg_temp;\nLOCK TABLE world_v2.world_head IN SHARE ROW EXCLUSIVE MODE;\n" +
    guard() +
    original.slice(start.length, -"COMMIT;".length) +
    guard() +
    "DO $rent_native_empty$ BEGIN IF NOT(" +
    empty +
    " AND " +
    noPrivateRead +
    ") THEN RAISE EXCEPTION 'BENEFICIAL_RENT_NATIVE_EMPTY_REQUIRED'; END IF; END $rent_native_empty$;\nCOMMIT;";
  return {
    classification: "REVIEW_ONLY_NOT_EXECUTABLE",
    sql,
    sha256: H(sql),
    readback,
    readbackSha256: H(readback),
  };
}
