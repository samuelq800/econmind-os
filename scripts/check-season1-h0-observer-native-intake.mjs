/** GitHub-only launch-intent preview: no DB client, credentials or execution. */
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { verifySeason1NativeRun } from "./world-v2-season1-490-install-review.mjs";

const workflowPath = ".github/workflows/release-world-v2-schema.yml";
const repository = "samuelq800/econmind-os";
const intentPattern = /^[a-f0-9]{64}$/u;
const nativeId = /^[1-9][0-9]*$/u;

export function checkH0NativeIntake({ run, mainCommit, env }) {
  if (
    env.GITHUB_REPOSITORY !== repository ||
    env.GITHUB_REF !== "refs/heads/main" ||
    env.GITHUB_WORKFLOW_REF !==
      `${repository}/${workflowPath}@refs/heads/main` ||
    env.GITHUB_EVENT_NAME !== "workflow_dispatch" ||
    env.GITHUB_RUN_ATTEMPT !== "1" ||
    !nativeId.test(env.GITHUB_RUN_ID ?? "") ||
    !nativeId.test(env.GITHUB_ACTOR_ID ?? "") ||
    String(run?.id) !== env.GITHUB_RUN_ID ||
    !intentPattern.test(env.SEASON1_OBSERVER_INTENT_SHA256 ?? "") ||
    run.display_title !==
      `Season 1 H0 observer installation ${env.SEASON1_OBSERVER_INTENT_SHA256}`
  )
    throw Error("SEASON1_H0_OBSERVER_NATIVE_INTAKE_UNVERIFIED");

  verifySeason1NativeRun(
    {
      osCommit: env.GITHUB_SHA,
      workflowPath,
      dispatcherId: Number(env.GITHUB_ACTOR_ID),
    },
    { run, mainCommit },
  );
  return {
    status: "NATIVE_INTENT_METADATA_MATCHED",
    runId: run.id,
    intentSha256: env.SEASON1_OBSERVER_INTENT_SHA256,
    productionAuthorized: false,
    installationOutcome: "NOT_RUN",
  };
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  if (process.argv.length !== 3)
    throw Error("SEASON1_H0_OBSERVER_NATIVE_INTAKE_ARGS");
  const run = JSON.parse(await readFile(process.argv[2], "utf8"));
  const chunks = [];
  let size = 0;
  for await (const piece of process.stdin) {
    size += piece.length;
    if (size > 64) throw Error("SEASON1_H0_OBSERVER_NATIVE_INTAKE_ARGS");
    chunks.push(piece);
  }
  const mainCommit = Buffer.concat(chunks).toString("utf8").trim();
  console.log(
    JSON.stringify(checkH0NativeIntake({ run, mainCommit, env: process.env })),
  );
}
