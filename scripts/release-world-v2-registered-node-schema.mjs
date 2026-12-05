import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { buildRegistrationCandidate } from "./world-v2-registered-node-registration-candidate.mjs";

const project = "vimksjrhaxdpnkvgsavz";
const fingerprint =
  "b8a724f8938bdc89e721c330dde646a6f49b5333fcaee16344af1b31a585d2a9";
const releaseGroup = "world_v2_admission_release";
const publishConfirmation = "RELEASE_WORLD_V2_NODE_REGISTRATION_ONCE";
const readConfirmation = "READBACK_WORLD_V2_NODE_REGISTRATION_ONLY";
const quoteLiteral = (value) => "'" + value.replaceAll("'", "''") + "'";
const unique = (values) => [...new Set(values)];

// The eight fixed source files use either no outer transaction or one literal
// BEGIN/COMMIT pair. Carry the DDL into the release's single guarded transaction.
export function transactionBody(sql, id) {
  const controls = [
    ...sql.matchAll(/^[\t ]*(?:begin|commit|rollback)\s*;[\t ]*$/gimu),
  ];
  if (id === "runtime-read-binding-storage" && controls.length === 0)
    return sql;
  if (
    controls.length !== 2 ||
    !/^\s*begin\s*;$/iu.test(controls[0][0]) ||
    !/^\s*commit\s*;$/iu.test(controls[1][0]) ||
    sql
      .slice(controls[1].index + controls[1][0].length)
      .replace(/^[\t ]*--[^\r\n]*/gmu, "")
      .trim()
  ) {
    throw new Error("UNEXPECTED_SOURCE_TRANSACTION");
  }
  return sql.slice(
    controls[0].index + controls[0][0].length,
    controls[1].index,
  );
}

export async function prepareRegisteredSchemaRelease(sourceRoot) {
  const plan = await buildRegistrationCandidate(sourceRoot);
  if (plan.planSha256 !== fingerprint)
    throw new Error("REGISTRATION_RELEASE_SOURCE_CHANGED");
  const roles = unique(plan.steps.flatMap((step) => step.createsNoLoginRoles))
    .map(quoteLiteral)
    .join(",");
  const relations = unique(plan.steps.flatMap((step) => step.relations))
    .map(quoteLiteral)
    .join(",");
  const baseline = quoteLiteral(
    JSON.stringify(
      plan.registeredBaseline.map(({ artifact_source_commit, ...record }) => ({
        ...record,
        source_repo_commit: artifact_source_commit,
      })),
    ),
  );
  const snapshot = `select jsonb_build_object(
    'baseline_exact', coalesce((select jsonb_agg(jsonb_build_object(
      'migration_id', migration_id, 'sha256', artifact_sha256,
      'source_repo_commit', source_repo_commit,
      'release_order', release_order) order by release_order) from world_v2.schema_release) = ${baseline}::jsonb, false),
    'relations', (select count(*) from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
       where n.nspname='world_v2' and c.relname in (${relations}) and c.relkind in ('r','p')),
    'roles', (select count(*) from pg_catalog.pg_roles where rolname in (${roles})),
    'restricted_roles', (select count(*) from pg_catalog.pg_roles where rolname in (${roles})
       and not (rolcanlogin or rolsuper or rolbypassrls or rolcreatedb or rolcreaterole or rolreplication)),
    'installer_role_access', (select count(*) from pg_catalog.pg_auth_members m
       join pg_catalog.pg_roles target on target.oid=m.roleid
       join pg_catalog.pg_roles installer on installer.oid=m.member
       where target.rolname in (${roles}) and installer.rolname=current_user
       and (m.inherit_option or m.set_option)),
    'external_execute', (select count(*) from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
       cross join (values ('anon'),('authenticated'),('service_role')) roles(role_name)
       where n.nspname='world_v2' and p.proname in ('publish_runtime_admission_publication',
       'register_world_command_execution','publish_world_actor_binding','publish_world_actor_reader_scope')
       and pg_catalog.has_function_privilege(roles.role_name,p.oid,'EXECUTE')),
    'release_can_register', exists(select 1 from pg_catalog.pg_roles r, pg_catalog.pg_proc p
       join pg_catalog.pg_namespace n on n.oid=p.pronamespace
       where r.rolname='${releaseGroup}' and n.nspname='world_v2' and p.proname='register_world_command_execution'
       and pg_catalog.has_function_privilege(r.oid,p.oid,'EXECUTE'))
    ) as evidence`;
  const before = {
    baseline_exact: true,
    relations: 0,
    roles: 0,
    restricted_roles: 0,
    installer_role_access: 0,
    external_execute: 0,
    release_can_register: false,
  };
  const after = {
    baseline_exact: true,
    relations: 17,
    roles: 14,
    restricted_roles: 14,
    installer_role_access: 0,
    external_execute: 0,
    release_can_register: true,
  };
  const guard = (expected, error) => `do $registration_guard$ begin
    if (${snapshot}) is distinct from ${quoteLiteral(JSON.stringify(expected))}::jsonb then
      raise exception '${error}';
    end if;
  end $registration_guard$;`;

  const bodies = [];
  for (const step of plan.steps) {
    const bytes = await readFile(path.join(sourceRoot, step.path));
    if (createHash("sha256").update(bytes).digest("hex") !== step.sha256)
      throw new Error("REGISTRATION_RELEASE_SQL_CHANGED");
    bodies.push(transactionBody(bytes.toString("utf8"), step.id));
  }
  const query = `begin;
set local search_path = pg_catalog, public;
set local lock_timeout = '5s';
set local statement_timeout = '55s';
set local createrole_self_grant = 'set,inherit';
select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('econmind.world-v2.registered-node-schema'));
lock table world_v2.schema_release in share row exclusive mode;
${guard(before, "REGISTRATION_BASELINE_CONFLICT")}
${bodies.join("\n")}
do $drop_installer_access$
declare target_role name;
begin
  for target_role in
    select target.rolname from pg_catalog.pg_auth_members m
    join pg_catalog.pg_roles target on target.oid=m.roleid
    join pg_catalog.pg_roles installer on installer.oid=m.member and installer.oid=m.grantor
    where target.rolname in (${roles}) and installer.rolname=current_user
      and (m.inherit_option or m.set_option)
  loop
    execute pg_catalog.format('revoke %I from %I', target_role, current_user);
  end loop;
end $drop_installer_access$;
${guard(after, "REGISTRATION_CATALOG_CONFLICT")}
commit;
${snapshot};`;
  return { snapshot, query, before, after };
}

