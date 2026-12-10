/** Offline archive review and read-only reconciliation. */
import { createHash } from "node:crypto";
import { forward490Canonical as canonical } from "./season1-490-forward.mjs";
import { season1H0ObserverWorldSource as source } from "./season1-490-verified-world-source.mjs";
import { deriveObserverInstallBinding } from "./season1-h0-observer.mjs";
import { verifyObserverApproval } from "./season1-h0-observer-approval.mjs";
import { prepareScopedH0ObserverProgram } from "./run-world-v2-season1-h0-observer-owner.mjs";
const digest = (value) => createHash("sha256").update(value).digest("hex");
function requireProof(condition) {
  if (!condition)
    throw Error("SEASON1_OBSERVER_PREREQUISITE_EVIDENCE_UNVERIFIED");
}

// Archives are caller-supplied and never serve as live registration or authority.
// Reuse the exact preparation code called by the managed submitter. No bearer,
// database adapter, SQL or target identifier is accepted as command arguments.
export async function reviewArchivedObserverPlan(stream) {
  const chunks = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.length;
    requireProof(size <= 1024 * 1024);
    chunks.push(chunk);
  }
  const { registration, os, signed, responses } = JSON.parse(
    Buffer.concat(chunks).toString("utf8"),
  );
  const get = async (route) => {
    requireProof(responses && Object.hasOwn(responses, route));
    return responses[route];
  };
  const file = "database/proposals/season1-h0-observer/install.sql";
  const repo = "/repos/samuelq800/econmind-os-world-simulation";
  const blob = await get(repo + "/contents/" + file + "?ref=" + source.merge);
  const template = Buffer.from(blob.content, "base64");
  const { program, manifestSha256 } = await prepareScopedH0ObserverProgram({
    template,
    signed,
    registration,
    os,
    get,
  });
  return {
    status: "OFFLINE_PLAN_VERIFIED",
    worldMerge: source.merge,
    manifestSha256,
    programSha256: digest(program),
    productionAuthorized: false,
    installationOutcome: "UNKNOWN",
  };
}

// Only callers with an authenticated, independent reader of immutable broker
// records may supply readConsumed. The recorded native run snapshot is the one
// approved at submission. Reading after expiry never mints another permit.
export async function reconcileInstalledObserver({
  registration,
  os,
  template,
  signed,
  readConsumed,
  getWorldEvidence,
  readerRegistration,
  connection,
}) {
  try {
    const scoped = registration.observerOwner;
    const { verifySeason1H0ObserverReview } =
      await import("./run-world-v2-season1-h0-managed-enrollment.mjs");
    requireProof(
      (await verifySeason1H0ObserverReview(getWorldEvidence, registration)) ===
        scoped.sourceScopeSha256,
    );
    const claim = await readConsumed(scoped.installTicketId);
    const consumedAt = Date.parse(claim?.consumedAt);
    requireProof(
      Number.isFinite(consumedAt) &&
        consumedAt <= Date.now() &&
        new Date(consumedAt).toISOString() === claim.consumedAt,
    );
    const { manifestSha256, nativeApprovalSha256 } = verifyObserverApproval(
      registration,
      os,
      template,
      signed,
      consumedAt,
    );
    const binding = deriveObserverInstallBinding(scoped);
    const expected = {
      installTicketId: scoped.installTicketId,
      runSha256: scoped.approvedInstallerRunSha256,
      manifestSha256,
      nativeApprovalSha256,
      consumedAt: claim.consumedAt,
    };
    requireProof(
      canonical(claim) === canonical(expected) &&
        readerRegistration?.observer?.prerequisiteManifestSha256 ===
          manifestSha256 &&
        readerRegistration.observerBindingSha256 === binding &&
        readerRegistration.enrollment.targetSha256 === scoped.targetSha256,
    );
    const { createH0Observer } =
      await import("./season1-h0-observer-transport.mjs");
    const observed = await createH0Observer(
      connection,
      readerRegistration,
    ).read();
    // A successful narrow probe establishes the observer exists. state
    // describes only the companion, including when its state is ABSENT.
    requireProof(observed.bindingSha256 === binding);
    return {
      installation: "MATCHED",
      companion: observed.state,
      manifestSha256,
    };
  } catch {
    return { installation: "UNKNOWN" };
  }
}
