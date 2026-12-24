// Ephemeral keys and synthetic observations only. No account or archive access.
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import test from "node:test";
import { season1ReviewFixture } from "./fixtures/world-v2-season1-490-evidence.mjs";
import { reviewSeason1DualEvidence } from "./review-season1-dual-evidence.mjs";
import { forward490Canonical as canonical } from "./season1-490-forward.mjs";
import { observerManifestReviewComment } from "./season1-h0-observer-approval.mjs";
import { season1SimulationSource as frozen } from "./world-v2-season1-490-install-review.mjs";

const digest = (x) => createHash("sha256").update(canonical(x)).digest("hex");
const keys = Array.from({ length: 3 }, () => generateKeyPairSync("ed25519"));
const publicKeys = keys.map(({ publicKey }) =>
  publicKey.export({ format: "pem", type: "spki" }),
);
const reference = new Map(
  Array.from({ length: 490 }, (_, i) => [
    "fixture-" + Math.floor(i / 7) + ":" + (i % 7),
    digest(i),
  ]),
);
const now = Date.now();
const worldCommit = "a".repeat(40);
const { os, manifest } = season1ReviewFixture(undefined, {
  candidate: { sourceCommit: worldCommit, steps: [] },
  candidateSha256: digest("fixture"),
});

function run(observer) {
  const captured = structuredClone(os);
  const started = now - (observer ? 200000 : 100000);
  const sha = digest(observer ? "intent" : "manifest");
  captured.run.id += observer ? 0 : 1;
  captured.run.actor.id = captured.run.triggering_actor.id = 134145263;
  captured.run.created_at = new Date(started).toISOString();
  captured.run.display_title =
    (observer ? "Season 1 H0 observer installation " : "Season 1 490 import ") +
    sha;
  if (observer)
    captured.approvals[0].comment = observerManifestReviewComment(
      digest("program"),
    );
  return [
    {
      osCommit: os.mainCommit,
      runId: captured.run.id,
      protection: manifest.protection,
      authorizedManifestSha256: sha,
      expiresAtMs: started + 900000,
      ...(observer ? { programSha256: digest("program") } : {}),
    },
    {
      os: captured,
      observedAtMs: started + 5000,
      confirmation: observer
        ? "PROVISION_FIXED_H0_OBSERVER"
        : "IMPORT_WORLD_SEASON1_490",
    },
  ];
}

function fixture(stage = "READBACK") {
  const p = {
    stage,
    worldCommit,
    osCommit: os.mainCommit,
    scopeSha256: digest("scope"),
    targetSha256: digest("target"),
    sixAclRlsSha256: digest("grants and policies"),
    before: digest("before"),
    blocked: digest("blocked"),
    issuerSha256: digest("issuer"),
    publisherSha256: digest("publisher"),
    accounts: [digest("first"), digest("second")],
    reviewerKeys: publicKeys.slice(0, 2),
    auditKey: publicKeys[2],
    retentionPolicySha256: digest("policy"),
    revocationSnapshotSha256: digest("status"),
    notBeforeMs: now - 300000,
    expiresAtMs: now + 300000,
  };
  function read(role, session = role) {
    p[role] = {
      principalSha256: digest(role),
      accessSha256: digest(role + " scope"),
    };
    return {
      role,
      ...p[role],
      targetSha256: p.targetSha256,
      sessionSha256: digest(session),
      elevated: false,
      canWrite: false,
      isolation: "repeatable read",
      readOnly: true,
    };
  }
  const profile = {
    sixAclRlsSha256: p.sixAclRlsSha256,
    admitted: false,
    ledgerCount: 23,
    ledger: "530cc4522fe42567d2308f7b514c62c40baf2c076b5171b68d0073cc0af9ed43",
  };
  const e = {
    stage,
    projectRef: frozen.projectRef,
    worldId: frozen.worldId,
    worldCommit,
    osCommit: p.osCommit,
    before: {
      ...read("catalog", "pre"),
      ...profile,
      profileSha256: p.before,
      conflicts: null,
    },
  };
  if (stage === "BEFORE") return { p, e };

  [p.observer, e.observer] = run(true);
  [p.import, e.import] = run(false);
  Object.assign(p, {
    writerOid: 101,
    readerOid: 102,
    observerBindingSha256: digest("binding"),
    beforeCatalogSha256: digest("without companion"),
    afterCatalogSha256: digest("with companion"),
    installationReceiptSha256: digest("installation"),
    installationManifestSha256: digest("install manifest"),
    executionSha256: digest("execution"),
    importManifestSha256: digest("world release"),
    reference: "SYNTHETIC_1",
    rowsSha256: digest([...reference]),
    originalWrittenAt: new Date(now - 50000).toISOString().replace("Z", "123Z"),
  });
  e.absent = {
    ...read("observerReader", "absent"),
    view: {
      bindingSha256: p.observerBindingSha256,
      targetSha256: p.targetSha256,
      readOnly: true,
      rolesScoped: true,
      worldInitialized: false,
      worldVersion: null,
      eventSequence: null,
      simulationRows: 0,
      exactRuntimeAcl: false,
      state: "ABSENT",
      ticketState: "ABSENT",
      ticketRows: null,
      writerOid: p.writerOid,
      readerOid: p.readerOid,
      catalogSha256: p.beforeCatalogSha256,
    },
  };
  e.enrolled = {
    ...read("observerReader", "enrolled"),
    view: {
      ...e.absent.view,
      exactRuntimeAcl: true,
      state: "INSTALLED",
      ticketState: "EMPTY",
      ticketRows: 0,
      catalogSha256: p.afterCatalogSha256,
    },
  };
  e.blocked = {
    ...read("catalog", "held"),
    ...profile,
    profileSha256: p.blocked,
    validatedLocalHold: true,
  };
  e.preImportHeapBytes = Object.fromEntries(
    [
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
    ].map((name) => [name, 0]),
  );
  e.installationReceiptSha256 = p.installationReceiptSha256;
  e.installationManifestSha256 = p.installationManifestSha256;
  e.executionSha256 = p.executionSha256;
  e.submissions = 1;
  e.acknowledgement = "RECEIVED";
  e.outcome = "ORIGINAL_RECEIPT_OBSERVED";
  const shared = {
    releaseManifestSha256: p.importManifestSha256,
    conversionManifestSha256: frozen.conversionManifestSha256,
    dataSha256: frozen.dataSha256,
    seedFingerprint: frozen.seedFingerprint,
    worldVersion: "0",
    eventSequence: "0",
    admitted: false,
  };
  e.source = {
    ...read("source"),
    ...shared,
    records: [...reference].reverse(),
  };
  e.receipt = {
    ...read("receipt"),
    ...shared,
    records: [...reference],
    batchId: p.reference,
    writtenAt: p.originalWrittenAt,
  };
  return { p, e };
}

