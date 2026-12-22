/** Activate only the two CHUNKED Finance/Social legacy source consumer guards.
 * Public original bodies match the previously reviewed exact production pins.
 * No connection, new principal, source data publication, lease or season start.
 * The projection and inventory preactivation guards are deliberately unchanged. */
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {FIXED,canonical} from './season1-dual-admin-atomic-import.mjs';
import {RECOVERY} from './season1-dual-admin-recovery.mjs';
export const action='INSTALL_WORLD_SEASON1_NATIVE_LEGACY_FINANCE_SOCIAL';
export const refs=Object.freeze({264:'6a597f9904818d337f738f180228076265aa733c',265:'d23653fac3d194543deed0c75a3042d4314ca752',279:'a8fe2a3f9882ed40967bcbd78fb9b09b103b3542'});
const sha=x=>createHash('sha256').update(x).digest('hex');
const hex=/^[a-f0-9]{64}$/u,commit=/^[a-f0-9]{40}$/u;
const need=(ok,code)=>{if(!ok)throw Error('NATIVE_LEGACY_'+code);};
const specs=[
 ['finance-policy','finance-budget-custody.sql','publish_finance_budget_policy','text,text,text,text,text,text','world_v2_finance_budget_source_owner','world_v2_finance_budget_source_publisher','f06e4f6517c7a13fb8a8ea84ee2a2b65d1b560cb6c12d14dc03641842f0a8ee4'],
 ['social-single','social-operating-custody.sql','register_social_operating_source','text,text','world_v2_social_source_owner','world_v2_social_source_publisher','43f69b8a393b7ec1275f0bcf1eb7eb0e72e8b68ce510f59335acd69307330ca4'],
 ['social-world','social-operating-custody.sql','register_social_operating_source_world','text','world_v2_social_source_owner','world_v2_social_source_publisher','2c878128145f5985d1f939e2b1c171e10e44664701f62dd55f44d74dd1a1705f'],
];
const tables=[
 ['finance_budget_policy_original','world_v2_finance_budget_source_owner','aa_chunked_finance_policy_preactivation_guard'],
 ['social_operating_source_registration','world_v2_social_source_owner','aa_chunked_social_registration_preactivation_guard'],
];
const projection=['postwar_office_projection_document','world_v2_postwar_projection_owner','aa_chunked_projection_preactivation_guard'];
const exactFiles={
 'chunked-source-consumer/legacy-index-readers.sql':'df8af432b87d3fccc40727123dd4db0332c663f24f88ee03b9156b7289f80132',
 'chunked-source-consumer/legacy-publication-guard.sql':'8992f7b93e9023c7af34c9a402c693222d4311d7be4e41d5b7f3109f6aacf5b7',
 'helpers/render-legacy-chunked-adapters.mjs':'28ced64a2d3e1c91ed4e429b9e670a6f1d68f7dca137f7912e093da75ed9dd7e',
 'helpers/render-legacy-owner-replacement.mjs':'df5eac5122c3008c17a4ec1e0b378c7b356ab8e77bfb64f42c9e4e32591612a3',
 'finance-budget-custody.sql':'a75cd5dcf89a59fd163b731c5297c0a67feb1bdc4d40fb02f1bedf3af53ae803',
 'social-operating-custody.sql':'e36ff4ba48da313f0293fcf1697991737e652a9745a2c6db4c20376ebf291ded',
};
const oldGuard='4f15066a1d5deac30004261cb0d1c91e9ef9083848305f72b83037cf0762b087';
export function validateLegacyManifest(m,now=Date.now()){
 need(m&&Object.keys(m).length===10&&m.schemaVersion==='season1-native-legacy-finance-social-v1'&&m.purpose===action&&
   [m.osCommit,m.worldCommit].every(v=>commit.test(v??'')&&!/^0+$/u.test(v))&&m.reviewHead===refs[279]&&
   /^[1-9][0-9]{0,15}$/u.test(m.sourceNativeRunId??'')&&Number.isSafeInteger(Number(m.sourceNativeRunId))&&
   [m.sourceAuthorizationSha256,m.protection,m.planSqlSha256].every(v=>hex.test(v??''))&&
   typeof m.expiresAt==='string'&&Number.isFinite(Date.parse(m.expiresAt))&&new Date(Date.parse(m.expiresAt)).toISOString()===m.expiresAt&&Date.parse(m.expiresAt)>now&&Date.parse(m.expiresAt)<=now+3600000,'MANIFEST');
 return m;
}
const indexPins=[
 ['FINANCE_COUNTRY_IDENTITY','opening_finance_identity_index','country_id,government_entity_id,currency','country_id',70,'8c9ce4b19de3c5b4839d1effe5e3025c877ed5ffce99a0a6c58c357c0641bea0'],
 ['SOCIAL_REGISTRATION','opening_social_registration_index','country_id,source_id,source_payload_hash','country_id',70,'00c4091b5b57892697283aa44d7a2365120ce91fc7c570e7ba5e4c6de785efe8'],
 ['INVENTORY_BATCH_IDS','opening_inventory_batch_index','batch_id','batch_id',863,'50f08a0836e5cd51cf74c5f98bd50b658a45cdb5d25255480548f04127665072'],
];
function baseGuard(m){
 const w=FIXED.worldId;
 const indexes=indexPins.map(([kind,table,cols,order,count,pin])=>`NOT EXISTS(SELECT FROM world_v2.opening_seed_derivative_manifest d
 WHERE d.world_id='${w}' AND d.kind='${kind}' AND d.canonical_sha256='${RECOVERY.seedSha256}' AND d.record_count=${count}
 AND d.derivative_sha256=encode(sha256(convert_to(d.derivative_payload,'UTF8')),'hex')
 AND d.expected_rows=(SELECT jsonb_agg(jsonb_build_array(${cols}) ORDER BY ${order} COLLATE "C") FROM world_v2.${table} WHERE world_id='${w}')
 AND encode(sha256(convert_to(d.expected_rows::text,'UTF8')),'hex')='${pin}')`).join('\n OR ');
 return `SET LOCAL search_path=pg_catalog,pg_temp;
 LOCK TABLE world_v2.world_head IN SHARE ROW EXCLUSIVE MODE;
 DO $exact_a$ BEGIN IF session_user<>'postgres' OR current_user<>session_user OR current_setting('role')<>'none'
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='postgres' AND rolcreaterole AND rolbypassrls AND NOT rolsuper)
 OR NOT EXISTS(SELECT FROM pg_control_system() WHERE NOT pg_is_in_recovery() AND inet_server_addr() IS NOT NULL
 AND encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),(select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex')='${RECOVERY.target}')
 OR NOT EXISTS(SELECT FROM world_v2.opening_seed s JOIN world_v2.opening_seed_simulation_source a USING(world_id,seed_fingerprint)
 JOIN world_v2.opening_seed_payload_manifest m USING(world_id,seed_fingerprint) JOIN world_v2.world_head h USING(world_id)
 WHERE s.world_id='${w}' AND s.seed_id='${FIXED.seedId}' AND s.seed_fingerprint='${FIXED.seedFingerprint}' AND s.payload_storage='CHUNKED' AND s.canonical_payload IS NULL
 AND a.native_run_id=${m.sourceNativeRunId} AND a.authorization_manifest_sha256='${m.sourceAuthorizationSha256}' AND a.native_run_id=m.native_run_id AND a.authorization_manifest_sha256=m.authorization_manifest_sha256
 AND m.canonical_sha256='${RECOVERY.seedSha256}' AND m.canonical_bytes=125315740 AND m.chunk_count=60 AND h.world_version=0 AND h.event_sequence=0
 AND encode(sha256(convert_to(a.rows_jsonl,'UTF8')),'hex')='${FIXED.data}')
 OR EXISTS(SELECT FROM world_v2.world_writer_lease WHERE world_id='${w}')
 OR EXISTS(SELECT FROM world_v2.command_submission WHERE world_id='${w}')
 OR EXISTS(SELECT FROM world_v2.authoritative_event WHERE world_id='${w}')
 OR EXISTS(SELECT FROM world_v2.runtime_read_seat WHERE world_id='${w}')
 OR ${indexes}
 THEN RAISE EXCEPTION 'NATIVE_LEGACY_EXACT_A_H0_COMPACT_REQUIRED';END IF;END $exact_a$;\n`;
}
// Shared exact installed-state predicate used before every subsequent native C
// DDL or data publication; a same-named altered function is never sufficient.
export function legacyActivationPredicate(){
 const fs=[
 ['read_opening_finance_identity_v2(text,text,text)','58589f55828e929c24f75d8e1be0794213a650ab35e09f6c6aa3839bc6f0df72',true,['world_v2_finance_budget_source_owner']],
 ['read_opening_social_roster_v2(text,text)','a4c166394a0de816db9aecb03acf8549dd56e3f1b6c4d44ebb19d8ba451fcb08',true,['world_v2_social_source_owner']],
 ['guard_chunked_legacy_source_publication()','392883d0664c5167799657bf47293bf67d2f039808f8a15d3c5b602142ecb88c',false,['world_v2_finance_budget_source_owner','world_v2_social_source_owner']],
 ];
 const proc=fs.map(([name,body,definer,allowed])=>{const acl=['postgres',...allowed].map(r=>"'"+r+"'::regrole").join(',');
 return `EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('world_v2.${name}') AND p.proowner='postgres'::regrole
 AND p.prosecdef=${definer?'true':'false'} AND p.proconfig=ARRAY['search_path=pg_catalog, pg_temp']::text[] AND encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='${body}'
 AND (SELECT count(*) FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))))=${allowed.length+1}
 AND NOT EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee NOT IN(${acl}) OR a.grantor<>p.proowner OR a.privilege_type<>'EXECUTE' OR a.is_grantable)
 ${allowed.map(r=>`AND has_function_privilege('${r}',p.oid,'EXECUTE')`).join(' ')})`;});
 const triggers=tables.map(([table,owner,old])=>`EXISTS(SELECT FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid WHERE t.tgrelid=to_regclass('world_v2.${table}') AND c.relowner='${owner}'::regrole AND t.tgname='aa_chunked_legacy_guard' AND t.tgtype=7 AND t.tgenabled='O' AND t.tgnargs=0 AND t.tgqual IS NULL AND NOT t.tgisinternal AND t.tgfoid=to_regprocedure('world_v2.guard_chunked_legacy_source_publication()'))
 AND NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid=to_regclass('world_v2.${table}') AND tgname='${old}')`);
 return [...proc,...triggers].join(' AND ');
}
function oldTriggerPredicate([table,owner,trigger]){
 return `EXISTS(SELECT FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_proc p ON p.oid=t.tgfoid
 WHERE t.tgrelid='world_v2.${table}'::regclass AND c.relowner='${owner}'::regrole AND t.tgname='${trigger}'
 AND t.tgtype=7 AND t.tgenabled='O' AND NOT t.tgisinternal AND t.tgnargs=0 AND t.tgqual IS NULL
 AND p.oid=to_regprocedure('world_v2.reject_unconverted_chunked_publication()') AND p.proowner='postgres'::regrole AND p.prosecdef
 AND p.proconfig=ARRAY['search_path=pg_catalog, pg_temp']::text[] AND encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='${oldGuard}')`;
}
function roleGuard(owner){
 return `(SELECT count(*) FROM pg_auth_members WHERE roleid='${owner}'::regrole AND member='postgres'::regrole)=1
 AND EXISTS(SELECT FROM pg_auth_members WHERE roleid='${owner}'::regrole AND member='postgres'::regrole AND grantor='supabase_admin'::regrole AND admin_option AND NOT set_option AND NOT inherit_option)
 AND NOT pg_has_role('postgres','${owner}','SET') AND NOT pg_has_role('postgres','${owner}','USAGE')
 AND NOT has_schema_privilege('${owner}','world_v2','CREATE')`;
}
function publisherGuard([kind,file,name,args,owner,publisher,pin]){
 return `EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('world_v2.${name}(${args})') AND p.proowner='${owner}'::regrole AND p.prosecdef
 AND p.proconfig=ARRAY['search_path=pg_catalog']::text[] AND encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='${pin}'
 AND (SELECT count(*) FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))))=2
 AND NOT EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee NOT IN('${owner}'::regrole,'${publisher}'::regrole) OR a.grantor<>p.proowner OR a.privilege_type<>'EXECUTE' OR a.is_grantable)
 AND has_function_privilege('${publisher}',p.oid,'EXECUTE'))`;
}
function stripTransaction(sql){
 const m=sql.match(/^(?:\s*--[^\n]*\n)*\s*begin;([\s\S]*)\bcommit;\s*$/iu);
 need(m,'READERS_TRANSACTION');return m[1];
}
export async function renderLegacySourcePlan(root,m,now=Date.now()){
 validateLegacyManifest(m,now);
 const base=path.join(root,'database/proposals'),files={};
 for(const [name,digest] of Object.entries(exactFiles)){files[name]=await readFile(path.join(base,name),'utf8');need(sha(files[name])===digest,'EXACT_REVIEWED_FILE_'+name);}
 const {renderLegacyOwnerReplacement}=await import(pathToFileURL(path.join(base,'helpers/render-legacy-owner-replacement.mjs')).href);
 const inputs={};
 for(const [kind,file,name,, , ,pin] of specs){
  const source=files[file],a=source.indexOf('create function world_v2.'+name+'('),b=source.indexOf('$$',a),e=source.indexOf('$$;',b+2);
  need(a>=0&&b>a&&e>b,'ORIGINAL_BODY');const body=source.slice(b+2,e);
  need(sha(body)===pin,'EXACT_PUBLIC_ORIGINAL_BODY');inputs[kind]={body,reviewedOriginalBodySha256:pin};
 }
 const initial=`DO $baseline$ BEGIN IF NOT(${[...tables,projection].map(oldTriggerPredicate).join(' AND ')})
 OR NOT(${specs.map(publisherGuard).join(' AND ')})
 OR to_regprocedure('world_v2.read_opening_finance_identity_v2(text,text,text)') IS NOT NULL
 OR to_regprocedure('world_v2.read_opening_social_roster_v2(text,text)') IS NOT NULL
 OR to_regprocedure('world_v2.guard_chunked_legacy_source_publication()') IS NOT NULL
 THEN RAISE EXCEPTION 'NATIVE_LEGACY_EXACT_ORIGINAL_CATALOG_REQUIRED';END IF;END $baseline$;\n`;
 const triggers=tables.map(([table,owner,old])=>`DO $edge$ BEGIN IF NOT(${roleGuard(owner)}) THEN RAISE EXCEPTION 'NATIVE_LEGACY_ORIGINAL_ROLE_EDGE';END IF;END $edge$;
 GRANT ${owner} TO postgres WITH ADMIN FALSE,INHERIT FALSE,SET TRUE GRANTED BY postgres;
 SET LOCAL ROLE ${owner};
 DO $rows$ BEGIN IF EXISTS(SELECT FROM world_v2.${table}) THEN RAISE EXCEPTION 'NATIVE_LEGACY_ORIGINAL_TABLE_NOT_EMPTY';END IF;END $rows$;
 DROP TRIGGER ${old} ON world_v2.${table};
 CREATE TRIGGER aa_chunked_legacy_guard BEFORE INSERT ON world_v2.${table} FOR EACH ROW EXECUTE FUNCTION world_v2.guard_chunked_legacy_source_publication();
 RESET ROLE;
 REVOKE ${owner} FROM postgres GRANTED BY postgres;
 DO $edge$ BEGIN IF NOT(${roleGuard(owner)}) THEN RAISE EXCEPTION 'NATIVE_LEGACY_RESTORE_ROLE_EDGE';END IF;END $edge$;\n`).join('');
 const after=`DO $post$ BEGIN IF NOT(${oldTriggerPredicate(projection)}) OR NOT(${legacyActivationPredicate()})
 OR (SELECT count(*) FROM pg_trigger t WHERE t.tgrelid IN('world_v2.finance_budget_policy_original'::regclass,'world_v2.social_operating_source_registration'::regclass) AND t.tgname='aa_chunked_legacy_guard' AND t.tgtype=7 AND t.tgenabled='O' AND t.tgfoid=to_regprocedure('world_v2.guard_chunked_legacy_source_publication()'))<>2
 OR EXISTS(SELECT FROM pg_trigger WHERE tgname IN('aa_chunked_finance_policy_preactivation_guard','aa_chunked_social_registration_preactivation_guard'))
 OR NOT EXISTS(SELECT FROM world_v2.read_opening_finance_identity_v2('${FIXED.worldId}','COUNTRY_01','${FIXED.seedFingerprint}'))
 OR (SELECT count(*) FROM world_v2.read_opening_social_roster_v2('${FIXED.worldId}','${FIXED.seedFingerprint}'))<>70
 THEN RAISE EXCEPTION 'NATIVE_LEGACY_EXACT_POSTREADBACK_REQUIRED';END IF;END $post$;\n`;
 return 'BEGIN ISOLATION LEVEL READ COMMITTED;\n'+baseGuard(m)+initial+stripTransaction(files['chunked-source-consumer/legacy-index-readers.sql'])+
 files['chunked-source-consumer/legacy-publication-guard.sql']+'\n'+renderLegacyOwnerReplacement(inputs)+triggers+after+baseGuard(m)+'COMMIT;';
}
export async function sealLegacySourcePlan(root,m,now=Date.now()){
 const sql=await renderLegacySourcePlan(root,m,now);need(sha(sql)===m.planSqlSha256,'EXACT_PLAN_SQL_SHA');return sql;
}
