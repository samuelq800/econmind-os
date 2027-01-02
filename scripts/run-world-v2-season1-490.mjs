/** The protected OS release path. Fixed inputs and RPCs only. */
import { guardSeason1DualControl } from "./season1-dual-control.mjs";
import {
  season1ObserverStage0,
  runObserverStage0,
} from "./season1-observer-stage0.mjs";
import { createHash, createPublicKey, verify } from "node:crypto";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  runSeason1FixedH0,
  season1H0Registration,
  season1H0WorldProposal,
  verifySeason1H0BeforeInstall,
  season1H0PackSha256,
  verifySeason1H0Proposal,
} from "./world-v2-season1-fixed-h0.mjs";
import { season1BrokerIdentitySql } from "./season1-490-install-broker.mjs";
import {
  season1PoolOptions,
  season1TlsOptions,
  validateSeason1Transport,
  verifySeason1BoundSession,
} from "./season1-490-transport.mjs";
import { validateProtection } from "./check-world-v2-season1-install-protection.mjs";
import {
  createH0Observer,
  h0ObserverConnectionOptions,
} from "./season1-h0-observer-transport.mjs";
import {
  loadSeason1SimulationExecutionSource,
  season1SimulationInstallRegistration,
  season1SimulationSource,
  season1ReceiptProposal,
  selectSeason1InstallProgram,
  verifySeason1SimulationInstallEvidence,
  verifySeason1NativeRun,
} from "./world-v2-season1-490-install-review.mjs";

import {
  fetchSeason1ForwardReview,
  verifyRegisteredWorldSeason1Release,
} from "./world-v2-season1-forward-review.mjs";

import {
  forward490ImportRegistration,
  requireForward490ImportRegistration,
  runSeason1ForwardProtectedImport,
} from "./run-world-v2-season1-490-forward-import.mjs";

import {
  requireForward490ManagedPolicy,
  runForward490ManagedInstallation,
} from "./run-world-v2-season1-490-managed-install.mjs";

import {
  h0ManagedEnrollment,
  h0ManagedProfile,
  preflightH0ManagedEnrollment,
  requireH0EnrollmentRegistration,
  runH0ManagedEnrollment,
} from "./run-world-v2-season1-h0-managed-enrollment.mjs";

import {
  bindVerifiedWorldSource,
  season1Forward490WorldSource,
  bindH0EnrollmentWorldSources,
} from "./season1-490-verified-world-source.mjs";

const forwardManagedProfile = "forward-managed-install-v1";
export const season1ForwardManagedRelease = null;

const os = "/repos/samuelq800/econmind-os";

const envRoute = `${os}/environments/supabase-production`;
const workflow = ".github/workflows/release-world-v2-schema.yml";
const domain = "EconMindOS/season1-490-protected-execution/v2\n";
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const hex = /^[a-f0-9]{64}$/u;
const fail = (code) => {
  throw Error(code);
};
const reference = /^[A-Z][A-Z0-9]*(?:[_-][A-Z0-9]+)*$/u;

async function runtime(sourceRoot) {
  const url = (name) => pathToFileURL(path.join(sourceRoot, name)).href;
  const { canonicalSerialize } = await import(
    url("packages/core/dist/index.js")
  );
  const { createSeason1SimulationImport } = await import(
    url("apps/world-worker/dist/admission/season1-opening-simulation-import.js")
  );
  const { PostgresSqlDatabase, PostgresTransactionError } = await import(
    url("apps/world-worker/dist/persistence/postgres-sql-database.js")
  );
  const { Pool } = createRequire(path.join(sourceRoot, "package.json"))("pg");
  return {
    canonicalSerialize,
    createSeason1SimulationImport,
    PostgresSqlDatabase,
    PostgresTransactionError,
    Pool,
  };
}

