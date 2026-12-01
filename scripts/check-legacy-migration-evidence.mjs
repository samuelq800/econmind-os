import { pathToFileURL } from "node:url";

const project = "vimksjrhaxdpnkvgsavz";
const versions = Array.from({ length: 7 }, (_, i) => `202608270${i + 1}0000`);

export const historyQuery = `select expected.version,
  m.version is not null as present,
  cardinality(m.statements) as statement_count,
  encode(sha256(convert_to(to_jsonb(m.statements)::text,'UTF8')),'hex') as statements_sha256
from unnest(array[${versions.map((v) => `'${v}'`).join(",")} ]::text[]) as expected(version)
left join supabase_migrations.schema_migrations m on m.version=expected.version
order by expected.version`;

export function validateHistory(rows) {
  if (!Array.isArray(rows) || rows.length !== versions.length)
    throw new Error("Unexpected migration history row count");
  return rows.map((row, i) => {
    const { version, present, statement_count, statements_sha256 } = row;
    const hasStatements =
      Number.isSafeInteger(statement_count) && statement_count >= 0;
    if (
      version !== versions[i] ||
      typeof present !== "boolean" ||
      !(
        (statement_count === null && statements_sha256 === null) ||
        (present &&
          hasStatements &&
          typeof statements_sha256 === "string" &&
          /^[a-f0-9]{64}$/.test(statements_sha256))
      )
    )
      throw new Error("Unexpected migration history metadata");
    return { version, present, statement_count, statements_sha256 };
  });
}

export function summarizeBackups(data) {
  if (
    !data ||
    !Array.isArray(data.backups) ||
    typeof data.pitr_enabled !== "boolean"
  )
    throw new Error("Unexpected backup metadata");
  const completed = data.backups
    .filter((b) => b.status === "COMPLETED")
    .map((b) => {
      const timestamp = Date.parse(b.inserted_at);
      if (!Number.isFinite(timestamp)) throw new Error("Invalid backup date");
      return timestamp;
    });
  const physical = data.physical_backup_data?.latest_physical_backup_date_unix;
  return {
    latestCompletedBackup: completed.length
      ? new Date(Math.max(...completed)).toISOString()
      : null,
    latestPhysicalBackup:
      Number.isSafeInteger(physical) && physical > 0
        ? new Date(physical * 1000).toISOString()
        : null,
    pointInTimeRecoveryEnabled: data.pitr_enabled,
  };
}

async function inspect() {
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  if (!token || process.env.SUPABASE_PROJECT_REF !== project)
    throw new Error("Approved main OS project required");
  const base = `https://api.supabase.com/v1/projects/${project}/database`;
  const headers = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
  const response = await fetch(`${base}/query/read-only`, {
    method: "POST",
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(30000),
    body: JSON.stringify({ query: historyQuery }),
  });
  if (!response.ok)
    throw new Error(`History inspection HTTP ${response.status}`);
  console.log(
    JSON.stringify({
      statementFingerprints: validateHistory(await response.json()),
    }),
  );
  const backups = await fetch(`${base}/backups`, {
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  });
  if (backups.ok) {
    console.log(
      JSON.stringify({
        backupMetadata: summarizeBackups(await backups.json()),
      }),
    );
  } else {
    console.log(
      JSON.stringify({
        backupMetadata: "unverified",
        httpStatus: backups.status,
      }),
    );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  inspect().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
