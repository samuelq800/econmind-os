import{createHash}from'node:crypto';
const sha=s=>createHash('sha256').update(s).digest('hex');
const pins=Object.freeze({legacy:'b7af2d0822516242e8f0b252725172fffc3a8dd50e83274a7115040fd958a594',candidate:'fdaedd54b74a720d61dc09b3805b067cc5fb7732599b8d8a400a0e87655bbe8a'});
const q=s=>"'"+s.replaceAll("'","''")+"'";
const legacyOwner='world_v2_preopen_owner';
const grants={
 preopen_admission_scope:legacyOwner,preopen_capacity_scope:legacyOwner,preopen_scope_current:legacyOwner,
 register_preopen:'world_v2_preopen_release',revoke_preopen:'world_v2_preopen_release',extend_preopen_held:'world_v2_preopen_writer',
 read_preopen_fact:'world_v2_preopen_fact',read_preopen_current:'world_v2_preopen_state'
};
const owners={preopen_admission_scope:'world_v2_admission_owner',preopen_capacity_scope:'world_v2_finance_budget_source_owner',preopen_scope_current:'postgres'};
export function reviewEpochInstallBaseline({legacy,candidate}){
 if(typeof legacy!=='string'||sha(legacy)!==pins.legacy||typeof candidate!=='string'||sha(candidate)!==pins.candidate)throw Error('EXACT_EPOCH_BASELINE_SOURCES_REQUIRED');
 const funcs=[];
 for(const m of legacy.matchAll(/^create function world_v2\.(\w+)\s*\(([^)]*)\)([\s\S]*?)\bas\s+(\$[a-zA-Z_0-9]*\$)([\s\S]*?)\4;/gmi)){
  const args=m[2].trim()?m[2].split(',').map(a=>{const v=a.trim().match(/^\w+\s+([a-z][a-z0-9_.]*)$/i);if(!v)throw Error('EXACT_V1_SIGNATURE');return v[1]}).join(','):'';
  funcs.push({sig:'world_v2.'+m[1]+'('+args+')',owner:owners[m[1]]||legacyOwner,definer:/security\s+definer/i.test(m[3]),hash:sha(m[5]),grant:grants[m[1]]||''});
 }
 if(funcs.length!==12||Object.keys(grants).length!==8)throw Error('EXACT_V1_FUNCTION_SET');
 const targetTables=[...candidate.matchAll(/^create table (world_v2\.\w+)\s*\(/gm)].map(x=>x[1]);
 const targetFunctions=[...candidate.matchAll(/^create function (world_v2\.\w+)\s*\(/gm)].map(x=>x[1]);
 if(targetTables.length!==4||targetFunctions.length!==16)throw Error('EXACT_V2_TARGET_SET '+targetTables.length+'/'+targetFunctions.length);
 const arr=a=>'array['+a.map(q).join(',')+']';
 const v=funcs.map(f=>'('+[q(f.sig),q(f.owner),f.definer,q(f.hash),q(f.grant)].join(',')+')').join(',');
 const sql=`BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
WITH e(sig,owner,definer,hash,grantee) AS (VALUES ${v}), old_owners(name) AS (VALUES ('world_v2_admission_owner'),('world_v2_finance_budget_source_owner')),
old_logins(name) AS (VALUES ('world_v2_preopen_release'),('world_v2_preopen_writer'),('world_v2_preopen_fact'),('world_v2_preopen_state'))
SELECT jsonb_build_object(
'read_only',current_setting('transaction_read_only')='on',
'h0',EXISTS(SELECT FROM world_v2.world_head WHERE world_id='WORLD_POSTWAR_GCU_OPENING_20261029_V1' AND world_version=0 AND event_sequence=0),
'legacy_function_exact_count',(SELECT count(*) FROM e JOIN pg_proc p ON p.oid=to_regprocedure(e.sig) JOIN pg_roles own ON own.oid=p.proowner WHERE own.rolname=e.owner AND p.prosecdef=e.definer AND encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')=e.hash),
'legacy_function_acl_count',(SELECT count(*) FROM e JOIN pg_proc p ON p.oid=to_regprocedure(e.sig) WHERE NOT EXISTS(SELECT FROM aclexplode(COALESCE(p.proacl,acldefault('f',p.proowner))) acl LEFT JOIN pg_roles role ON role.oid=acl.grantee WHERE acl.grantee<>p.proowner AND (acl.grantee=0 OR role.rolname IS DISTINCT FROM e.grantee OR acl.privilege_type<>'EXECUTE' OR acl.is_grantable)) AND (e.grantee='' OR EXISTS(SELECT FROM aclexplode(p.proacl) acl JOIN pg_roles r ON r.oid=acl.grantee WHERE r.rolname=e.grantee AND acl.privilege_type='EXECUTE' AND NOT acl.is_grantable))),
'old_scope_owner_baseline_count',(SELECT count(*) FROM old_owners e JOIN pg_roles r ON r.rolname=e.name WHERE NOT(r.rolcanlogin OR r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolbypassrls OR r.rolreplication) AND (SELECT count(*) FROM pg_auth_members m WHERE m.roleid=r.oid AND m.member=to_regrole('postgres'))=1 AND EXISTS(SELECT FROM pg_auth_members m WHERE m.roleid=r.oid AND m.member=to_regrole('postgres') AND m.grantor=to_regrole('supabase_admin') AND m.admin_option AND NOT m.inherit_option AND NOT m.set_option) AND NOT pg_has_role('postgres',r.oid,'SET') AND NOT pg_has_role('postgres',r.oid,'USAGE') AND NOT has_schema_privilege(r.oid,'world_v2','CREATE')),
'fixed_login_count',(SELECT count(*) FROM old_logins e JOIN pg_roles r ON r.rolname=e.name WHERE r.rolcanlogin AND NOT(r.rolinherit OR r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolbypassrls OR r.rolreplication) AND NOT EXISTS(SELECT FROM pg_auth_members m WHERE m.member=r.oid)),
'old_preopen_owner_isolated',EXISTS(SELECT FROM pg_roles r WHERE r.rolname='world_v2_preopen_owner' AND NOT(r.rolcanlogin OR r.rolinherit OR r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolbypassrls OR r.rolreplication) AND NOT EXISTS(SELECT FROM pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid) AND NOT has_schema_privilege(r.oid,'world_v2','CREATE')),
'legacy_table_owner_count',(SELECT count(*) FROM (VALUES ('world_v2.preopen_ticket','postgres'),('world_v2.preopen_registration','world_v2_preopen_owner'),('world_v2.preopen_lease_fact','world_v2_preopen_owner'),('world_v2.runtime_admission_publication_permit','world_v2_admission_owner'),('world_v2.runtime_admission_publication_revocation','world_v2_admission_owner'),('world_v2.finance_budget_capacity_original','world_v2_finance_budget_source_owner'),('world_v2.finance_budget_capacity_revocation','world_v2_finance_budget_source_owner')) e(name,owner) JOIN pg_class c ON c.oid=to_regclass(e.name) JOIN pg_roles r ON r.oid=c.relowner WHERE r.rolname=e.owner AND c.relkind='r' AND NOT c.relispartition AND NOT c.relhassubclass),
'legacy_empty',NOT EXISTS(SELECT FROM world_v2.preopen_ticket) AND NOT EXISTS(SELECT FROM world_v2.preopen_registration) AND NOT EXISTS(SELECT FROM world_v2.preopen_lease_fact) AND NOT EXISTS(SELECT FROM world_v2.world_writer_lease),
'runtime_empty',NOT EXISTS(SELECT FROM world_v2.command_submission WHERE world_id='WORLD_POSTWAR_GCU_OPENING_20261029_V1') AND NOT EXISTS(SELECT FROM world_v2.authoritative_event WHERE world_id='WORLD_POSTWAR_GCU_OPENING_20261029_V1') AND NOT EXISTS(SELECT FROM world_v2.runtime_read_seat WHERE world_id='WORLD_POSTWAR_GCU_OPENING_20261029_V1') AND NOT EXISTS(SELECT FROM world_v2.world_command_execution_registration WHERE world_id='WORLD_POSTWAR_GCU_OPENING_20261029_V1'),
'legacy_immutable_count',(SELECT count(*) FROM pg_trigger t WHERE (t.tgrelid,t.tgname) IN ((to_regclass('world_v2.preopen_ticket'),'preopen_ticket_immutable'),(to_regclass('world_v2.preopen_lease_fact'),'preopen_fact_immutable')) AND t.tgenabled='O' AND NOT t.tgisinternal AND t.tgtype=58 AND t.tgfoid=to_regprocedure('world_v2.reject_authoritative_history_mutation()')),
'epoch_targets_absent',NOT EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname||'.'||c.relname=ANY(${arr(targetTables)})) AND NOT EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname||'.'||p.proname=ANY(${arr(targetFunctions)})) AND to_regrole('world_v2_epoch_bootstrap') IS NULL AND to_regrole('world_v2_preopen_epoch_owner') IS NULL AND NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid=to_regclass('world_v2.preopen_ticket') AND tgname='preopen_ticket_v2_cutover_no_insert')
) AS epoch_install_baseline_review;
ROLLBACK;\n`;
 return Object.freeze({sourcePins:pins,functions:Object.freeze(funcs),targetTables:Object.freeze(targetTables),targetFunctions:Object.freeze(targetFunctions),readOnlySql:sql,canInstall:false,canIssue:false,canStart:false,classification:'EXACT_LEGACY_BASELINE_CATALOG_REVIEW_ONLY'});
}
