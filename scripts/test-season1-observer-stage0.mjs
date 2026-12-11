// Only the new workflow-to-owner boundary. All provider responses are isolated.
import assert from "node:assert/strict";
import { mock } from "node:test";
import { spawnSync } from "node:child_process";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { observerOwnerFixture } from "./fixtures/world-v2-season1-h0-scoped-owner.mjs";
import { forward490Canonical as canonical } from "./season1-490-forward.mjs";
import {
  deriveObserverInstallBinding,
  describeObserverInstall,
  observerInstallSigningBytes,
} from "./season1-h0-observer.mjs";
import { observerPrerequisiteIntent } from "./season1-h0-observer-approval.mjs";
import { stage0BrokerEvidenceBytes } from "./season1-stage0-signed-preflight-evidence.mjs";
import { runSeason1ReleaseCli } from "./run-world-v2-season1-490.mjs";
import {
  stage0WitnessBytes,
  stage0CredentialRefs,
} from "./season1-observer-stage0.mjs";

const world = path.resolve(process.argv[2]);
const template = readFileSync(
  path.join(world, "database/proposals/season1-h0-observer/install.sql"),
);
const baseline = JSON.parse(
  readFileSync(path.join(world, "database/migrations/manifest.json")),
).migrations;
assert.equal(baseline.length, 23);
const hash = (x) => createHash("sha256").update(x).digest("hex");
const issuer = generateKeyPairSync("ed25519"),
  witness = generateKeyPairSync("ed25519"),
  broker = generateKeyPairSync("ed25519");
const pem = (k) => k.publicKey.export({ format: "pem", type: "spki" });
const fixture = observerOwnerFixture(world),
  expiresAt = new Date(Date.now() + 120000).toISOString();
const scoped = {
  targetSha256: hash("fixture target"),
  registrarOid: 101,
  installTicketId: "263a0428-e8b0-49df-ae0d-c64f9ebea363",
  issuerPublicKeyPem: pem(issuer),
  reviewedWorldMerge: fixture.reviewedWorldMerge,
  sourceScopeSha256: fixture.sourceScopeSha256,
  approvedInstallerRunSha256: fixture.approvedInstallerRunSha256,
};
scoped.observerBindingSha256 = deriveObserverInstallBinding(scoped);
const manifest = describeObserverInstall(template, scoped, expiresAt);
const signed = {
  manifest,
  signature: sign(
    null,
    observerInstallSigningBytes(manifest),
    issuer.privateKey,
  ).toString("base64url"),
};
const event = [],
  options = fixture.options(scoped, signed, async () => {});
const trust = {
  witnessPublicKeyPem: pem(witness),
  brokerPublicKeyPem: pem(broker),
  readerTransportSha256: hash(canonical(options.registration.transport)),
};
const bindings = {};
for (const kind of ["broker", "witness", "receiptReader"]) {
  const principalId = kind + "_fixture",
    credentialRef = stage0CredentialRefs[kind],
    policySha256 = hash(kind);
  Object.assign(trust, {
    [kind + "PrincipalId"]: principalId,
    [kind + "CredentialRef"]: credentialRef,
    [(kind === "receiptReader" ? "reader" : kind) + "PolicySha256"]:
      policySha256,
  });
  bindings[kind] = { principalId, credentialRef, policySha256 };
}
const managed = { policy: { ...options.managed.policy, stage0: trust } };
const registration = {
  ...options.registration,
  executorPolicySha256: hash(canonical(managed.policy)),
};
registration.authorizedManifestSha256 = observerPrerequisiteIntent(
  registration,
  expiresAt,
  fixture.protection,
);
const native = fixture.options(
  scoped,
  signed,
  async () => {},
  {},
  {
    registration,
    os: {
      ...options.os,
      run: {
        ...options.os.run,
        display_title:
          "Season 1 H0 observer installation " +
          registration.authorizedManifestSha256,
      },
    },
  },
);
const t0 = registration.observerOwner.installTicketId;
let consumed = null;
const dispatch = {
  operation: "PROVISION_FIXED_H0_OBSERVER",
  intentSha256: registration.authorizedManifestSha256,
  osCommit: registration.osCommit,
  dispatcherId: registration.dispatcherId,
  expiresAt,
  installTicketId: t0,
};
function brokerEvidence(overrides = {}) {
  const body = {
    ...dispatch,
    repositoryId: native.os.run.repository.id,
    workflowPath: registration.workflowPath,
    environmentId: native.os.environment.id,
    runId: native.os.run.id,
    runAttempt: 1,
    brokerPolicySha256: trust.brokerPolicySha256,
    runSha256: fixture.approvedInstallerRunSha256,
    issuedAt: native.os.run.created_at,
    ...overrides,
  };
  return {
    body,
    signature: sign(
      null,
      stage0BrokerEvidenceBytes(body),
      broker.privateKey,
    ).toString("base64url"),
  };
}
let acceptedProgram = null;
let submitCalls = 0,
  claimCalls = 0;
