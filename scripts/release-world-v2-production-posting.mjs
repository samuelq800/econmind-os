import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const projectRef = "vimksjrhaxdpnkvgsavz";
const confirmations = Object.freeze({
  readback: "READBACK_WORLD_V2_PRODUCTION_POSTING_ONLY",
  publish: "RELEASE_WORLD_V2_PRODUCTION_POSTING_ONCE",
});
const readbackEnvelope =
  /^begin read only;\nset local statement_timeout = '60s';\n(select [\s\S]+;)\ncommit;$/u;

async function execute(plan, accessToken) {
  const readOnly = plan.phase === "readback";
  const query = readOnly
    ? readbackEnvelope.exec(plan.request.query)?.[1]
    : plan.request.query;
  if (!query) throw new Error("READBACK_ENVELOPE_INVALID");

  // The SELECT must be the final statement for the response to carry its row.
  const response = await fetch(
    `https://api.supabase.com/v1/projects/${projectRef}/database/query`,
    {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(75_000),
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query, read_only: readOnly }),
    },
  );
  if (!response.ok) throw new Error("MANAGEMENT_REQUEST_FAILED");
  return response.json();
}

async function main(repositoryRoot, evidenceFile) {
  const phase = process.env.RELEASE_PHASE;
  if (
    !Object.hasOwn(confirmations, phase) ||
    process.env.RELEASE_CONFIRMATION !== confirmations[phase]
  ) {
    throw new Error("RELEASE_PHASE_HOLD");
  }
  const accessToken = process.env.SUPABASE_ACCESS_TOKEN;
  if (process.env.SUPABASE_PROJECT_REF !== projectRef || !accessToken) {
    throw new Error("RELEASE_TARGET_HOLD");
  }
  const policyFile = pathToFileURL(
    resolve(repositoryRoot, "scripts/production-posting-release-policy.mjs"),
  );
  const policy = await import(policyFile.href);
  const { namespace, migrationId } = policy.PRODUCTION_POSTING_RELEASE;
  const prepare = (mode, lock) =>
    policy.prepareProductionPostingRelease({
      repositoryRoot,
      namespace,
      migrationId,
      phase: mode,
      lock,
      confirmation: confirmations[mode],
    });
  const readback = await prepare(
    "readback",
    process.env.WORLD_V2_0023_READBACK_LOCK,
  );
  const before = policy.verifyProductionPostingReadback(
    readback,
    await execute(readback, accessToken),
  );
  const save = (evidence) =>
    writeFile(evidenceFile, `${JSON.stringify(evidence, null, 2)}\n`);

  if (phase === "readback" || before.status !== "BASELINE_METADATA_MATCH") {
    await save({ before });
    if (before.status === "CONFLICT" || phase === "publish")
      throw new Error("RELEASE_BASELINE_HOLD");
    return;
  }

  const publish = await prepare(
    "publish",
    process.env.WORLD_V2_0023_PUBLISH_LOCK,
  );
  try {
    const applied = policy.verifyProductionPostingReadback(
      publish,
      await execute(publish, accessToken),
    );
    const after = policy.verifyProductionPostingReadback(
      readback,
      await execute(readback, accessToken),
    );
    if (after.status !== "APPLIED_METADATA_MATCH")
      throw new Error("RELEASE_READBACK_NOT_PROVEN");
    await save({ before, applied, after });
  } catch {
    // A lost acknowledgement can follow a committed transaction. A later
    // readback dispatch can classify the state without sending another write.
    await save({
      before,
      outcome: policy.productionPostingUnknownOutcome(publish),
    });
    throw new Error("UNKNOWN_STOP_NO_RETRY");
  }
}

main(process.argv[2], process.argv[3]).catch((error) => {
  const code = error instanceof Error ? error.message : "";
  console.error(
    /^[A-Z0-9_]+$/u.test(code) ? code : "PRODUCTION_POSTING_RELEASE_FAILED",
  );
  process.exitCode = 1;
});
