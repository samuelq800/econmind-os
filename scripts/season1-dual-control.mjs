// Additional, veto-only release profile. No network configuration, private
// keys, write adapter, ticket claim or capability to authorize a release.
import { createHash, KeyObject, randomBytes, verify } from "node:crypto";
import { validateProtection } from "./check-world-v2-season1-install-protection.mjs";
import { forward490Canonical as canonical } from "./season1-490-forward.mjs";
import { observerManifestReviewComment } from "./season1-h0-observer-approval.mjs";
import {
  collectH0ObserverGitHubEvidence,
  observerInstallAction,
} from "./season1-h0-observer-github-evidence.mjs";
import {
  season1SimulationSource as fixed,
  verifySeason1NativeRun,
  verifySeason1NativeApproval,
} from "./world-v2-season1-490-install-review.mjs";

const repo = "samuelq800/econmind-os";
const workflowPath = ".github/workflows/release-world-v2-schema.yml";
const environmentId = 29683682828;
const people = [134145263, 258837680];
const ledger =
  "530cc4522fe42567d2308f7b514c62c40baf2c076b5171b68d0073cc0af9ed43";
const digest = (value) =>
  createHash("sha256").update(canonical(value)).digest("hex");
const hash = (value) =>
  typeof value === "string" && /^[a-f0-9]{64}$/u.test(value);
const commit = (value) =>
  typeof value === "string" && /^[a-f0-9]{40}$/u.test(value);
function check(value) {
  if (!value) throw Error("UNVERIFIED");
}
function distinct(values) {
  check(values.every(hash) && new Set(values).size === values.length);
}
function seal(key, purpose, body, signature) {
  const bytes = Buffer.from(signature, "base64url");
  check(
    bytes.length === 64 &&
      bytes.toString("base64url") === signature &&
      verify(
        null,
        Buffer.from(
          "EconMindOS/dual-control/v1/" + purpose + "\n" + canonical(body),
        ),
        key,
        bytes,
      ),
  );
}

// Trust roots come only from an independently reviewed in-process enrollment.
// The policy excludes run-specific values. Both participants separately sign
// the exact resulting run record. Adoption and native approval are distinct.
function loadPolicy(control, registration, observer) {
  check(
    canonical(Object.keys(control).sort()) ===
      canonical([
        "keys",
        "policySha256",
        "readCurrent",
        "readOriginal",
        "registry",
      ]) &&
      typeof control.readCurrent === "function" &&
      typeof control.readOriginal === "function",
  );
  const { keys, policySha256 } = control;
  const all = [
    keys.registry,
    keys.provider,
    keys.catalog,
    keys.archive,
    keys.dispatcher,
    keys.owner,
  ];
  check(
    hash(policySha256) &&
      all.every(
        (k) =>
          k instanceof KeyObject &&
          k.type === "public" &&
          k.asymmetricKeyType === "ed25519",
      ),
  );
  const fingerprints = all.map((k) =>
    digest(k.export({ format: "pem", type: "spki" })),
  );
  distinct(fingerprints);
  const { policy, signature, ownerSignature } = structuredClone(
    control.registry,
  );
  check(
    policySha256 === digest(policy) &&
      policy.verificationKeysSha256 === digest(fingerprints),
  );
  seal(keys.registry, "registry", policy, signature);
  seal(
    keys.owner,
    "adopt",
    { policySha256, ownerId: people[1] },
    ownerSignature,
  );
  check(
    policy.version === "season1-dual-control-v1" &&
      policy.projectRef === fixed.projectRef &&
      policy.worldId === fixed.worldId &&
      policy.action ===
        (observer ? observerInstallAction : "IMPORT_WORLD_SEASON1_490") &&
      policy.dispatcherId === people[0] &&
      registration.dispatcherId === people[0] &&
      policy.ownerId === people[1] &&
      commit(policy.worldCommit) &&
      hash(policy.scopeSha256) &&
      hash(policy.targetSha256) &&
      hash(policy.sixAclRlsSha256) &&
      hash(policy.archivePolicySha256) &&
      Number.isSafeInteger(policy.validFromMs) &&
      Number.isSafeInteger(policy.expiresAtMs) &&
      policy.validFromMs <= Date.now() &&
      Date.now() < policy.expiresAtMs,
  );
  distinct([policy.before, policy.blocked]);
  if (observer) {
    check(
      policy.targetSha256 === registration.observerOwner.targetSha256 &&
        policy.worldCommit === registration.observerOwner.reviewedWorldMerge &&
        policy.scopeSha256 === registration.observerOwner.sourceScopeSha256,
    );
  } else {
    check(
      policy.worldCommit === registration.mergedCommit &&
        policy.scopeSha256 === registration.forwardCorrection.scopeSha256 &&
        hash(policy.installationManifestSha256) &&
        hash(policy.installationReceiptSha256) &&
        policy.installationManifestSha256 ===
          registration.installationManifestSha256 &&
        policy.installationReceiptSha256 ===
          registration.installationReceiptSha256 &&
        hash(policy.batchReferenceSha256) &&
        hash(policy.importManifestSha256),
    );
  }
  check(Array.isArray(policy.reviewers) && policy.reviewers.length === 2);
  for (const [i, user] of policy.reviewers.entries()) {
    check(
      user.githubId === people[i] &&
        hash(user.providerSha256) &&
        hash(user.accessSha256),
    );
  }
  distinct([
    ...policy.reviewers.flatMap((r) => [r.accountSha256, r.principalSha256]),
    policy.publisherSha256,
    policy.issuerSha256,
    policy.witnessSha256,
    policy.sourceReaderSha256,
    policy.receiptReaderSha256,
  ]);
  return policy;
}

