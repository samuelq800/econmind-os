// Fresh disposable cluster after test-season1-reusable-team-names.sql, not the
// country-preferences fixture (which already installs the migration).
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import {
  publishCountryPreferences,
  MIGRATION,
} from "./publish-season1-country-preferences.mjs";
import { releaseCountryRegistration } from "./publish-season1-country-registration.mjs";

import {
  historyQuery,
  validateHistory,
} from "./check-legacy-migration-evidence.mjs";

const port = process.env.COUNTRY_RELEASE_PG_PORT ?? "55495";
if (!/^\d{4,5}$/.test(port)) throw new Error("Invalid local test port");
const args = [
  "-X",
  "-qAt",
  "-h",
  "127.0.0.1",
  "-p",
  port,
  "-U",
  "postgres",
  "-d",
  "season1_test",
  "-v",
  "ON_ERROR_STOP=1",
];
const psql = (sql) =>
  execFileSync(
    process.env.COUNTRY_TEST_PSQL ??
      (process.platform === "darwin"
        ? "/opt/homebrew/opt/postgresql@16/bin/psql"
        : "psql"),
    [...args, "-c", sql],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  ).trim();
assert.equal(psql("select current_database()"), "season1_test");
psql(
  "create schema if not exists supabase_migrations; create table if not exists supabase_migrations.schema_migrations(version text primary key,name text,statements text[]);",
);
const options = {
  migration: readFileSync(MIGRATION, "utf8"),
  verification: readFileSync(
    "scripts/verify-season1-country-preferences.sql",
    "utf8",
  ),
  request: async (query, readOnly) =>
    readOnly
      ? JSON.parse(
          psql(
            `select coalesce(json_agg(e),'[]') from (${query.trim().replace(/;$/, "")}) e`,
          ),
        )
      : (psql(query), []),
};
assert.equal(await publishCountryPreferences(options), "published");
assert.equal(await publishCountryPreferences(options), "already-installed");
assert.equal(
  psql("select count(*) from public.world_preseason_country_preferences"),
  "0",
);
assert.equal(
  psql(
    "select count(*) from supabase_migrations.schema_migrations where version='20261018000000'",
  ),
  "1",
);
console.log(
  "PASS: exact publisher SQL, transaction, grants, triggers, row/function preservation, ledger, independent readback and installed no-replay",
);

const legacyHistory = async () =>
  validateHistory(await options.request(historyQuery, true));
assert.ok((await legacyHistory()).every((entry) => entry.present === false));
psql(
  "insert into supabase_migrations.schema_migrations(version,name,statements) values('20260827010000','synthetic',array['synthetic history fixture'])",
);
const historyBefore = await legacyHistory();
const [historyRow] = historyBefore;
assert.equal(historyRow.present, true);
assert.equal(historyRow.statement_count, 1);
assert.match(historyRow.statements_sha256, /^[a-f0-9]{64}$/);
assert.ok(!JSON.stringify(historyBefore).includes("synthetic history fixture"));

// November runs against the October publisher's actual ledger and SQL above.
psql(`
  create table auth.users(id uuid primary key, is_anonymous boolean not null);
  insert into auth.users select user_id, false from public.profiles;
  create role country_release_observer nologin;
  alter default privileges in schema public grant all on tables to country_release_observer;
  alter default privileges in schema public grant execute on functions to country_release_observer;
`);
const registrationMigration = readFileSync(
  "supabase/migrations/20261129000000_season1_country_registration.sql",
  "utf8",
);
let writes = 0;
const release = (apply) =>
  releaseCountryRegistration({
    migration: registrationMigration,
    apply,
    async request(query, readOnly) {
      if (!readOnly) writes++;
      return options.request(query, readOnly);
    },
  });
const rosterFingerprint = () =>
  psql(`select jsonb_build_array(
  (select jsonb_agg(to_jsonb(t) order by id) from public.world_preseason_teams t),
  (select jsonb_agg(to_jsonb(m) order by id) from public.world_preseason_team_members m),
  (select jsonb_agg(to_jsonb(p) order by team_id) from public.world_preseason_country_preferences p))`);
