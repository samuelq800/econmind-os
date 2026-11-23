/** Canonical fresh-install plan. Production approval and runtime activation are separate. */
import { createHash } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { loadPostwarExpandedProposalCandidate } from "./world-v2-postwar-proposal-candidate.mjs";
import { postwarCatalogFunctionContracts } from "./world-v2-postwar-production-preflight.mjs";

const digest = (value) => createHash("sha256").update(value).digest("hex");
const issued = new WeakSet();
const literal = (value) => "'" + value.replaceAll("'", "''") + "'";
const offlineId = "postwar-runtime-source-read-policy";
const offlineRole = "world_v2_postwar_offline_seed_reader";

export async function loadPostwarFreshInstallationPlan({
  sourceRoot,
  candidateSha,
  includeOfflineSourcePolicy = false,
}) {
  if (typeof includeOfflineSourcePolicy !== "boolean")
    throw Error("EXPLICIT_OFFLINE_SOURCE_PROFILE_REQUIRED");
  const { manifest, pins } = await loadPostwarExpandedProposalCandidate(
    sourceRoot,
    candidateSha,
  );
  const selected = pins.proposals.filter(
    (item) =>
      !item.disposition.startsWith("EXCLUDED_") &&
      (includeOfflineSourcePolicy || item.id !== offlineId),
  );
  const exclusions = pins.proposals
    .filter((item) => !selected.includes(item))
    .map((item) => ({
      id: item.id,
      reason:
        item.id === offlineId
          ? "Optional offline raw-source group must be independently provisioned; never an online reader privilege"
          : item.disposition,
    }));
  const installed = new Set();
  for (const item of selected) {
    for (const dependency of item.dependencies)
      if (!installed.has(dependency))
        throw Error(
          "INSTALLATION_DEPENDENCY_MISSING:" + item.id + ":" + dependency,
        );
    installed.add(item.id);
  }
  const step = async (item, kind) => {
    const sql = await readFile(path.join(sourceRoot, item.path), "utf8");
    if (digest(sql) !== item.sha256)
      throw Error("INSTALLATION_SOURCE_CHANGED:" + item.path);
    return Object.freeze({
      id: item.migration_id ?? item.id,
      path: item.path,
      sha256: item.sha256,
      sql,
      kind,
      releaseOrder: item.release_order ?? null,
      artifactSourceCommit: item.artifact_source_commit ?? null,
    });
  };
  const baselineSteps = await Promise.all(
    manifest.migrations.map((item) => step(item, "BASELINE")),
  );
  const proposalSteps = await Promise.all(
    selected.map((item) => step(item, "PROPOSAL")),
  );
  const steps = [...baselineSteps, ...proposalSteps];
  const plan = Object.freeze({
    schemaVersion: "WORLD_V2_FRESH_INSTALLATION_PLAN_V1",
    worldSha: candidateSha,
    sourceRoot,
    includeOfflineSourcePolicy,
    productionApproved: false,
    activatesRuntime: false,
    clockIncluded: false,
    baselineSteps: Object.freeze(baselineSteps),
    proposalSteps: Object.freeze(proposalSteps),
    steps: Object.freeze(steps),
    exclusions: Object.freeze(exclusions),
    contracts: Object.freeze(postwarCatalogFunctionContracts(selected)),
    planSha256: digest(
      JSON.stringify(
        steps.map(({ id, sha256, kind }) => ({ id, sha256, kind })),
      ),
    ),
  });
  issued.add(plan);
  return plan;
}

/** Only an empty disposable database. The caller supplies the existing local PG adapter.
 * No connection credentials, remote provider or production target is inferred here.
 * A failed/unknown result stops immediately; committed steps are never auto-replayed. */