// No configurable route. Fetch only the existing run, main and protection
// records. Never infer PROVISION from its title (PLAN shares the title).
async function readNative(env, get, observer, execute) {
  if (observer) {
    if (execute) check(hash(env.SEASON1_STAGE0_PROTECTION));
    const response = await collectH0ObserverGitHubEvidence({
      env,
      get,
      priorProtection: execute ? env.SEASON1_STAGE0_PROTECTION : undefined,
    });
    return execute ? response : response.os;
  }
  check(
    env.SEASON1_OPERATION === "import" &&
      env.GITHUB_JOB === (execute ? "season1-protected" : "season1-preflight"),
  );
  const root = "/repos/" + repo;
  const runRoute = root + "/actions/runs/" + env.GITHUB_RUN_ID;
  const environmentRoute = root + "/environments/supabase-production";
  const [run, main, environment, branchPolicies] = await Promise.all([
    get(runRoute),
    get(root + "/branches/main"),
    get(environmentRoute),
    get(environmentRoute + "/deployment-branch-policies?per_page=100"),
  ]);
  check(main.name === "main");
  const os = { run, mainCommit: main.commit.sha, environment, branchPolicies };
  if (execute) os.approvals = await get(runRoute + "/approvals");
  return os;
}

async function nativeBinding(
  env,
  createProvider,
  observer,
  execute,
  policySha256,
) {
  const manifestSha256 = observer
    ? env.SEASON1_OBSERVER_INTENT_SHA256
    : env.SEASON1_MANIFEST_SHA256;
  const runId = Number(env.GITHUB_RUN_ID);
  check(
    env.GITHUB_REPOSITORY === repo &&
      env.GITHUB_REF === "refs/heads/main" &&
      env.GITHUB_EVENT_NAME === "workflow_dispatch" &&
      env.GITHUB_RUN_ATTEMPT === "1" &&
      env.GITHUB_WORKFLOW_REF ===
        repo + "/" + workflowPath + "@refs/heads/main" &&
      env.GITHUB_ACTOR_ID === String(people[0]) &&
      commit(env.GITHUB_SHA) &&
      Number.isSafeInteger(runId) &&
      runId > 0 &&
      String(runId) === env.GITHUB_RUN_ID &&
      hash(manifestSha256),
  );
  const os = await readNative(
    env,
    createProvider(env.GITHUB_TOKEN),
    observer,
    execute,
  );
  const registration = {
    dispatcherId: people[0],
    osCommit: env.GITHUB_SHA,
    workflowPath,
    authorizedManifestSha256: manifestSha256,
  };
  verifySeason1NativeRun(registration, os);
  const protection = validateProtection(os.environment, os.branchPolicies, {
    environmentId,
  });
  const title =
    (observer ? "Season 1 H0 observer installation " : "Season 1 490 import ") +
    manifestSha256;
  check(os.run.id === runId && os.run.display_title === title);
  if (execute) {
    if (!observer)
      check(
        env.SEASON1_PREFLIGHT_PROTECTION === protection &&
          env.SEASON1_PREFLIGHT_PROFILE === "existing",
      );
    verifySeason1NativeApproval(registration, os, manifestSha256, title);
  }
  const binding = Object.freeze({
    policySha256,
    action: observer ? observerInstallAction : "IMPORT_WORLD_SEASON1_490",
    workflowPath,
    osCommit: env.GITHUB_SHA,
    runId,
    attempt: 1,
    manifestSha256,
    protection,
  });
  return { binding, os };
}

