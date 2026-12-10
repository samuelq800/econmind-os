/** Offline approval contract for the proposed profile. No database or submission adapter. */
import { createHash } from "node:crypto";
import { forward490Canonical as canonical } from "./season1-490-forward.mjs";
import { season1H0ObserverWorldSource as source } from "./season1-490-verified-world-source.mjs";
import {
  authorizeObserverInstall,
  observerInstallSigningBytes,
} from "./season1-h0-observer.mjs";
import {
  prepareScopedH0ObserverProgram,
  observerOwnerRunSha256,
} from "./run-world-v2-season1-h0-observer-owner.mjs";
import { validateProtection } from "./check-world-v2-season1-install-protection.mjs";
import {
  verifySeason1NativeRun,
  verifySeason1NativeApproval,
} from "./world-v2-season1-490-install-review.mjs";

const environmentId = 29683682828;
const digest = (value) => createHash("sha256").update(value).digest("hex");
const hex = /^[0-9a-f]{64}$/u;
function requireProof(condition) {
  if (!condition)
    throw Error("SEASON1_OBSERVER_PREREQUISITE_EVIDENCE_UNVERIFIED");
}

// All bytes affecting the fixed SQL are known before dispatch. At execution the
// signed v2 manifest is still required and binds the actual native run.
export function observerPrerequisiteIntent(
  registration,
  expiresAt,
  protection,
) {
  const scoped = registration?.observerOwner;
  requireProof(
    scoped?.reviewedWorldMerge === source.merge &&
      scoped.sourceScopeSha256 === source.scopeSha256 &&
      registration?.companion?.merge === source.base &&
      canonical(registration?.observer?.source ?? null) === canonical(source) &&
      /^[a-f0-9]{40}$/u.test(registration.osCommit) &&
      Number.isSafeInteger(registration.dispatcherId) &&
      registration.dispatcherId > 0 &&
      registration.dispatcherId !== 258837680 &&
      Number.isSafeInteger(scoped.registrarOid) &&
      scoped.registrarOid > 0 &&
      [
        protection,
        scoped.targetSha256,
        scoped.observerBindingSha256,
        registration.executorPolicySha256,
      ].every((v) => hex.test(v ?? "")) &&
      typeof scoped.issuerPublicKeyPem === "string" &&
      Number.isFinite(Date.parse(expiresAt)) &&
      new Date(expiresAt).toISOString() === expiresAt,
  );
  return digest(
    canonical({
      purpose: "REVIEW_FIXED_H0_OBSERVER_PREREQUISITE_V1",
      project: "vimksjrhaxdpnkvgsavz",
      database: "postgres",
      worldMerge: source.merge,
      sourceScopeSha256: source.scopeSha256,
      osCommit: registration.osCommit,
      environmentId,
      protection,
      dispatcherId: registration.dispatcherId,
      registrarOid: scoped.registrarOid,
      issuerPublicKeyPem: scoped.issuerPublicKeyPem,
      executorPolicySha256: registration.executorPolicySha256,
      targetSha256: scoped.targetSha256,
      observerBindingSha256: scoped.observerBindingSha256,
      expiresAt,
    }),
  );
}

// For local review only. An approval comment from the sole environment reviewer
// binds the final manifest after GitHub assigns the run ID. The existing
// submission API is deliberately not called by this validator.
export function verifyObserverPrerequisiteApproval(
  registration,
  os,
  template,
  signed,
) {
  verifySeason1NativeRun(registration, os);
  const scoped = registration.observerOwner;
  authorizeObserverInstall(template, scoped, signed);
  const manifest = signed.manifest;
  const protection = validateProtection(os.environment, os.branchPolicies, {
    environmentId,
  });
  const intent = observerPrerequisiteIntent(
    registration,
    manifest.expiresAt,
    protection,
  );
  const runHash = observerOwnerRunSha256(registration, os, protection);
  requireProof(
    manifest.purpose === "PROVISION_ONLY_FIXED_H0_OBSERVER" &&
      manifest.targetSha256 === scoped.targetSha256 &&
      manifest.registrarOid === scoped.registrarOid &&
      manifest.observerBindingSha256 === scoped.observerBindingSha256 &&
      manifest.reviewedWorldMerge === source.merge &&
      manifest.sourceScopeSha256 === source.scopeSha256 &&
      manifest.approvedInstallerRunSha256 === runHash &&
      scoped.approvedInstallerRunSha256 === runHash,
  );
  verifySeason1NativeApproval(
    registration,
    os,
    intent,
    `Season 1 H0 observer installation ${intent}`,
  );
  const relevant = os.approvals.filter((event) =>
    event.environments?.some(
      (env) => env.id === environmentId && env.name === "supabase-production",
    ),
  );
  const manifestSha256 = digest(observerInstallSigningBytes(manifest));
  requireProof(
    relevant.length === 1 &&
      relevant[0].comment?.trim() ===
        `Season1-H0-Observer-Manifest-SHA256: ${manifestSha256}`,
  );
  return { intent, manifestSha256 };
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
  const approval = verifyObserverPrerequisiteApproval(
    registration,
    os,
    template,
    signed,
  );
  requireProof(approval.manifestSha256 === manifestSha256);
  return {
    status: "OFFLINE_PLAN_VERIFIED",
    worldMerge: source.merge,
    manifestSha256,
    programSha256: digest(program),
    productionAuthorized: false,
    installationOutcome: "UNKNOWN",
  };
}
