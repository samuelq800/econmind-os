import { readFile } from "node:fs/promises";

const project = "vimksjrhaxdpnkvgsavz";
const version = "20261202020000";
const migration = `../supabase/migrations/${version}_season1_world_entry_control.sql`;
const mode = process.argv[2];
const token = process.env.SUPABASE_ACCESS_TOKEN;
if (!["check", "apply"].includes(mode) || !token || process.env.SUPABASE_PROJECT_REF !== project)
  throw new Error("The expected production configuration and an explicit release mode are required");

const functions = [
  "get_season1_world_entry_control()",
  "set_season1_world_entry_control(text,integer)",
  "find_season1_world_tester(text)",
  "set_season1_world_tester(uuid,boolean)",
];
const tables = ["season1_world_entry_control", "season1_world_testers"];
const quote = (value) => "'" + value.replaceAll("'", "''") + "'";
const functionRefs = functions.map((name) => `to_regprocedure('public.${name}')`);
const tableRefs = tables.map((name) => `to_regclass('public.${name}')`);
const present = [...functionRefs, ...tableRefs].map((name) => `${name} is not null`);
const entireSchemaPresent = present.join(" and ");
const cleanSchema = present.map((name) => `not (${name})`).join(" and ");
const safePrivileges = [
  ...functionRefs.flatMap((name) => [
    `has_function_privilege('authenticated', ${name}, 'EXECUTE')`,
    `not has_function_privilege('anon', ${name}, 'EXECUTE')`,
  ]),
  ...tableRefs.map((name) => `not has_table_privilege('authenticated', ${name}, 'SELECT,INSERT,UPDATE,DELETE')`),
  ...tableRefs.map((name) => `not has_table_privilege('anon', ${name}, 'SELECT,INSERT,UPDATE,DELETE')`),
  ...tableRefs.map((name) => `(select relrowsecurity from pg_catalog.pg_class where oid = ${name})`),
  "has_column_privilege('service_role', to_regclass('public.season1_world_testers'), 'user_id', 'SELECT')",
  "has_column_privilege('service_role', to_regclass('public.season1_world_testers'), 'user_id', 'INSERT')",
  "not has_table_privilege('service_role', to_regclass('public.season1_world_testers'), 'UPDATE,DELETE')",
];
const verified = [entireSchemaPresent, ...safePrivileges].join(" and ");
const stateQuery = `
  select to_regprocedure('public.is_platform_admin(uuid)') is not null
    and to_regclass('public.profiles') is not null as prerequisites,
    exists (select 1 from supabase_migrations.schema_migrations where version = '${version}') as installed,
    (${cleanSchema}) as pristine,
    coalesce((${verified}), false) as verified
`;

async function query(sql, readOnly) {
  const response = await fetch(
    `https://api.supabase.com/v1/projects/${project}/database/query${readOnly ? "/read-only" : ""}`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query: sql }),
      redirect: "error",
      signal: AbortSignal.timeout(45_000),
    },
  );
  if (!response.ok) throw new Error(`World entry release query failed (HTTP ${response.status}). Check status before retrying.`);
  return response.json();
}

const [before] = await query(stateQuery, true);
if (before?.prerequisites !== true || typeof before.installed !== "boolean" ||
    (before.installed ? before.verified !== true : before.pristine !== true))
  throw new Error("Unexpected World entry schema or prerequisites. No changes applied.");
if (mode === "check" || before.installed) {
  console.log(before.installed ? "WORLD_ENTRY_CONTROL_INSTALLED_AND_VERIFIED" : "WORLD_ENTRY_CONTROL_READY_TO_APPLY");
} else {
  const sql = await readFile(new URL(migration, import.meta.url), "utf8");
  await query(`begin;
    set local lock_timeout = '5s';
    set local statement_timeout = '30s';
    select pg_catalog.pg_advisory_xact_lock(20261202, 20000);
    ${sql}
    do $verify$ begin
      if (${verified}) is distinct from true then
        raise exception 'World entry control grants not verified';
      end if;
      if not exists (select 1 from public.season1_world_entry_control
          where season_code = 'season-1' and state = 'preparing' and revision = 0)
        or exists (select 1 from public.season1_world_testers)
      then raise exception 'World entry control default state not verified'; end if;
    end $verify$;
    insert into supabase_migrations.schema_migrations(version, name, statements)
      values ('${version}', 'season1_world_entry_control', array[${quote(sql)}]);
    commit;`, false);
  const [after] = await query(stateQuery, true);
  if (!after?.installed || !after.verified) throw new Error("World entry release readback failed.");
  console.log("WORLD_ENTRY_CONTROL_INSTALLED_AND_VERIFIED");
}