const rosterBefore = rosterFingerprint();
assert.equal(await release(false), "pending");
assert.equal(writes, 0);

// Inject a failure at the last catalog write so the actual transaction must undo its DDL.
psql(`create function test_country_release_ledger_failure() returns trigger language plpgsql as $$
  begin raise exception 'INJECTED_LEDGER_FAILURE'; end $$;
  create trigger test_country_release before insert on supabase_migrations.schema_migrations
  for each row execute function test_country_release_ledger_failure()`);
await assert.rejects(release(true), /INJECTED_LEDGER_FAILURE/);
assert.equal(writes, 1);
assert.equal(await release(false), "pending");
assert.equal(rosterFingerprint(), rosterBefore);
psql(
  "drop trigger test_country_release on supabase_migrations.schema_migrations",
);
assert.equal(await release(true), "published");
assert.equal(await release(false), "already-installed");
assert.equal(await release(true), "already-installed");
assert.equal(writes, 2);
assert.equal(
  psql("select count(*) from public.season1_country_allocations"),
  "0",
);
assert.equal(rosterFingerprint(), rosterBefore);

const account = psql(
  "select user_id from public.profiles where account_status='active' order by user_id limit 1",
);
const memberRead = `set role authenticated; set request.jwt.claim.sub='${account}';
  select public.get_world_preseason_my_country()->>'kind'`;
assert.equal(psql(memberRead), "UNBOUND");
assert.throws(
  () => psql("set role anon; select public.get_world_preseason_my_country()"),
  /permission denied/,
);
assert.throws(
  () =>
    psql(
      "set role authenticated; select public.import_season1_country_allocations('{}',true)",
    ),
  /permission denied/,
);
psql(`update auth.users set is_anonymous=true where id='${account}'`);
assert.throws(() => psql(memberRead), /REGISTERED_ACCOUNT_REQUIRED/);
psql(`update auth.users set is_anonymous=false where id='${account}'`);

psql(
  "grant execute on function public.import_season1_country_allocations(jsonb,boolean) to country_release_observer",
);
await assert.rejects(release(true), /SCHEMA_DRIFT/);
assert.equal(writes, 2);
psql(
  "revoke execute on function public.import_season1_country_allocations(jsonb,boolean) from country_release_observer",
);
assert.equal(await release(false), "already-installed");

const compensation = readFileSync(
  "scripts/rollback-season1-country-registration.sql",
  "utf8",
);
psql(compensation);
assert.equal(rosterFingerprint(), rosterBefore);
assert.deepEqual(await legacyHistory(), historyBefore);
assert.equal(await release(false), "pending");
assert.equal(await release(true), "published");
psql(
  "alter table public.season1_country_allocations drop constraint season1_country_allocations_season_id_country_code_key",
);
await assert.rejects(release(true), /SCHEMA_DRIFT/);
assert.equal(writes, 3);
psql(
  "alter table public.season1_country_allocations add unique (season_id,country_code)",
);
psql(
  "update supabase_migrations.schema_migrations set name='unexpected' where version='20261129000000'",
);
assert.throws(() => psql(compensation), /COUNTRY_REGISTRATION_LEDGER_DRIFT/);
assert.equal(
  psql("select to_regclass('public.season1_country_allocations') is not null"),
  "t",
);
psql(
  "update supabase_migrations.schema_migrations set name='season1_country_registration' where version='20261129000000'",
);
psql(compensation);
assert.equal(await release(false), "pending");
// A standalone install with no forward ledger row can also be compensated.
psql(registrationMigration);
psql(compensation);
assert.equal(await release(false), "pending");
assert.equal(rosterFingerprint(), rosterBefore);
assert.deepEqual(await legacyHistory(), historyBefore);
console.log(
  "PASS: November pending, transactional failure, apply, installed readback, no replay, owner-only import, member-only RPC, ACL drift and empty-schema compensation",
);