function matches(actual, expected) {
  return (
    actual &&
    Object.keys(actual).length === Object.keys(expected).length &&
    Object.entries(expected).every(([key, value]) => actual[key] === value)
  );
}

async function request(query, token, readOnly) {
  const response = await fetch(
    `https://api.supabase.com/v1/projects/${project}/database/query`,
    {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(65_000),
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query, read_only: readOnly }),
    },
  );
  if (!response.ok) {
    const detail = await response.json().catch(() => null);
    const message = typeof detail?.message === "string" ? detail.message : "";
    const reason = /must be able to SET ROLE|must be member of role/iu.test(
      message,
    )
      ? "ROLE_OWNERSHIP"
      : /permission denied|must be owner/iu.test(message)
        ? "DATABASE_PERMISSION"
        : /timeout|canceling statement/iu.test(message)
          ? "DATABASE_TIMEOUT"
          : "SQL_REJECTED";
    throw new Error(
      `REGISTRATION_MANAGEMENT_REQUEST_FAILED:${response.status}:${reason}`,
    );
  }
  const rows = await response.json();
  if (!Array.isArray(rows) || rows.length !== 1 || !rows[0]?.evidence)
    throw new Error("REGISTRATION_RECEIPT_INVALID");
  return rows[0].evidence;
}

async function main(sourceRoot, evidencePath) {
  const { RELEASE_CONFIRMATION: confirmation, SUPABASE_ACCESS_TOKEN: token } =
    process.env;
  if (!token || process.env.SUPABASE_PROJECT_REF !== project)
    throw new Error("REGISTRATION_RELEASE_TARGET_HOLD");
  if (![publishConfirmation, readConfirmation].includes(confirmation))
    throw new Error("REGISTRATION_RELEASE_CONFIRMATION_HOLD");
  const publish = confirmation === publishConfirmation;
  if (
    publish &&
    process.env.WORLD_V2_NODE_REGISTRATION_LOCK !== `PUBLISH_GO:${fingerprint}`
  )
    throw new Error("REGISTRATION_PUBLICATION_LOCK_REQUIRED");
  const plan = await prepareRegisteredSchemaRelease(sourceRoot);
  const before = await request(plan.snapshot, token, true);
  const save = (evidence) =>
    writeFile(
      evidencePath,
      JSON.stringify({ fingerprint, ...evidence }, null, 2) + "\n",
    );
  const ready = matches(before, plan.before);
  if (!publish || !ready) {
    const status = ready
      ? "UNPUBLISHED_BASELINE_MATCH"
      : matches(before, plan.after)
        ? "INSTALLED_CATALOG_MATCH"
        : "CATALOG_CONFLICT";
    await save({ status, before });
    if (publish || status === "CATALOG_CONFLICT")
      throw new Error("REGISTRATION_PUBLICATION_HELD");
    return;
  }
  try {
    const applied = await request(plan.query, token, false);
    const after = await request(plan.snapshot, token, true);
    if (!matches(applied, plan.after) || !matches(after, plan.after))
      throw new Error("REGISTRATION_READBACK_MISMATCH");
    await save({ status: "INSTALLED_CATALOG_MATCH", before, applied, after });
  } catch (error) {
    const failure =
      /^REGISTRATION_MANAGEMENT_REQUEST_FAILED:[0-9]{3}:[A-Z_]+$/u.test(
        error?.message,
      )
        ? error.message
        : "REGISTRATION_RECEIPT_UNAVAILABLE";
    await save({ status: "UNKNOWN_STOP_NO_RETRY", before, failure });
    throw new Error("REGISTRATION_UNKNOWN_STOP_NO_RETRY");
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  main(process.argv[2], process.argv[3]).catch((error) => {
    console.error(
      /^[A-Z0-9_]+$/u.test(error?.message)
        ? error.message
        : "REGISTRATION_RELEASE_FAILED",
    );
    process.exitCode = 1;
  });
}
