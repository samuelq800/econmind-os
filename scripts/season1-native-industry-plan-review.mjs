/** Review-only composition. It cannot run: the first DO always raises.
 * Exact actual role/catalog preflight and prior immutable function pins must be
 * validated again by an independently approved native installer. */
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {FIXED} from './season1-dual-admin-atomic-import.mjs';
import {RECOVERY} from './season1-dual-admin-recovery.mjs';

const sha=x=>createHash('sha256').update(x).digest('hex');const need=(x,c)=>{if(!x)throw Error('INDUSTRY_FRESH_COMPOSE_'+c)};
const old='world_v2.validate_production_final_receipt_and_funding()';
export const oldBody='81ec73e14398d5727848bca696c803413f71f548062b6c87c3eff7c24088fb53',nullSha='74234e98afe7498fb5daf1f36ac2d78acc339464f950703b8c019892f982b90b';
const owner='world_v2_industry_source_owner';
function guard(m){
 return `SET LOCAL search_path=pg_catalog,pg_temp;
 LOCK TABLE world_v2.world_head IN SHARE ROW EXCLUSIVE MODE;
 DO $office_h0$ BEGIN IF session_user<>'postgres' OR current_user<>session_user OR current_setting('transaction_isolation') IS DISTINCT FROM 'read committed'
 OR NOT EXISTS(SELECT FROM pg_control_system() WHERE NOT pg_is_in_recovery() AND inet_server_addr() IS NOT NULL
 AND encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),(select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex')='${RECOVERY.target}')
 OR NOT EXISTS(SELECT FROM world_v2.runtime_opening_admission a JOIN world_v2.opening_seed_simulation_source s USING(world_id)
 JOIN world_v2.opening_seed_payload_manifest m ON m.world_id=a.world_id AND m.seed_fingerprint=a.seed_fingerprint AND s.seed_fingerprint=a.seed_fingerprint
 JOIN world_v2.opening_seed o ON o.world_id=a.world_id AND o.seed_id=a.seed_id AND o.seed_fingerprint=a.seed_fingerprint
 JOIN world_v2.world_head h ON h.world_id=a.world_id
 JOIN world_v2.runtime_admission_publication_permit q ON q.world_id=a.world_id AND 'ADMISSION_'||upper(q.authorization_sha256)=a.admission_ref
 WHERE a.world_id='${FIXED.worldId}' AND a.seed_id='${FIXED.seedId}' AND a.seed_fingerprint='${FIXED.seedFingerprint}'
 AND a.admission_ref='${m.admissionRef}' AND a.authorization_kind='DUAL_ADMIN_NATIVE' AND o.payload_storage='CHUNKED' AND o.canonical_payload IS NULL
 AND s.native_run_id=${m.sourceNativeRunId} AND s.authorization_manifest_sha256='${m.sourceAuthorizationSha256}'
 AND m.native_run_id=s.native_run_id AND m.authorization_manifest_sha256=s.authorization_manifest_sha256 AND m.release_manifest_sha256='${RECOVERY.releaseManifestSha256}' AND m.canonical_sha256='${RECOVERY.seedSha256}' AND m.chunk_count=60 AND m.canonical_bytes=125315740
 AND h.world_version=0 AND h.event_sequence=0 AND encode(sha256(convert_to(s.rows_jsonl,'UTF8')),'hex')='${FIXED.data}'
 AND q.seed_id=a.seed_id AND q.seed_fingerprint=a.seed_fingerprint AND q.replay_binding=a.replay_binding AND q.model_version=a.model_version AND q.authorization_kind=a.authorization_kind
 AND a.admitted_at_real>=q.valid_from AND a.admitted_at_real<q.valid_until AND NOT EXISTS(SELECT FROM world_v2.runtime_admission_publication_revocation r WHERE r.authorization_id=q.authorization_id))
 OR EXISTS(SELECT FROM world_v2.world_writer_lease WHERE world_id='${FIXED.worldId}')
 OR EXISTS(SELECT FROM world_v2.command_submission WHERE world_id='${FIXED.worldId}')
 OR EXISTS(SELECT FROM world_v2.authoritative_event WHERE world_id='${FIXED.worldId}')
 OR EXISTS(SELECT FROM world_v2.runtime_read_seat WHERE world_id='${FIXED.worldId}')
 THEN RAISE EXCEPTION 'INDUSTRY_NATIVE_EXACT_TARGET_OR_ADMITTED_H0_REQUIRED';END IF;END $office_h0$;\n`;
}

