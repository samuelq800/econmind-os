// This entry accepts only reviewed, in-process enrollment. No URL, credential,
// registration or provider implementation can be selected by dispatch input.
import { createHash, createPublicKey, verify } from "node:crypto";
import { forward490Canonical as canonical } from "./season1-490-forward.mjs";
import {
  collectH0ObserverGitHubEvidence,
} from "./season1-h0-observer-github-evidence.mjs";
import { season1H0ObserverWorldSource as source } from "./season1-490-verified-world-source.mjs";
import {
  describeAllocatedObserverRun,
  observerManifestReviewComment,
  observerManifestSha256,
} from "./season1-h0-observer-approval.mjs";
import { prepareScopedH0ObserverProgram } from "./run-world-v2-season1-h0-observer-owner.mjs";
import {
  readEnrolledH0Observer,
  submitEnrolledH0Observer,
} from "./season1-h0-observer-protected-handoff.mjs";
import { verifySeason1NativeRun } from "./world-v2-season1-490-install-review.mjs";
import { requireManagedRegistrarPolicy } from "./world-v2-managed-registrar.mjs";
import { verifySeason1H0ObserverReview } from "./run-world-v2-season1-h0-managed-enrollment.mjs";
import { h0ObserverConnectionOptions } from "./season1-h0-observer-transport.mjs";
import { validateProtection } from "./check-world-v2-season1-install-protection.mjs";
import { verifyStage0BrokerEvidence } from "./season1-stage0-signed-preflight-evidence.mjs";

const repo = "samuelq800/econmind-os";
const workflow = ".github/workflows/release-world-v2-schema.yml";
export const season1ObserverStage0 = null;
export const stage0CredentialRefs = Object.freeze({
  broker: "WORLD_STAGE0_TICKET_BROKER",
  witness: "WORLD_STAGE0_CATALOG_WITNESS",
  receiptReader: "WORLD_STAGE0_INDEPENDENT_RECEIPT_READER",
});
const operations = [
  "readBrokerEvidence",
  "readAssignment",
  "readSigned",
  "readBefore",
  "readConsumed",
  "consumeTicket",
  "acquireCredential",
  "request",
  "readReaderRegistration",
  "openIndependentReadback",
];
const sha = /^[a-f0-9]{64}$/u;
const requireFact = (fact) => {
  if (!fact) throw Error("SEASON1_OBSERVER_PREREQUISITE_NOT_REGISTERED");
};

// The fixed 23 tuples and the signed minute-fresh catalog observation come
// from the independently exercised contract. Separate live domain.
const ledger =
  "530cc4522fe42567d2308f7b514c62c40baf2c076b5171b68d0073cc0af9ed43";
export function stage0WitnessBytes(body) {
  return Buffer.from(
    "EconMindOS/season1-observer-preinstall-witness/v1\n" + canonical(body),
  );
}

function checkBefore(proof, expected, key, expiresAt) {
  const observedAt = proof?.body?.observedAt;
  const observed = Date.parse(observedAt);
  const now = Date.now();
  const signature = Buffer.from(proof?.signature ?? "", "base64url");
  requireFact(
    Number.isFinite(observed) &&
      observedAt === new Date(observed).toISOString() &&
      observed <= now &&
      now - observed < 60000 &&
      now < Date.parse(expiresAt) &&
      canonical(proof.body) === canonical({ ...expected, observedAt }) &&
      signature.length === 64 &&
      signature.toString("base64url") === proof.signature &&
      verify(null, stage0WitnessBytes(proof.body), key, signature),
  );
}

