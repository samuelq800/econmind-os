-- Catalog only. No World, seed, command or identity payload is selected.
with roles as (
  select
    (select oid from pg_catalog.pg_roles where rolname = 'world_v2_season1_audit_login') as reader,
    (select oid from pg_catalog.pg_roles where rolname = 'world_v2_season1_audit_owner') as definer,
    (select oid from pg_catalog.pg_roles where rolname = 'world_v2_admission_owner') as admission_owner
), tracked as (
  select expected.name, expected.force_rls, c.oid, c.relkind, c.relowner,
    c.relrowsecurity, c.relforcerowsecurity, c.relacl
  from (values ('world_head', false), ('opening_seed', true),
    ('world_command_execution_registration', true), ('world_writer_lease', false),
    ('current_commit_authorization', false)) expected(name, force_rls)
  left join pg_catalog.pg_class c on c.oid = pg_catalog.to_regclass('world_v2.' || expected.name)
), observed as (
  select r.*, n.oid as audit_schema, n.nspowner, n.nspacl, p.oid as audit_function,
    p.proowner, p.prosecdef, p.provolatile, p.proconfig, p.proacl, p.prosrc,
    p.prorettype, p.prolang, p.proretset, p.pronargdefaults, p.provariadic
  from roles r
  left join pg_catalog.pg_namespace n on n.nspname = 'world_v2_season1_audit'
  left join pg_catalog.pg_proc p on p.oid = pg_catalog.to_regprocedure(
    'world_v2_season1_audit.read_seed_snapshot(text,text,text,text)')
), baseline as (
  select encode(sha256(convert_to(jsonb_build_object(
    'worldSchema', (select jsonb_build_object('owner', n.nspowner,
      'acl', (select jsonb_agg(to_jsonb(a) order by a.grantor,a.grantee,a.privilege_type)
        from pg_catalog.aclexplode(coalesce(n.nspacl,pg_catalog.acldefault('n',n.nspowner))) a
        where a.grantee is distinct from o.definer))
      from pg_catalog.pg_namespace n where n.nspname = 'world_v2'),
    'relations', (select jsonb_agg(jsonb_build_object(
      'relation', t.name, 'oid', t.oid, 'owner', t.relowner,
      'rls', t.relrowsecurity, 'force', t.relforcerowsecurity,
      'acl', (select jsonb_agg(to_jsonb(a) order by a.grantor,a.grantee,a.privilege_type)
        from pg_catalog.aclexplode(coalesce(t.relacl,pg_catalog.acldefault('r',t.relowner))) a
        where a.grantee is distinct from o.definer),
      'policies', (select jsonb_agg(jsonb_build_object(
        'policy', p.polname, 'command', p.polcmd, 'permissive', p.polpermissive,
        'roles', p.polroles, 'using',pg_catalog.pg_get_expr(p.polqual,t.oid),
        'check',pg_catalog.pg_get_expr(p.polwithcheck,t.oid)) order by p.polname)
        from pg_catalog.pg_policy p where p.polrelid=t.oid
          and p.polname <> 'season1_selected_seed_audit'),
      'columns', (select jsonb_agg(jsonb_build_object('column', a.attname,
        'type',pg_catalog.format_type(a.atttypid,a.atttypmod),'required',a.attnotnull,
        'acl',(select jsonb_agg(to_jsonb(x) order by x.grantor,x.grantee,x.privilege_type)
          from pg_catalog.aclexplode(a.attacl) x where x.grantee is distinct from o.definer))
        order by a.attnum) from pg_catalog.pg_attribute a
        where a.attrelid=t.oid and a.attnum>0 and not a.attisdropped)
    ) order by t.name) from tracked t),
    'releaseLedger', (select jsonb_agg(jsonb_build_array(
        migration_id,artifact_sha256,source_repo_commit,release_order) order by release_order)
      from world_v2.schema_release)
  )::text,'UTF8')),'hex') as baseline_sha256
  from observed o
), states as (
  select
    current_database() = 'postgres' and not pg_catalog.pg_is_in_recovery()
      and (select encode(sha256(convert_to(coalesce(jsonb_agg(jsonb_build_array(
        migration_id,artifact_sha256,source_repo_commit,release_order)
        order by release_order),'[]'::jsonb)::text,'UTF8')),'hex')
        from world_v2.schema_release)
        = '44061f3fec0bbe33c22708d6ef4ce575e52ac79e7507d48204fe0fb581ddf628'
      and exists (select 1 from pg_catalog.pg_roles r where r.oid=o.reader
        and r.rolcanlogin and not r.rolinherit
        and not (r.rolsuper or r.rolbypassrls or r.rolcreaterole or r.rolcreatedb or r.rolreplication))
      and not exists(select 1 from pg_catalog.pg_auth_members m
        where o.reader in (m.member,m.roleid) or o.definer in (m.member,m.roleid))
      and not pg_catalog.has_database_privilege(o.reader,current_database(),'CREATE')
      and not pg_catalog.has_schema_privilege(o.reader,'world_v2','USAGE,CREATE')
      and not exists(select 1 from pg_catalog.pg_class c
        where c.relnamespace = 'world_v2'::regnamespace and c.relkind in ('r','p','v','m','f')
          and (c.relowner in (o.reader,o.definer)
            or pg_catalog.has_table_privilege(o.reader,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER')
            or pg_catalog.has_any_column_privilege(o.reader,c.oid,'SELECT,INSERT,UPDATE')
            or pg_catalog.has_table_privilege(o.definer,c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER')
            or pg_catalog.has_any_column_privilege(o.definer,c.oid,'INSERT,UPDATE')))
      and not exists(select 1 from tracked t where t.oid is null or t.relkind <> 'r'
        or t.relrowsecurity is distinct from t.force_rls or t.relforcerowsecurity is distinct from t.force_rls)
      and not exists(select 1 from (values ('opening_seed','admission_owner_seed_read'),
        ('world_command_execution_registration','execution_owner_scope')) expected(relation,policy)
        where not exists(select 1 from pg_catalog.pg_policy p join tracked t on t.oid=p.polrelid
          where t.name=expected.relation and p.polname=expected.policy and p.polpermissive
            and p.polroles=array[o.admission_owner] and p.polcmd in ('r','*') and p.polqual is not null))
      and not exists(select 1 from pg_catalog.pg_policy p join tracked t on t.oid=p.polrelid
        where t.force_rls and not p.polpermissive and p.polcmd in ('r','*')
          and (0::oid=any(p.polroles) or o.definer=any(p.polroles)))
      as eligible,
    o.audit_schema is null and o.definer is null
      and not exists(select 1 from pg_catalog.pg_policy p join tracked t on t.oid=p.polrelid
        where p.polname='season1_selected_seed_audit') as uninstalled,
    o.audit_schema is not null and o.audit_function is not null and o.proowner=o.definer
      and exists(select 1 from pg_catalog.pg_roles r where r.oid=o.definer
        and not (r.rolcanlogin or r.rolinherit or r.rolsuper or r.rolbypassrls
          or r.rolcreaterole or r.rolcreatedb or r.rolreplication))
      and o.prosecdef and o.provolatile='s' and not o.proretset
      and o.prorettype='jsonb'::regtype and o.pronargdefaults=0 and o.provariadic=0
      and o.prolang=(select oid from pg_catalog.pg_language where lanname='plpgsql')
      and o.proconfig=array['search_path=pg_catalog']
      and encode(sha256(convert_to(o.prosrc,'UTF8')),'hex')='__FUNCTION_BODY_SHA256__'
      and pg_catalog.has_function_privilege(o.reader,o.audit_function,'EXECUTE')
      and not exists(select 1 from pg_catalog.aclexplode(
        coalesce(o.proacl, pg_catalog.acldefault('f',o.proowner))) a
        where a.grantee not in (o.definer,o.reader) or (a.grantee=o.reader and a.is_grantable))
      and o.nspowner not in (o.reader,o.definer)
      and pg_catalog.has_schema_privilege(o.reader,o.audit_schema,'USAGE')
      and pg_catalog.has_schema_privilege(o.definer,o.audit_schema,'USAGE')
      and pg_catalog.has_schema_privilege(o.definer,'world_v2','USAGE')
      and not pg_catalog.has_schema_privilege(o.definer,'world_v2','CREATE')
      and not pg_catalog.has_database_privilege(o.definer,current_database(),'CREATE')
      and not exists(select 1 from pg_catalog.aclexplode(
        coalesce(o.nspacl, pg_catalog.acldefault('n',o.nspowner))) a
        where a.grantee<>o.nspowner and (a.grantee not in (o.definer,o.reader)
          or a.privilege_type<>'USAGE' or a.is_grantable))
      and not exists (select 1 from pg_catalog.pg_proc p
        where p.pronamespace=o.audit_schema and p.oid<>o.audit_function)
      and not exists (select 1 from pg_catalog.pg_class c where c.relnamespace=o.audit_schema)
      and not exists (select 1 from pg_catalog.pg_type t where t.typnamespace=o.audit_schema)
      and (select count(*) from pg_catalog.pg_policy p join tracked t on t.oid=p.polrelid
        where p.polname='season1_selected_seed_audit')=2
      and not exists (select 1 from tracked t where t.force_rls and not exists(
        select 1 from pg_catalog.pg_policy p where p.polrelid=t.oid
          and p.polname='season1_selected_seed_audit' and p.polcmd='r' and p.polpermissive
          and p.polroles=array[o.definer] and p.polwithcheck is null
          and pg_catalog.pg_get_expr(p.polqual,t.oid)
              = '(world_id = ''WORLD_POSTWAR_GCU_OPENING_20261029_V1''::text)'))
      and not exists(select 1
        from pg_catalog.pg_attribute a
        join pg_catalog.pg_class c on c.oid=a.attrelid
        where c.relnamespace='world_v2'::regnamespace and c.relkind in ('r','p','v','m','f')
          and a.attnum>0 and not a.attisdropped
          and pg_catalog.has_column_privilege(o.definer,c.oid,a.attnum,'SELECT')
            is distinct from (case c.relname
              when 'world_head' then a.attname in ('world_id','world_version','event_sequence')
              when 'opening_seed' then a.attname in ('world_id','seed_id','seed_fingerprint','opening_world_version')
              when 'world_command_execution_registration' then a.attname='world_id'
              when 'world_writer_lease' then a.attname='world_id'
              when 'current_commit_authorization' then a.attname in ('world_id','active')
              else false end))
      as installed
  from observed o
)
select jsonb_build_object(
  'state', case when eligible and uninstalled then 'UNINSTALLED'
                when eligible and installed then 'INSTALLED_EXACT' else 'UNKNOWN' end,
  'baselineSha256', baseline_sha256
) as evidence
from baseline cross join states
