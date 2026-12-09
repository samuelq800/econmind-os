/** Read-only eligibility check for a proposed forward batch enrollment.
 * This check applies no grants and does not verify an approval or import data. */
export const publisherRoutines = Object.freeze([
  "world_v2.read_season1_simulation_permit(text)",
  "world_v2.import_season1_simulation_source(text,text,text)",
]);
export const readerRoutines = Object.freeze([
  "world_v2.read_season1_490_forward_installation()",
  "world_v2.read_season1_simulation_receipt(text)",
]);
const privateRoutines = [
  "world_v2.season1_h0_target_sha256()",
  "world_v2.season1_simulation_target_sha256()",
];
const login = /^[a-z][a-z0-9_]{0,62}$/u;
const reserved = new Set([
  "postgres",
  "supabase_admin",
  "supabase_auth_admin",
  "anon",
  "authenticated",
  "public",
  "service_role",
  "world_v2_api_reader",
  "world_v2_api_login",
  "world_v2_admission_owner",
  "world_v2_admission_release",
  "world_v2_season1_h0_owner",
  "world_v2_season1_490_owner",
  "world_v2_season1_490_release",
  "world_v2_season1_490_bootstrap",
]);

export function validForward490Login(value) {
  return typeof value === "string" && login.test(value) && !reserved.has(value);
}

const enrollmentQuery = `with identities(expected_name) as (
  values ($1::text), ($2::text)
), routines(signature) as (
  select signature from unnest($3::text[]) as r(signature)
)
select identities.expected_name, session_user::text = $2 and current_user = session_user
  and current_setting('role') = 'none' and current_setting('transaction_read_only') = 'on' as independent,
  r.oid is not null as present,
  r.rolcanlogin and not (r.rolsuper or r.rolcreaterole or r.rolcreatedb or r.rolreplication or r.rolbypassrls)
    and not exists (select from pg_catalog.pg_auth_members m where m.member=r.oid or m.roleid=r.oid)
    and pg_catalog.has_schema_privilege(r.oid,'world_v2','USAGE')
    and not pg_catalog.has_schema_privilege(r.oid,'world_v2','CREATE') as scoped_login,
  exists (select from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
    where n.nspname='world_v2' and c.relkind in ('r','p','v','m','f')
      and (pg_catalog.has_table_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES')
        or pg_catalog.has_any_column_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))) as base_access,
  (select jsonb_agg(jsonb_build_array(routines.signature,p.oid is not null,
      coalesce(pg_catalog.has_function_privilege(r.oid,p.oid,'EXECUTE'),false))
      order by routines.signature)
    from routines left join pg_catalog.pg_proc p on p.oid=pg_catalog.to_regprocedure(routines.signature)) as execute
from identities left join pg_catalog.pg_roles r on r.rolname=identities.expected_name`;

export async function inspectForward490Enrollment(tx, { publisher, reader }) {
  if (publisher === reader || ![publisher, reader].every(validForward490Login))
    throw new Error("SEASON1_490_ENROLLMENT_INVALID_BINDING");

  const { rows } = await tx.query(enrollmentQuery, [
    publisher,
    reader,
    [...publisherRoutines, ...readerRoutines, ...privateRoutines],
  ]);
  if (rows.length !== 2 || rows.some((row) => row.independent !== true))
    throw new Error("SEASON1_490_ENROLLMENT_NOT_INDEPENDENT_READ_ONLY");

  const expected = new Map([
    [publisher, publisherRoutines],
    [reader, readerRoutines],
  ]);
  const result = [publisher, reader].map((name) => {
    const row = rows.find(({ expected_name: identity }) => identity === name);
    const roleIssues = [];
    if (!row?.present) roleIssues.push("LOGIN_ABSENT");
    else if (row.scoped_login !== true || row.base_access !== false)
      roleIssues.push("LOGIN_NOT_SCOPED");
    const missing = [];
    const unexpected = [];
    for (const [routine, present, allowed] of row?.execute ?? []) {
      const required = expected.get(name).includes(routine);
      if (required && !(present && allowed)) missing.push(routine);
      if (!required && allowed) unexpected.push(routine);
    }
    if (
      row?.execute?.length !==
      publisherRoutines.length + readerRoutines.length + privateRoutines.length
    )
      roleIssues.push("CATALOG_INCOMPLETE");
    return { role: name, roleIssues, missing, unexpected };
  });
  return {
    status: result.every(
      ({ roleIssues, missing, unexpected }) =>
        roleIssues.length === 0 &&
        missing.length === 0 &&
        unexpected.length === 0,
    )
      ? "EXPECTED_RUNTIME_ACL_VISIBLE"
      : "RUNTIME_ACL_BLOCKED",
    enrollment: result,
    permitSignatureVerified: false,
    protectedApprovalVerified: false,
  };
}
