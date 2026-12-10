/** GitHub-only evidence for a future protected H0 observer executor. */
import { createHash } from "node:crypto";
import { checkH0NativeIntake } from "./check-season1-h0-observer-native-intake.mjs";
import {
  githubReadOnly,
  validateProtection,
} from "./check-world-v2-season1-install-protection.mjs";
import { submitEnrolledH0Observer } from "./season1-h0-observer-protected-handoff.mjs";

const repo = "/repos/samuelq800/econmind-os";
const environmentRoute = repo + "/environments/supabase-production";
const environmentId = 29683682828;
const bad = () => Error("SEASON1_H0_OBSERVER_GITHUB_CONTEXT_UNVERIFIED");

// Values supplied by the immutable workflow and runner, not by the archived plan.
// PLAN deliberately has the same display_title; it cannot enter either install job.
export const observerInstallAction = "PROVISION_FIXED_H0_OBSERVER";

export async function collectH0ObserverGitHubEvidence({
  env,
  get = githubReadOnly(env.GITHUB_TOKEN),
  priorProtection,
}) {
  const runId = env.GITHUB_RUN_ID;
  if (
    env.SEASON1_OBSERVER_ACTION !== observerInstallAction ||
    env.GITHUB_JOB !==
      (priorProtection === undefined ? "observer-preflight" : "observer-protected") ||
    !/^[1-9][0-9]*$/u.test(runId ?? "") ||
    !Number.isSafeInteger(Number(runId)) ||
    (priorProtection !== undefined && !/^[a-f0-9]{64}$/u.test(priorProtection))
  )
    throw bad();

  const runRoute = repo + "/actions/runs/" + runId;
  const [run, main, environment, branchPolicies] = await Promise.all([
    get(runRoute),
    get(repo + "/branches/main"),
    get(environmentRoute),
    get(environmentRoute + "/deployment-branch-policies?per_page=100"),
  ]);
  if (main?.name !== "main") throw bad();
  const mainCommit = main.commit?.sha;
  const intake = checkH0NativeIntake({ run, mainCommit, env });
  const environmentProtection = validateProtection(
    environment,
    branchPolicies,
    {
      environmentId,
    },
  );

  const protection = createHash("sha256")
    .update(
      JSON.stringify({
        operation: observerInstallAction,
        environmentProtection,
        runId: intake.runId,
        mainCommit,
        dispatcherId: run.actor.id,
        attempt: run.run_attempt,
        intentSha256: intake.intentSha256,
      }),
    )
    .digest("hex");

  if (priorProtection === undefined)
    return {
      environment: "supabase-production",
      protection,
      os: { run, mainCommit, environment, branchPolicies },
    };
  if (protection !== priorProtection)
    throw Error("SEASON1_H0_OBSERVER_PROTECTION_CHANGED");

  const approvals = await get(runRoute + "/approvals");
  if (!Array.isArray(approvals)) throw bad();
  return { run, mainCommit, environment, branchPolicies, approvals };
}

// For callers without a collected snapshot. Both paths delegate to the same
// protected handoff, which independently re-verifies the native approval.
export async function submitH0ObserverFromProtectedGitHubRun({
  env,
  priorProtection,
  githubGet,
  ...handoff
}) {
  if (!/^[a-f0-9]{64}$/u.test(priorProtection ?? "")) throw bad();
  const os = await collectH0ObserverGitHubEvidence({
    env,
    priorProtection,
    get: githubGet,
  });
  return submitEnrolledH0Observer({ ...handoff, os });
}
