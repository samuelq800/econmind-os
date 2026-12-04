import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const PROJECT = "vimksjrhaxdpnkvgsavz";
export const VERSION = "20261204050000";
const NAME = "season1_world_launch_decision";
const SHA256 =
  "ed00c9632031562665476ed0a6d2f72635d8acd31d4e74d4b7d360476497d6e2";
export const migrationUrl = new URL(
  `../supabase/migrations/${VERSION}_${NAME}.sql`,
  import.meta.url,
);
const catalog = readFileSync(
  new URL("./verify-season1-world-launch.sql", import.meta.url),
  "utf8",
).trim();
const ledger = "supabase_migrations.schema_migrations";
const literal = (value) => "'" + value.replaceAll("'", "''") + "'";

export async function releaseWorldLaunch({ request, migration, apply }) {
  const source = migration.replaceAll("\r\n", "\n");
  if (
    createHash("sha256").update(source).digest("hex") !== SHA256 ||
    !source.startsWith("-- Season 1 launch decision,") ||
    !/^begin;$/m.test(source) ||
    !/commit;\s*$/.test(source)
  )
    throw new Error("WORLD_LAUNCH_SOURCE_MISMATCH");
  const exactLedger =
    `select 1 from ${ledger} where version = '${VERSION}' and name = '${NAME}'` +
    ` and statements = array[${literal(source)}]`;
  const readback =
    `select case when v.state = 'installed'` +
    ` and not exists (${exactLedger}) then 'drift' else v.state end as state` +
    ` from (${catalog}) v`;
  const read = async () => {
    const rows = await request(readback, true);
    const state = Array.isArray(rows) && rows.length === 1 && rows[0]?.state;
    if (state === "pending" || state === "installed") return state;
    if (state === "drift" || state === "predecessor-missing")
      throw new Error("WORLD_LAUNCH_CATALOG_" + state.toUpperCase());
    throw new Error("WORLD_LAUNCH_CATALOG_RESULT_INVALID");
  };

  if ((await read()) === "installed") return "already-installed";
  if (!apply) return "pending";

  const assertState = (query, state) =>
    `do $world_launch$ begin
     if (select q.state from (${query}) q) is distinct from '${state}'
       then raise exception 'WORLD_LAUNCH_TRANSACTION_STATE_MISMATCH';
     end if;
   end $world_launch$;`;
  const transaction = source
    .replace(
      /^begin;$/m,
      () =>
        `begin;
set local lock_timeout = '2s';
set local statement_timeout = '15s';
lock table ${ledger} in share row exclusive mode;
${assertState(catalog, "pending")}`,
    )
    .replace(
      /commit;\s*$/,
      () =>
        `insert into ${ledger}(version,name,statements)
values('${VERSION}','${NAME}',array[${literal(source)}]);
${assertState(readback, "installed")}
commit;`,
    );
  await request(transaction, false);
  if ((await read()) !== "installed")
    throw new Error("WORLD_LAUNCH_PUBLICATION_READBACK_FAILED");
  return "published";
}

async function main() {
  const mode = process.env.WORLD_LAUNCH_RELEASE_MODE;
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  if (
    !token ||
    process.env.SUPABASE_PROJECT_REF !== PROJECT ||
    process.env.GITHUB_REF !== "refs/heads/main" ||
    !["check", "apply"].includes(mode)
  )
    throw new Error("WORLD_LAUNCH_TARGET_OR_MODE_INVALID");
  if (
    mode === "apply" &&
    process.env.WORLD_LAUNCH_RELEASE_CONFIRMATION !== VERSION
  )
    throw new Error("WORLD_LAUNCH_EXACT_VERSION_REQUIRED");
  const result = await releaseWorldLaunch({
    migration: readFileSync(migrationUrl, "utf8"),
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
        throw new Error(`WORLD_LAUNCH_REQUEST_FAILED_HTTP_${response.status}`);
      if (readOnly) return response.json();
      await response.body?.cancel();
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
