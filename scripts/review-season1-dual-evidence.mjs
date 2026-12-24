// Comparison only. No live trust source, dispatch, SQL, resubmission or approval.
// Pins and the frozen reference must be supplied independently of the packet.
import { createHash, createPublicKey, verify } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { validateProtection } from "./check-world-v2-season1-install-protection.mjs";
import { forward490Canonical as canonical } from "./season1-490-forward.mjs";
import { observerManifestReviewComment } from "./season1-h0-observer-approval.mjs";
import {
  season1SimulationSource as frozen,
  verifySeason1NativeApproval,
  verifySeason1NativeRun,
} from "./world-v2-season1-490-install-review.mjs";

const people = [134145263, 258837680];
const ledger =
  "530cc4522fe42567d2308f7b514c62c40baf2c076b5171b68d0073cc0af9ed43";
const heaps = [
  "runtime_opening_admission",
  "runtime_read_seat",
  "runtime_admission_publication_permit",
  "runtime_admission_publication_revocation",
  "world_command_execution_registration",
  "world_command_execution_revocation",
  "world_writer_lease",
  "command_submission",
  "authoritative_event",
  "current_commit_authorization",
  "financial_posting_batch",
];
const digest = (x) => createHash("sha256").update(canonical(x)).digest("hex");
const commit = (x) => typeof x === "string" && /^[a-f0-9]{40}$/u.test(x);
const sha = (x) => typeof x === "string" && /^[a-f0-9]{64}$/u.test(x);
const hold = (comparison) => Object.freeze({ decision: "HOLD", comparison });
function requireMatch(ok) {
  if (!ok) throw Error("UNVERIFIED");
}
function distinct(values) {
  requireMatch(values.every(sha) && new Set(values).size === values.length);
}
function signed(key, purpose, body, signature) {
  const bytes = Buffer.from(signature, "base64url");
  requireMatch(
    bytes.length === 64 &&
      bytes.toString("base64url") === signature &&
      verify(
        null,
        Buffer.from(
          "EconMindOS/dual-review-only/v1/" + purpose + "\n" + canonical(body),
        ),
        key,
        bytes,
      ),
  );
}

function checkArchive(pins, evidence, reviews, archive) {
  const keys = [...pins.reviewerKeys, pins.auditKey].map((pem) => {
    requireMatch(
      typeof pem === "string" && pem.startsWith("-----BEGIN PUBLIC KEY-----"),
    );
    const key = createPublicKey(pem);
    requireMatch(key.asymmetricKeyType === "ed25519");
    return key;
  });
  requireMatch(
    keys.length === 3 && Array.isArray(reviews) && reviews.length === 2,
  );
  distinct(
    keys.map((key) => digest(key.export({ format: "pem", type: "spki" }))),
  );
  const binding = {
    policySha256: digest(pins),
    evidenceSha256: digest(evidence),
  };
  for (const [i, { body, signature }] of reviews.entries()) {
    requireMatch(
      body.githubId === people[i] &&
        body.accountSha256 === pins.accounts[i] &&
        body.policySha256 === binding.policySha256 &&
        body.evidenceSha256 === binding.evidenceSha256,
    );
    signed(keys[i], "review", body, signature);
  }
  distinct([
    ...reviews.map((r) => r.body.sessionSha256),
    evidence.before.sessionSha256,
  ]);
  distinct(reviews.map((r) => r.body.eventSha256));
  const { body, signature } = archive;
  signed(keys[2], "audit", body, signature);
  const root = digest({ binding, reviews });
  requireMatch(
    body.appendSha256 === root &&
      body.readbackSha256 === root &&
      body.revocationSnapshotSha256 === pins.revocationSnapshotSha256 &&
      sha(body.revocationSnapshotSha256) &&
      body.revoked === false &&
      Number.isSafeInteger(body.checkedAtMs) &&
      body.checkedAtMs <= Date.now() &&
      body.checkedAtMs >= pins.notBeforeMs &&
      Date.now() < pins.expiresAtMs,
  );
}

function checkReader(pins, role, observation) {
  const expected = pins[role];
  requireMatch(
    observation.role === role &&
      observation.principalSha256 === expected.principalSha256 &&
      observation.accessSha256 === expected.accessSha256 &&
      sha(expected.accessSha256) &&
      observation.targetSha256 === pins.targetSha256 &&
      observation.elevated === false &&
      observation.canWrite === false &&
      observation.isolation === "repeatable read" &&
      observation.readOnly === true &&
      sha(observation.sessionSha256),
  );
}