const services = {
  bindings,
  async readBrokerEvidence(request) {
    assert.deepEqual(request, {
      runId: native.os.run.id,
      runAttempt: 1,
      osCommit: registration.osCommit,
      intentSha256: dispatch.intentSha256,
    });
    return brokerEvidence();
  },
  readAssignment: async (id) => ({
    installTicketId: id,
    runSha256: fixture.approvedInstallerRunSha256,
    intentSha256: registration.authorizedManifestSha256,
  }),
  readSigned: async () => signed,
  readBefore: async (expected) => {
    event.push("catalog");
    assert.equal(
      expected.ledger,
      hash(
        JSON.stringify(
          baseline.map((m) => [
            m.migration_id,
            m.sha256,
            m.artifact_source_commit,
            m.release_order,
          ]),
        ),
      ),
    );
    const body = { ...expected, observedAt: new Date().toISOString() };
    return {
      body,
      signature: sign(
        null,
        stage0WitnessBytes(body),
        witness.privateKey,
      ).toString("base64url"),
    };
  },
  readConsumed: async () => consumed,
  consumeTicket: async (ticket) => {
    claimCalls++;
    event.push("claim");
    if (consumed) return false;
    consumed = { ...ticket, consumedAt: new Date().toISOString() };
    return true;
  },
  acquireCredential: async (ref) => {
    event.push("credential");
    return native.acquireCredential(ref);
  },
  request: async (url, opts) => {
    assert.equal(url, managed.policy.endpoint);
    assert.equal(hash(JSON.parse(opts.body).query), manifest.programSha256);
    assert.equal(acceptedProgram, null);
    acceptedProgram = manifest.programSha256; // Simulated provider commit before reply loss.
    submitCalls++;
    event.push("submit");
    throw Error("fixture transport loss");
  },
  openIndependentReadback: async () => assert.fail("unexpected connection"),
  readReaderRegistration: async () => {
    event.push("independent-read");
    throw Error("fixture reader unavailable");
  },
};
const pg =
  process.argv[3] === "--bound-pg17"
    ? await (
        await import("./fixtures/season1-bound-stage0-pg17.mjs")
      ).boundLedgerFixture(
        process.argv[4],
        process.argv[5],
        dispatch,
        fixture.approvedInstallerRunSha256,
      )
    : null;
if (pg) {
  Object.assign(services, pg.services, {
    consumeTicket: async (ticket) => {
      event.push("claim");
      claimCalls++;
      return pg.services.consumeTicket(ticket);
    },
  });
}
const release = { registration, expiresAt, managed, services };
const os = native.os,
  base = "/repos/samuelq800/econmind-os",
  route = base + "/environments/supabase-production";
const github = new Map([
  [route, os.environment],
  [route + "/deployment-branch-policies?per_page=100", os.branchPolicies],
  [
    base + "/branches/main",
    { name: "main", commit: { sha: registration.osCommit } },
  ],
  [base + "/actions/runs/" + os.run.id, os.run],
  [base + "/actions/runs/" + os.run.id + "/approvals", os.approvals],
]);
const env = {
  GITHUB_REPOSITORY: "samuelq800/econmind-os",
  GITHUB_REF: "refs/heads/main",
  GITHUB_EVENT_NAME: "workflow_dispatch",
  GITHUB_RUN_ATTEMPT: "1",
  GITHUB_RUN_ID: String(os.run.id),
  GITHUB_SHA: registration.osCommit,
  GITHUB_OUTPUT: "isolated",
  GITHUB_STEP_SUMMARY: "isolated-summary",
  GITHUB_WORKFLOW_REF:
    "samuelq800/econmind-os/" + registration.workflowPath + "@refs/heads/main",
  GITHUB_ACTOR_ID: String(os.run.actor.id),
  GITHUB_JOB: "observer-protected",
  SEASON1_OBSERVER_ACTION: "PROVISION_FIXED_H0_OBSERVER",
  SEASON1_OBSERVER_INTENT_SHA256: registration.authorizedManifestSha256,
  SEASON1_STAGE0_PROTECTION: fixture.protection,
};
let output = "",
  summary = "",
  receipt;
