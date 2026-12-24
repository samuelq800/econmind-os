import {createHash} from 'node:crypto';
const hash=x=>createHash('sha256').update(x).digest('hex');
const fail=x=>{throw Error('EPOCH_INSTALL_CATALOG_REVIEW_'+x)};
const specs=[
 ['register_preopen_epoch','text,text','world_v2_preopen_release'],
 ['revoke_preopen_epoch','text,text,text','world_v2_preopen_release'],
 ['extend_preopen_epoch_held','text,text,text,bigint,bigint,timestamptz,timestamptz,timestamptz,bigint','world_v2_preopen_writer'],
 ['read_preopen_epoch_fact','text','world_v2_preopen_fact'],
 ['read_preopen_epoch_current','text','world_v2_preopen_state'],
 ['review_preopen_epoch_issuer_checkpoint','text,bigint','postgres'],
 ['assert_preopen_epoch_issuer_sources','text,text,text','postgres'],
 ['verify_preopen_epoch_issued_permit_full','text,bigint,text,bigint,text,jsonb,jsonb','postgres'],
 ['inspect_continuous_preopen_epoch_predecessor','text,text,bigint,boolean','postgres'],
 ['consume_continuous_preopen_epoch_predecessor','text,text,bigint,text,text','postgres']
];
const q=s=>"'"+s.replaceAll("'","''")+"'";
export function renderEpochInstallCatalogReview(candidate,sha){
 if(typeof candidate!=='string'||hash(candidate)!==sha||!candidate.startsWith('-- REVIEW CANDIDATE ONLY.')||
   !candidate.includes('preopen_ticket_v2_cutover_no_insert'))fail('EXACT_SOURCE');
 const bodyPins=specs.map(([name,args,grantee])=>{
  const pattern=new RegExp('^create function world_v2\\.'+name+'\\([\\s\\S]+?\\bas \\$\\$([\\s\\S]*?)\\$\\$;', 'gm');
  const matches=[...candidate.matchAll(pattern)];
  if(matches.length!==1)fail('FUNCTION_'+name);
  return Object.freeze({signature:'world_v2.'+name+'('+args+')',sha256:hash(matches[0][1]),grantee});
 });
 const values=bodyPins.map(p=>'('+[p.signature,p.sha256,p.grantee].map(q).join(',')+')').join(',');
 const sql=`with expected(signature,sha256,grantee) as (values ${values})
select
 (select count(*)=10 and bool_and(p.prosecdef and p.proowner=to_regrole('world_v2_preopen_epoch_owner')
    and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')=e.sha256
    and has_function_privilege(to_regrole(e.grantee),p.oid,'EXECUTE')
    and not exists(select from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
      where a.grantee not in (p.proowner,to_regrole(e.grantee)) or (a.grantee=to_regrole(e.grantee) and a.is_grantable)))
  from expected e join pg_proc p on p.oid=to_regprocedure(e.signature)) as exact_functions,
 exists(select from pg_roles r where r.rolname='world_v2_preopen_epoch_owner'
  and not(r.rolcanlogin or r.rolinherit or r.rolsuper or r.rolcreaterole or r.rolcreatedb or r.rolreplication or r.rolbypassrls)
  and not exists(select from pg_auth_members m where m.roleid=r.oid or m.member=r.oid)) as isolated_owner,
 (select count(*)=1 from pg_trigger t where t.tgrelid=to_regclass('world_v2.preopen_ticket') and t.tgname='preopen_ticket_v2_cutover_no_insert'
  and t.tgenabled='O' and t.tgtype=6 and not t.tgisinternal
  and t.tgfoid=to_regprocedure('world_v2.reject_authoritative_history_mutation()')) as exact_v1_cutover,
 not exists(select from world_v2.preopen_ticket) and not exists(select from world_v2.preopen_epoch_ticket) as no_ticket,
 not exists(select from world_v2.world_writer_lease) as no_lease,
 (select count(*)=1 and bool_and(world_version=0 and event_sequence=0) from world_v2.world_head
  where world_id='WORLD_POSTWAR_GCU_OPENING_20261029_V1') as h0`;
 return Object.freeze({classification:'NATIVE_EPOCH_INSTALL_CATALOG_REVIEW_ONLY',candidateSha256:sha,bodyPins:Object.freeze(bodyPins),readback:Object.freeze({sql,sha256:hash(sql),read_only:true,neverReplay:true}),canInstall:false,canIssue:false,canStart:false});
}
export function verifyEpochInstalledCatalogReview(result,rows){
 const keys=['exact_functions','isolated_owner','exact_v1_cutover','no_ticket','no_lease','h0'];
 if(result?.classification!=='NATIVE_EPOCH_INSTALL_CATALOG_REVIEW_ONLY'||result.canInstall!==false||
 result.readback.read_only!==true||result.readback.neverReplay!==true||hash(result.readback.sql)!==result.readback.sha256)fail('PLAN');
 const ok=Array.isArray(rows)&&rows.length===1&&rows[0]&&Object.keys(rows[0]).sort().join(',')===keys.sort().join(',')&&keys.every(k=>rows[0][k]===true);
 return Object.freeze({exactInstalledH0:ok,classification:ok?'EXACT_INSTALL_CATALOG_REVIEW':'HOLD_INSTALL_UNKNOWN_OR_MISMATCH',neverReplay:true,canIssue:false,canStart:false});
}