export async function installPostwarFreshDatabase({ plan, database, receipt }) {
  if (!issued.has(plan) || typeof receipt !== "function")
    throw Error("GENUINE_INSTALL_PLAN_AND_DURABLE_RECEIPT_REQUIRED");
  const { rows } =
    await database.query(`select current_database() as database_name,
    current_setting('server_version_num')::integer as server_version,
    exists(select 1 from pg_namespace where nspname='world_v2') as world_exists`);
  if (
    rows.length !== 1 ||
    !/^(?:(?:econmind_install_|postwar_clone_)[a-z0-9_]+|postwar_reference_[a-f0-9]{12}|formal_fresh_install_test)$/u.test(
      rows[0].database_name,
    ) ||
    Number(rows[0].server_version) < 160000 ||
    rows[0].world_exists
  )
    throw Error("EMPTY_ISOLATED_POSTGRES_DATABASE_REQUIRED");
  if (plan.includeOfflineSourcePolicy) {
    const roles =
      await database.query(`select rolcanlogin,rolsuper,rolbypassrls,rolcreatedb,rolcreaterole,rolreplication
      from pg_roles where rolname='${offlineRole}'`);
    if (roles.rows.length !== 1 || Object.values(roles.rows[0]).some(Boolean))
      throw Error("EXISTING_RESTRICTED_OFFLINE_NOLOGIN_GROUP_REQUIRED");
  }
  const completed = [];
  for (const step of plan.steps) {
    const record = {
      id: step.id,
      path: step.path,
      kind: step.kind,
      sha256: step.sha256,
      worldSha: plan.worldSha,
      planSha256: plan.planSha256,
    };
    await receipt({ ...record, status: "BEGIN" });
    try {
      if (step.kind === "BASELINE") {
        await database.query(
          "begin;\n" +
            step.sql +
            `\ninsert into world_v2.schema_release(migration_id,artifact_sha256,source_repo_commit,release_order)
          values(${literal(step.id)},${literal(step.sha256)},${literal(step.artifactSourceCommit)},${step.releaseOrder});\ncommit;`,
        );
      } else {
        await database.query(step.sql);
      }
    } catch (error) {
      await receipt({
        ...record,
        status: "FAILED_STOP_RESULT_MAY_BE_UNKNOWN",
        code: typeof error?.code === "string" ? error.code : null,
      });
      throw error;
    }
    completed.push({ ...record, status: "COMMITTED" });
    try {
      await receipt(completed.at(-1));
    } catch (cause) {
      throw new Error(
        "COMMITTED_RECEIPT_SAVE_FAILED_DO_NOT_REPLAY:" + step.id,
        { cause },
      );
    }
  }
  return {
    status: "INSTALLED_NOT_RUNTIME_ACCEPTED",
    worldSha: plan.worldSha,
    planSha256: plan.planSha256,
    completed,
    exclusions: plan.exclusions,
  };
}

async function main() {
  const args = process.argv.slice(2);
  if (
    ![6, 7].includes(args.length) ||
    args[0] !== "--source-root" ||
    args[2] !== "--candidate-sha" ||
    args[4] !== "--output-directory" ||
    (args.length === 7 && args[6] !== "--include-offline-source-policy")
  )
    throw Error("FIXED_FRESH_INSTALL_RENDER_ARGUMENTS_REQUIRED");
  const plan = await loadPostwarFreshInstallationPlan({
    sourceRoot: path.resolve(args[1]),
    candidateSha: args[3],
    includeOfflineSourcePolicy: args.length === 7,
  });
  const output = path.resolve(args[5]);
  await mkdir(output, { recursive: false });
  await writeFile(
    path.join(output, "plan.json"),
    JSON.stringify(
      {
        ...plan,
        baselineSteps: undefined,
        proposalSteps: undefined,
        steps: plan.steps.map(
          ({ id, path, sha256, kind, releaseOrder, artifactSourceCommit }) => ({
            id,
            path,
            sha256,
            kind,
            releaseOrder,
            artifactSourceCommit,
          }),
        ),
      },
      null,
      2,
    ) + "\n",
    { flag: "wx" },
  );
  // Persist exact source files for review; execution remains through the same exported installer.
  for (const [index, step] of plan.steps.entries())
    await writeFile(
      path.join(
        output,
        String(index + 1).padStart(3, "0") + "-" + step.id + ".sql",
      ),
      step.sql,
      { flag: "wx" },
    );
  process.stdout.write(
    JSON.stringify({
      worldSha: plan.worldSha,
      proposals: plan.proposalSteps.length,
      planSha256: plan.planSha256,
      execution: "NOT_RUN",
    }) + "\n",
  );
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
)
  main().catch((error) => {
    process.stderr.write(String(error.message) + "\n");
    process.exitCode = 1;
  });
