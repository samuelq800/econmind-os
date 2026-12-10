/** Synthetic GitHub and transport evidence for the loopback scoped-owner test. */
import { season1H0ObserverWorldSource as source } from "../season1-490-verified-world-source.mjs";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { validateProtection } from "../check-world-v2-season1-install-protection.mjs";
import { forward490Canonical as canonical } from "../season1-490-forward.mjs";
import { season1SimulationSource as fixed } from "../world-v2-season1-490-install-review.mjs";
import { h0ObserverOwnerCredentialDomain } from "../world-v2-managed-registrar.mjs";
import {
  observerOwnerRunSha256,
  observerPrerequisiteIntent,
} from "../season1-h0-observer-approval.mjs";
import {
  observerInstallSigningBytes,
  observerOwnerPurpose,
} from "../season1-h0-observer.mjs";
import { season1ReviewFixture } from "./world-v2-season1-490-evidence.mjs";

const hash = (value) => createHash("sha256").update(value).digest("hex");

export function observerOwnerFixture(worldRoot) {
  const repo = "/repos/samuelq800/econmind-os-world-simulation";
  const bytes = (file) => readFileSync(path.join(worldRoot, file));
  const native = season1ReviewFixture(worldRoot, {
    candidate: { ...fixed, sourceCommit: "1".repeat(40), steps: [] },
    candidateSha256: hash("isolated only"),
  });
  const { os, world } = native;
  os.run.created_at = new Date(Date.now() - 1000).toISOString();
  const protection = validateProtection(os.environment, os.branchPolicies, {
    environmentId: os.environment.id,
  });
  const { head, merge, pull, checks } = source;
  const route = repo + "/pulls/" + pull;
  const files = Object.fromEntries(
    [
      ".github/workflows/season1-fixed-h0-review.yml",
      "database/proposals/season1-h0-observer/install.sql",
      "tests/support/season1-fixed-h0-observer-fixture.mjs",
      "tests/support/season1-fixed-h0-companion-fixture.mjs",
      "tests/support/season1-fixed-h0-postgres.mjs",
    ].map((name) => [name, hash(bytes(name))]),
  );
  const sourceScopeSha256 = hash(canonical({ head, files, checks }));
  const review = {
    ...world.reviews[0],
    id: source.reviewId,
    commit_id: head,
    body: `Season1-H0-Observer-SHA256: ${sourceScopeSha256}`,
  };
  const registration = {
    ...native.registration,
    companion: { pull: 236, merge: source.base },
    observer: { source },
  };
  const tree = { sha: source.tree };
  const evidence = new Map([
    [
      route,
      {
        ...world.pull,
        number: pull,
        base: { ...world.pull.base, sha: source.base },
        head: { ...world.pull.head, sha: head },
        merge_commit_sha: merge,
      },
    ],
    [route + "/reviews?per_page=100", [review]],
    [
      repo + `/commits/${head}/check-runs?filter=latest&per_page=100`,
      {
        total_count: checks.length,
        check_runs: checks.map((name) => ({
          ...world.checks[0],
          name,
          head_sha: head,
        })),
      },
    ],
    [repo + `/git/commits/${head}`, { sha: head, tree }],
    [
      repo + `/git/commits/${merge}`,
      { sha: merge, tree, parents: [{ sha: source.base }, { sha: head }] },
    ],
    [
      repo + `/compare/${merge}...main`,
      { merge_base_commit: { sha: merge }, status: "identical" },
    ],
    [
      repo + `/collaborators/${review.user.login}/permission`,
      world.reviewerPermission,
    ],
    [repo + `/issues/${pull}/timeline?per_page=100`, world.timeline],
    ...Object.keys(files).map((file) => [
      repo + `/contents/${file}?ref=${merge}`,
      {
        path: file,
        encoding: "base64",
        content: bytes(file).toString("base64"),
      },
    ]),
  ]);
  const attestor = generateKeyPairSync("ed25519");
  const policy = {
    projectRef: fixed.projectRef,
    database: fixed.database,
    endpoint: `https://api.supabase.com/v1/projects/${fixed.projectRef}/database/query`,
    registrarLogin: "postgres",
    principalId: "SCOPED_OWNER_FIXTURE",
    credentialRef: "SCOPED_OWNER_FIXTURE_ONLY",
    databaseSessionEvidenceSha256: hash("isolated PG17 fixture session"),
    attestorPublicKeyPem: attestor.publicKey.export({
      type: "spki",
      format: "pem",
    }),
  };
  registration.executorPolicySha256 = hash(canonical(policy));
  const approvedInstallerRunSha256 = observerOwnerRunSha256(
    registration,
    os,
    protection,
  );

  return {
    protection,
    approvedInstallerRunSha256,
    reviewedWorldMerge: merge,
    sourceScopeSha256,
    signingContext(scoped) {
      return structuredClone({
        registration: { ...registration, observerOwner: scoped },
        os,
      });
    },
    options(scoped, signed, request, credentialOverrides = {}, dispatch) {
      const manifestSha256 = hash(observerInstallSigningBytes(signed.manifest));
      const reg = {
        ...(dispatch?.registration ?? registration),
        observerOwner: scoped,
      };
      const nativeOs = dispatch?.os ?? os;
      const intent = observerPrerequisiteIntent(
        reg,
        signed.manifest.expiresAt,
        protection,
      );
      // In the PG test the run already exists at allocation. Do not rewrite it.
      const run = dispatch
        ? nativeOs.run
        : {
            ...nativeOs.run,
            display_title: "Season 1 H0 observer installation " + intent,
          };
      if (dispatch) assert.equal(reg.authorizedManifestSha256, intent);
      const approval = {
        state: "approved",
        user: nativeOs.approvals[0].user,
        environments: [
          { id: nativeOs.environment.id, name: nativeOs.environment.name },
        ],
        comment: "Season1-H0-Observer-Manifest-SHA256: " + manifestSha256,
      };
      const bearer = "sbp_fc" + "disposable_owner_fixture_only";
      const claims = {
        schemaVersion: "season1-h0-observer-owner-credential-v1",
        purpose: observerOwnerPurpose,
        protection,
        approvedInstallerRunSha256: scoped.approvedInstallerRunSha256,
        registrarOid: scoped.registrarOid,
        ownerBypassRls: true,
        systemFingerprintDelegable: false,
        projectRefs: [fixed.projectRef],
        scopes: ["database_write"],
        principalId: policy.principalId,
        credentialRef: policy.credentialRef,
        databaseSessionEvidenceSha256: policy.databaseSessionEvidenceSha256,
        registrarLogin: policy.registrarLogin,
        sessionRoleReset: true,
        superuser: false,
        topLevelTransactionVerified: true,
        runId: String(run.id),
        runAttempt: 1,
        targetSha256: scoped.targetSha256,
        manifestSha256,
        programSha256: signed.manifest.programSha256,
        issuedAt: new Date(Date.now() - 1000).toISOString(),
        expiresAt: signed.manifest.expiresAt,
        ...credentialOverrides,
      };
      return {
        signed,
        registration: { ...reg, authorizedManifestSha256: intent },
        os: { ...nativeOs, run, approvals: [approval] },
        get: async (url) => {
          assert(evidence.has(url), url);
          return evidence.get(url);
        },
        managed: { policy },
        acquireCredential: async () => ({
          evidence: claims,
          bearer,
          signature: sign(
            null,
            Buffer.from(
              h0ObserverOwnerCredentialDomain +
                canonical(claims) +
                "\n" +
                bearer,
            ),
            attestor.privateKey,
          ).toString("base64url"),
        }),
        request,
      };
    },
  };
}