// No database connection is constructed until both release gates and the
// issuer's domain-separated authorization have been verified.
export async function runSeason1ProtectedOperation({
  sourceRoot,
  registration,
  world: worldEvidence,
  os: osEvidence,
  bundle,
  operation,
  connect,
  verifyFreshH0 = verifySeason1H0BeforeInstall,
  now = Date.now(),
}) {
  const { manifest, target, authorization, signature, importManifest } = bundle;
  const verified = await verifySeason1SimulationInstallEvidence({
    sourceRoot,
    registration,
    world: worldEvidence,
    os: osEvidence,
    manifest,
    target,
    operation,
    now,
  });
  const source = await loadSeason1SimulationExecutionSource(
    sourceRoot,
    registration.mergedCommit,
  );
  const installProgram = selectSeason1InstallProgram(
    source,
    target.transaction.receiptUpgradeFrom,
  );
  if (hash(installProgram.join("\n")) !== manifest.renderedTransactionSha256)
    fail("SEASON1_TRANSACTION_BYTES_UNVERIFIED");
  const { canonicalSerialize, createSeason1SimulationImport } =
    await runtime(sourceRoot);
  const transport = validateSeason1Transport(
    registration.transport,
    season1SimulationSource,
  );
  const expected = {
    schemaVersion: "season1-490-execution-authorization-v2",
    operation,
    manifestSha256: verified.manifestSha256,
    sourceCommit: registration.mergedCommit,
    environmentId: String(manifest.environmentId),
    runId: String(osEvidence.run.id),
    targetSha256: manifest.targetSha256,
    transport,
    brokerSha256: authorization?.brokerSha256,
    importManifestSha256:
      operation === "import" && typeof importManifest === "string"
        ? hash(importManifest)
        : null,
    reference:
      operation === "import" && reference.test(authorization?.reference ?? "")
        ? authorization.reference
        : null,
    expiresAt: manifest.expiresAt,
  };
  const bytes = canonicalSerialize(expected);
  const signer = createPublicKey(registration.issuer.publicKeyPem);
  const sig = Buffer.from(
    typeof signature === "string" ? signature : "",
    "base64url",
  );
  if (
    !hex.test(expected.brokerSha256 ?? "") ||
    canonicalSerialize(authorization ?? null) !== bytes ||
    signer.asymmetricKeyType !== "ed25519" ||
    sig.length !== 64 ||
    sig.toString("base64url") !== signature ||
    !verify(null, Buffer.from(domain + bytes), signer, sig) ||
    (operation === "import" &&
      (!expected.reference || !expected.importManifestSha256))
  )
    fail("SEASON1_TRUSTED_EXECUTION_SIGNATURE_INVALID");

  const connections = [];
  const open = async (kind, role) => {
    if (role !== registration[`${kind}Role`])
      fail("SEASON1_DATABASE_LOGIN_UNVERIFIED");
    const c = await connect(kind, role, transport);
    connections.push(c);
    return c;
  };
  try {
    const readerConnection = await open("reader", manifest.reader);
    const reader = readerConnection.database;
    const audit = async (...expectedCatalogs) =>
      reader.transaction(async (tx) => {
        await tx.query(
          "set transaction isolation level repeatable read read only",
        );
        const broker = await tx.query(season1BrokerIdentitySql);
        if (
          broker.rows.length !== 1 ||
          broker.rows[0].digest !== expected.brokerSha256
        )
          fail("SEASON1_TRUSTED_BROKER_IDENTITY_MISMATCH");
        const { rows } = await tx.query(
          "select world_v2.audit_season1_simulation_schema() as catalog",
        );
        if (rows.length !== 1 || !expectedCatalogs.includes(rows[0].catalog))
          fail("SEASON1_INSTALL_INDEPENDENT_READBACK_MISMATCH");
        return rows[0].catalog;
      });
    if (operation === "install") {
      const catalog = await audit(
        manifest.catalogSha256,
        manifest.postInstallCatalogSha256,
      );
      if (
        catalog === manifest.catalogSha256 &&
        target.transaction.receiptUpgradeFrom === undefined
      )
        await verifyFreshH0(
          reader,
          registration,
          manifest.targetSha256,
          sourceRoot,
          readerConnection.verifySession,
        );
      const { database: installer } = await open(
        "installer",
        manifest.installer,
      );
      const disposition = await installer.transaction(async (tx) => {
        const { rows } = await tx.query(
          "select world_v2.install_season1_simulation_schema($1,$2) as disposition",
          [verified.manifestSha256, manifest.targetSha256],
        );
        if (
          rows.length !== 1 ||
          !["INSTALLED", "ALREADY_INSTALLED"].includes(rows[0].disposition)
        )
          fail("SEASON1_INSTALL_OUTCOME_UNVERIFIED");
        return rows[0].disposition;
      });
      return {
        operation,
        disposition,
        catalogSha256: await audit(manifest.postInstallCatalogSha256),
        manifestSha256: verified.manifestSha256,
      };
    }

    if (!source.candidate.steps.some(({ id }) => id === season1ReceiptProposal))
      fail("SEASON1_PROTECTED_BATCH_RECEIPT_NOT_INSTALLED");
    const release = JSON.parse(importManifest);
    const legacyReadback =
      release.commit === target.transaction.receiptUpgradeFrom &&
      target.transaction.receiptUpgradeFrom !== undefined;
    if (
      (!legacyReadback && release.commit !== registration.mergedCommit) ||
      release.projectRef !== season1SimulationSource.projectRef ||
      release.targetSha256 !== manifest.targetSha256 ||
      release.readerRole !== manifest.reader ||
      release.publisherRole !== registration.publisherRole ||
      release.publisherRole === manifest.installer ||
      release.publisherRole === manifest.reader ||
      release.registeredNode !== registration.registeredNode ||
      release.buildRef !== registration.buildRef ||
      release.rollbackRef !== manifest.rollbackRef
    )
      fail("SEASON1_PROTECTED_IMPORT_BINDING_MISMATCH");
    await audit(manifest.postInstallCatalogSha256);
    const publisher = legacyReadback
      ? undefined
      : (await open("publisher", release.publisherRole)).database;
    if (publisher) {
      // The fixed World permit can be revoked, but its signed bytes cannot
      // be replaced. Its deadline is rechecked under the World H0 lock.
      await publisher.transaction(async (tx) => {
        const { rows } = await tx.query(
          "select * from world_v2.read_season1_simulation_permit($1)",
          [expected.reference],
        );
        const permitDeadline =
          rows.length === 1
            ? Date.parse(
                JSON.parse(rows[0].canonical_authorization).expiresAtReal,
              )
            : NaN;
        if (
          !Number.isFinite(permitDeadline) ||
          permitDeadline > Date.parse(manifest.expiresAt)
        )
          fail("SEASON1_IMPORT_PERMIT_DEADLINE_UNBOUND");
      });
    }
    const integration = createSeason1SimulationImport({
      publisher,
      reader,
      trustedKeys: new Map([
        [
          registration.issuer.keyId,
          {
            ownerIdentity: registration.issuer.ownerIdentity,
            publicKey: signer,
          },
        ],
      ]),
      releaseManifest: importManifest,
      conversionManifest: source.conversionManifest,
      simulationJsonl: source.simulationJsonl,
    });
    const disposition = legacyReadback
      ? "ALREADY_IMPORTED"
      : await integration.importSource(expected.reference);
    const readback = await integration.readback(expected.reference);
    await audit(manifest.postInstallCatalogSha256);
    if (
      readback.worldVersion !== "0" ||
      readback.eventSequence !== "0" ||
      readback.admitted ||
      readback.records.length !== 490
    )
      fail("SEASON1_PROTECTED_IMPORT_H0_READBACK_MISMATCH");
    if (
      readback.batchId !== expected.reference ||
      (readback.writtenAt === null && disposition !== "ALREADY_IMPORTED") ||
      (readback.writtenAt !== null && typeof readback.writtenAt !== "string")
    )
      fail("SEASON1_PROTECTED_BATCH_RECEIPT_MISMATCH");
    return {
      operation,
      disposition,
      manifestSha256: verified.manifestSha256,
      worldReleaseManifestSha256: readback.releaseManifestSha256,
      sourceCommit: release.commit,
      projectRef: release.projectRef,
      registeredNode: release.registeredNode,
      buildRef: release.buildRef,
      batchId: readback.batchId,
      writtenAt: readback.writtenAt,
      receiptStatus:
        readback.writtenAt === null
          ? "LEGACY_WRITE_TIME_UNAVAILABLE"
          : "RECORDED",
      targetSha256: readback.targetSha256,
      dataSha256: source.candidate.dataSha256,
      records: readback.records,
      worldVersion: "0",
      eventSequence: "0",
      admitted: false,
    };
  } finally {
    await Promise.allSettled(connections.map((c) => c.close()));
  }
}