function checkProfile(pins, phase, snapshot) {
  checkReader(pins, "catalog", snapshot);
  requireMatch(
    snapshot.profileSha256 === pins[phase] &&
      snapshot.sixAclRlsSha256 === pins.sixAclRlsSha256 &&
      snapshot.ledger === ledger &&
      snapshot.ledgerCount === 23 &&
      snapshot.admitted === false &&
      (phase === "before"
        ? snapshot.conflicts === null
        : snapshot.validatedLocalHold === true),
  );
}

// The observer is installed after the baseline. Preserve raw null vs zero.
function checkObservation(p, observation, installed) {
  checkReader(p, "observerReader", observation);
  const { view } = observation;
  requireMatch(
    sha(p.observerBindingSha256) &&
      view.bindingSha256 === p.observerBindingSha256 &&
      view.targetSha256 === p.targetSha256 &&
      view.readOnly === true &&
      view.rolesScoped === true &&
      view.worldInitialized === false &&
      view.worldVersion === null &&
      view.eventSequence === null &&
      view.simulationRows === 0 &&
      view.exactRuntimeAcl === installed &&
      view.state === (installed ? "INSTALLED" : "ABSENT") &&
      view.ticketState === (installed ? "EMPTY" : "ABSENT") &&
      view.ticketRows === (installed ? 0 : null) &&
      view.catalogSha256 ===
        (installed ? p.afterCatalogSha256 : p.beforeCatalogSha256) &&
      view.writerOid === p.writerOid &&
      view.readerOid === p.readerOid,
  );
}

// These are archived observations from the original protected runs. Never
// infer the actual action from a title shared with a non-executing plan.
function checkRun(expected, captured, observer) {
  const { os, confirmation, observedAtMs } = captured;
  const registration = {
    osCommit: expected.osCommit,
    dispatcherId: people[0],
    workflowPath: ".github/workflows/release-world-v2-schema.yml",
    authorizedManifestSha256: expected.authorizedManifestSha256,
  };
  const manifest = expected.authorizedManifestSha256;
  requireMatch(
    sha(manifest) &&
      expected.runId === os.run.id &&
      validateProtection(os.environment, os.branchPolicies, {
        environmentId: 29683682828,
      }) === expected.protection &&
      confirmation ===
        (observer ? "PROVISION_FIXED_H0_OBSERVER" : "IMPORT_WORLD_SEASON1_490"),
  );
  verifySeason1NativeRun(registration, os);
  verifySeason1NativeApproval(
    registration,
    os,
    manifest,
    (observer ? "Season 1 H0 observer installation " : "Season 1 490 import ") +
      manifest,
  );
  const created = Date.parse(os.run.created_at);
  requireMatch(
    Number.isSafeInteger(observedAtMs) &&
      created <= observedAtMs &&
      Number.isSafeInteger(expected.expiresAtMs) &&
      observedAtMs < expected.expiresAtMs,
  );
  if (observer)
    requireMatch(
      expected.expiresAtMs - created <= 900000 &&
        sha(expected.programSha256) &&
        os.approvals.length === 1 &&
        os.approvals[0].comment ===
          observerManifestReviewComment(expected.programSha256),
    );
  return created;
}

function compareRows(pins, observation, reference) {
  requireMatch(
    observation.releaseManifestSha256 === pins.importManifestSha256 &&
      observation.conversionManifestSha256 ===
        frozen.conversionManifestSha256 &&
      observation.dataSha256 === frozen.dataSha256 &&
      observation.seedFingerprint === frozen.seedFingerprint &&
      observation.worldVersion === "0" &&
      observation.eventSequence === "0" &&
      observation.admitted === false &&
      Array.isArray(observation.records) &&
      observation.records.length === 490,
  );
  const unmatched = new Map(reference);
  requireMatch(unmatched.size === 490);
  for (const pair of observation.records) {
    requireMatch(
      Array.isArray(pair) &&
        pair.length === 2 &&
        typeof pair[0] === "string" &&
        pair[0].trim() !== "" &&
        sha(pair[1]) &&
        unmatched.get(pair[0]) === pair[1],
    );
    unmatched.delete(pair[0]);
  }
  requireMatch(unmatched.size === 0);
}

