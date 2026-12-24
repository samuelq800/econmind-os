/** Source-only legacy V1 cutover review. Exact original registered-preopen
 * source b7af2d0822516242e8f0b252725172fffc3a8dd50e83274a7115040fd958a594.
 * It checks closed mutation routes without reading inaccessible history tables.
 * Requires the independent native B empty-history receipt and current locked
 * epoch checkpoint: this predicate is not direct proof of old row emptiness.
 * Never grants any ACL or production authority. */
export const legacyV1ClosedCatalogPredicate=`(
 (select count(*)=3 and bool_and(c.relkind='r' and not c.relispartition and not c.relhassubclass and
   not exists(select from aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a where a.grantee<>c.relowner and
    not(c.relname='preopen_ticket' and a.grantee=to_regrole('world_v2_preopen_owner') and a.privilege_type='SELECT' and not a.is_grantable)) and
   not exists(select from pg_attribute col cross join lateral aclexplode(col.attacl) a where col.attrelid=c.oid and col.attnum>0 and not col.attisdropped and a.grantee<>c.relowner))
 from (values ('world_v2.preopen_ticket','postgres'),('world_v2.preopen_registration','world_v2_preopen_owner'),('world_v2.preopen_lease_fact','world_v2_preopen_owner')) e(n,owner)
 join pg_class c on c.oid=to_regclass(e.n) join pg_roles r on r.oid=c.relowner and r.rolname=e.owner)
 and exists(select from pg_roles r where r.rolname='world_v2_preopen_owner' and not(r.rolcanlogin or r.rolinherit or r.rolsuper or r.rolcreaterole or r.rolcreatedb or r.rolreplication or r.rolbypassrls) and not exists(select from pg_auth_members m where m.roleid=r.oid or m.member=r.oid) and not has_schema_privilege(r.oid,'world_v2','CREATE'))
 and (select count(*)=3 and bool_and(p.prosecdef and p.proowner=to_regrole('world_v2_preopen_owner')
 and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')=e.body and
 exists(select from aclexplode(p.proacl) a where a.grantee=to_regrole(e.grantee) and a.privilege_type='EXECUTE' and not a.is_grantable) and
 not exists(select from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner and (a.grantee is distinct from to_regrole(e.grantee) or a.privilege_type<>'EXECUTE' or a.is_grantable)))
 from (values
 ('world_v2.register_preopen(text,text)','cd7681ec8b48902a20359ece95d96d2d472e3355b09446dcc89cdff35e8ff2f6','world_v2_preopen_release'),
 ('world_v2.revoke_preopen(text,text,text)','24a008bea6cacb4fb7856aded2115230507034720c9a441e0f1b884f73f82dfe','world_v2_preopen_release'),
 ('world_v2.extend_preopen_held(text,text,text,bigint,bigint,timestamptz,timestamptz,timestamptz)','c5b32d5a1b9bcd2cb3ab2b16695aeab95064be73f3cdabc39841b26649ca2dc9','world_v2_preopen_writer')) e(sig,body,grantee) join pg_proc p on p.oid=to_regprocedure(e.sig))
 and (select count(*)=3 from (values ('world_v2.preopen_ticket','preopen_ticket_immutable',58),('world_v2.preopen_lease_fact','preopen_fact_immutable',58),('world_v2.preopen_ticket','preopen_ticket_v2_cutover_no_insert',6)) e(tbl,n,k)
 join pg_trigger t on t.tgrelid=to_regclass(e.tbl) and t.tgname=e.n and t.tgtype=e.k and t.tgenabled='O' and not t.tgisinternal and t.tgfoid=to_regprocedure('world_v2.reject_authoritative_history_mutation()'))
)`;
