import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const project = "vimksjrhaxdpnkvgsavz";
const version = "20261205010000";
const name = "align_experiment_model_formulas";
const signature = "public.calculate_experiment_model(text,jsonb)";
const quote = (value) => "'" + value.replaceAll("'", "''") + "'";
const fingerprint = (sql) => {
  const body = /create or replace function public\.calculate_experiment_model\(p_model text, p jsonb\)[\s\S]*?as \$\$([\s\S]*?)\$\$;/i.exec(sql)?.[1];
  if (body === undefined) throw new Error("Experiment calculator definition is missing");
  return createHash("md5").update(body).digest("hex");
};

const zeroDemand = "public.calculate_experiment_model('elasticity','{\"demandIntercept\":60,\"demandSlope\":5,\"price\":12}'::jsonb)";
const zeroPriceFloor = "public.calculate_experiment_model('price-controls','{\"demandIntercept\":60,\"supplyIntercept\":60,\"demandSlope\":2,\"supplySlope\":2,\"controlPrice\":15,\"controlType\":1}'::jsonb)";
const restricted = `not exists (
  select 1 from (values ('anon'), ('authenticated')) roles(role_name)
  where has_function_privilege(role_name, '${signature}', 'execute')
)`;

export function releaseQueries(migration, original) {
  const oldHash = fingerprint(original);
  const newHash = fingerprint(migration);
  const ledger = `name = '${name}' and statements = array[${quote(migration)}]`;
  const smoke = `${zeroDemand} @> '{"valid":0,"quantity":0,"totalRevenue":0}'::jsonb
    and ${zeroPriceFloor} @> '{"valid":1,"equilibriumPrice":0,"quantityTraded":30,"surplus":60}'::jsonb`;
  return {
    readback: `select
      exists(select 1 from supabase_migrations.schema_migrations where version = '${version}') as recorded,
      case when (select md5(prosrc) from pg_proc where oid = to_regprocedure('${signature}')) = '${newHash}'
        then coalesce((select ${ledger} from supabase_migrations.schema_migrations where version = '${version}'), false)
          and ${restricted}
        else false end as verified;`,
    smoke: `select (${smoke}) as verified;`,
    apply: `begin;
      select pg_advisory_xact_lock(20261205, 10000);
      do $check$ begin
        if not exists (
          select 1 from pg_proc where oid = to_regprocedure('${signature}')
            and md5(prosrc) in ('${oldHash}', '${newHash}') and not prosecdef
        ) or to_regprocedure('public.run_experiment_attempt(uuid,jsonb)') is null then
          raise exception 'Unexpected experiment calculator baseline';
        end if;
        if not (${restricted}) then raise exception 'Unexpected experiment calculator grants'; end if;
        if exists(select 1 from supabase_migrations.schema_migrations where version = '${version}' and (${ledger}) is not true) then
          raise exception 'Experiment formula migration version already records different SQL';
        end if;
      end $check$;
      ${migration}
      insert into supabase_migrations.schema_migrations(version, name, statements)
      values ('${version}', '${name}', array[${quote(migration)}]) on conflict (version) do nothing;
      do $check$ begin
        if (${smoke} and ${restricted}) is not true then
          raise exception 'Experiment calculator smoke check failed';
        end if;
      end $check$;
      commit;`,
  };
}

async function publish() {
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  if (!token || process.env.SUPABASE_PROJECT_REF !== project)
    throw new Error("The EconMind OS production project and release credential are required");
  const readSql = async (path) => (await readFile(path, "utf8")).replaceAll("\r\n", "\n");
  const migration = await readSql(`supabase/migrations/${version}_${name}.sql`);
  const original = await readSql("supabase/migrations/20260722020000_experiment_system.sql");
  const queries = releaseQueries(migration, original);
  const query = async (sql) => {
    const response = await fetch(`https://api.supabase.com/v1/projects/${project}/database/query`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query: sql }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`Supabase query returned HTTP ${response.status}`);
    const body = await response.text();
    return body ? JSON.parse(body) : [];
  };
  const [before] = await query(queries.readback);
  if (before?.verified !== true) {
    if (before?.recorded !== false) throw new Error("Existing experiment formula migration did not pass readback");
    try {
      await query(queries.apply);
    } catch (error) {
      // A lost response can follow a successful COMMIT. Reconcile once without a second write.
      if ((await query(queries.readback))[0]?.verified !== true) throw error;
    }
  }
  if ((await query(queries.readback))[0]?.verified !== true)
    throw new Error("Experiment formula migration did not pass production readback");
  if ((await query(queries.smoke))[0]?.verified !== true)
    throw new Error("Production calculator did not return the expected boundary results");
  console.log(`Verified experiment formula migration ${version}, boundary cases and private grants`);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await publish();
}