function checkPost(p, e, reference, checkedAtMs, reviews) {
  checkProfile(p, "blocked", e.blocked);
  checkObservation(p, e.absent, false);
  checkObservation(p, e.enrolled, true);
  distinct([p.before, p.blocked, p.beforeCatalogSha256, p.afterCatalogSha256]);
  requireMatch(
    [p.writerOid, p.readerOid].every(
      (x) => Number.isInteger(x) && x > 0 && x <= 4294967295,
    ) &&
      p.writerOid !== p.readerOid &&
      e.acknowledgement === "RECEIVED" &&
      sha(p.executionSha256) &&
      e.executionSha256 === p.executionSha256 &&
      sha(p.installationManifestSha256) &&
      e.installationManifestSha256 === p.installationManifestSha256 &&
      sha(p.rowsSha256) &&
      reference instanceof Map &&
      digest([...reference]) === p.rowsSha256 &&
      isDeepStrictEqual(
        e.preImportHeapBytes,
        Object.fromEntries(heaps.map((name) => [name, 0])),
      ) &&
      p.observer.runId !== p.import.runId &&
      e.submissions === 1 &&
      e.outcome === "ORIGINAL_RECEIPT_OBSERVED" &&
      sha(p.installationReceiptSha256) &&
      e.installationReceiptSha256 === p.installationReceiptSha256 &&
      sha(p.importManifestSha256),
  );
  checkRun(p.observer, e.observer, true);
  const started = checkRun(p.import, e.import, false);
  requireMatch(
    e.observer.observedAtMs < started && e.import.observedAtMs <= checkedAtMs,
  );
  for (const role of ["source", "receipt"]) {
    checkReader(p, role, e[role]);
    compareRows(p, e[role], reference);
  }
  distinct([
    ...p.accounts,
    p.catalog.principalSha256,
    p.observerReader.principalSha256,
    p.source.principalSha256,
    p.receipt.principalSha256,
    p.publisherSha256,
    p.issuerSha256,
  ]);
  distinct([
    ...reviews.map((r) => r.body.sessionSha256),
    e.before.sessionSha256,
    e.absent.sessionSha256,
    e.enrolled.sessionSha256,
    e.blocked.sessionSha256,
    e.source.sessionSha256,
    e.receipt.sessionSha256,
  ]);
  const { batchId, writtenAt } = e.receipt;
  requireMatch(
    !("batchId" in e.source) &&
      !("writtenAt" in e.source) &&
      typeof batchId === "string" &&
      /^[A-Z][A-Z0-9]*(?:[_-][A-Z0-9]+)*$/u.test(batchId) &&
      batchId === p.reference &&
      typeof writtenAt === "string" &&
      /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/u.test(writtenAt) &&
      new Date(writtenAt).toISOString().slice(0, 23) ===
        writtenAt.slice(0, 23) &&
      writtenAt === p.originalWrittenAt &&
      Date.parse(writtenAt) >= e.import.observedAtMs &&
      Date.parse(writtenAt) <= checkedAtMs,
  );
}

// The reference for READBACK is the Map returned by readFrozen490Rows.
// No response from this function can advance a release, even on an exact match.
export function reviewSeason1DualEvidence(pins, packet, reference) {
  try {
    const { evidence: e, reviews, archive } = packet;
    requireMatch(
      Number.isSafeInteger(pins.notBeforeMs) &&
        Number.isSafeInteger(pins.expiresAtMs) &&
        Array.isArray(pins.accounts) &&
        pins.accounts.length === 2 &&
        sha(pins.scopeSha256) &&
        sha(pins.retentionPolicySha256) &&
        sha(pins.targetSha256) &&
        sha(pins.sixAclRlsSha256) &&
        e.projectRef === frozen.projectRef &&
        e.worldId === frozen.worldId &&
        commit(pins.worldCommit) &&
        e.worldCommit === pins.worldCommit &&
        commit(pins.osCommit) &&
        e.osCommit === pins.osCommit &&
        e.stage === pins.stage,
    );
    distinct([pins.before, pins.blocked]);
    distinct([
      ...pins.accounts,
      pins.catalog.principalSha256,
      pins.publisherSha256,
      pins.issuerSha256,
    ]);
    checkArchive(pins, e, reviews, archive);
    checkProfile(pins, "before", e.before);
    if (e.stage === "BEFORE") {
      requireMatch(
        isDeepStrictEqual(Object.keys(e).sort(), [
          "before",
          "osCommit",
          "projectRef",
          "stage",
          "worldCommit",
          "worldId",
        ]),
      );
      return hold("BASELINE_ONLY");
    }
    requireMatch(
      e.stage === "READBACK" && pins.observer.osCommit === pins.osCommit,
    );
    checkPost(pins, e, reference, archive.body.checkedAtMs, reviews);
    return hold("CROSS_CHECK_ONLY");
  } catch {
    return hold("UNVERIFIED");
  }
}