function invoke(mode, changes = {}) {
  return runSeason1ReleaseCli({
    args: [mode, "provision-h0-observer"],
    env:
      mode === "preflight" ? { ...env, GITHUB_JOB: "observer-preflight" } : env,
    observerStage0: release,
    createProvider: () => async (url) => github.get(url) ?? native.get(url),
    appendOutput: async (file, v) => {
      if (file === env.GITHUB_STEP_SUMMARY) summary += v;
      else {
        assert.equal(file, env.GITHUB_OUTPUT);
        output += v;
      }
    },
    writeReceipt: (v) => {
      receipt = JSON.parse(v);
    },
    ...changes,
  });
}
for (const mode of ["preflight", "execute"]) {
  const res = spawnSync(
    process.execPath,
    ["scripts/run-world-v2-season1-490.mjs", mode, "provision-h0-observer"],
    { env: {}, encoding: "utf8" },
  );
  assert.equal(res.status, 1);
  assert.match(res.stderr, /SEASON1_OBSERVER_PREREQUISITE_NOT_REGISTERED/);
  assert.equal(res.stdout, "");
}
let forbiddenNetworkCalls = 0;
await assert.rejects(
  invoke("preflight", {
    observerStage0: null,
    createProvider: () => {
      forbiddenNetworkCalls++;
      throw Error("unexpected network");
    },
  }),
);
assert.equal(forbiddenNetworkCalls, 0);
for (const envelope of [
  null,
  { ...brokerEvidence(), signature: "invalid" },
  brokerEvidence({ runId: native.os.run.id + 1 }),
]) {
  await assert.rejects(
    invoke("preflight", {
      observerStage0: {
        ...release,
        services: { ...services, readBrokerEvidence: async () => envelope },
      },
    }),
    /SEASON1_STAGE0_PREFLIGHT_EVIDENCE_UNVERIFIED/,
  );
}
assert.equal(summary, "");
assert.equal(output, "");
await invoke("preflight", {
  observerStage0: {
    ...release,
    services: {
      ...services,
      readAssignment: async () => assert.fail("preflight used the live ledger"),
      acquireCredential: async () =>
        assert.fail("preflight acquired credentials"),
      consumeTicket: async () => assert.fail("preflight claimed a ticket"),
      readSigned: async () => assert.fail("preflight read the issuer response"),
      readBefore: async () => assert.fail("preflight read the production witness"),
      request: async () => assert.fail("preflight invoked the SQL transport"),
    },
  },
});
const reviewComment = "Season1-H0-Observer-Manifest-SHA256: " +
  hash(observerInstallSigningBytes(signed.manifest));
