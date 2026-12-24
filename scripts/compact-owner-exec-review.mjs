/** Two narrow, abort-first source-only candidates. No network, credentials,
 * dispatch, executable grant API, publisher invocation, registration or start.
 * The existing protected approval must authorise each scope separately.
 */
import { createHash } from "node:crypto";
const H = (x) => createHash("sha256").update(x).digest("hex");
const WORLD = "WORLD_POSTWAR_GCU_OPENING_20261029_V1";
const ADMISSION = "ADMISSION_AF850F6576EE68BB0621AB0F40F9C515EA5B88F0B4E28E968E7571EAF3667D7F";
const TARGET = "f19109e34a8f2683159d903443bc840c739d6b5d2cbd582debb4e16b72100da7";
const SOURCE = "8c2e002caeab7a59c866e653f29be039bbbd78e2b6f9911658db82c9c39c86ee";
const ACL = "832d3a9c7b63b399d0470999a0f869119332fb42e27ab93c9c7b65122675b540";
const definitions = Object.freeze({
 industry: Object.freeze({
  sourceSha: "8b692226fdb7c2e288fe8d28b3eec4f3dc8a68acead5691c8e3dcb5f0db448e4",
  priorRun: "51465236268", priorManifest: "326900e0bb0742a507d0c9901a1d25b93c4f6ad2e5ba60270e2ea200ba527425",
  priorEvidence: "NATIVE_SUCCESS_AND_INDEPENDENT_READBACK",
  owner: "world_v2_industry_source_owner",
  compact: ["industry_compact_opening_manifest","industry_compact_opening_country"],
  privateTables: ["postwar_industry_original","postwar_industry_deposit_original","postwar_industry_original_revocation"],
  functions: [{signature:"world_v2.read_industry_compact_opening_country(text,text,text,text,text)",name:"read_industry_compact_opening_country",body:"aef2b7db2be82558069203d0acf7b2a58d55e92c99f228eb464b2cf56f9acd10",definition:"d1c78ac504fa85a38dec818655decd8bcb960b154a96c6a89e1312577cc07f0d",secdef:true}],
 }),
 rent: Object.freeze({
  sourceSha: "f70c4f80253990d5e41421b4aac0c48410d8a2fe0878a3696006f65a4ce2bd3c",
  priorRun: "51478443423", priorManifest: "3964e54b6bdbccd929195e9aa3c83f982c82cee15fcb7bdbd33e308e9871f536",
  priorEvidence: "TERMINAL_FAILURE_WITH_AUTHENTIC_APPROVAL_AND_INDEPENDENT_PERSISTED_READBACK_NOT_NATIVE_SUCCESS",
  priorIndependentReadbackSha256: "d88c9c6c0aded921f04502ef52bd1cd193fba78ddc26349bf096912303342dda",
  owner: "world_v2_beneficial_rent_source_owner",
  compact: ["beneficial_rent_compact_scope"],
  privateTables: ["postwar_beneficial_rent_source","postwar_beneficial_rent_revocation","postwar_beneficial_rent_publication","postwar_beneficial_rent_publication_revocation"],
  functions: [
   {signature:"world_v2.read_beneficial_rent_compact_scope(text,text,text,text,text,integer)",name:"read_beneficial_rent_compact_scope",body:"40dc52fb6aacf71791ed9a6671264a98f43def5016239b4bf3d5ad3cd0675be4",definition:"e3645fdc771ed322f8898b0d79b4b9a95fdf9f5732bab3a1ad7ebd7f44ce0be8",secdef:true},
   {signature:"world_v2.beneficial_rent_compact_canonical_json(jsonb)",name:"beneficial_rent_compact_canonical_json",body:"860c859541b65732ddb42cebb4c77259ec7c125355acfe9e1a46d8a520edbfa1",definition:"41a05af58d5623d7d76337143a233f3217dc3fd68226c64cdc41eac3983ef3a7",secdef:false}
  ],
 }),
});
const technicalRoles = ["world_v2_industry_source_owner","world_v2_industry_source_reader","world_v2_industry_source_publisher","world_v2_beneficial_rent_source_owner","world_v2_beneficial_rent_source_reader","world_v2_beneficial_rent_source_publisher"];
const deniedRoles = [...technicalRoles,"anon","authenticated","service_role"];
const q = s => "'"+s.replaceAll("'","''")+"'";
const list = xs => xs.map(q).join(",");
const oids = xs => xs.map(x=>"to_regclass("+q("world_v2."+x)+")").join(",");
const need=(ok,code)=>{if(!ok)throw Error("COMPACT_OWNER_EXEC_REVIEW_"+code)};
function checkSource(d,source) {
 need(typeof source==="string" && H(source)===d.sourceSha,"EXACT_REVIEWED_SOURCE");
 for (const f of d.functions) {
  const matches=[...source.matchAll(new RegExp("CREATE FUNCTION world_v2\\."+f.name+"\\([^;]*?\\)\\s+RETURNS[\\s\\S]*? AS (\\$[a-z]+\\$)([\\s\\S]*?)\\1;","g"))];
  need(matches.length===1&&H(matches[0][2])===f.body,"ORIGINAL_FUNCTION_BODY");
 }
}
const roleGuard = `(SELECT count(*) FROM pg_roles r WHERE r.rolname IN(${list(technicalRoles)}) AND NOT(r.rolcanlogin OR r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication) AND NOT EXISTS(SELECT FROM pg_auth_members m WHERE m.member=r.oid) AND (SELECT count(*) FROM pg_auth_members m WHERE m.roleid=r.oid)=1 AND EXISTS(SELECT FROM pg_auth_members m WHERE m.roleid=r.oid AND m.member='postgres'::regrole AND m.grantor='supabase_admin'::regrole AND m.admin_option AND NOT m.inherit_option AND NOT m.set_option) AND NOT pg_has_role('postgres',r.oid,'SET') AND NOT pg_has_role('postgres',r.oid,'USAGE') AND NOT has_schema_privilege(r.oid,'world_v2','CREATE'))=6`;
const targetGuard = `current_user='postgres' AND session_user='postgres' AND current_setting('role')='none' AND current_setting('transaction_isolation')='read committed' AND EXISTS(SELECT FROM pg_control_system() WHERE NOT pg_is_in_recovery() AND inet_server_addr() IS NOT NULL AND encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),(SELECT oid::text FROM pg_database WHERE datname=current_database()))::text,'UTF8')),'hex')='${TARGET}')`;
const h0Guard = `EXISTS(SELECT FROM world_v2.world_head WHERE world_id='${WORLD}' AND world_version=0 AND event_sequence=0) AND NOT EXISTS(SELECT FROM world_v2.world_writer_lease WHERE world_id='${WORLD}') AND NOT EXISTS(SELECT FROM world_v2.command_submission WHERE world_id='${WORLD}') AND NOT EXISTS(SELECT FROM world_v2.authoritative_event WHERE world_id='${WORLD}') AND NOT EXISTS(SELECT FROM world_v2.runtime_read_seat WHERE world_id='${WORLD}')`;
const originalGuard = `EXISTS(SELECT FROM world_v2.runtime_opening_admission a JOIN world_v2.opening_seed_simulation_source s USING(world_id) JOIN world_v2.runtime_admission_publication_permit p ON p.world_id=a.world_id AND 'ADMISSION_'||upper(p.authorization_sha256)=a.admission_ref WHERE a.world_id='${WORLD}' AND a.admission_ref='${ADMISSION}' AND a.authorization_kind='DUAL_ADMIN_NATIVE' AND a.seed_id='SEED_POSTWAR_GCU_OPENING_20261029_V1' AND a.seed_fingerprint='sha256:cd6cd0825fd8b15c13dab28f030e2df24b804d5675e132ff77715a20ec67056a' AND s.seed_fingerprint=a.seed_fingerprint AND s.native_run_id=51081383307 AND s.authorization_manifest_sha256='4577973b3cfcaf9b1337a0ff935418d4aaaffbc07707fab71356d40a235c7a0f' AND s.release_manifest_sha256='175fb405e6c05953dae9859b301db8efa047a179c2660cf005ab5f0a984c05bd' AND encode(sha256(convert_to(s.rows_jsonl,'UTF8')),'hex')='${SOURCE}' AND (p.seed_id,p.seed_fingerprint,p.model_version,p.replay_binding,p.authorization_kind)=(a.seed_id,a.seed_fingerprint,a.model_version,a.replay_binding,a.authorization_kind) AND a.admitted_at_real>=p.valid_from AND a.admitted_at_real<p.valid_until AND NOT EXISTS(SELECT FROM world_v2.runtime_admission_publication_revocation r WHERE r.authorization_id=p.authorization_id))`;
const dataGuard = {
 industry:`(SELECT count(*) FROM world_v2.industry_compact_opening_manifest)=1 AND EXISTS(SELECT FROM world_v2.industry_compact_opening_manifest m WHERE m.world_id='${WORLD}' AND m.manifest_sha256='0938cc9554c6fcb049e497b552362282d791b1a3b80ee308912f242a35f0e16d' AND m.manifest_sha256=encode(sha256(convert_to(world_v2.canonical_json(to_jsonb(m)-'manifest_sha256'),'UTF8')),'hex') AND m.expected_rows=(SELECT jsonb_agg(jsonb_build_array(c.country_id,c.capsule_sha256) ORDER BY c.country_id COLLATE "C") FROM world_v2.industry_compact_opening_country c WHERE c.world_id=m.world_id)) AND (SELECT count(*) FROM world_v2.industry_compact_opening_country)=70 AND (SELECT count(*)=70 AND count(distinct country_id)=70 AND bool_and(capsule_sha256=encode(sha256(convert_to(capsule_text,'UTF8')),'hex')) FROM world_v2.industry_compact_opening_country WHERE world_id='${WORLD}')`,
 rent:`(SELECT count(*) FROM world_v2.beneficial_rent_compact_scope)=1 AND EXISTS(SELECT FROM world_v2.beneficial_rent_compact_scope m WHERE m.world_id='${WORLD}' AND m.manifest_sha256='b2c983dc57e81f06cb554bf728e807e3852b59b4cc3278def8842ee28863faf5' AND m.scope_tuple_sha256='03ca2ac49c6021837159fb4fb8a01e26f61e1b24babf623e78cf70a64c26e14a' AND m.bundle_sha256='2bb1999d9c2f67277d0252237887a73227fc60909d2883d2eb642e6811c7bf02' AND m.bundle_bytes=645032 AND jsonb_array_length(m.scope_tuples)=70 AND world_v2.assert_beneficial_rent_compact_scope_original(m) IS TRUE)`,
};
function rawDeny(tables,roles) {
 return `NOT EXISTS(SELECT FROM pg_class c CROSS JOIN (VALUES ${roles.map(r=>"("+q(r)+")").join(",")}) d(role_name) WHERE c.oid IN(${oids(tables)}) AND (has_table_privilege(d.role_name,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') OR has_any_column_privilege(d.role_name,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))`;
}
function tableGuard(d) {
 const compact = oids(d.compact), originals=oids(d.privateTables);
 return `(SELECT count(*) FROM pg_class c WHERE c.oid IN(${compact}) AND c.relowner='postgres'::regrole AND c.relkind='r' AND c.relrowsecurity AND c.relforcerowsecurity)=${d.compact.length} AND (SELECT count(*) FROM pg_class c WHERE c.oid IN(${originals}) AND c.relowner=${q(d.owner)}::regrole AND c.relkind='r' AND c.relrowsecurity AND c.relforcerowsecurity)=${d.privateTables.length} AND ${rawDeny(d.compact,deniedRoles)} AND ${rawDeny(d.privateTables,deniedRoles.filter(r=>r!==d.owner))}`;
}
function routineGuard(f,d,after) {
 const reg=q(f.signature),owner=q(d.owner);
 const expected = after ? `a.grantee IN(p.proowner,${owner}::regrole)` : "a.grantee=p.proowner";
 const count=after?2:1;
 const allowed = after ? deniedRoles.filter(r=>r!==d.owner):deniedRoles;
 return `EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure(${reg}) AND p.proowner='postgres'::regrole AND p.prosecdef=${f.secdef} AND encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='${f.body}' AND encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex')='${f.definition}' ${after?"":"AND encode(sha256(convert_to(coalesce(to_jsonb(p.proacl)::text,'null'),'UTF8')),'hex')='"+ACL+"'"} AND (SELECT count(*) FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))))=${count} AND NOT EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE NOT(${expected} AND a.grantor=p.proowner AND a.privilege_type='EXECUTE' AND NOT a.is_grantable))) AND ${allowed.map(r=>"NOT has_function_privilege("+q(r)+","+reg+",'EXECUTE')").join(" AND ")}${after?" AND has_function_privilege("+owner+","+reg+",'EXECUTE')":""}`;
}
export function renderCompactOwnerExecReview(scope, originalSource) {
 need(typeof scope==="string"&&Object.hasOwn(definitions,scope),"FIXED_SCOPE");
 const d=definitions[scope];checkSource(d,originalSource);
 const shared=[targetGuard,h0Guard,originalGuard,roleGuard,tableGuard(d),dataGuard[scope]].join(" AND ");
 const checks=after=>d.functions.map(f=>routineGuard(f,d,after)).join(" AND ");
 const guard=(tag,predicate)=>`DO $${tag}$ BEGIN IF (${predicate}) IS NOT TRUE THEN RAISE EXCEPTION 'COMPACT_OWNER_EXEC_${tag.toUpperCase()}_FAILED'; END IF; END $${tag}$;`;
 const before=guard("scope_before",shared+" AND "+checks(false));
 const after=guard("scope_after",shared+" AND "+checks(true));
 const grants=d.functions.map(f=>`GRANT EXECUTE ON FUNCTION ${f.signature} TO ${d.owner};`).join("\n");
 const sql=`BEGIN ISOLATION LEVEL READ COMMITTED;
DO $review_only$ BEGIN RAISE EXCEPTION 'COMPACT_OWNER_EXEC_REVIEW_ONLY_UNBOUND'; END $review_only$;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='20s';
LOCK TABLE world_v2.world_head IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE ${d.compact.map(t=>"world_v2."+t).join(",")} IN SHARE ROW EXCLUSIVE MODE;
${before}
${grants}
${after}
ROLLBACK;
`;
 return Object.freeze({classification:"SOURCE_ONLY_REVIEW_NOT_AUTHORITY",scope,priorNativeRun:d.priorRun,priorManifestSha256:d.priorManifest,priorEvidence:d.priorEvidence,priorIndependentReadbackSha256:d.priorIndependentReadbackSha256??null,sourceSha256:d.sourceSha,sql,reviewSqlSha256:H(sql),requiresSeparateScopeApproval:true,requiresExistingProtectedNativeApproval:true,requiresIndependentReadback:true,canExecute:false,canPublish:false,canStart:false});
}
