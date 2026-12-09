/** Isolated OS CLI contract. The Management API and independent observations are fixtures. */
import { season1H0ObserverWorldSource } from "./season1-490-verified-world-source.mjs";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { runSeason1ReleaseCli } from "./run-world-v2-season1-490.mjs";
import { season1ReviewFixture } from "./fixtures/world-v2-season1-490-evidence.mjs";
import { h0ManagedProfile } from "./run-world-v2-season1-h0-managed-enrollment.mjs";
import { h0ManagedCredentialDomain } from "./world-v2-managed-registrar.mjs";
import { forward490Canonical as canonical } from "./season1-490-forward.mjs";
import {
  season1H0PackSha256,
  season1H0WorldProposal as h0,
} from "./world-v2-season1-fixed-h0.mjs";
import { season1SimulationSource as fixed } from "./world-v2-season1-490-install-review.mjs";

export async function runManagedH0CliFixture(worldPath, pg) {
  const worldRoot = path.resolve(worldPath);
  const worldRepo = "/repos/samuelq800/econmind-os-world-simulation";
  const osRepo = "/repos/samuelq800/econmind-os";
  const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
  const issuer = generateKeyPairSync("ed25519");
  const attestor = generateKeyPairSync("ed25519");
  const publicPem = ({ publicKey }) =>
    publicKey.export({ type: "spki", format: "pem" });
  const signed = (bytes, key) =>
    sign(null, Buffer.from(bytes), key.privateKey).toString("base64url");
  const bearer = "sbp_fc" + "isolated_test_value_".repeat(2);
  const worldBase = "68bc31c47013c1c5cfb3da7df679a7872ec38917";
  const compilerPath = "scripts/season1-fixed-h0-enrollment.mjs";
  const proposalPath = "database/proposals/season1-fixed-h0-initialization.sql";
  const local = (file) => readFileSync(path.join(worldRoot, file));
  const compiler = await import(
    pathToFileURL(path.join(worldRoot, compilerPath))
  );
  const pins = Object.fromEntries(
    [
      "database/proposals/season1-fixed-h0-enrollment-companion.sql",
      compilerPath,
    ].map((file) => [file, hash(local(file))]),
  );
  const native = season1ReviewFixture(worldRoot, {
    candidate: { ...fixed, sourceCommit: worldBase, steps: [] },
    candidateSha256: hash("fixture"),
  });
  const companion = {
    pull: pg ? 236 : 998,
    head: "1".repeat(40),
    merge: pg ? season1H0ObserverWorldSource.base : "2".repeat(40),
    reviewId: 345,
    reviewerId: native.registration.worldReviewerId,
    reviewerLogin: "Lagesan",
    checks: ["H0 companion isolated"],
  };
  const observerSource = pg && season1H0ObserverWorldSource;
  const observerFiles = [
    ".github/workflows/season1-fixed-h0-review.yml",
    "database/proposals/season1-h0-observer/install.sql",
    "tests/support/season1-fixed-h0-observer-fixture.mjs",
    "tests/support/season1-fixed-h0-companion-fixture.mjs",
    "tests/support/season1-fixed-h0-postgres.mjs",
  ];
  const observerTransport = {
    mode: "direct",
    host: fixed.tlsHost,
    port: "5432",
    projectRef: fixed.projectRef,
    database: fixed.database,
  };
  const scopeSha256 = hash(
    canonical({ head: companion.head, files: pins, checks: companion.checks }),
  );
  const workflow = native.registration.workflowPath;
  const policy = {
    projectRef: fixed.projectRef,
    database: fixed.database,
    endpoint: `https://api.supabase.com/v1/projects/${fixed.projectRef}/database/query`,
    registrarLogin: "postgres",
    principalId: "FIXTURE_REGISTRAR",
    credentialRef: "FIXTURE_ONLY",
    databaseSessionEvidenceSha256: hash("fixture database evidence"),
    attestorPublicKeyPem: publicPem(attestor),
  };
  const pair = {
    targetSha256: pg?.targetSha256 ?? hash("fixture target"),
    registrar: { name: "postgres", oid: pg?.registrarOid ?? 100 },
    writer: {
      name: "world_v2_season1_h0_writer",
      oid: pg?.writerOid ?? 101,
      bindingSha256: hash("fixture writer"),
    },
    reader: {
      name: "world_v2_season1_h0_reader",
      oid: pg?.readerOid ?? 102,
      bindingSha256: hash("fixture reader"),
    },
    issuerPublicKeyPem: publicPem(issuer),
  };
  const registration = {
    ...native.registration,
    companion,
    enrollment: pair,
    observerBindingSha256:
      pg?.bindingSha256 ?? hash("fixture independent observer"),
    beforeCatalogSha256: pg?.beforeCatalogSha256 ?? hash("fixture absent"),
    afterCatalogSha256: pg?.afterCatalogSha256 ?? hash("fixture installed"),
    ...(pg && {
      observer: {
        name: "world_v2_season1_h0_observer",
        oid: pg.observerOid,
        prerequisiteManifestSha256: pg.prerequisiteManifestSha256,
        routineDefinitionsSha256: pg.routineDefinitionsSha256,
        source: observerSource,
        transport: observerTransport,
      },
    }),
    executorPolicySha256: hash(canonical(policy)),
  };
  const release = {
    profile: h0ManagedProfile,
    registration,
    managed: { policy },
  };
  const issuedAt = new Date(Date.now() - 1000).toISOString();
  const expiresAt = new Date(Date.now() + 120_000).toISOString();
  const purpose = "ENROLL_FIXED_SEASON1_H0_EXECUTE_ONLY";
  const compilerInputs = (approvedRegistrarRunSha256) => ({
    proposal: local(proposalPath),
    baseline: local(fixed.baselinePath),
    expiresAt,
    registration: {
      ...pair,
      composerSha256: pins[compilerPath],
      authorizationContext: {
        forwardReviewedMerge: companion.merge,
        approvedRegistrarRunSha256,
      },
    },
  });
  const initial = compiler.prepareSeason1H0EnrollmentAuthorization(
    compilerInputs(hash("draft assembly only")),
  );
  const manifest = {
    purpose,
    osCommit: native.os.mainCommit,
    environmentId: native.os.environment.id,
    protection: native.manifest.protection,
    worldMerge: companion.merge,
    scopeSha256,
    projectRef: fixed.projectRef,
    targetSha256: pair.targetSha256,
    registrar: pair.registrar,
    writer: pair.writer,
    reader: pair.reader,
    observerBindingSha256: registration.observerBindingSha256,
    ...(pg && {
      observer: {
        oid: pg.observerOid,
        prerequisiteManifestSha256: pg.prerequisiteManifestSha256,
        routineDefinitionsSha256: pg.routineDefinitionsSha256,
        transport: observerTransport,
        sourceMerge: observerSource.merge,
        sourceReviewId: observerSource.reviewId,
      },
    }),
    beforeCatalogSha256: registration.beforeCatalogSha256,
    afterCatalogSha256: registration.afterCatalogSha256,
    executorPolicySha256: registration.executorPolicySha256,
    programSha256: initial.transactionSqlSha256,
    expiresAt,
  };
  const manifestSha256 = hash(canonical(manifest));
  const runId = String(native.os.run.id);
  const approvedRegistrarRunSha256 = hash(
    canonical({
      runId,
      runAttempt: 1,
      environmentId: manifest.environmentId,
      protection: manifest.protection,
      osCommit: manifest.osCommit,
      dispatcherId: registration.dispatcherId,
      reviewerId: 258837680,
      manifestSha256,
    }),
  );
  const authorizedInputs = compilerInputs(approvedRegistrarRunSha256);
  const authorization =
    compiler.prepareSeason1H0EnrollmentAuthorization(authorizedInputs);
  assert.equal(
    authorization.transactionSqlSha256,
    initial.transactionSqlSha256,
  );
  const bundle = {
    manifest,
    enrollment: {
      authorization,
      signature: signed(
        compiler.season1H0EnrollmentSigningBytes(authorization),
        issuer,
      ),
    },
  };
  const exactProgram = compiler.authorizeSeason1H0EnrollmentSql(
    authorizedInputs,
    bundle.enrollment,
  );
  const credential = {
    schemaVersion: "season1-h0-management-credential-v1",
    purpose,
    protection: manifest.protection,
    writerBindingSha256: pair.writer.bindingSha256,
    readerBindingSha256: pair.reader.bindingSha256,
    approvedRegistrarRunSha256,
    projectRefs: [fixed.projectRef],
    scopes: ["database_write"],
    principalId: policy.principalId,
    credentialRef: policy.credentialRef,
    databaseSessionEvidenceSha256: policy.databaseSessionEvidenceSha256,
    registrarLogin: "postgres",
    sessionRoleReset: true,
    superuser: false,
    topLevelTransactionVerified: true,
    runId,
    runAttempt: 1,
    targetSha256: pair.targetSha256,
    manifestSha256,
    programSha256: manifest.programSha256,
    issuedAt,
    expiresAt,
  };
  const world = native.world;
  const mergeTime = "2026-12-03T12:05:00Z";
  const reviewTime = "2026-12-03T12:04:00Z";
  const tree = { sha: "8".repeat(40) };
  const bytes = (file) => ({
    path: file,
    encoding: "base64",
    content: local(file).toString("base64"),
  });
  const responses = new Map([
    [osRepo + "/environments/supabase-production", native.os.environment],
    [
      osRepo +
        "/environments/supabase-production/deployment-branch-policies?per_page=100",
      native.os.branchPolicies,
    ],
    [osRepo + "/branches/main", { commit: { sha: native.os.mainCommit } }],
    [
      osRepo + `/actions/runs/${runId}`,
      {
        ...native.os.run,
        display_title: `Season 1 H0 companion enrollment ${manifestSha256}`,
      },
    ],
    [osRepo + `/actions/runs/${runId}/approvals`, native.os.approvals],
    [
      worldRepo + "/branches/main",
      { name: "main", commit: { sha: companion.merge } },
    ],
    [
      worldRepo + `/compare/${worldBase}...main`,
      {
        ...world.mergeOnMain,
        status: "ahead",
        commits: [{ sha: companion.merge }],
      },
    ],
    [
      worldRepo + `/collaborators/${companion.reviewerLogin}/permission`,
      world.reviewerPermission,
    ],
    [worldRepo + `/pulls/${world.pull.number}`, world.pull],
    [
      worldRepo + `/pulls/${world.pull.number}/reviews?per_page=100`,
      world.reviews,
    ],
    [
      worldRepo + `/issues/${world.pull.number}/timeline?per_page=100`,
      world.timeline,
    ],
    [
      worldRepo + `/contents/${world.scope.path}?ref=${world.pull.head.sha}`,
      world.scope,
    ],
    [
      worldRepo + `/commits/${world.pull.head.sha}/check-runs?per_page=100`,
      { check_runs: world.checks },
    ],
    [worldRepo + `/git/commits/${world.pull.head.sha}`, world.headCommit],
    [worldRepo + `/git/commits/${worldBase}`, world.finalCommit],
    [
      worldRepo +
        `/compare/${world.governance.base_commit.sha}...${world.pull.head.sha}`,
      world.governance,
    ],
    [worldRepo + "/pulls/222", world.history],
    [worldRepo + "/pulls/222/reviews?per_page=100", world.historicalReviews],
  ]);
  function proposal(candidate, line, files, parents) {
    const sourceTree = candidate.tree ? { sha: candidate.tree } : tree;
    const reviewer = {
      id: candidate.reviewerId,
      login: companion.reviewerLogin,
    };
    responses.set(worldRepo + `/pulls/${candidate.pull}`, {
      ...world.pull,
      number: candidate.pull,
      base: { ...world.pull.base, sha: parents[0] },
      head: { ...world.pull.head, sha: candidate.head },
      merge_commit_sha: candidate.merge,
      merged_at: mergeTime,
    });
    responses.set(worldRepo + `/pulls/${candidate.pull}/reviews?per_page=100`, [
      {
        id: candidate.reviewId,
        user: reviewer,
        commit_id: candidate.head,
        state: "APPROVED",
        submitted_at: reviewTime,
        body: line,
        author_association: "COLLABORATOR",
      },
    ]);
    responses.set(
      worldRepo + `/issues/${candidate.pull}/timeline?per_page=100`,
      world.timeline,
    );
    const check_runs = candidate.checks.map((name) => ({
      name,
      head_sha: candidate.head,
      app: { slug: "github-actions" },
      status: "completed",
      conclusion: "success",
      completed_at: "2026-12-03T12:03:00Z",
    }));
    responses.set(
      worldRepo +
        `/commits/${candidate.head}/check-runs?filter=latest&per_page=100`,
      { total_count: check_runs.length, check_runs },
    );
    responses.set(worldRepo + `/git/commits/${candidate.head}`, {
      sha: candidate.head,
      tree: sourceTree,
    });
    responses.set(worldRepo + `/git/commits/${candidate.merge}`, {
      sha: candidate.merge,
      tree: sourceTree,
      parents: parents.map((sha) => ({ sha })),
    });
    responses.set(worldRepo + `/compare/${candidate.merge}...main`, {
      status: "ahead",
      merge_base_commit: { sha: candidate.merge },
    });
    for (const file of files)
      responses.set(
        worldRepo + `/contents/${file}?ref=${candidate.merge}`,
        bytes(file),
      );
  }
  proposal(
    {
      pull: h0.h0ProposalPull,
      head: h0.h0ProposalHead,
      merge: h0.h0ProposalMerge,
      reviewerId: h0.h0ProposalReviewer,
      reviewId: h0.h0ProposalReview,
      checks: h0.h0ProposalChecks,
    },
    `Season1-H0-Pack-SHA256: ${season1H0PackSha256}`,
    [proposalPath],
    [worldBase, h0.h0ProposalHead],
  );
  proposal(
    companion,
    `Season1-H0-Companion-SHA256: ${scopeSha256}`,
    Object.keys(pins),
    [h0.h0ProposalMerge, companion.head],
  );
  responses.set(worldRepo + `/issues/${companion.pull}/timeline?per_page=100`, [
    {
      ...world.timeline[0],
      created_at: "2026-12-03T11:00:00Z",
    },
  ]);

  if (pg) {
    responses.set(worldRepo + "/branches/main", {
      name: "main",
      commit: { sha: observerSource.merge },
    });
    responses.set(worldRepo + `/compare/${worldBase}...main`, {
      ...world.mergeOnMain,
      status: "ahead",
      commits: [{ sha: observerSource.merge }],
    });
    const digest = hash(
      canonical({
        head: observerSource.head,
        files: Object.fromEntries(
          observerFiles.map((file) => [file, hash(local(file))]),
        ),
        checks: observerSource.checks,
      }),
    );
    proposal(
      observerSource,
      `Season1-H0-Observer-SHA256: ${digest}`,
      observerFiles,
      [companion.merge, observerSource.head],
    );
    responses.set(
      worldRepo + `/issues/${observerSource.pull}/timeline?per_page=100`,
      responses.get(
        worldRepo + `/issues/${companion.pull}/timeline?per_page=100`,
      ),
    );
  }

  function scenario({
    first = "ABSENT",
    next = "INSTALLED",
    lost = false,
    credentialOverride = {},
    overrides = {},
    changedResponse,
  } = {}) {
    const env = {
      GITHUB_REPOSITORY: "samuelq800/econmind-os",
      GITHUB_REF: "refs/heads/main",
      GITHUB_EVENT_NAME: "workflow_dispatch",
      GITHUB_RUN_ATTEMPT: "1",
      GITHUB_WORKFLOW_REF: `samuelq800/econmind-os/${workflow}@refs/heads/main`,
      GITHUB_RUN_ID: runId,
      GITHUB_SHA: native.os.mainCommit,
      SEASON1_MANIFEST_SHA256: manifestSha256,
      SEASON1_PREFLIGHT_PROFILE: h0ManagedProfile,
      SEASON1_PREFLIGHT_PROTECTION: manifest.protection,
      WORLD_V2_RELEASE_SOURCE_ROOT: worldRoot,
      SEASON1_H0_ENROLLMENT_BUNDLE: JSON.stringify(bundle),
    };
    const evidence = { ...credential, ...credentialOverride };
    const events = [];
    const traces = [];
    const posts = [];
    const outputs = [];
    const receipts = [];
    const observe = (state) => ({
      state,
      readOnly: true,
      bindingSha256: registration.observerBindingSha256,
      targetSha256: pair.targetSha256,
      catalogSha256:
        state === "ABSENT"
          ? registration.beforeCatalogSha256
          : registration.afterCatalogSha256,
      writerOid: pair.writer.oid,
      readerOid: pair.reader.oid,
      rolesScoped: true,
      ticketRows: 0,
      worldInitialized: false,
      simulationRows: 0,
      exactRuntimeAcl: state === "INSTALLED",
      ...overrides,
    });
    Object.defineProperty(env, "SEASON1_H0_ENROLLMENT_REGISTRAR_CREDENTIAL", {
      get() {
        events.push("credential");
        return JSON.stringify({
          evidence,
          bearer,
          signature: signed(
            h0ManagedCredentialDomain + canonical(evidence) + "\n" + bearer,
            attestor,
          ),
        });
      },
    });
    let read = 0;
    return {
      events,
      traces,
      posts,
      outputs,
      receipts,
      options: {
        env,
        args: ["execute", "enroll-h0"],
        h0EnrollmentRelease: structuredClone(release),
        createProvider: () => async (route) => {
          traces.push(route);
          assert(responses.has(route), route);
          return structuredClone(
            changedResponse?.(route, responses.get(route)) ??
              responses.get(route),
          );
        },
        openH0EnrollmentObserver: pg
          ? null
          : async () => ({
              async read() {
                events.push("read");
                return observe(read++ ? next : first);
              },
              async close() {
                events.push("close");
              },
            }),
        openConnection: pg
          ? async (source, options) => {
              events.push("connect");
              assert.equal(source, worldRoot);
              assert.equal(options.user, registration.observer.name);
              assert.deepEqual(options.transport, observerTransport);
              const connection = pg.openConnection();
              return {
                ...connection,
                close: async () => {
                  events.push("close");
                  await connection.close();
                },
              };
            }
          : () => {
              throw new Error("Unexpected runtime login");
            },
        appendOutput: (_, output) => outputs.push(output),
        managedRequest: async (url, init) => {
          events.push("post");
          posts.push(url);
          assert.equal(url, policy.endpoint);
          assert.equal(init.redirect, "error");
          assert.deepEqual(JSON.parse(init.body), {
            query: exactProgram,
            read_only: false,
          });
          if (pg) await pg.submit(exactProgram);
          if (lost) throw new Error("Only inside isolated test");
          return {
            status: 201,
            get body() {
              throw new Error("unexpected response body read");
            },
          };
        },
        writeReceipt: (receipt) => receipts.push(JSON.parse(receipt)),
      },
    };
  }

  if (pg) {
    const preflight = scenario();
    await runSeason1ReleaseCli({
      ...preflight.options,
      args: ["preflight", "enroll-h0"],
    });
    assert.deepEqual(preflight.events, []);
    const blankReview = scenario({
      changedResponse: (route, value) =>
        route.includes(`/pulls/${observerSource.pull}/reviews`)
          ? [{ ...value[0], body: "" }]
          : undefined,
    });
    await assert.rejects(
      runSeason1ReleaseCli(blankReview.options),
      /WORLD_COMPANION_REVIEW_UNVERIFIED/u,
    );
    assert.deepEqual(blankReview.events, []);
    const enrollment = scenario({ lost: true });
    await runSeason1ReleaseCli(enrollment.options);
    assert.deepEqual(enrollment.events, [
      "connect",
      "credential",
      "post",
      "close",
    ]);
    assert.equal(
      enrollment.receipts[0].status,
      "ENROLLED_BY_INDEPENDENT_READBACK",
    );
    assert.equal(enrollment.receipts[0].acknowledgementMissing, true);
    const receipt = scenario();
    await runSeason1ReleaseCli(receipt.options);
    assert.deepEqual(receipt.events, ["connect", "close"]);
    assert.equal(receipt.receipts[0].status, "ALREADY_ENROLLED");
    console.log(
      JSON.stringify({
        fixtureOnly: true,
        protectedCliWithPgObserver: true,
        registrarPosts: 1,
        lostAcknowledgementConfirmed: true,
        emptyTicketsAfter: true,
        blankSourceReviewRejected: true,
      }),
    );
    return;
  }
  const unresolved = scenario();
  unresolved.options.h0EnrollmentRelease = null;
  await assert.rejects(
    runSeason1ReleaseCli({
      ...unresolved.options,
      args: ["preflight", "enroll-h0"],
    }),
    /PROTECTED_RELEASE_NOT_REGISTERED/u,
  );
  assert.deepEqual(unresolved.traces, []);
  const unwired = scenario();
  unwired.options.openH0EnrollmentObserver = null;
  await assert.rejects(
    runSeason1ReleaseCli({
      ...unwired.options,
      args: ["preflight", "enroll-h0"],
    }),
    /REGISTRATION_UNVERIFIED/u,
  );
  assert.deepEqual(unwired.traces, []);
  const preflight = scenario();
  await runSeason1ReleaseCli({
    ...preflight.options,
    args: ["preflight", "enroll-h0"],
  });
  assert(preflight.outputs[0].includes("world_commit=" + companion.merge));
  assert.deepEqual(preflight.events, []);
  for (const test of [
    {
      label: "preexisting incompleteness",
      settings: { first: "UNKNOWN" },
      error: /INDEPENDENT_PREFLIGHT_UNVERIFIED/u,
    },
    {
      label: "wrong independent target",
      settings: { overrides: { targetSha256: hash("wrong target") } },
      error: /INDEPENDENT_PREFLIGHT_UNVERIFIED/u,
    },
    {
      label: "wrong current role OID",
      settings: { overrides: { writerOid: 404 } },
      error: /INDEPENDENT_PREFLIGHT_UNVERIFIED/u,
    },
    {
      label: "existing ticket",
      settings: { overrides: { ticketRows: 1 } },
      error: /INDEPENDENT_PREFLIGHT_UNVERIFIED/u,
    },
    {
      label: "wrong credential project",
      settings: { credentialOverride: { projectRefs: ["wrong-project"] } },
      error: /CREDENTIAL_EVIDENCE_UNVERIFIED/u,
    },
    {
      label: "wrong credential run",
      settings: { credentialOverride: { runAttempt: 2 } },
      error: /CREDENTIAL_EVIDENCE_UNVERIFIED/u,
    },
    {
      label: "expired credential",
      settings: { credentialOverride: { expiresAt: issuedAt } },
      error: /CREDENTIAL_EVIDENCE_UNVERIFIED/u,
    },
    {
      label: "missing native approval",
      settings: {
        changedResponse: (route) =>
          route.endsWith("/approvals") ? [] : undefined,
      },
      error: /NATIVE_APPROVAL_UNVERIFIED/u,
    },
    {
      label: "blank companion approval",
      settings: {
        changedResponse: (route, value) =>
          route.includes("/pulls/998/reviews")
            ? [{ ...value[0], body: "" }]
            : undefined,
      },
      error: /WORLD_COMPANION_REVIEW_UNVERIFIED/u,
    },
  ]) {
    const trial = scenario(test.settings);
    await assert.rejects(
      runSeason1ReleaseCli(trial.options),
      test.error,
      test.label,
    );
    assert.equal(trial.posts.length, 0, test.label);
  }
  const unsigned = scenario();
  unsigned.options.env.SEASON1_H0_ENROLLMENT_BUNDLE = JSON.stringify({
    ...bundle,
    enrollment: {
      ...bundle.enrollment,
      signature: signed(
        compiler.season1H0EnrollmentSigningBytes(authorization),
        attestor,
      ),
    },
  });
  await assert.rejects(
    runSeason1ReleaseCli(unsigned.options),
    /ISSUER_SIGNATURE_INVALID/u,
  );
  assert.deepEqual(unsigned.events, []);
  const changedProtection = scenario();
  changedProtection.options.env.SEASON1_PREFLIGHT_PROTECTION =
    hash("wrong protection");
  await assert.rejects(
    runSeason1ReleaseCli(changedProtection.options),
    /ENVIRONMENT_CHANGED_SINCE_PREFLIGHT/u,
  );
  assert.deepEqual(changedProtection.events, []);
  const wrongAttempt = scenario();
  wrongAttempt.options.env.GITHUB_RUN_ATTEMPT = "2";
  await assert.rejects(
    runSeason1ReleaseCli(wrongAttempt.options),
    /PROTECTED_RELEASE_NOT_REGISTERED/u,
  );
  assert.deepEqual(wrongAttempt.traces, []);
  const already = scenario({ first: "INSTALLED" });
  await runSeason1ReleaseCli(already.options);
  assert.deepEqual(already.events, ["read", "close"]);
  assert.equal(already.receipts[0].status, "ALREADY_ENROLLED");
  for (const lost of [false, true]) {
    const installed = scenario({ lost });
    await runSeason1ReleaseCli(installed.options);
    assert.deepEqual(installed.events, [
      "read",
      "credential",
      "post",
      "read",
      "close",
    ]);
    assert.equal(installed.receipts[0].acknowledgementMissing, lost);
  }
  const unknown = scenario({ lost: true, next: "UNKNOWN" });
  await assert.rejects(
    runSeason1ReleaseCli(unknown.options),
    /OUTCOME_UNCONFIRMED/u,
  );
  assert.deepEqual(unknown.events, [
    "read",
    "credential",
    "post",
    "read",
    "close",
  ]);
  console.log(
    JSON.stringify({
      fixtureOnly: true,
      providerNetwork: false,
      preflightNoSecrets: true,
      exactProgramHash: true,
      protectedCliCases: 19,
      onePostThenIndependentRead: true,
      lostResponseNotResent: true,
      initialization: false,
      publishedRows: 0,
    }),
  );
}

if (
  process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url
)
  await runManagedH0CliFixture(process.argv[2]);
