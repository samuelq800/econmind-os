import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const PROJECT = "vimksjrhaxdpnkvgsavz";
const VERSION = "20261129000000";
const NAME = "season1_country_registration";
const SHA256 =
  "0bc3026d16f15e5ea55020142b3e82ef5af30da6f9018fa12100a61aa146a77e";
const ledger = "supabase_migrations.schema_migrations";
const statusQuery = readFileSync(
  new URL("./verify-season1-country-registration.sql", import.meta.url),
  "utf8",
).trim();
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
    if (!Array.isArray(rows) || rows.length !== 1)
      throw new Error("COUNTRY_REGISTRATION_METADATA_INVALID");
    switch (rows[0]?.state) {
      case "installed":
      case "pending":
        return rows[0].state;
      case "predecessor-missing":
        throw new Error("COUNTRY_REGISTRATION_PREDECESSOR_MISSING");
      case "drift":
        throw new Error("COUNTRY_REGISTRATION_SCHEMA_DRIFT");
      default:
        throw new Error("COUNTRY_REGISTRATION_METADATA_INVALID");
    }
  };
  if ((await read()) === "installed") return "already-installed";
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
      where state='installed')
  then raise exception 'COUNTRY_REGISTRATION_TRANSACTION_VERIFICATION_FAILED';
  end if;
end $verify$;
commit;`,
    );
  await request(transaction, false);
  if ((await read()) !== "installed")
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
