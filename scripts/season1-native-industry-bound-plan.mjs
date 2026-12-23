/** Schema-only exact native binding. The caller must prove original native
 * context and protected human approval before writing any SQL artifact.
 * Temporary role restoration and exact catalog/old trigger/RLS remain intact.
 */
import {createHash} from 'node:crypto';
import {validateIndustryManifest,renderIndustryProtectedReview} from './season1-native-industry-plan-review.mjs';
import {FIXED} from './season1-dual-admin-atomic-import.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const need=(ok,c)=>{if(!ok)throw Error('NATIVE_INDUSTRY_BOUND_'+c)};
const sentinel="DO $review_only$ BEGIN RAISE EXCEPTION 'INDUSTRY_REVIEW_ONLY_UNBOUND'; END $review_only$;\n";
const tables=['industry_compact_opening_manifest','industry_compact_opening_country','postwar_industry_original','postwar_industry_deposit_original','postwar_industry_original_revocation'];
const owner='world_v2_industry_source_owner',reader='world_v2_industry_source_reader',publisher='world_v2_industry_source_publisher';
const compactReader='world_v2.read_industry_compact_opening_country(text,text,text,text,text)';
function emptyTables(xs){return xs.map(t=>'NOT EXISTS(SELECT FROM world_v2.'+t+')').join(' AND ');}
function effectiveDirectDenial(){
 const denied=[reader,publisher,'anon','authenticated','service_role'].map(r=>"('"+r+"')").join(',');
 const allTables=tables.map(t=>"to_regclass('world_v2."+t+"')").join(',');
 return "NOT EXISTS(SELECT FROM pg_class d CROSS JOIN (VALUES "+denied+") principals(role_name) WHERE d.oid IN("+allTables+") AND (has_table_privilege(principals.role_name,d.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') OR has_any_column_privilege(principals.role_name,d.oid,'SELECT,INSERT,UPDATE,REFERENCES')))";
}

export async function renderExactIndustryBoundPlan(root,m,now=Date.now()){
 validateIndustryManifest(m,now);const r=await renderIndustryProtectedReview(root,m,now);
 need(r.classification==='REVIEW_ONLY_UNBOUND_NOT_EXECUTABLE'&&r.requiresSeparateReaderApproval===true&&sha(r.sql)===r.sha256&&r.sql.startsWith('BEGIN ISOLATION LEVEL READ COMMITTED;\n'+sentinel)&&r.sql.split(sentinel).length===2&&r.sql.endsWith('COMMIT;')&&r.sql.split('INDUSTRY_NATIVE_EXACT_TARGET_OR_ADMITTED_H0_REQUIRED').length===3&&r.sql.split('INDUSTRY_NATIVE_EXACT_EXISTING_RLS_REQUIRED').length===3&&r.sql.split('INDUSTRY_NATIVE_EXACT_DEFERRED_FUNDING_TRIGGER_REQUIRED').length===3,'EXACT_REVIEW_ENVELOPE');
 const cleanup='REVOKE world_v2_industry_source_owner FROM postgres GRANTED BY postgres;';
 need(r.sql.split(cleanup).length===2,'EXACT_TEMPORARY_OWNER_RESTORE');
 // The actual non-super postgres has BYPASSRLS but NOT private original
 // table SELECT. Check the fresh target's rows under the original owner
 // before its existing temporary SET edge is restored; compact stays
 // postgres-only. No raw-data grant is introduced. Exact source is DDL-only.
 const scopedEmpty="SET LOCAL ROLE "+owner+";SELECT set_config('econmind.industry_source_world','"+FIXED.worldId+"',true);DO $industry_original_empty$ BEGIN IF NOT("+emptyTables(tables.slice(2))+") THEN RAISE EXCEPTION 'NATIVE_INDUSTRY_SCHEMA_ORIGINAL_SCOPE_EMPTY_REQUIRED';END IF;END $industry_original_empty$;RESET ROLE;\n";
 const empty="DO $industry_empty$ BEGIN IF NOT("+emptyTables(tables.slice(0,2))+") OR has_function_privilege('"+owner+"','"+compactReader+"','EXECUTE') OR has_function_privilege('"+reader+"','"+compactReader+"','EXECUTE') OR has_function_privilege('"+publisher+"','"+compactReader+"','EXECUTE') THEN RAISE EXCEPTION 'NATIVE_INDUSTRY_SCHEMA_EMPTY_NO_READER_REQUIRED';END IF;END $industry_empty$;\n";
 const effectiveFence="DO $industry_effective_acl$ BEGIN IF NOT("+effectiveDirectDenial()+") THEN RAISE EXCEPTION 'NATIVE_INDUSTRY_EFFECTIVE_DIRECT_PRIVILEGE_DENIED';END IF;END $industry_effective_acl$;\n";
 const sql=r.sql.replace(sentinel,'').replace(cleanup,()=>scopedEmpty+cleanup).replace(/COMMIT;$/u,()=>empty+effectiveFence+'COMMIT;');
 need((sql.match(/^COMMIT;$/gmu)||[]).length===1&&!sql.includes(sentinel)&&Buffer.byteLength(sql)<100000,'BOUND_SINGLE_SCHEMA_TX');
 return sql;
}
export function industrySchemaReadback(){
 const compact=tables.slice(0,2).map(t=>"'world_v2."+t+"'").join(',');
 const originals=tables.slice(2).map(t=>"'world_v2."+t+"'").join(',');
 const noDirect=effectiveDirectDenial();
 return `SELECT (SELECT count(*) FROM pg_class c WHERE c.oid IN(${compact.split(',').map(x=>'to_regclass('+x+')').join(',')}) AND c.relowner='postgres'::regrole AND c.relrowsecurity AND c.relforcerowsecurity)=2 AND (SELECT count(*) FROM pg_class c WHERE c.oid IN(${originals.split(',').map(x=>'to_regclass('+x+')').join(',')}) AND c.relowner='${owner}'::regrole AND c.relrowsecurity AND c.relforcerowsecurity)=3 AS catalog,
 (${emptyTables(tables.slice(0,2))}) AS empty_compact,
 ${noDirect} AS no_direct,
 NOT has_function_privilege('${owner}','${compactReader}','EXECUTE') AND NOT has_function_privilege('${reader}','${compactReader}','EXECUTE') AND NOT has_function_privilege('${publisher}','${compactReader}','EXECUTE') AS no_reader,
 (SELECT count(*) FROM pg_roles WHERE rolname IN('${owner}','${reader}','${publisher}') AND NOT(rolcanlogin OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication))=3 AS nologin,
 EXISTS(SELECT FROM world_v2.world_head WHERE world_id='${FIXED.worldId}' AND world_version=0 AND event_sequence=0) AS h0,
 NOT EXISTS(SELECT FROM world_v2.world_writer_lease WHERE world_id='${FIXED.worldId}') AS no_lease,
 NOT EXISTS(SELECT FROM world_v2.command_submission WHERE world_id='${FIXED.worldId}') AS no_commands,
 NOT EXISTS(SELECT FROM world_v2.authoritative_event WHERE world_id='${FIXED.worldId}') AS no_events,
 NOT EXISTS(SELECT FROM world_v2.runtime_read_seat WHERE world_id='${FIXED.worldId}') AS no_seats`;
}
