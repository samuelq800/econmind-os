import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const PROJECT = "vimksjrhaxdpnkvgsavz";
export const VERSION = "20261219000000";
const NAME = "christmas_tv";
const SHA256 =
  "40b4ab9292e95792434a4cbbd9daa947931a854828b21bcd301b191462318065";
export const migrationUrl = new URL(
  `../supabase/migrations/${VERSION}_${NAME}.sql`,
  import.meta.url,
);
const catalog = readFileSync(
  new URL("./verify-christmas-wishes.sql", import.meta.url),
  "utf8",
).trim();
const ledger = "supabase_migrations.schema_migrations";
const literal = (value) => "'" + value.replaceAll("'", "''") + "'";

export async function releaseChristmasWishes({ request, migration, apply }) {
  const source = migration.replaceAll("\r\n", "\n");
  if (
    createHash("sha256").update(source).digest("hex") !== SHA256 ||
    !source.startsWith("-- Short-lived 2026 event.") ||
    !/^begin;$/m.test(source) ||
    !/commit;\s*$/.test(source)
  )
    throw new Error("CHRISTMAS_WISHES_SOURCE_MISMATCH");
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
      throw new Error("CHRISTMAS_WISHES_CATALOG_" + state.toUpperCase());
    throw new Error("CHRISTMAS_WISHES_CATALOG_RESULT_INVALID");
  };

  if ((await read()) === "installed") return "already-installed";
  if (!apply) return "pending";

  const assertState = (query, state) =>
    `do $christmas_wishes$ begin
     if (select q.state from (${query}) q) is distinct from '${state}'
       then raise exception 'CHRISTMAS_WISHES_TRANSACTION_STATE_MISMATCH';
     end if;
   end $christmas_wishes$;`;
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
    throw new Error("CHRISTMAS_WISHES_PUBLICATION_READBACK_FAILED");
  return "published";
}

async function main() {
  const mode = process.env.CHRISTMAS_WISHES;
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  if (
    !token ||
    process.env.SUPABASE_PROJECT_REF !== PROJECT ||
    process.env.GITHUB_REF !== "refs/heads/main" ||
    !["check", VERSION].includes(mode)
  )
    throw new Error("CHRISTMAS_WISHES_TARGET_OR_MODE_INVALID");

  const result = await releaseChristmasWishes({
    migration: readFileSync(migrationUrl, "utf8"),
    apply: mode === VERSION,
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
          `CHRISTMAS_WISHES_REQUEST_FAILED_HTTP_${response.status}`,
        );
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