export async function runObserverStage0({
  mode,
  release,
  env,
  createProvider,
  appendOutput,
  writeReceipt,
}) {
  const enrolled = release?.registration,
    services = release?.services,
    trust = release?.managed?.policy?.stage0;
  const runId = Number(env.GITHUB_RUN_ID);
  requireFact(
    enrolled?.observerOwner &&
      trust &&
      operations.every((k) => typeof services?.[k] === "function") &&
      env.GITHUB_REPOSITORY === repo &&
      env.GITHUB_REF === "refs/heads/main" &&
      env.GITHUB_WORKFLOW_REF === repo + "/" + workflow + "@refs/heads/main" &&
      env.GITHUB_EVENT_NAME === "workflow_dispatch" &&
      env.GITHUB_RUN_ATTEMPT === "1" &&
      Number.isSafeInteger(runId) &&
      runId > 0 &&
      env.GITHUB_RUN_ID === String(runId) &&
      /^[a-f0-9]{40}$/u.test(env.GITHUB_SHA ?? "") &&
      sha.test(env.SEASON1_OBSERVER_INTENT_SHA256 ?? "") &&
      enrolled.workflowPath === workflow &&
      Number.isSafeInteger(enrolled.dispatcherId) &&
      enrolled.dispatcherId > 0 &&
      enrolled.dispatcherId !== 258837680 &&
      sha.test(enrolled.observerOwner.targetSha256) &&
      enrolled.observerOwner.reviewedWorldMerge === source.merge &&
      enrolled.observerOwner.sourceScopeSha256 === source.scopeSha256 &&
      sha.test(trust.witnessPolicySha256) &&
      sha.test(trust.brokerPolicySha256) &&
      sha.test(trust.readerPolicySha256) &&
      sha.test(trust.readerTransportSha256) &&
      ["preflight", "execute"].includes(mode),
  );
  const { policy, attestor } = requireManagedRegistrarPolicy(
    release.managed,
    enrolled,
    enrolled.observerOwner.issuerPublicKeyPem,
  );
  const providers = ["broker", "witness", "receiptReader"];
  const principals = [
    ...providers.map((kind) => trust[kind + "PrincipalId"]),
    policy.principalId,
  ];
  for (const kind of providers) {
    const ref = trust[kind + "CredentialRef"];
    requireFact(
      ref === stage0CredentialRefs[kind] &&
        canonical(services.bindings?.[kind] ?? null) ===
          canonical({
            principalId: trust[kind + "PrincipalId"],
            credentialRef: ref,
            policySha256:
              trust[
                kind === "receiptReader"
                  ? "readerPolicySha256"
                  : kind + "PolicySha256"
              ],
          }),
    );
  }
  requireFact(
    new Set([
      ...providers.map((k) => trust[k + "CredentialRef"]),
      policy.credentialRef,
    ]).size === 4,
  );
  requireFact(
    principals.every(
      (id) =>
        typeof id === "string" &&
        /^[A-Za-z0-9][A-Za-z0-9_.-]{1,127}$/u.test(id),
    ) && new Set(principals).size === principals.length,
  );
  const key = createPublicKey(trust.witnessPublicKeyPem);
  const brokerKey = createPublicKey(trust.brokerPublicKeyPem);
  const issuerKey = createPublicKey(enrolled.observerOwner.issuerPublicKeyPem);
  requireFact(
    key.asymmetricKeyType === "ed25519" &&
      brokerKey.asymmetricKeyType === "ed25519" &&
      !key.equals(attestor) &&
      !key.equals(issuerKey) &&
      !brokerKey.equals(key) &&
      !brokerKey.equals(attestor) &&
      !brokerKey.equals(issuerKey),
  );
  const priorProtection =
    mode === "execute" ? env.SEASON1_STAGE0_PROTECTION : undefined;
  requireFact(mode === "preflight" || sha.test(priorProtection ?? ""));
  const get = createProvider(env.GITHUB_TOKEN);
  const evidence = await collectH0ObserverGitHubEvidence({
    env,
    get,
    priorProtection,
  });
  const os = mode === "preflight" ? evidence.os : evidence;
  verifySeason1NativeRun({ ...enrolled, osCommit: env.GITHUB_SHA }, os);
  const intent = env.SEASON1_OBSERVER_INTENT_SHA256;
  const { dispatch, assignment } = verifyStage0BrokerEvidence({
    envelope: await services.readBrokerEvidence(
      Object.freeze({
        runId,
        runAttempt: 1,
        osCommit: env.GITHUB_SHA,
        intentSha256: intent,
      }),
    ),
    brokerPublicKeyPem: trust.brokerPublicKeyPem,
    brokerPolicySha256: trust.brokerPolicySha256,
    registration: {
      ...enrolled,
      osCommit: env.GITHUB_SHA,
      authorizedManifestSha256: intent,
    },
    os,
    protection: validateProtection(os.environment, os.branchPolicies, {
      environmentId: 29683682828,
    }),
  });
  const expiresAt = dispatch.expiresAt;
  const r = {
    ...enrolled,
    osCommit: env.GITHUB_SHA,
    authorizedManifestSha256: intent,
    observerOwner: {
      ...enrolled.observerOwner,
      installTicketId: dispatch.installTicketId,
    },
  };
  const scope = await verifySeason1H0ObserverReview(get, r);
  requireFact(scope === source.scopeSha256);
  const file = "database/proposals/season1-h0-observer/install.sql";
  const blob = await get(
    "/repos/samuelq800/econmind-os-world-simulation/contents/" +
      file +
      "?ref=" +
      source.merge,
  );
  const template = Buffer.from(blob.content, "base64");
  const allocated = await describeAllocatedObserverRun(
    template,
    r,
    os,
    expiresAt,
    // Preflight has a signed assignment, not a production database session.
    // The protected job checks the independent ledger before any claim.
    mode === "preflight" ? async () => assignment : services.readAssignment,
  );
  const registration = { ...r, observerOwner: allocated.scoped };
  if (mode === "preflight") {
    const comment = observerManifestReviewComment(
      observerManifestSha256(allocated.manifest),
    );
    await appendOutput(
      env.GITHUB_STEP_SUMMARY,
      "### Season 1 H0 observer manifest review\n\n" +
        "Preflight information only. A separate protected environment review is required.\n\n" +
        `Expires at (UTC): ${allocated.manifest.expiresAt}\n\n` +
        `\`\`\`text\n${comment}\n\`\`\`\n`,
    );
    await appendOutput(
      env.GITHUB_OUTPUT,
      "environment=" +
        evidence.environment +
        "\nprotection=" +
        evidence.protection +
        "\n",
    );
    return;
  }
  const signed = await services.readSigned(allocated.scoped.installTicketId);
  requireFact(
    canonical(signed?.manifest ?? null) === canonical(allocated.manifest),
  );
  const input = { registration, os, signed, template, get };
  const verified = await prepareScopedH0ObserverProgram(input);
  const ticket = Object.freeze({
    installTicketId: allocated.scoped.installTicketId,
    runSha256: allocated.scoped.approvedInstallerRunSha256,
    manifestSha256: verified.manifestSha256,
    nativeApprovalSha256: verified.nativeApprovalSha256,
  });
  // This is separate from the pre-install witness. Only a real narrow DB
  // session and a separately read durable claim can confirm an installation.
  async function finish() {
    let connection,
      result = { installation: "UNKNOWN" };
    try {
      const readerRegistration = await services.readReaderRegistration(ticket);
      const opts = h0ObserverConnectionOptions(readerRegistration);
      requireFact(
        readerRegistration.enrollment.targetSha256 ===
          allocated.scoped.targetSha256 &&
          readerRegistration.observerBindingSha256 ===
            allocated.scoped.observerBindingSha256 &&
          readerRegistration.observer.prerequisiteManifestSha256 ===
            ticket.manifestSha256 &&
          createHash("sha256")
            .update(canonical(opts.transport))
            .digest("hex") === trust.readerTransportSha256,
      );
      connection = await services.openIndependentReadback(opts);

      result = await readEnrolledH0Observer({
        ...input,
        getWorldEvidence: get,
        witness: { readConsumed: services.readConsumed },
        readerRegistration,
        connection,
      });
    } catch {
      // Absent new observer, unconfirmed target, or unavailable broker reader.
    } finally {
      await connection?.close();
    }
    writeReceipt(
      JSON.stringify({
        operation: "provision-h0-observer",
        runId,
        worldMerge: source.merge,
        manifestSha256: ticket.manifestSha256,
        ...result,
      }) + "\n",
    );
    if (result.installation !== "MATCHED")
      throw Error("SEASON1_OBSERVER_INSTALLATION_UNKNOWN");
  }
  // null is a positively authenticated unused ticket. Undefined, transport
  // errors and pre-existing claims can only take the independent read path.
  let prior;
  try {
    prior = await services.readConsumed(ticket.installTicketId);
  } catch {
    return finish();
  }
  if (prior !== null) return finish();
  const expected = Object.freeze({
    state: "CATALOG_PREREQUISITES_ABSENT",
    ledger,
    targetSha256: allocated.scoped.targetSha256,
    witnessPolicySha256: trust.witnessPolicySha256,
    ...ticket,
  });
  const proof = await services.readBefore(expected);
  const check = () => checkBefore(proof, expected, key, expiresAt);
  check();
  let won;
  try {
    won = await services.consumeTicket(ticket);
  } catch {
    return finish();
  }
  if (won !== true) return finish();
  // One durable reservation. The reviewed owner sees only that same
  // reservation, once; neither callback can claim a replacement ticket.
  let used = false;
  try {
    await submitEnrolledH0Observer({
      ...input,
      managed: release.managed,
      acquireCredential: (ref) => {
        check();
        return services.acquireCredential(ref);
      },
      ledger: {
        readAssignment: services.readAssignment,
        consumeTicket: async (claim) => {
          if (used || canonical(claim) !== canonical(ticket)) return false;
          used = true;
          return true;
        },
      },
      request: (...args) => {
        check();
        return services.request(...args);
      },
    });
  } catch {
    // A burned ticket cannot be resubmitted, including after transport loss.
  }
  return finish();
}
