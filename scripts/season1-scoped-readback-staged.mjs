import { createHash } from "node:crypto";
import {
  prepareScopedReadbackReview,
  releaseBinding,
} from "./review-world-v2-season1-scoped-readback.mjs";

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const originalCatalogSha256 =
  "053ae430bfc69f20aef8584138468999cbbdb7d18f2b505fb622339d7cac5378";
export const stagedPlanSha256 =
  "9d84d62236b84bf47d252bbcb5ac6479e7c20d61c301e09a951154ad20315cef";
export const directPlanSha256 =
  "348705039b07f30be1aed70dc3bcc90a5cfd9c4f7c4eeea4507ccaaa2181f9d4";
const ownerPlaceholder = "__SCOPED_MAINTENANCE_OWNER__";
const schema = "world_v2_season1_audit";
const definer = "world_v2_season1_audit_owner";
const audit = releaseBinding.auditLogin;
const worldUsage = "grant usage on schema world_v2 to " + definer;
const artifact = "create function " + schema + ".read_seed_snapshot(";
const auditUsage = "grant usage on schema " + schema + " to " + audit + ";";
const functionCheck = "    o.audit_schema is not null and o.audit_function";
const auditUsageCheck =
  "      and pg_catalog.has_schema_privilege(o.reader,o.audit_schema,'USAGE')";
const auditAclCheck =
  "      and not exists(select 1 from pg_catalog.aclexplode(\n        coalesce(o.nspacl,";
const activePolicyCheck =
  "      and (select count(*) from pg_catalog.pg_policy p join tracked";
const stagedStates = "\n      as installed\n  from observed o";
const roleName = /^[a-z_][a-z0-9_]{0,62}$/u;

function section(sql, start, end) {
  const from = sql.indexOf(start);
  const to = sql.indexOf(end, from + start.length);
  if (from === -1 || to === -1)
    throw new Error("SCOPED_STAGED_SOURCE_BOUNDARY_MISSING");
  return sql.slice(from, to).trim();
}

async function deriveStagedReadback(direct) {
  const plan = await prepareScopedReadbackReview(releaseBinding);
  if (sha256(plan.catalog) !== originalCatalogSha256)
    throw new Error("SCOPED_STAGED_CATALOG_SOURCE_CHANGED");

  // Reuse the exact function/role/ACL checks. The original active checks
  // are preserved in full; PREPARED_EXACT has its own dormant privileges.
  const functionMetadata = section(
    plan.catalog,
    functionCheck,
    auditUsageCheck,
  );
  const artifactAcls = section(plan.catalog, auditAclCheck, activePolicyCheck);
  const ownerCheck = `exists (
    select 1 from pg_catalog.pg_roles m where m.oid=o.nspowner
      and m.rolname='${ownerPlaceholder}'
      ${direct ? "and m.rolcanlogin\n      and not (m.rolinherit" : "and not (m.rolcanlogin or m.rolinherit"} or m.rolsuper or m.rolbypassrls
        or m.rolcreaterole or m.rolcreatedb or m.rolreplication)
  )`;
  const stagedPolicyCount = `(select count(*) from pg_catalog.pg_policy p
    join pg_catalog.pg_class c on c.oid=p.polrelid
    join pg_catalog.pg_namespace n on n.oid=c.relnamespace
    where p.polname='season1_selected_seed_audit' and n.nspname='world_v2')`;
  const catalog = plan.catalog
    // Catalog verification also runs outside the temporary ownership window.
    // Resolve the pinned signature from pg_proc without granting schema usage.
    .replace(
      "left join pg_catalog.pg_proc p on p.oid = pg_catalog.to_regprocedure(\n    'world_v2_season1_audit.read_seed_snapshot(text,text,text,text)')",
      "left join pg_catalog.pg_proc p on p.pronamespace=n.oid and p.proname='read_seed_snapshot'\n    and p.prokind='f' and p.proargtypes='25 25 25 25'::oidvector",
    )
    .replace(
      stagedStates,
      `
      and ${ownerCheck}
      and ${stagedPolicyCount}=2
      as installed,
    ${functionMetadata}
      and ${ownerCheck}
      and not pg_catalog.has_schema_privilege(o.reader,o.audit_schema,'USAGE,CREATE')
      and pg_catalog.has_schema_privilege(o.definer,o.audit_schema,'USAGE')
      and not pg_catalog.has_schema_privilege(o.definer,o.audit_schema,'CREATE')
      and not pg_catalog.has_schema_privilege(o.definer,'world_v2','USAGE,CREATE')
      and not pg_catalog.has_database_privilege(o.definer,current_database(),'CREATE')
      ${artifactAcls}
      and ${stagedPolicyCount}=0
      and not exists(select 1 from pg_catalog.pg_class c
        join pg_catalog.pg_namespace n on n.oid=c.relnamespace
        where n.nspname='world_v2' and c.relkind in ('r','p','v','m','f')
          and (pg_catalog.has_table_privilege(o.definer,c.oid,'SELECT')
            or pg_catalog.has_any_column_privilege(o.definer,c.oid,'SELECT')))
      as prepared
  from observed o`,
    )
    .replace(
      "when eligible and installed then 'INSTALLED_EXACT' else",
      `
                when eligible and installed then 'INSTALLED_EXACT'
                when eligible and prepared then 'PREPARED_EXACT' else`,
    );

  const prepare = `${section(plan.forward, "do $deployment_guard$", "create schema " + schema)}
create schema ${schema} authorization ${ownerPlaceholder};
revoke all on schema ${schema} from public;
grant usage, create on schema ${schema} to ${definer};
${plan.forward.slice(plan.forward.indexOf(artifact))}`;
  const install = `${section(plan.forward, worldUsage, artifact)}
${auditUsage}`;
  const rollback = `revoke usage on schema ${schema} from ${audit};
${section(plan.rollback, "drop policy season1_selected_seed_audit", "drop role " + definer)}`;
  const cleanup = `${section(plan.rollback, "drop function " + schema, "drop policy season1_selected_seed_audit")}
drop role ${definer};`;
  return { catalog, prepare, install, rollback, cleanup };
}

