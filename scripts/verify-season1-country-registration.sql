-- Catalog-only check of the November release and its October predecessor.
with preference as (
  select
    encode(sha256(convert_to(pg_get_functiondef(to_regprocedure('public.get_world_preseason_country_preferences()')), 'UTF8')), 'hex') as reader,
    encode(sha256(convert_to(pg_get_functiondef(to_regprocedure('public.set_world_preseason_country_preference(uuid,text,text)')), 'UTF8')), 'hex') as writer,
    (select proowner from pg_proc where oid=to_regprocedure('public.set_world_preseason_country_preference(uuid,text,text)')) as owner
), allocation as (
  select c.* from pg_class c where c.oid=to_regclass('public.season1_country_allocations')
), expected(signature, body_sha256, member_read) as (
  values
    ('public.season1_country_team_hash(uuid)', '0768d27ee3aa8c617e8dc721d4dcd19eda9c266de6e991c214093ddf5e621522', false),
    ('public.season1_country_membership_hash(uuid,uuid)', 'c9954bba5934f4b153e291963438136f5f7cf584a08310f81b2574c88948fbab', false),
    ('public.get_world_preseason_my_country()', '6ce9f8f854d935590f1ba8e8f30429ec1dda8e043743d94adfda888b0d4ab10a', true),
    ('public.import_season1_country_allocations(jsonb,boolean)', '759c66aebc9ea551b0f426baaef24b95c35604e6e661acacf4f2b12540e6938d', false),
    ('public.rollback_season1_country_allocations(text,jsonb)', '51c751049f40cba2fdb5bd82c9e9aba5a2ea53f4fcf903183df4dedaaf15284d', false)
), routines as (
  select e.*, p.* from expected e left join pg_proc p on p.oid=to_regprocedure(e.signature)
), ledger as (
  select * from supabase_migrations.schema_migrations where version='20261129000000'
)
select case
  when not exists(select 1 from supabase_migrations.schema_migrations where version='20261018000000')
    then 'predecessor-missing'
  when not exists(select 1 from ledger) and not exists(select 1 from allocation)
    and not exists(select 1 from routines where oid is not null)
    and reader='88daa864f889a1bcbebb9bcb7eb154fce79bb53ee24fc85567076849552b61f9'
    and writer='e3e0fb028c620a5a38c4b7f04d124bd32fc747afca1355be8c3669f83aecea2d'
    then 'pending'
  when exists(select 1 from ledger where name='season1_country_registration' and cardinality(statements)=1
    and encode(sha256(convert_to(statements[1], 'UTF8')), 'hex')='0bc3026d16f15e5ea55020142b3e82ef5af30da6f9018fa12100a61aa146a77e')
    and reader='ae5106037220946452ea8c6421f3b6801f85e2cea11378f106f191098eb43de9'
    and writer='e1407ec7804869591951bc11285ab91563dfd778cff8d56a643905412878b4e0'
    and exists(select 1 from allocation a where a.relkind='r' and a.relrowsecurity
      and a.relowner=preference.owner
      and not has_any_column_privilege('authenticated',a.oid,'SELECT,INSERT,UPDATE,REFERENCES')
      and not has_any_column_privilege('anon',a.oid,'SELECT,INSERT,UPDATE,REFERENCES')
      and not exists (
        select 1 from (values ('p',array['season_id','team_id']), ('u',array['season_id','country_code'])) required(kind,columns)
        where not exists (
          select 1 from pg_constraint k join pg_index i on i.indexrelid=k.conindid
          where k.conrelid=a.oid and k.contype::text=required.kind and k.convalidated and i.indisvalid
            and array(select attname::text from unnest(k.conkey) with ordinality key(attnum,ord)
              join pg_attribute att on att.attrelid=a.oid and att.attnum=key.attnum order by ord)=required.columns))
      and not exists(select 1 from aclexplode(coalesce(a.relacl,acldefault('r',a.relowner))) acl where grantee<>a.relowner)
      and not exists(select 1 from pg_attribute att cross join lateral aclexplode(att.attacl) acl
        where att.attrelid=a.oid and not att.attisdropped and grantee<>a.relowner))
    and not exists(select 1 from routines r where
      (r.oid is not null and r.proowner=preference.owner and r.prosecdef and r.proconfig=array['search_path=""']
        and encode(sha256(convert_to(r.prosrc, 'UTF8')), 'hex')=r.body_sha256
        and not has_function_privilege('anon',r.oid,'EXECUTE')
        and has_function_privilege('authenticated',r.oid,'EXECUTE')=r.member_read
        and not exists(select 1 from aclexplode(coalesce(r.proacl,acldefault('f',r.proowner))) acl
          where grantee<>r.proowner and not (r.member_read and grantee='authenticated'::regrole and not is_grantable)))
      is not true)
    then 'installed'
  else 'drift'
end as state from preference