function github(token) {
  return async (route) => {
    if (
      !token ||
      ![os, "/repos/samuelq800/econmind-os-world-simulation"].some((prefix) =>
        route.startsWith(prefix + "/"),
      )
    )
      fail("SEASON1_GITHUB_EVIDENCE_UNAVAILABLE");
    const response = await fetch(`https://api.github.com${route}`, {
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
    });
    if (!response.ok || response.headers.get("link")?.includes('rel="next"'))
      fail("SEASON1_GITHUB_EVIDENCE_UNAVAILABLE");
    return response.json();
  };
}

export async function openSeason1ProtectedConnection(sourceRoot, options) {
  const { Pool, PostgresSqlDatabase } = await runtime(sourceRoot);
  let session;
  const pool = new Pool(
    season1PoolOptions(
      options.transport,
      season1SimulationSource,
      options.user,
      options.password,
      options.rootCa,
      (verified) => {
        session = verified;
      },
    ),
  );
  return {
    database: new PostgresSqlDatabase(pool),
    verifySession(tx) {
      if (!session) fail("SEASON1_DATABASE_SESSION_UNVERIFIED");
      return verifySeason1BoundSession(tx, session);
    },
    close: () => pool.end(),
  };
}

function protectedJson(raw, maxBytes, code) {
  if (!raw || Buffer.byteLength(raw) > maxBytes) fail(code);
  try {
    return JSON.parse(raw);
  } catch {
    fail(code);
  }
}