export async function prepareStagedReadback(owner, { direct = false } = {}) {
  if (typeof owner !== "string" || !roleName.test(owner))
    throw new Error("SCOPED_STAGED_OWNER_INVALID");
  const plan = await deriveStagedReadback(direct);
  const expected = direct ? directPlanSha256 : stagedPlanSha256;
  if (sha256(JSON.stringify(plan)) !== expected)
    throw new Error("SCOPED_STAGED_ARTIFACT_HASH_MISMATCH");
  return Object.fromEntries(
    Object.entries(plan).map(([key, sql]) => [
      key,
      sql.replaceAll(ownerPlaceholder, owner),
    ]),
  );
}

export async function renderStagedReadback({
  owner,
  operation,
  baselineSha256,
  direct = false,
}) {
  const states = {
    prepare: ["UNINSTALLED", "PREPARED_EXACT"],
    install: ["PREPARED_EXACT", "INSTALLED_EXACT"],
    rollback: ["INSTALLED_EXACT", "PREPARED_EXACT"],
    cleanup: ["PREPARED_EXACT", "UNINSTALLED"],
  };
  if (
    !Object.hasOwn(states, operation) ||
    typeof baselineSha256 !== "string" ||
    !/^[a-f0-9]{64}$/u.test(baselineSha256)
  )
    throw new Error("SCOPED_STAGED_TRANSITION_UNVERIFIED");
  const plan = await prepareStagedReadback(owner, { direct });
  const assertState = (state) => `do $review_guard$
begin
  if (select evidence from (${plan.catalog}) observed) is distinct from
    jsonb_build_object('state','${state}','baselineSha256','${baselineSha256}')
  then raise exception 'SCOPED_READBACK_CATALOG_UNKNOWN_OR_DRIFT' using errcode='55000';
  end if;
end $review_guard$;`;
  const [before, after] = states[operation];
  return `begin;
set local search_path = pg_catalog;
set local lock_timeout = '5s';
set local statement_timeout = '30s';
select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('econmind.world-v2.registered-node-schema'));
lock table world_v2.schema_release,world_v2.opening_seed,world_v2.world_command_execution_registration
  in share row exclusive mode;
${assertState(before)}
${plan[operation]}
${assertState(after)}
commit;
`;
}