assert.equal(reviewComment, os.approvals[0].comment);
assert.deepEqual(summary.trimEnd().split("\n"), [
  "### Season 1 H0 observer manifest review", "",
  "Preflight information only. A separate protected environment review is required.", "",
  `Expires at (UTC): ${signed.manifest.expiresAt}`, "",
  "```text", reviewComment, "```",
]);
assert.match(
  output,
  /^environment=supabase-production\nprotection=[a-f0-9]{64}\n$/u,
);
env.SEASON1_STAGE0_PROTECTION = output.split("protection=")[1].trim();
assert.notEqual(env.SEASON1_STAGE0_PROTECTION, fixture.protection);
const reject = async (changes) => {
  event.length = 0;
  await assert.rejects(invoke("execute", changes));
  assert(!event.some((e) => ["credential", "submit"].includes(e)));
};
await reject({
  observerStage0: {
    ...release,
    registration: {
      ...registration,
      observerOwner: { ...scoped, targetSha256: "" },
    },
  },
});
await reject({
  observerStage0: {
    ...release,
    services: { ...services, consumeTicket: undefined },
  },
});
await reject({
  observerStage0: {
    ...release,
    services: { ...services, readBefore: undefined },
  },
});
await reject({
  observerStage0: { ...release, services: { ...services, bindings: {} } },
});
// Same title and same native run, but an actual PLAN input/job cannot provision.
await reject({
  env: { ...env, SEASON1_OBSERVER_ACTION: "PLAN_WORLD_SEASON1_H0_OBSERVER" },
});
await reject({ env: { ...env, GITHUB_JOB: "season1-observer-native-plan" } });
await reject({ env: { ...env, SEASON1_STAGE0_PROTECTION: undefined } });
await reject({ env: { ...env, GITHUB_ACTOR_ID: "258837680" } });
await reject({
  observerStage0: {
    ...release,
    services: {
      ...services,
      readBrokerEvidence: async () =>
        brokerEvidence({ operation: "PLAN_WORLD_SEASON1_H0_OBSERVER" }),
    },
  },
});
// A valid broker envelope alone cannot replace the durable ledger in execute.
await reject({
  observerStage0: {
    ...release,
    services: { ...services, readAssignment: async () => null },
  },
});
assert.deepEqual(event, []);
assert.equal(claimCalls, 0);
await reject({ env: { ...env, GITHUB_RUN_ATTEMPT: "2" } });
await reject({ env: { ...env, SEASON1_STAGE0_PROTECTION: hash("other") } });
await reject({
  observerStage0: {
    ...release,
    services: {
      ...services,
      readBrokerEvidence: async () =>
        brokerEvidence({ expiresAt: new Date(Date.now() - 1000).toISOString() }),
    },
  },
});
await reject({
  observerStage0: {
    ...release,
    services: {
      ...services,
      readSigned: async () => ({ ...signed, signature: "" }),
    },
  },
});
mock.timers.enable({ apis: ["Date"], now: Date.parse(expiresAt) + 1 });
try {
  await reject({});
} finally {
  mock.timers.reset();
}
await reject({
  observerStage0: {
    ...release,
    services: {
      ...services,
      readBefore: async (expected) => {
        const body = {
          ...expected,
          observedAt: new Date(Date.now() - 61000).toISOString(),
        };
        return {
          body,
          signature: sign(
            null,
            stage0WitnessBytes(body),
            witness.privateKey,
          ).toString("base64url"),
        };
      },
    },
  },
});
const approvalsRoute = base + "/actions/runs/" + os.run.id + "/approvals";
github.set(approvalsRoute, []);
await reject({});
github.set(approvalsRoute, [
  {
    ...os.approvals[0],
    comment:
      "Season1-H0-Observer-Manifest-SHA256: " + hash("a previous manifest"),
  },
]);
await reject({});
github.set(approvalsRoute, os.approvals);
await reject({
  observerStage0: {
    ...release,
    services: {
      ...services,
      readBefore: async (e) =>
        services.readBefore({ ...e, targetSha256: hash("other") }),
    },
  },
});
await reject({
  observerStage0: {
    ...release,
    services: { ...services, consumeTicket: async () => false },
  },
});
await reject({
  observerStage0: {
    ...release,
    services: {
      ...services,
      consumeTicket: async () => {
        throw Error("lost claim");
      },
    },
  },
});
if (pg) {
  for (const bad of [
    pg.wrongClaimant,
    pg.wrongWitness,
    pg.swapped,
    pg.wrongOid,
  ]) {
    await reject({
      observerStage0: { ...release, services: { ...services, ...bad } },
    });
    assert.equal(await pg.rowsFor(t0), 0);
  }
  for (const [bad, message] of [
    [pg.booleanVerifier, /TICKET_SESSION_UNVERIFIED/],
    [pg.protectedTlsWitness, /DATABASE_SESSION_UNVERIFIED/],
  ]) {
    event.length = 0;
    await assert.rejects(
      invoke("execute", {
        observerStage0: { ...release, services: { ...services, ...bad } },
      }),
      message,
    );
    assert.deepEqual(event, []);
    assert.equal(await pg.rowsFor(t0), 0);
  }
  // A valid allocation for another run exists in the same real ledger.
  await reject({
    observerStage0: {
      ...release,
      services: {
        ...services,
        readBrokerEvidence: async () =>
          brokerEvidence({ installTicketId: pg.other.installTicketId }),
      },
    },
  });
  assert.equal(await pg.rowsFor(t0), 0);
}
event.length = 0;
await assert.rejects(invoke("execute"), /INSTALLATION_UNKNOWN/);
assert.deepEqual(event, [
  "catalog",
  "claim",
  "credential",
  "submit",
  "independent-read",
]);
assert.equal(receipt.installation, "UNKNOWN");
if (pg) consumed = await pg.services.readConsumed(t0);
assert.equal(consumed.installTicketId, t0);
assert.equal(consumed.runSha256, fixture.approvedInstallerRunSha256);
assert.equal(consumed.manifestSha256, receipt.manifestSha256);
assert.equal(receipt.runId, os.run.id);
await reject({});
assert.deepEqual(event, ["independent-read"]);
// Only exercise the new routing. These canned database responses prove no
// hosted login or SQL installation. The underlying PG gate was tested in #175.
const definitions = [
  "fixture helper definition",
  "fixture observer definition",
];
const receiptReader = {
  observer: {
    oid: 201,
    name: "world_v2_season1_h0_observer",
    transport: registration.transport,
    routineDefinitionsSha256: hash(JSON.stringify(definitions)),
    prerequisiteManifestSha256: consumed.manifestSha256,
  },
  enrollment: {
    targetSha256: scoped.targetSha256,
    registrar: { oid: 101 },
    writer: { oid: 202 },
    reader: { oid: 203 },
  },
  observerBindingSha256: scoped.observerBindingSha256,
  beforeCatalogSha256: hash("catalog fixture"),
};
const catalog = {
  readOnly: true,
  rolesScoped: true,
  readerOid: 203,
  writerOid: 202,
  bindingSha256: scoped.observerBindingSha256,
  targetSha256: scoped.targetSha256,
  catalogSha256: receiptReader.beforeCatalogSha256,
  worldInitialized: false,
  worldVersion: null,
  eventSequence: null,
  simulationRows: 0,
  state: "ABSENT",
  ticketState: "ABSENT",
  ticketRows: null,
  exactRuntimeAcl: false,
};
const tx = {
  query: async (sql) => {
    if (sql === "set transaction isolation level repeatable read read only")
      return {};
    if (sql.startsWith("select oid::text")) return { rows: [{ oid: "201" }] };
    if (sql.includes("pg_get_functiondef"))
      return { rows: definitions.map((definition) => ({ definition })) };
    if (
      sql === "select world_v2.observe_season1_h0_enrollment() as observation"
    )
      return { rows: [{ observation: catalog }] };
    assert.fail("unrecognized observation");
  },
};
const independent = async (opts) => {
  assert.equal(acceptedProgram, manifest.programSha256);
  assert.equal(opts.user, "world_v2_season1_h0_observer");
  event.push("independent-read");
  return {
    database: { transaction: (fn) => fn(tx) },
    verifySession: async () => {},
    close: async () => {},
  };
};
event.length = 0;
await invoke("execute", {
  observerStage0: {
    ...release,
    services: {
      ...services,
      readReaderRegistration: async () => receiptReader,
      openIndependentReadback: independent,
    },
  },
});
assert.equal(receipt.installation, "MATCHED");
assert.equal(receipt.companion, "ABSENT");
assert.equal(submitCalls, 1);
assert.equal(claimCalls, 1);
assert.deepEqual(event, ["independent-read"]);
if (pg) {
  const before = pg.audited.length;
  await assert.rejects(
    invoke("execute", {
      observerStage0: {
        ...release,
        services: {
          ...services,
          readReaderRegistration: async () => receiptReader,
          openIndependentReadback: independent,
          readConsumed: () =>
            pg.services.readConsumed(pg.other.installTicketId),
        },
      },
    }),
    /INSTALLATION_UNKNOWN/,
  );
  assert.equal(receipt.installation, "UNKNOWN");
  assert.equal(await pg.rowsFor(t0), 1);
  assert.equal(claimCalls, 1);
  assert.equal(submitCalls, 1);
  assert(pg.audited.length > before);
  assert(
    pg.audited
      .slice(before)
      .every((r) => r.login === "h0_ticket_witness" && r.ro === "on"),
  );
  await pg.close();
}
console.log(
  JSON.stringify({
    ...(pg
      ? {
          postgresVersionNum: pg.version,
          lockWaitObserved: true,
          raceWinners: 1,
          immutableAllocation: true,
          mismatchedSessionsRejected: 4,
          booleanVerifierRejected: true,
          protectedTlsRejectedPlaintext: true,
          wrongRunReceipt: "UNKNOWN",
          ledgerReceiptReal: true,
          finalCatalogFixture: true,
          originalTicketRows: 1,
        }
      : {}),
    fixtureOnly: true,
    workflowPreflight: true,
    missingEnrollmentStopsBeforeNetwork: true,
    submittedPrograms: submitCalls,
    durableClaimCalls: claimCalls,
    unknownReadOnly: true,
    repeatSubmissions: submitCalls - 1,
    fixtureIndependentMatch: true,
    productionReceipts: 0,
  }),
);