function verifyOriginal(control, policy, context, record, observer, execute) {
  const { keys } = control;
  const { os, binding } = context;
  const { snapshot, reviews, witnessSignature, appendSignature } = record;
  const created = Date.parse(os.run.created_at);
  check(
    canonical(snapshot.binding) === canonical(binding) &&
      hash(snapshot.programSha256) &&
      snapshot.targetSha256 === policy.targetSha256 &&
      snapshot.ledger === ledger &&
      snapshot.ledgerCount === 23 &&
      snapshot.sixAclRlsSha256 === policy.sixAclRlsSha256 &&
      snapshot.admitted === false &&
      snapshot.profileSha256 === (observer ? policy.before : policy.blocked) &&
      snapshot.sourceCommit === policy.worldCommit &&
      hash(snapshot.originalWitnessSha256) &&
      Number.isSafeInteger(snapshot.expiresAtMs) &&
      policy.validFromMs <= created &&
      created <= Date.now() &&
      Date.now() < snapshot.expiresAtMs &&
      snapshot.expiresAtMs <= policy.expiresAtMs,
  );
  if (observer) {
    check(
      snapshot.expiresAtMs - created <= 900000 &&
        snapshot.conflicts === null &&
        hash(snapshot.assignmentSha256),
    );
    if (execute)
      check(
        os.approvals.length === 1 &&
          os.approvals[0].comment ===
            observerManifestReviewComment(snapshot.programSha256),
      );
  } else {
    check(
      snapshot.programSha256 === binding.manifestSha256 &&
        snapshot.validatedLocalHold === true &&
        snapshot.batchReferenceSha256 === policy.batchReferenceSha256 &&
        snapshot.importManifestSha256 === policy.importManifestSha256 &&
        snapshot.installationReceiptSha256 ===
          policy.installationReceiptSha256 &&
        snapshot.closedStateSha256 === policy.closedStateSha256 &&
        hash(policy.closedStateSha256),
    );
  }
  seal(keys.catalog, "catalog", snapshot, witnessSignature);
  check(Array.isArray(reviews) && reviews.length === 2);
  const snapshotSha256 = digest(snapshot);
  for (const [i, r] of reviews.entries()) {
    const reviewer = policy.reviewers[i];
    seal(
      i === 0 ? keys.dispatcher : keys.owner,
      "review",
      {
        snapshotSha256,
        reviewer,
        sessionSha256: r.sessionSha256,
        eventSha256: r.eventSha256,
      },
      r.signature,
    );
  }
  distinct(reviews.flatMap((r) => [r.sessionSha256, r.eventSha256]));
  const root = digest({ snapshot, witnessSignature, reviews });
  seal(keys.archive, "append", { binding, root }, appendSignature);
  return root;
}

// Read the original by run binding, without passing the expected root to
// the status provider. Every job needs current independent proof, even for
// an already-open session. No write-capable port is passed to this profile.
async function verifyCurrent(control, policy, context, record, root, mode) {
  const { binding } = context;
  const nonce = randomBytes(32).toString("hex");
  const status = structuredClone(
    await control.readCurrent(Object.freeze({ binding, mode, nonce })),
  );
  const { observedAtMs, revocationSha256 } = status;
  const stamp = { binding, mode, nonce, root, observedAtMs, revocationSha256 };
  check(hash(revocationSha256) && Number.isSafeInteger(observedAtMs));
  seal(
    control.keys.archive,
    "readback",
    {
      ...stamp,
      revoked: false,
      preflightRoot: mode === "execute" ? root : null,
    },
    status.readbackSignature,
  );
  seal(
    control.keys.catalog,
    "recheck",
    {
      ...stamp,
      originalWitnessSha256: record.snapshot.originalWitnessSha256,
      witnessSha256: policy.witnessSha256,
      readOnly: true,
      elevated: false,
      canElevate: false,
      canWrite: false,
      isolation: "repeatable read",
    },
    status.catalogSignature,
  );
  check(Array.isArray(status.sessions) && status.sessions.length === 2);
  for (const [i, reviewer] of policy.reviewers.entries()) {
    const { sessionSha256, eventSha256 } = record.reviews[i];
    seal(
      control.keys.provider,
      "effective-access",
      {
        ...stamp,
        reviewer,
        sessionSha256,
        eventSha256,
        isolation: "repeatable read",
        readOnly: true,
        elevated: false,
        canElevate: false,
        canWrite: false,
        revoked: false,
      },
      status.sessions[i],
    );
  }
  const now = Date.now();
  check(
    observedAtMs >= Date.parse(context.os.run.created_at) &&
      observedAtMs <= now &&
      now - observedAtMs < 60000 &&
      now < record.snapshot.expiresAtMs &&
      now < policy.expiresAtMs,
  );
}

export async function guardSeason1DualControl({
  registration,
  operation,
  mode,
  env,
  createProvider,
}) {
  let stage = "REGISTRY";
  try {
    const control = registration.dualControl;
    const observer = operation === "provision-h0-observer";
    check(
      (observer || operation === "import") &&
        ["preflight", "execute"].includes(mode),
    );
    const policy = loadPolicy(control, registration, observer);
    stage = "NATIVE";
    const context = await nativeBinding(
      env,
      createProvider,
      observer,
      mode === "execute",
      control.policySha256,
    );
    stage = "ORIGINAL";
    const record = structuredClone(await control.readOriginal(context.binding));
    const root = verifyOriginal(
      control,
      policy,
      context,
      record,
      observer,
      mode === "execute",
    );
    stage = "CURRENT";
    await verifyCurrent(control, policy, context, record, root, mode);
  } catch {
    throw Error("SEASON1_DUAL_" + stage + "_UNVERIFIED");
  }
  // No approved atomic provider binds revocation, the durable claim, the
  // single database transaction and private receipt retention. NEVER emit
  // an environment output or hand off to a submitter from this adapter.
  throw Error("SEASON1_DUAL_ATOMIC_HANDOFF_UNBOUND");
}
