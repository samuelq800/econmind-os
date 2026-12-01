import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const PROJECT = "vimksjrhaxdpnkvgsavz";
const VERSION = "20261129000000";
const NAME = "season1_country_registration";
const SHA256 =
  "0bc3026d16f15e5ea55020142b3e82ef5af30da6f9018fa12100a61aa146a77e";
const ledger = "supabase_migrations.schema_migrations";
const statusQuery = `select
  exists(select 1 from ${ledger} where version='${VERSION}') as installed,
  exists(select 1 from ${ledger} where version='20261018000000') as predecessor,
  to_regclass('public.season1_country_allocations') is not null as has_table,
  to_regprocedure('public.get_world_preseason_my_country()') is not null as has_rpc,
  coalesce(has_function_privilege('authenticated',to_regprocedure('public.get_world_preseason_my_country()'),'EXECUTE'),false) as authenticated_can_read,
  coalesce(has_function_privilege('anon',to_regprocedure('public.get_world_preseason_my_country()'),'EXECUTE'),false) as anon_can_read`;
const fingerprint = `select
  (select md5(coalesce(jsonb_agg(to_jsonb(t) order by id)::text,'[]')) from public.world_preseason_teams t) as teams,
  (select md5(coalesce(jsonb_agg(to_jsonb(m) order by id)::text,'[]')) from public.world_preseason_team_members m) as members,
  (select md5(coalesce(jsonb_agg(to_jsonb(p) order by team_id)::text,'[]')) from public.world_preseason_country_preferences p) as preferences`;

export async function releaseCountryRegistration({
  request,
  migration,
  apply,
}) {
  const source = migration.replaceAll("\r\n", "\n");
  if (createHash("sha256").update(source).digest("hex") !== SHA256)
    throw new Error("COUNTRY_REGISTRATION_MIGRATION_HASH_MISMATCH");
  const read = async () => {
    const rows = await request(statusQuery, true);
    const keys = [
      "installed",
      "predecessor",
      "has_table",
      "has_rpc",
      "authenticated_can_read",
      "anon_can_read",
    ];
    if (
      !Array.isArray(rows) ||
      rows.length !== 1 ||
      keys.some((key) => typeof rows[0]?.[key] !== "boolean")
    )
      throw new Error("COUNTRY_REGISTRATION_METADATA_INVALID");
    return rows[0];
  };
  const verified = (s) =>
    s.installed &&
    s.has_table &&
    s.has_rpc &&
    s.authenticated_can_read &&
    !s.anon_can_read;
  const before = await read();
  if (verified(before)) return "already-installed";
  if (before.installed || before.has_table || before.has_rpc)
    throw new Error("COUNTRY_REGISTRATION_SCHEMA_DRIFT");
  if (!before.predecessor)
    throw new Error("COUNTRY_REGISTRATION_PREDECESSOR_MISSING");
  if (!apply) return "pending";

  const transaction = source
    .replace(
      /^begin;$/m,
      () => `begin;
set local lock_timeout='2s';
lock table ${ledger},public.world_preseason_teams,public.world_preseason_team_members,
  public.world_preseason_country_preferences in share row exclusive mode;
create temporary table country_registration_preserved on commit drop as ${fingerprint};`,
    )
    .replace(
      /commit;\s*$/,
      () => `
insert into ${ledger}(version,name,statements)
values('${VERSION}','${NAME}',array['${source.replaceAll("'", "''")}']);
do $verify$ begin
  if exists ((select * from pg_temp.country_registration_preserved) except (${fingerprint}))
    or exists (select 1 from public.season1_country_allocations)
    or not exists (select 1 from (${statusQuery}) status
      where installed and has_table and has_rpc and authenticated_can_read and not anon_can_read)
  then raise exception 'COUNTRY_REGISTRATION_TRANSACTION_VERIFICATION_FAILED';
  end if;
end $verify$;
commit;`,
    );
  await request(transaction, false);
  if (!verified(await read()))
    throw new Error("COUNTRY_REGISTRATION_READBACK_FAILED");
  return "published";
}

async function main() {
  const mode = process.env.COUNTRY_REGISTRATION_MODE;
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  if (
    !token ||
    process.env.SUPABASE_PROJECT_REF !== PROJECT ||
    !["check", "apply"].includes(mode)
  )
    throw new Error("COUNTRY_REGISTRATION_PROJECT_OR_MODE_INVALID");
  if (
    mode === "apply" &&
    process.env.COUNTRY_REGISTRATION_CONFIRMATION !== VERSION
  )
    throw new Error("COUNTRY_REGISTRATION_VERSION_CONFIRMATION_REQUIRED");
  const result = await releaseCountryRegistration({
    migration: readFileSync(
      `supabase/migrations/${VERSION}_${NAME}.sql`,
      "utf8",
    ),
    apply: mode === "apply",
    async request(query, readOnly) {
      const response = await fetch(
        `https://api.supabase.com/v1/projects/${PROJECT}/database/query${readOnly ? "/read-only" : ""}`,
        {
          method: "POST",
          redirect: "error",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ query }),
          signal: AbortSignal.timeout(60_000),
        },
      );
      if (!response.ok)
        throw new Error(
          `COUNTRY_REGISTRATION_REQUEST_FAILED_HTTP_${response.status}`,
        );
      return readOnly ? response.json() : undefined;
    },
  });
  console.log(
    JSON.stringify({ version: VERSION, result, migrationSha256: SHA256 }),
  );
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