function seal({ p, e }, edit = () => {}) {
  function envelope(i, purpose, body) {
    const bytes = Buffer.from(
      "EconMindOS/dual-review-only/v1/" + purpose + "\n" + canonical(body),
    );
    return {
      body,
      signature: sign(null, bytes, keys[i].privateKey).toString("base64url"),
    };
  }
  const binding = { policySha256: digest(p), evidenceSha256: digest(e) };
  const people = [134145263, 258837680].map((githubId, i) => ({
    ...binding,
    githubId,
    accountSha256: p.accounts[i],
    sessionSha256: digest("session" + i),
    eventSha256: digest("event" + i),
  }));
  const audit = {
    checkedAtMs: now,
    revoked: false,
    revocationSnapshotSha256: digest("status"),
  };
  edit(people, audit);
  const reviews = people.map((body, i) => envelope(i, "review", body));
  const root = digest({ binding, reviews });
  return {
    evidence: e,
    reviews,
    archive: envelope(2, "audit", {
      appendSha256: root,
      readbackSha256: root,
      ...audit,
    }),
  };
}

const closed = { decision: "HOLD", comparison: "UNVERIFIED" };
for (const [stage, comparison] of [
  ["BEFORE", "BASELINE_ONLY"],
  ["READBACK", "CROSS_CHECK_ONLY"],
]) {
  test("synthetic " + stage + " can only report a comparison", () => {
    const f = fixture(stage);
    assert.deepEqual(
      reviewSeason1DualEvidence(
        f.p,
        seal(f),
        stage === "BEFORE" ? undefined : reference,
      ),
      { decision: "HOLD", comparison },
    );
  });
}