function composeIndustryReview(b,m,readback){const p={owner:'postgres',securityDefiner:false,prosrcSha256:oldBody,proAclSha256:nullSha,proConfigSha256:nullSha};
 need(p?.owner==='postgres'&&p.securityDefiner===false&&p.prosrcSha256===oldBody&&p.proAclSha256===nullSha&&p.proConfigSha256===nullSha,'ACTUAL_PRIOR_FUNCTION_PIN');
 need(sha(readback)==='cf76bfd24b2a88c9a2a44aaa3b5a0fe3c4d31d1b9d33df25e50716d3a9074134','EXACT_CATALOG');
 const sentinel=b.sentinel,fragment='-- REVIEW FRAGMENT ADMISSION OWNER SCOPE REQUIRED HERE\n';
 need(b.sourceSqlReview.split(sentinel).length===2&&b.sourceSqlReview.split(fragment).length===2,'BOUNDARY');
 const strip=s=>{const v=s.match(/^(?:\s*--[^\n]*\n)*\s*begin\s*;([\s\S]*)\bcommit\s*;\s*$/iu);need(v,'SINGLE_SOURCE_TX');return v[1];};
 const oldGuard=`DO $industry_old$ BEGIN IF NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('${old}') AND p.proowner='postgres'::regrole AND NOT p.prosecdef AND encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='${oldBody}' AND encode(sha256(convert_to(coalesce(to_jsonb(p.proacl)::text,'null'),'UTF8')),'hex')='${nullSha}' AND encode(sha256(convert_to(coalesce(to_jsonb(p.proconfig)::text,'null'),'UTF8')),'hex')='${nullSha}') OR to_regprocedure('world_v2.register_postwar_industry_originals(text,text,text,jsonb)') IS NOT NULL OR to_regprocedure('world_v2.read_industry_compact_opening_country(text,text,text,text,text)') IS NOT NULL OR EXISTS(SELECT FROM pg_class p WHERE p.oid IN(to_regclass('world_v2.industry_compact_opening_manifest'),to_regclass('world_v2.industry_compact_opening_country'),to_regclass('world_v2.postwar_industry_original'),to_regclass('world_v2.postwar_industry_deposit_original'),to_regclass('world_v2.postwar_industry_original_revocation'))) THEN RAISE EXCEPTION 'INDUSTRY_FRESH_EXACT_OLD_OR_OBJECT_BASELINE';END IF;END $industry_old$;\n`;
 const admissionGuard=`DO $industry_ad$ BEGIN IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='world_v2_admission_owner' AND NOT(rolcanlogin OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)) OR (SELECT count(*) FROM pg_auth_members WHERE roleid='world_v2_admission_owner'::regrole AND member='postgres'::regrole)<>1 OR NOT EXISTS(SELECT FROM pg_auth_members WHERE roleid='world_v2_admission_owner'::regrole AND member='postgres'::regrole AND grantor='supabase_admin'::regrole AND admin_option AND NOT inherit_option AND NOT set_option) OR pg_has_role('postgres','world_v2_admission_owner','SET') OR pg_has_role('postgres','world_v2_admission_owner','USAGE') OR has_schema_privilege('world_v2_admission_owner','world_v2','CREATE') THEN RAISE EXCEPTION 'INDUSTRY_ADMISSION_OWNER_EDGE_REQUIRED';END IF;END $industry_ad$;\n`;
 const catalogGuard=`DO $industry_owner_map$ BEGIN IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='world_v2' AND c.relkind='r' AND c.relname IN('runtime_admission_publication_permit','runtime_admission_publication_revocation') AND c.relowner='world_v2_admission_owner'::regrole AND NOT c.relrowsecurity AND NOT c.relforcerowsecurity)<>2 OR (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='world_v2' AND c.relkind='r' AND c.relname IN('world_head','opening_seed','runtime_opening_admission','financial_posting_batch','command_receipt','command_submission','runtime_read_seat','current_commit_authorization') AND c.relowner='postgres'::regrole)<>8 THEN RAISE EXCEPTION 'INDUSTRY_EXACT_DEPENDENCY_OWNER_MAP_REQUIRED';END IF;END $industry_owner_map$;\n`;
 const policyGuard=`DO $industry_rls$ BEGIN IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='world_v2' AND c.relname IN('opening_seed','runtime_opening_admission','runtime_read_seat') AND c.relrowsecurity AND c.relforcerowsecurity)<>3 OR (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='world_v2' AND c.relname IN('world_head','financial_posting_batch','command_receipt','command_submission','current_commit_authorization','runtime_admission_publication_permit','runtime_admission_publication_revocation') AND NOT c.relrowsecurity AND NOT c.relforcerowsecurity)<>7 OR (SELECT count(*) FROM pg_policy p WHERE p.polrelid='world_v2.runtime_opening_admission'::regclass AND 0=ANY(p.polroles))<>1 OR (SELECT count(*) FROM pg_policy p WHERE p.polrelid='world_v2.runtime_read_seat'::regclass AND 0=ANY(p.polroles))<>2 OR NOT EXISTS(SELECT FROM pg_policy p WHERE p.polrelid='world_v2.runtime_opening_admission'::regclass AND p.polname='runtime_opening_admission_current_subject_select' AND p.polcmd='r' AND p.polpermissive AND p.polroles=ARRAY[0::oid] AND encode(sha256(convert_to(pg_get_expr(p.polqual,p.polrelid),'UTF8')),'hex')='12be645b8b03ea9034ae838cb95c29c9cffa07c238de11a3a5a89b9ffbf2df7d') OR NOT EXISTS(SELECT FROM pg_policy p WHERE p.polrelid='world_v2.runtime_read_seat'::regclass AND p.polname='runtime_read_seat_current_subject_select' AND p.polcmd='r' AND p.polpermissive AND p.polroles=ARRAY[0::oid] AND encode(sha256(convert_to(pg_get_expr(p.polqual,p.polrelid),'UTF8')),'hex')='ee39cc2745df898726a59260bdfc028f16d8c51232d9bf81de33bbf5535994ee') THEN RAISE EXCEPTION 'INDUSTRY_NATIVE_EXACT_EXISTING_RLS_REQUIRED';END IF;END $industry_rls$;
`;
 const triggerGuard=`DO $industry_trigger$ BEGIN IF (SELECT count(*) FROM pg_trigger t WHERE t.tgrelid=to_regclass('world_v2.inventory_posting') AND t.tgfoid=to_regprocedure('world_v2.validate_production_final_receipt_and_funding()'))<>1 OR NOT EXISTS(SELECT FROM pg_trigger t WHERE t.tgrelid=to_regclass('world_v2.inventory_posting') AND t.tgfoid=to_regprocedure('world_v2.validate_production_final_receipt_and_funding()') AND t.tgname='inventory_production_final_receipt_and_funding' AND t.tgtype=5 AND t.tgenabled='O' AND t.tgdeferrable AND t.tginitdeferred) THEN RAISE EXCEPTION 'INDUSTRY_NATIVE_EXACT_DEFERRED_FUNDING_TRIGGER_REQUIRED'; END IF;END $industry_trigger$;
`;
 const fundingAfter=`DO $industry_funding_after$ BEGIN IF NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('world_v2.validate_production_final_receipt_and_funding()') AND p.proowner='world_v2_industry_source_owner'::regrole AND p.prosecdef AND p.proconfig=ARRAY['search_path=pg_catalog']::text[] AND encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='1a978165041a2fea559bb53807e5ec4c927d1704953e78110771b024492dd5cb') OR EXISTS(SELECT FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid=to_regprocedure('world_v2.validate_production_final_receipt_and_funding()') AND (a.grantee<>p.proowner OR a.grantor<>p.proowner OR a.privilege_type<>'EXECUTE' OR a.is_grantable)) THEN RAISE EXCEPTION 'INDUSTRY_NATIVE_EXACT_REPLACEMENT_FUNDING_REQUIRED';END IF;END $industry_funding_after$;
`;
 const g1=`grant select on world_v2.runtime_admission_publication_permit,world_v2.runtime_admission_publication_revocation to ${owner};`,g2=`grant update(authorization_id)on world_v2.runtime_admission_publication_permit to ${owner};`;
 let body=strip(b.sourceSqlReview.replace(sentinel,''));const from=fragment+g1+'\n'+g2;need(body.split(from).length===2,'ADMISSION_GRANT_EXACT');body=body.replace(from,()=>admissionGuard+`GRANT world_v2_admission_owner TO postgres WITH ADMIN FALSE,INHERIT FALSE,SET TRUE GRANTED BY postgres;SET LOCAL ROLE world_v2_admission_owner;\n${g1}\n${g2}\nRESET ROLE;REVOKE world_v2_admission_owner FROM postgres GRANTED BY postgres;\n`+admissionGuard);
 const compact=strip(b.compactSqlReview);
 const sql='BEGIN ISOLATION LEVEL READ COMMITTED;\n'+sentinel+'SET LOCAL search_path=pg_catalog,pg_temp;\n'+guard(m)+oldGuard+admissionGuard+catalogGuard+policyGuard+triggerGuard+b.fragments.before+b.fragments.restored+b.fragments.temporary+body+'\n'+compact+'\n'+b.fragments.cleanup+b.fragments.restored+admissionGuard+policyGuard+triggerGuard+fundingAfter+readback+'\n'+guard(m)+'COMMIT;';
 return {classification:'REVIEW_ONLY_UNBOUND_NOT_EXECUTABLE',sql,sha256:sha(sql),requiresSeparateReaderApproval:true};
}

