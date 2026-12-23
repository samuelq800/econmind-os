/** Review-only, abort-first Industry compact custody publication.
 * No credentials, network, runtime grants, reader activation or registrar calls.
 * A separate reviewed native installer and original protected approval are required.
 */
import { createHash } from "node:crypto";
const H = (x) => createHash("sha256").update(x).digest("hex");
const C = (x) =>
  JSON.stringify(Array.isArray(x) ? x.map(normalize) : normalize(x));
function normalize(x) {
  if (Array.isArray(x)) return x.map(normalize);
  if (x !== null && typeof x === "object")
    return Object.fromEntries(
      Object.keys(x)
        .sort()
        .map((k) => [k, normalize(x[k])]),
    );
  return x;
}
const need = (ok, why) => {
  if (!ok) throw Error("INDUSTRY_COMPACT_REVIEW_" + why);
};
const exactPacket =
  "9eb6da44919dd7561de63346f403458d2b0c4e7249581a8b9183e4963edb4c16";
const exactManifest =
  "0938cc9554c6fcb049e497b552362282d791b1a3b80ee308912f242a35f0e16d";
const exactTuple =
  "ea1e45c9053c74c399b8b43b0b921ea5a7394e545bc33e9353b9d85852b2d0b5";
const exactWorld = "WORLD_POSTWAR_GCU_OPENING_20261029_V1";
const exactSeed = "SEED_POSTWAR_GCU_OPENING_20261029_V1";
const exactFingerprint =
  "sha256:cd6cd0825fd8b15c13dab28f030e2df24b804d5675e132ff77715a20ec67056a";
const exactA =
  "4577973b3cfcaf9b1337a0ff935418d4aaaffbc07707fab71356d40a235c7a0f";
const admission =
  "ADMISSION_AF850F6576EE68BB0621AB0F40F9C515EA5B88F0B4E28E968E7571EAF3667D7F";
const schemaRoleNames = [
  "world_v2_industry_source_owner",
  "world_v2_industry_source_reader",
  "world_v2_industry_source_publisher",
];
const reader =
  "world_v2.read_industry_compact_opening_country(text,text,text,text,text)";
const allTables = [
  "industry_compact_opening_manifest",
  "industry_compact_opening_country",
  "postwar_industry_original",
  "postwar_industry_deposit_original",
  "postwar_industry_original_revocation",
];
const list = (xs) => xs.map((x) => "'" + x + "'").join(",");
const roleList = list(schemaRoleNames);
const tableOids = (xs) =>
  xs.map((x) => "to_regclass('world_v2." + x + "')").join(",");
