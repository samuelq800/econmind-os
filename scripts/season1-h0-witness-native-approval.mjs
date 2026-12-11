/** Candidate read-only adapter for the catalog witness, not a release runner. */
import { season1H0ObserverWorldSource as source } from "./season1-490-verified-world-source.mjs";
import { prepareScopedH0ObserverProgram } from "./run-world-v2-season1-h0-observer-owner.mjs";
import { requireObserverTicketAssignment } from "./season1-h0-observer-protected-handoff.mjs";

const osRepo = "/repos/samuelq800/econmind-os";
const environmentRoute = osRepo + "/environments/supabase-production";
const observerPath = "database/proposals/season1-h0-observer/install.sql";
const observerRoute = "/repos/samuelq800/econmind-os-world-simulation/contents/" + observerPath + "?ref=" + source.merge;
const environmentId = 29683682828;
const reviewer = 258837680;
const ledger = "530cc4522fe42567d2308f7b514c62c40baf2c076b5171b68d0073cc0af9ed43";
const id = /^[1-9][0-9]{0,15}$/u;
const sha = /^[a-f0-9]{64}$/u;
const fail = () => Error("SEASON1_H0_WITNESS_NATIVE_APPROVAL_DENIED");

function requireJob(collection, caller) {
  const jobs = collection?.jobs;
  if (!Array.isArray(jobs) || !jobs.length || jobs.length > 100 ||
      collection.total_count !== jobs.length) throw fail();
  const protectedJobs = jobs.filter(job => job?.name === "observer-protected");
  const job = protectedJobs[0];
  if (
    protectedJobs.length !== 1 ||
    job.status !== "in_progress" ||
    job.run_id !== Number(caller.runId) ||
    (job.run_attempt !== undefined && job.run_attempt !== 1) ||
    job.head_sha !== caller.sha ||
    job.check_run_url !== "https://api.github.com" + osRepo + "/check-runs/" + caller.checkRunId
  ) throw fail();
}

function exactTemplate(blob) {
  if (
    blob?.path !== observerPath || blob.encoding !== "base64" ||
    typeof blob.content !== "string" || blob.content.length > 65536
  ) throw fail();
  const encoded = blob.content.replaceAll("\n", "");
  const bytes = Buffer.from(encoded,"base64");
  if (!bytes.length || bytes.length > 49152 || bytes.toString("base64") !== encoded)
    throw fail();
  return bytes;
}

/** Internal read-only capabilities are selected at service startup, never
 * by the HTTP request. No routine here can acquire credentials or write SQL. */
export function createSeason1WitnessNativeApproval({
  githubGet,
  readEnrolledManifest,
  readAssignment,
  witnessPolicySha256,
  targetSha256,
}) {
  if (
    ![githubGet,readEnrolledManifest,readAssignment].every(f => typeof f === "function") ||
    !sha.test(witnessPolicySha256 ?? "") || !sha.test(targetSha256 ?? "")
  ) throw fail();

  return async function verifyNativeApproval(caller) {
    try {
      if (
        !id.test(caller?.runId ?? "") || !id.test(caller?.checkRunId ?? "") ||
        !Number.isSafeInteger(Number(caller.runId)) ||
        !/^[a-f0-9]{40}$/u.test(caller?.sha ?? "") ||
        !Number.isSafeInteger(caller?.dispatcherId) || caller.dispatcherId <= 0 ||
        caller.dispatcherId === reviewer
      ) throw fail();
      const runRoute = osRepo + "/actions/runs/" + caller.runId;
      const jobs = await githubGet(runRoute + "/attempts/1/jobs?per_page=100");
      requireJob(jobs, caller);
      const [run, main, environment, branchPolicies, approvals, enrollment, blob] =
        await Promise.all([
          githubGet(runRoute),
          githubGet(osRepo + "/branches/main"),
          githubGet(environmentRoute),
          githubGet(environmentRoute + "/deployment-branch-policies?per_page=100"),
          githubGet(runRoute + "/approvals"),
          readEnrolledManifest(Object.freeze({
            runId:caller.runId,checkRunId:caller.checkRunId,sha:caller.sha,
          })),
          githubGet(observerRoute),
        ]);
      const { registration, signed } = enrollment ?? {};
      const scoped = registration?.observerOwner;
      if (
        main?.name !== "main" || main.commit?.sha !== caller.sha ||
        run?.id !== Number(caller.runId) || environment?.id !== environmentId ||
        registration?.osCommit !== caller.sha || registration?.dispatcherId !== caller.dispatcherId ||
        scoped?.targetSha256 !== targetSha256
      ) throw fail();
      const { intent, manifestSha256, nativeApprovalSha256 } = await prepareScopedH0ObserverProgram({
        template: exactTemplate(blob), signed, registration,
        os: { run, mainCommit: main.commit.sha, environment, branchPolicies, approvals },
        get: githubGet,
      });
      requireObserverTicketAssignment(
        await readAssignment(scoped.installTicketId),
        scoped,
        intent,
      );
      return Object.freeze({
        runId: caller.runId,
        checkRunId: caller.checkRunId,
        mainSha: caller.sha,
        dispatcherId: caller.dispatcherId,
        environmentId,
        approvedBy: reviewer,
        expiresAt: signed.manifest.expiresAt,
        expected: Object.freeze({
          state: "CATALOG_PREREQUISITES_ABSENT", ledger, targetSha256, witnessPolicySha256,
          installTicketId: scoped.installTicketId,
          runSha256: scoped.approvedInstallerRunSha256,
          manifestSha256, nativeApprovalSha256,
        }),
      });
    } catch { throw fail(); }
  };
}