export const industryReviewHeads=Object.freeze({270:'017ad6d82124820a2a4c8301f8165c309915863c',284:'e7100aa2986e72307f99061a761c0a93f9de8290',288:'0980c86329d74878d0f241834d2634dcc9ea70ef'});
const commit=/^[a-f0-9]{40}$/u,hex=/^[a-f0-9]{64}$/u,run=/^[1-9][0-9]{0,15}$/u;
export const purpose='INSTALL_WORLD_SEASON1_NATIVE_INDUSTRY_SCHEMA';
export function validateIndustryManifest(m,now=Date.now()){
 need(m&&Object.keys(m).sort().join(',')==='admissionManifestSha256,admissionNativeRunId,admissionRef,expiresAt,osCommit,planSqlSha256,protection,purpose,schemaVersion,sourceAuthorizationSha256,sourceNativeRunId,worldCommit,worldReviewHeads'&&m.schemaVersion==='season1-native-industry-schema-v1'&&m.purpose===purpose&&[m.osCommit,m.worldCommit].every(x=>commit.test(x??'')&&!/^0+$/.test(x))&&[m.sourceNativeRunId,m.admissionNativeRunId].every(x=>typeof x==='string'&&run.test(x)&&Number.isSafeInteger(Number(x)))&&[m.sourceAuthorizationSha256,m.admissionManifestSha256,m.planSqlSha256,m.protection].every(x=>hex.test(x??''))&&/^ADMISSION_[A-F0-9]{64}$/.test(m.admissionRef??'')&&m.worldReviewHeads&&Object.keys(m.worldReviewHeads).sort().join(',')==='270,284,288'&&Object.keys(industryReviewHeads).every(k=>m.worldReviewHeads[k]===industryReviewHeads[k]),'EXACT_MANIFEST');
 const until=Date.parse(m.expiresAt);need(Number.isFinite(until)&&new Date(until).toISOString()===m.expiresAt&&until>now&&until<=now+3600000,'MANIFEST_EXPIRY');return m;
}
const sourcePins=Object.freeze({
 'postwar-industry-production-source.sql':'894931c58fdb239cdc7ff3bc5da2cae8f5b9ee1db29e576b80eef656849e9972',
 'industry-chunked-opening/industry-chunked-register-adapter.sql':'5f511eca7a40bd9b08fb5dd042220fc97738e94ebf7479b57084baa02642bfd9',
 'industry-chunked-opening/industry-compact-opening-custody.sql':'8b692226fdb7c2e288fe8d28b3eec4f3dc8a68acead5691c8e3dcb5f0db448e4',
 'industry-chunked-opening/industry-fresh-catalog-readback-review.sql':'cf76bfd24b2a88c9a2a44aaa3b5a0fe3c4d31d1b9d33df25e50716d3a9074134',
 'helpers/industry-fresh-role-boundary-review.mjs':'e3c40fb52e755e0046b6dec025f9a38ca7abc062fbf2304d4e9ffa4c6a619948',
 'helpers/industry-owner-boundary-review.mjs':'aaa7bf6ffd6a01f69d493d5ba4f9b4f6d4039a17643ed5f8311d0d58825ce7de',
 'helpers/industry-owner-transfer-review.mjs':'5d24b774ec7f2cdf67cc19fef6756440999a78a2edf4efdca45cb14a6d4be3a7',
 'helpers/render-industry-fresh-original.mjs':'d6da147267ffd190b5c33dabb503ef598868f50a2600ee30d92d22bac7a6f598'
});
export async function renderIndustryProtectedReview(root,m,now=Date.now()){
 validateIndustryManifest(m,now);const base=path.join(root,'database/proposals');
 const read=async f=>{const x=await readFile(path.join(base,f),'utf8');need(sha(x)===sourcePins[f],'EXACT_SOURCE_BYTES');return x;};
 const data=Object.fromEntries(await Promise.all(Object.keys(sourcePins).map(async f=>[f,await read(f)])));
 const helper=await import(pathToFileURL(path.join(base,'helpers/industry-fresh-role-boundary-review.mjs')).href);
 const catalog=Object.fromEntries(['world_head','opening_seed','runtime_opening_admission','financial_posting_batch','command_receipt','command_submission','runtime_read_seat','current_commit_authorization'].map(k=>[k,'postgres']));
 catalog.runtime_admission_publication_permit='world_v2_admission_owner';catalog.runtime_admission_publication_revocation='world_v2_admission_owner';
 return composeIndustryReview(helper.renderFreshRoleReview({original:data['postwar-industry-production-source.sql'],adapter:data['industry-chunked-opening/industry-chunked-register-adapter.sql'],compact:data['industry-chunked-opening/industry-compact-opening-custody.sql']},catalog),m,data['industry-chunked-opening/industry-fresh-catalog-readback-review.sql']);
}