const denied = [
  ...schemaRoleNames.slice(1),
  "anon",
  "authenticated",
  "service_role",
];
const privilegeDeny = `NOT EXISTS(SELECT FROM pg_class c CROSS JOIN (VALUES ${denied.map((r) => "('" + r + "')").join(",")}) p(role_name) WHERE c.oid IN(${tableOids(allTables)}) AND (has_table_privilege(p.role_name,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') OR has_any_column_privilege(p.role_name,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))`;
const ownerCompactDeny = `NOT EXISTS(SELECT FROM pg_class c WHERE c.oid IN(${tableOids(allTables.slice(0, 2))}) AND (has_table_privilege('${schemaRoleNames[0]}',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') OR has_any_column_privilege('${schemaRoleNames[0]}',c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))`;
const h0 = `EXISTS(SELECT FROM world_v2.world_head WHERE world_id='${exactWorld}' AND world_version=0 AND event_sequence=0) AND NOT EXISTS(SELECT FROM world_v2.world_writer_lease WHERE world_id='${exactWorld}') AND NOT EXISTS(SELECT FROM world_v2.command_submission WHERE world_id='${exactWorld}') AND NOT EXISTS(SELECT FROM world_v2.authoritative_event WHERE world_id='${exactWorld}') AND NOT EXISTS(SELECT FROM world_v2.runtime_read_seat WHERE world_id='${exactWorld}')`;
const secureSchema = `(SELECT count(*) FROM pg_class c WHERE c.oid IN(${tableOids(allTables.slice(0, 2))}) AND c.relowner='postgres'::regrole AND c.relrowsecurity AND c.relforcerowsecurity)=2 AND (SELECT count(*) FROM pg_class c WHERE c.oid IN(${tableOids(allTables.slice(2))}) AND c.relowner='world_v2_industry_source_owner'::regrole AND c.relrowsecurity AND c.relforcerowsecurity)=3 AND (SELECT count(*) FROM pg_roles WHERE rolname IN(${roleList}) AND NOT(rolcanlogin OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication))=3 AND ${privilegeDeny} AND ${ownerCompactDeny} AND ${schemaRoleNames.map((r) => "NOT has_function_privilege('" + r + "','" + reader + "','EXECUTE')").join(" AND ")}`;
const source = `EXISTS(SELECT FROM world_v2.runtime_opening_admission a JOIN world_v2.opening_seed_simulation_source s USING(world_id) JOIN world_v2.opening_seed_payload_manifest m ON m.world_id=a.world_id AND m.seed_fingerprint=a.seed_fingerprint AND s.seed_fingerprint=a.seed_fingerprint JOIN world_v2.opening_seed o ON o.world_id=a.world_id AND o.seed_id=a.seed_id AND o.seed_fingerprint=a.seed_fingerprint JOIN world_v2.runtime_admission_publication_permit q ON q.world_id=a.world_id AND 'ADMISSION_'||upper(q.authorization_sha256)=a.admission_ref
 WHERE a.world_id='${exactWorld}' AND a.seed_id='${exactSeed}' AND a.seed_fingerprint='${exactFingerprint}' AND a.admission_ref='${admission}' AND a.authorization_kind='DUAL_ADMIN_NATIVE' AND o.payload_storage='CHUNKED' AND o.canonical_payload IS NULL AND s.native_run_id=51081383307 AND s.authorization_manifest_sha256='${exactA}' AND m.native_run_id=s.native_run_id AND m.authorization_manifest_sha256=s.authorization_manifest_sha256 AND m.release_manifest_sha256='175fb405e6c05953dae9859b301db8efa047a179c2660cf005ab5f0a984c05bd' AND m.canonical_sha256='fda043f64940ef8429ac98cc04c5f803fa5e93b84475509e43e8311cf06493f4' AND m.chunk_count=60 AND m.canonical_bytes=125315740 AND encode(sha256(convert_to(s.rows_jsonl,'UTF8')),'hex')='8c2e002caeab7a59c866e653f29be039bbbd78e2b6f9911658db82c9c39c86ee' AND q.seed_id=a.seed_id AND q.seed_fingerprint=a.seed_fingerprint AND q.replay_binding=a.replay_binding AND q.model_version=a.model_version AND q.authorization_kind=a.authorization_kind AND a.admitted_at_real>=q.valid_from AND a.admitted_at_real<q.valid_until AND NOT EXISTS(SELECT FROM world_v2.runtime_admission_publication_revocation r WHERE r.authorization_id=q.authorization_id))`;
const target = `session_user='postgres' AND current_user=session_user AND current_setting('transaction_isolation')='read committed' AND EXISTS(SELECT FROM pg_control_system() WHERE NOT pg_is_in_recovery() AND inet_server_addr() IS NOT NULL AND encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),(select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex')='f19109e34a8f2683159d903443bc840c739d6b5d2cbd582debb4e16b72100da7')`;
const guard = () =>
  `DO $industry_guard$ BEGIN IF NOT(${target} AND ${source} AND ${h0} AND ${secureSchema}) THEN RAISE EXCEPTION 'INDUSTRY_COMPACT_PUBLICATION_TARGET_SOURCE_SCHEMA_H0'; END IF; END $industry_guard$;`;
const textSql = (x) =>
  "convert_from(decode('" +
  Buffer.from(x, "utf8").toString("base64") +
  "','base64'),'UTF8')";