// Sign AFTER each change so these exercise semantic checks independently of signatures.
for (const [name, change] of Object.entries({
  "wrong project": ({ e }) => (e.projectRef = "synthetic-other"),
  "missing protected execution": ({ e }) => delete e.executionSha256,
  "missing installation evidence": ({ e }) =>
    delete e.installationReceiptSha256,
  "wrong issuer or publisher separation": ({ p }) =>
    (p.publisherSha256 = p.issuerSha256),
  "same reader and publisher": ({ p, e }) =>
    (p.receipt.principalSha256 = e.receipt.principalSha256 = p.publisherSha256),
  "observer at a different OID": ({ e }) => e.enrolled.view.readerOid++,
  "wrong source version": ({ e }) => (e.worldCommit = "f".repeat(40)),
  "wrong target": ({ e }) => (e.receipt.targetSha256 = digest("other")),
  "same account": ({ p }) => (p.accounts[1] = p.accounts[0]),
  "administrator using a read-only transaction": ({ e }) =>
    (e.before.elevated = true),
  "drifted role scope": ({ e }) => (e.source.accessSha256 = digest("other")),
  "combined readers": ({ p, e }) =>
    (p.source.principalSha256 = e.source.principalSha256 =
      p.receipt.principalSha256),
  "session reuse": ({ e }) =>
    (e.source.sessionSha256 = e.receipt.sessionSha256),
  "wrong before profile": ({ e }) =>
    (e.before.profileSha256 = e.blocked.profileSha256),
  "changed ACL or RLS": ({ e }) =>
    (e.blocked.sixAclRlsSha256 = digest("drift")),
  "wrong ledger": ({ e }) => (e.before.ledgerCount = 22),
  "missing hold": ({ e }) => (e.blocked.validatedLocalHold = false),
  "zero rows with heap pages": ({ e }) =>
    (e.preImportHeapBytes.financial_posting_batch = 8192),
  "absent mapped to empty": ({ e }) => (e.absent.view.ticketRows = 0),
  "plan with installation title": ({ e }) =>
    (e.observer.confirmation = "PLAN_WORLD_SEASON1_H0_OBSERVER"),
  "mismatched run": ({ e }) => e.import.os.run.id++,
  rerun: ({ e }) => e.import.os.run.run_attempt++,
  "missing approval": ({ e }) => (e.import.os.approvals = []),
  "expired observer": ({ p }) => (p.observer.expiresAtMs = now - 250000),
  "wrong action actor": ({ e }) =>
    (e.import.os.run.triggering_actor.id = 258837680),
  "unprotected environment": ({ e }) =>
    (e.import.os.environment.can_admins_bypass = true),
  "wrong approval comment": ({ e }) =>
    (e.observer.os.approvals[0].comment = "other"),
  "wrong reviewer": ({ e }) => (e.import.os.approvals[0].user.id = 134145263),
  "readback with missing row": ({ e }) => e.source.records.pop(),
  "duplicate replacing a row": ({ e }) =>
    (e.receipt.records[0] = e.receipt.records[1]),
  "wrong digest": ({ e }) => (e.source.records[0][1] = digest("wrong")),
  "wrong batch": ({ e }) => (e.receipt.batchId = "SYNTHETIC_2"),
  "receipt field on source": ({ e }) =>
    (e.source.writtenAt = e.receipt.writtenAt),
  "different database time": ({ e }) =>
    (e.receipt.writtenAt = e.receipt.writtenAt.replace("123Z", "124Z")),
  "unknown acknowledgement": ({ e }) => (e.acknowledgement = "UNKNOWN"),
  "second submission": ({ e }) => e.submissions++,
}))
  test("reject " + name, () => {
    const f = fixture();
    change(f);
    assert.deepEqual(
      reviewSeason1DualEvidence(f.p, seal(f), reference),
      closed,
    );
  });

for (const [name, edit] of Object.entries({
  "different human": (people) => (people[0].githubId = 7),
  "one human twice": (people) => (people[1].githubId = people[0].githubId),
  "shared session": (people) =>
    (people[1].sessionSha256 = people[0].sessionSha256),
  "revoked access": (_, audit) => (audit.revoked = true),
  "different revocation snapshot": (_, audit) =>
    (audit.revocationSnapshotSha256 = digest("other")),
  "stale audit": (_, audit) => (audit.checkedAtMs = now - 600000),
  "unmatched archive": (_, audit) => (audit.readbackSha256 = digest("other")),
}))
  test("reject " + name, () => {
    const f = fixture("BEFORE");
    assert.deepEqual(reviewSeason1DualEvidence(f.p, seal(f, edit)), closed);
  });

test("no enrollment, missing signatures or post-signature changes stay closed", () => {
  assert.deepEqual(reviewSeason1DualEvidence(), closed);
  const f = fixture("BEFORE");
  const signed = seal(f);
  assert.deepEqual(
    reviewSeason1DualEvidence(f.p, { ...signed, archive: null }),
    closed,
  );
  signed.reviews[0].signature = signed.reviews[1].signature;
  assert.deepEqual(reviewSeason1DualEvidence(f.p, signed), closed);
  const changed = seal(f);
  changed.reviews[0].body.eventSha256 = digest("another event");
  assert.deepEqual(reviewSeason1DualEvidence(f.p, changed), closed);
});

test("reference must come from the independently pinned package", () => {
  const f = fixture();
  const signed = seal(f);
  assert.deepEqual(reviewSeason1DualEvidence(f.p, signed), closed);
  const changed = new Map(reference);
  changed.set(reference.keys().next().value, digest("other"));
  assert.deepEqual(reviewSeason1DualEvidence(f.p, signed, changed), closed);
});

test("a shared key cannot supply both checks or audit its own review", () => {
  const f = fixture("BEFORE");
  const signed = seal(f);
  signed.archive.signature = signed.reviews[1].signature;
  assert.deepEqual(reviewSeason1DualEvidence(f.p, signed), closed);
  for (const i of [1, 2]) {
    const original = keys[i];
    try {
      keys[i] = keys[0];
      const duplicate = fixture("BEFORE");
      if (i === 1) duplicate.p.reviewerKeys[1] = publicKeys[0];
      else duplicate.p.auditKey = publicKeys[0];
      assert.deepEqual(
        reviewSeason1DualEvidence(duplicate.p, seal(duplicate)),
        closed,
      );
    } finally {
      keys[i] = original;
    }
  }
});