export async function runSeason1ReleaseCli({
  args = process.argv.slice(2),
  env = process.env,
  forwardRelease = season1ForwardManagedRelease && {
    ...season1ForwardManagedRelease,
    registration: bindVerifiedWorldSource(
      season1ForwardManagedRelease.registration,
      season1Forward490WorldSource,
    ),
  },
  h0EnrollmentRelease = h0ManagedEnrollment && {
    ...h0ManagedEnrollment,
    registration: bindH0EnrollmentWorldSources(
      h0ManagedEnrollment.registration,
    ),
  },
  observerStage0 = season1ObserverStage0,
  openH0EnrollmentObserver = null,
  createProvider = github,
  openConnection = openSeason1ProtectedConnection,
  managedRequest = globalThis.fetch,
  appendOutput = (file, value) =>
    import("node:fs/promises").then(({ appendFile }) =>
      appendFile(file, value),
    ),
  writeReceipt = (value) => process.stdout.write(value),
} = {}) {
  const [mode, operation] = args;
  const forward =
    operation === "import" &&
    bindVerifiedWorldSource(
      forward490ImportRegistration,
      season1Forward490WorldSource,
    );
  // Only source enrollment can select this supplemental veto. It cannot
  // produce a protected-job output, release credential or write request.
  if (mode === "preflight" || mode === "execute") {
    const registration =
      operation === "provision-h0-observer"
        ? observerStage0?.registration
        : forward;
    if (registration && Object.hasOwn(registration, "dualControl"))
      return guardSeason1DualControl({
        registration,
        operation,
        mode,
        env,
        createProvider,
      });
  }
  if (operation === "provision-h0-observer") {
    if (args.length === 2 && ["preflight", "execute"].includes(mode)) {
      return runObserverStage0({
        mode,
        release: observerStage0,
        env,
        createProvider,
        appendOutput,
        writeReceipt,
      });
    }
    if (args.length !== 2 || mode !== "review-plan")
      fail("SEASON1_OBSERVER_PREREQUISITE_NOT_REGISTERED");
    const { reviewArchivedObserverPlan } =
      await import("./season1-h0-observer-prerequisite-review.mjs");
    writeReceipt(
      JSON.stringify(await reviewArchivedObserverPlan(process.stdin)) + "\n",
    );
    return;
  }
  const h0 = operation === "initialize-h0";
  const enrollH0 = operation === "enroll-h0";
  const managed = operation === "install" ? forwardRelease : null;
  const registered = enrollH0
    ? h0EnrollmentRelease?.registration
    : h0
      ? season1H0Registration && {
          ...season1H0Registration,
          ...season1H0WorldProposal,
        }
      : managed
        ? managed.registration
        : forward || season1SimulationInstallRegistration;
  const profile = enrollH0
    ? h0ManagedProfile
    : managed
      ? forwardManagedProfile
      : "existing";
  const runId = Number(env.GITHUB_RUN_ID);
  if (
    !registered ||
    ((forward || managed) && season1SimulationInstallRegistration !== null) ||
    (managed &&
      (managed.profile !== forwardManagedProfile ||
        !["manifestSha256", "brokerSha256", "targetSha256"].every((field) =>
          hex.test(registered.h0Receipt?.[field] ?? ""),
        ) ||
        !registered.manifestRegistration ||
        !managed.managed?.policy ||
        registered.readerRole !== registered.manifestRegistration.reader ||
        !hex.test(registered.readerBindingSha256 ?? "") ||
        !hex.test(registered.executorPolicySha256 ?? ""))) ||
    !["preflight", "execute"].includes(mode) ||
    !["install", "import", "initialize-h0", "enroll-h0"].includes(operation) ||
    env.GITHUB_REPOSITORY !== "samuelq800/econmind-os" ||
    env.GITHUB_REF !== "refs/heads/main" ||
    env.GITHUB_EVENT_NAME !== "workflow_dispatch" ||
    env.GITHUB_RUN_ATTEMPT !== "1" ||
    env.GITHUB_WORKFLOW_REF !==
      `samuelq800/econmind-os/${workflow}@refs/heads/main` ||
    !Number.isSafeInteger(runId) ||
    runId < 1 ||
    !hex.test(env.SEASON1_MANIFEST_SHA256 ?? "")
  )
    fail("SEASON1_PROTECTED_RELEASE_NOT_REGISTERED");
  if (forward) requireForward490ImportRegistration(registered);
  if (managed) requireForward490ManagedPolicy(managed.managed, registered);
  let openObserver = openH0EnrollmentObserver;
  if (enrollH0) {
    if (!openObserver && registered.observer) {
      const connectionOptions = h0ObserverConnectionOptions(registered);
      openObserver = async () =>
        createH0Observer(
          await openConnection(env.WORLD_V2_RELEASE_SOURCE_ROOT, {
            ...connectionOptions,
            password: env.SEASON1_H0_ENROLLMENT_OBSERVER_PASSWORD,
          }),
          registered,
        );
    }
    requireH0EnrollmentRegistration(h0EnrollmentRelease, openObserver);
  }
  const transport = enrollH0
    ? null
    : validateSeason1Transport(registered.transport, season1SimulationSource);
  if (!enrollH0) season1TlsOptions(transport, registered.supabaseRootCaPem);
  if (h0 && transport.mode !== "supavisor-session")
    fail("SEASON1_H0_DATABASE_TRANSPORT_UNVERIFIED");
  if (mode === "execute" && env.SEASON1_PREFLIGHT_PROFILE !== profile)
    fail("SEASON1_PROTECTED_RELEASE_PROFILE_CHANGED");
  const get = createProvider(env.GITHUB_TOKEN);
  const [environment, branchPolicies, mainBranch, run] = await Promise.all([
    get(envRoute),
    get(`${envRoute}/deployment-branch-policies?per_page=100`),
    get(`${os}/branches/main`),
    get(`${os}/actions/runs/${runId}`),
  ]);
  const protection = validateProtection(environment, branchPolicies, {
    environmentId: 29683682828,
  });
  if (
    mainBranch.commit?.sha !== env.GITHUB_SHA ||
    run.id !== runId ||
    run.path !== workflow ||
    run.head_sha !== env.GITHUB_SHA ||
    run.actor?.id !== registered.dispatcherId ||
    run.triggering_actor?.id !== registered.dispatcherId ||
    registered.dispatcherId === 258837680
  )
    fail("SEASON1_INDEPENDENT_DISPATCHER_UNVERIFIED");
  const registration = {
    ...registered,
    osCommit: env.GITHUB_SHA,
    workflowPath: workflow,
    authorizedManifestSha256: env.SEASON1_MANIFEST_SHA256,
    ...(managed
      ? {
          // The reviewed registration cannot contain its own Git commit hash.
          manifestRegistration: {
            ...registered.manifestRegistration,
            osCommit: env.GITHUB_SHA,
          },
        }
      : {}),
  };
  if (managed)
    verifySeason1NativeRun(registration, {
      run,
      mainCommit: mainBranch.commit.sha,
    });
  const worldEvidence = await fetchSeason1ForwardReview(get, registered);
  verifyRegisteredWorldSeason1Release(registered, worldEvidence);
  if (h0) await verifySeason1H0Proposal(get, registered);
  if (enrollH0 && mode === "preflight")
    await preflightH0ManagedEnrollment({
      get,
      registration,
      os: { run, mainCommit: env.GITHUB_SHA },
    });
  if (mode === "preflight") {
    await appendOutput(
      env.GITHUB_OUTPUT,
      `environment=supabase-production\nprotection=${protection}\nworld_commit=${enrollH0 ? registered.companion.merge : registered.mergedCommit}\nprofile=${profile}\n`,
    );
    return;
  }
  if (env.SEASON1_PREFLIGHT_PROTECTION !== protection)
    fail("SEASON1_ENVIRONMENT_CHANGED_SINCE_PREFLIGHT");
  const approvals = await get(`${os}/actions/runs/${runId}/approvals`);
  if (enrollH0) {
    const result = await runH0ManagedEnrollment({
      release: h0EnrollmentRelease,
      registration,
      get,
      os: {
        environment,
        branchPolicies,
        mainCommit: env.GITHUB_SHA,
        run,
        approvals,
      },
      sourceRoot: env.WORLD_V2_RELEASE_SOURCE_ROOT,
      bundle: protectedJson(
        env.SEASON1_H0_ENROLLMENT_BUNDLE,
        65536,
        "SEASON1_SIGNED_RELEASE_BUNDLE_MISSING",
      ),
      openObserver,
      request: managedRequest,
      acquireCredential: () =>
        protectedJson(
          env.SEASON1_H0_ENROLLMENT_REGISTRAR_CREDENTIAL,
          16384,
          "SEASON1_H0_MANAGED_CREDENTIAL_UNAVAILABLE",
        ),
    });
    writeReceipt(JSON.stringify(result) + "\n");
    return;
  }
  const bundle = protectedJson(
    managed
      ? env.SEASON1_FORWARD_INSTALL_BUNDLE
      : env.SEASON1_PROTECTED_RELEASE_BUNDLE,
    65536,
    "SEASON1_SIGNED_RELEASE_BUNDLE_MISSING",
  );
  const sourceRoot = env.WORLD_V2_RELEASE_SOURCE_ROOT;
  if (managed) {
    const result = await runForward490ManagedInstallation({
      sourceRoot,
      registration,
      os: {
        environment,
        branchPolicies,
        mainCommit: env.GITHUB_SHA,
        run,
        approvals,
      },
      world: worldEvidence,
      bundle,
      managed: managed.managed,
      request: managedRequest,
      async acquireCredential() {
        return protectedJson(
          env.SEASON1_FORWARD_REGISTRAR_CREDENTIAL,
          16384,
          "SEASON1_490_MANAGED_CREDENTIAL_UNAVAILABLE",
        );
      },
      async openIndependentReader() {
        if (!env.SEASON1_FORWARD_AUDIT_READER_PASSWORD)
          fail("SEASON1_490_FORWARD_AUDIT_READER_UNAVAILABLE");
        const connection = await openConnection(sourceRoot, {
          transport,
          user: registered.readerRole,
          password: env.SEASON1_FORWARD_AUDIT_READER_PASSWORD,
          rootCa: registered.supabaseRootCaPem,
        });
        return {
          ...connection,
          login: registered.readerRole,
          bindingSha256: registered.readerBindingSha256,
        };
      },
    });
    writeReceipt(JSON.stringify(result) + "\n");
    return;
  }
  const execute = h0
    ? runSeason1FixedH0
    : forward
      ? runSeason1ForwardProtectedImport
      : runSeason1ProtectedOperation;
  const result = await execute({
    sourceRoot,
    registration,
    operation,
    bundle,
    ...(forward ? { loadRuntime: runtime } : {}),
    ...(h0
      ? {
          seedFile: path.join(
            env.RUNNER_TEMP,
            "h0-input/child/candidate-seed.json",
          ),
        }
      : {}),
    world: worldEvidence,
    os: {
      environment,
      branchPolicies,
      mainCommit: env.GITHUB_SHA,
      run,
      approvals,
    },
    async connect(kind, user, transport) {
      return openConnection(sourceRoot, {
        transport,
        user,
        password:
          kind === "h0Writer"
            ? env.SEASON1_H0_WRITER_PASSWORD
            : env[`SEASON1_${kind.toUpperCase()}_PASSWORD`],
        rootCa: registered.supabaseRootCaPem,
      });
    },
  });
  const receipt = h0
    ? {
        disposition: result.disposition,
        packSha256: season1H0PackSha256,
        seedFingerprint: result.seedFingerprint,
        worldVersion: result.worldVersion,
        eventSequence: result.eventSequence,
        admitted: result.admitted,
        seats: result.seats,
        commands: result.commands,
        events: result.events,
        writerLeases: result.writerLeases,
        clockStarted: result.clockStarted,
      }
    : result;
  writeReceipt(JSON.stringify(receipt) + "\n");
}

if (
  process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url
)
  runSeason1ReleaseCli().catch((error) => {
    const code = error?.message;
    process.stderr.write(
      (/^SEASON1_[A-Z0-9_]+$/u.test(code ?? "")
        ? code
        : "SEASON1_EXECUTION_FAILED_OR_UNCONFIRMED") + "\n",
    );
    process.exitCode = 1;
  });