export function checkPacket(raw) {
  need(
    typeof raw === "string" && H(raw) === exactPacket,
    "EXACT_PACKET_BYTE_DIGEST",
  );
  const x = JSON.parse(raw),
    m = x.manifest,
    rows = x.rows;
  need(
    C(x) === raw &&
      x.classification === "REVIEW_ONLY_NOT_EXECUTABLE" &&
      rows.length === 70,
    "CANONICAL_PACKET",
  );
  const { manifest_sha256, ...body } = m;
  need(
    manifest_sha256 === exactManifest &&
      H(C(body)) === exactManifest &&
      m.candidate_sha256 === exactTuple &&
      m.world_id === exactWorld &&
      m.seed_id === exactSeed &&
      m.seed_fingerprint === exactFingerprint &&
      m.source_native_run_id === 51081383307 &&
      m.source_authorization_manifest_sha256 === exactA,
    "MANIFEST_BINDING",
  );
  let facilities = 0,
    pairs = 0;
  for (let i = 0; i < 70; i++) {
    const r = rows[i],
      country = "COUNTRY_" + String(i + 1).padStart(2, "0");
    need(
      r.country_id === country &&
        H(r.capsule_text) === r.capsule_sha256 &&
        Buffer.byteLength(r.capsule_text) <= 48000,
      "CAPSULE_DIGEST",
    );
    const p = JSON.parse(r.capsule_text);
    need(
      p.countryId === country &&
        C(p) === r.capsule_text &&
        p.depositPairs.length === 2 &&
        p.facilityMappings.length > 0,
      "CAPSULE_SHAPE",
    );
    facilities += p.facilityMappings.length;
    pairs += p.depositPairs.length;
  }
  const tuples = rows.map((r) => [r.country_id, r.capsule_sha256]);
  need(
    H(C(tuples)) === exactTuple &&
      C(tuples) === C(m.expected_rows) &&
      facilities === 238 &&
      pairs === 140,
    "EXACT_TUPLES",
  );
  return x;
}
function readback() {
  return `SELECT (SELECT count(*) FROM world_v2.industry_compact_opening_manifest)=1 AND (SELECT count(*) FROM world_v2.industry_compact_opening_manifest m WHERE m.world_id='${exactWorld}' AND m.manifest_sha256='${exactManifest}' AND m.manifest_sha256=encode(sha256(convert_to(world_v2.canonical_json(to_jsonb(m)-'manifest_sha256'),'UTF8')),'hex'))=1 AS manifest_exact,
 (SELECT count(*) FROM world_v2.industry_compact_opening_country)=70 AND (SELECT jsonb_agg(jsonb_build_array(c.country_id,c.capsule_sha256) ORDER BY c.country_id COLLATE "C") FROM world_v2.industry_compact_opening_country c WHERE c.world_id='${exactWorld}')=(SELECT expected_rows FROM world_v2.industry_compact_opening_manifest WHERE world_id='${exactWorld}') AND NOT EXISTS(SELECT FROM world_v2.industry_compact_opening_country WHERE capsule_sha256<>encode(sha256(convert_to(capsule_text,'UTF8')),'hex')) AS rows_exact,
 ${secureSchema} AS secure_schema, ${h0} AS h0_no_start`;
}
export function renderCompactPublicationReview(raw, catalog) {
  need(
    typeof catalog === "string" &&
      H(catalog) ===
        "cf76bfd24b2a88c9a2a44aaa3b5a0fe3c4d31d1b9d33df25e50716d3a9074134",
    "EXACT_CATALOG_SOURCE",
  );
  const { manifest: m, rows } = checkPacket(raw);
  const compact = allTables.slice(0, 2);
  const keys = Object.keys(m).sort();
  const vals = keys.map((k) =>
    typeof m[k] === "number"
      ? String(m[k])
      : textSql(typeof m[k] === "string" ? m[k] : C(m[k])) +
        (k === "expected_rows" ? "::jsonb" : ""),
  );
  const sql = `BEGIN ISOLATION LEVEL READ COMMITTED;
 DO $review_only$ BEGIN RAISE EXCEPTION 'INDUSTRY_COMPACT_REVIEW_ONLY_UNBOUND'; END $review_only$;
 SET LOCAL search_path=pg_catalog,pg_temp;
 LOCK TABLE world_v2.world_head IN SHARE ROW EXCLUSIVE MODE;
 LOCK TABLE ${compact.map((t) => "world_v2." + t).join(",")} IN SHARE ROW EXCLUSIVE MODE;
 ${guard()}
 ${catalog}
 DO $empty$ BEGIN IF EXISTS(SELECT FROM world_v2.industry_compact_opening_manifest) OR EXISTS(SELECT FROM world_v2.industry_compact_opening_country) THEN RAISE EXCEPTION 'INDUSTRY_COMPACT_PUBLICATION_TARGET_NOT_EMPTY'; END IF; END $empty$;
 INSERT INTO world_v2.industry_compact_opening_manifest(${keys.join(",")}) VALUES(${vals.join(",")});
 INSERT INTO world_v2.industry_compact_opening_country(world_id,country_id,capsule_text,capsule_sha256) VALUES ${rows.map((r) => "(" + [m.world_id, r.country_id, r.capsule_text, r.capsule_sha256].map(textSql).join(",") + ")").join(",\n")};
 ${guard()}
 ${catalog}
 DO $readback$ DECLARE r record;BEGIN SELECT q.* INTO STRICT r FROM (${readback()})q; IF NOT(r.manifest_exact AND r.rows_exact AND r.secure_schema AND r.h0_no_start) THEN RAISE EXCEPTION 'INDUSTRY_COMPACT_PUBLICATION_READBACK_REQUIRED'; END IF; END $readback$;
 COMMIT;`;
  need(
    Buffer.byteLength(sql) < 600000 &&
      sql.includes("INDUSTRY_COMPACT_REVIEW_ONLY_UNBOUND"),
    "BOUNDED_REVIEW_ONLY",
  );
  return {
    classification: "REVIEW_ONLY_UNBOUND_NOT_EXECUTABLE",
    sql,
    sha256: H(sql),
    readback: readback(),
    requiresSeparateReaderApproval: true,
  };
}
