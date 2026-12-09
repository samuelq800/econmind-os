/** Forward 490 import under the existing protected job. Only two scoped database
 * connections are used; schema installation and permit registration are separate.
 */
import { createHash, createPublicKey, verify } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  forward490Canonical,
  loadForward490Source,
  verifyForward490InstallationSignature,
  verifyForward490Readback,
} from "./season1-490-forward.mjs";
import { forwardWorldRelease } from "./season1-490-forward-permit.mjs";
import { validForward490Login } from "./season1-490-forward-enrollment-review.mjs";
import {
  season1SimulationSource as fixed,
  verifySeason1NativeApproval,
  verifySeason1NativeRun,
} from "./world-v2-season1-490-install-review.mjs";
import { verifyRegisteredWorldSeason1Release } from "./world-v2-season1-forward-review.mjs";
import { validateProtection } from "./check-world-v2-season1-install-protection.mjs";
import { validateSeason1Transport } from "./season1-490-transport.mjs";

export const forward490ImportRegistration = null;
export const forward490ImportDomain =
  "EconMindOS/season1-490-forward-protected-execution/v1\n";
const environmentId = 29683682828;
const repository = "samuelq800/econmind-os";
const hex = /^[a-f0-9]{64}$/u;
const commit = /^[a-f0-9]{40}$/u;
const reference = /^[A-Z][A-Z0-9]*(?:[_-][A-Z0-9]+)*$/u;
const readOnly = "set transaction isolation level repeatable read read only";
const hash = (value) => createHash("sha256").update(value).digest("hex");
const digest = (value) => hash(forward490Canonical(value));
const git = promisify(execFile);
const requireProof = (condition, code) => {
  if (!condition) throw Error("SEASON1_490_FORWARD_" + code);
};

export function requireForward490ImportRegistration(registration) {
  requireProof(
    registration &&
      registration.readerRole !== registration.publisherRole &&
      [registration.readerRole, registration.publisherRole].every(
        validForward490Login,
      ) &&
      hex.test(registration.installationManifestSha256 ?? "") &&
      hex.test(registration.installationReceiptSha256 ?? "") &&
      commit.test(registration.installationOsCommit ?? "") &&
      hex.test(registration.installationApprovalSha256 ?? "") &&
      typeof registration.issuer?.publicKeyPem === "string" &&
      typeof registration.issuer.keyId === "string" &&
      registration.issuer.keyId.length > 0 &&
      typeof registration.issuer.ownerIdentity === "string" &&
      registration.issuer.ownerIdentity.length > 0,
    "IMPORT_NOT_REGISTERED",
  );
}

function bindReaderSession(connection) {
  return {
    transaction: (work) =>
      connection.database.transaction(async (tx) => {
        // The frozen World readback must set isolation before the first SELECT.
        let checked = false;
        return work({
          async query(statement, parameters) {
            if (checked) return tx.query(statement, parameters);
            requireProof(
              statement === readOnly,
              "AUDIT_TRANSACTION_UNVERIFIED",
            );
            const result = await tx.query(statement, parameters);
            await connection.verifySession(tx);
            checked = true;
            return result;
          },
        });
      }),
  };
}

export async function runSeason1ForwardProtectedImport({
  sourceRoot,
  registration = forward490ImportRegistration,
  world,
  os,
  bundle,
  operation,
  connect,
  loadRuntime,
  now = Date.now(),
}) {
  requireProof(operation === "import" && registration, "IMPORT_NOT_REGISTERED");
  requireForward490ImportRegistration(registration);
  verifyRegisteredWorldSeason1Release(registration, world);
  verifySeason1NativeRun(registration, os);
  const protection = validateProtection(os.environment, os.branchPolicies, {
    environmentId,
  });
  const transport = validateSeason1Transport(registration.transport, fixed);
  const { manifest, authorization, signature, installation, importManifest } =
    bundle ?? {};
  requireProof(
    installation?.manifest &&
      typeof importManifest === "string" &&
      Buffer.byteLength(importManifest) <= 16384 &&
      typeof registration.registeredNode === "string" &&
      registration.registeredNode.length > 0 &&
      typeof registration.buildRef === "string" &&
      registration.buildRef.length > 0 &&
      typeof registration.rollbackRef === "string" &&
      registration.rollbackRef.length > 0,
    "IMPORT_BINDING_UNVERIFIED",
  );
  const installationEvidence = {
    manifest: installation.manifest,
    signature: installation.signature,
    enrollment: {
      worldCommit: registration.mergedCommit,
      osCommit: registration.installationOsCommit,
      protectedApprovalSha256: registration.installationApprovalSha256,
      publisher: registration.publisherRole,
      reader: registration.readerRole,
      publicKeyPem: registration.issuer.publicKeyPem,
      registeredNode: registration.registeredNode,
      buildRef: registration.buildRef,
      rollbackRef: registration.rollbackRef,
    },
  };
  const installationManifestSha256 = verifyForward490InstallationSignature({
    ...installationEvidence,
    now,
  });
  requireProof(
    installationManifestSha256 === registration.installationManifestSha256,
    "INSTALLATION_NOT_ENROLLED",
  );

  const installed = installation.manifest;
  const worldRelease = forwardWorldRelease(
    installed,
    installationEvidence.enrollment,
  );
  requireProof(
    forward490Canonical(worldRelease) === importManifest &&
      hash(importManifest) ===
        installed.initialPermit.worldReleaseManifestSha256,
    "WORLD_RELEASE_UNVERIFIED",
  );
  const expected = {
    schemaVersion: "season1-490-forward-protected-import-v2",
    purpose: worldRelease.purpose,
    repository,
    environmentId,
    protection,
    osCommit: registration.osCommit,
    worldCommit: registration.mergedCommit,
    transport,
    targetSha256: installed.targetSha256,
    installationManifestSha256,
    installationReceiptSha256: registration.installationReceiptSha256,
    importManifestSha256: hash(importManifest),
    reference: manifest?.reference,
    expiresAt: manifest?.expiresAt,
  };
  requireProof(
    typeof expected.reference === "string" &&
      reference.test(expected.reference) &&
      expected.reference === installed.initialPermit.reference &&
      typeof expected.expiresAt === "string" &&
      Number.isFinite(Date.parse(expected.expiresAt)) &&
      new Date(expected.expiresAt).toISOString() === expected.expiresAt &&
      now < Date.parse(expected.expiresAt) &&
      forward490Canonical(manifest) === forward490Canonical(expected),
    "IMPORT_BINDING_UNVERIFIED",
  );
  const manifestSha256 = digest(expected);
  verifySeason1NativeApproval(
    registration,
    os,
    manifestSha256,
    `Season 1 490 import ${manifestSha256}`,
  );
  // GitHub issues the run ID after dispatch. The run title approves the
  // pre-dispatch manifest digest; the issuer signs that digest and this run.
  const execution = {
    schemaVersion: "season1-490-forward-protected-execution-v1",
    manifestSha256,
    runId: String(os.run.id),
  };
  requireProof(
    forward490Canonical(authorization ?? null) ===
      forward490Canonical(execution),
    "IMPORT_RUN_BINDING_UNVERIFIED",
  );
  const key = createPublicKey(registration.issuer.publicKeyPem);
  const bytes = Buffer.from(
    typeof signature === "string" ? signature : "",
    "base64url",
  );
  requireProof(
    key.asymmetricKeyType === "ed25519" &&
      bytes.length === 64 &&
      bytes.toString("base64url") === signature &&
      verify(
        null,
        Buffer.from(forward490ImportDomain + forward490Canonical(execution)),
        key,
        bytes,
      ),
    "IMPORT_ISSUER_UNVERIFIED",
  );
  const scope = JSON.parse(Buffer.from(world.scope.content, "base64"));
  requireProof(
    scope.sql.includes(
      `database/proposals/season1-490-forward/install.sql sha256:${installed.worldProgramSha256}`,
    ) &&
      scope.data_digests.includes(
        `docs/reports/world-connection/season1-adr21-conversion/review-package/season1-production-simulation.jsonl sha256:${fixed.dataSha256}`,
      ),
    "IMPORT_WORLD_SCOPE_UNVERIFIED",
  );
  const [revision, changes] = await Promise.all([
    git("git", ["-C", sourceRoot, "rev-parse", "HEAD"]),
    git("git", [
      "-C",
      sourceRoot,
      "status",
      "--porcelain=v1",
      "--untracked-files=no",
    ]),
  ]);
  requireProof(
    revision.stdout.trim() === registration.mergedCommit &&
      changes.stdout.trim() === "",
    "SOURCE_REVISION_UNVERIFIED",
  );
  const [source, runtime] = await Promise.all([
    loadForward490Source(sourceRoot),
    loadRuntime(sourceRoot),
  ]);

  const connections = [];
  async function open(kind, role) {
    const connection = await connect(kind, role, transport);
    connections.push(connection);
    return connection;
  }
  try {
    const readerConnection = await open("reader", registration.readerRole);
    const reader = bindReaderSession(readerConnection);
    const audit = () =>
      reader.transaction(async (tx) => {
        await tx.query(readOnly);
        const observed = await verifyForward490Readback({
          tx,
          ...installationEvidence,
        });
        requireProof(
          digest(observed) === registration.installationReceiptSha256,
          "INSTALLATION_RECEIPT_UNVERIFIED",
        );
        return observed;
      });
    await audit();

    const publisherConnection = await open(
      "publisher",
      registration.publisherRole,
    );
    requireProof(
      publisherConnection.database !== readerConnection.database,
      "SEPARATE_READER_REQUIRED",
    );
    const publisher = {
      transaction: (work) =>
        publisherConnection.database.transaction(async (tx) => {
          await publisherConnection.verifySession(tx);
          return work(tx);
        }),
    };
    await publisher.transaction(async (tx) => {
      const { rows } = await tx.query(
        "select * from world_v2.read_season1_simulation_permit($1)",
        [expected.reference],
      );
      requireProof(
        rows.length === 1 &&
          typeof rows[0].canonical_authorization === "string" &&
          typeof rows[0].signature_base64url === "string" &&
          hash(rows[0].canonical_authorization) ===
            installed.initialPermit.authorizationSha256 &&
          hash(rows[0].signature_base64url) ===
            installed.initialPermit.signatureSha256,
        "STORED_INITIAL_PERMIT_UNVERIFIED",
      );
      const deadline =
        rows.length === 1
          ? Date.parse(
              JSON.parse(rows[0].canonical_authorization).expiresAtReal,
            )
          : NaN;
      requireProof(
        Number.isFinite(deadline) && deadline <= Date.parse(expected.expiresAt),
        "IMPORT_PERMIT_DEADLINE_UNBOUND",
      );
    });
    const integration = runtime.createSeason1SimulationImport({
      publisher,
      reader,
      trustedKeys: new Map([
        [
          registration.issuer.keyId,
          { ownerIdentity: registration.issuer.ownerIdentity, publicKey: key },
        ],
      ]),
      releaseManifest: importManifest,
      conversionManifest: source.conversionManifest,
      simulationJsonl: source.simulationJsonl,
    });
    let disposition;
    try {
      disposition = await integration.importSource(expected.reference);
      requireProof(
        ["IMPORTED", "ALREADY_IMPORTED"].includes(disposition),
        "IMPORT_DISPOSITION_UNVERIFIED",
      );
    } catch (error) {
      if (
        typeof runtime.PostgresTransactionError !== "function" ||
        !(error instanceof runtime.PostgresTransactionError) ||
        error.outcome !== "COMMIT_OUTCOME_UNKNOWN"
      )
        throw error;
      // A matching receipt may predate this attempt. This is confirmation of
      // the durable batch, without attributing a write to this connection.
      disposition = "BATCH_CONFIRMED_BY_READBACK";
    }
    let receipt;
    try {
      receipt = await integration.readback(expected.reference);
      await audit();
      requireProof(
        receipt.batchId === expected.reference &&
          typeof receipt.writtenAt === "string" &&
          receipt.targetSha256 === expected.targetSha256 &&
          receipt.releaseManifestSha256 === expected.importManifestSha256 &&
          receipt.worldVersion === "0" &&
          receipt.eventSequence === "0" &&
          receipt.admitted === false &&
          receipt.records.length === 490,
        "IMPORT_RECEIPT_UNVERIFIED",
      );
    } catch (cause) {
      if (disposition !== "BATCH_CONFIRMED_BY_READBACK") throw cause;
      throw Error("SEASON1_490_FORWARD_IMPORT_OUTCOME_UNCONFIRMED", { cause });
    }
    return {
      operation,
      disposition,
      manifestSha256,
      installationManifestSha256,
      installationReceiptSha256: registration.installationReceiptSha256,
      worldReleaseManifestSha256: receipt.releaseManifestSha256,
      sourceCommit: registration.mergedCommit,
      projectRef: fixed.projectRef,
      registeredNode: registration.registeredNode,
      buildRef: registration.buildRef,
      batchId: receipt.batchId,
      writtenAt: receipt.writtenAt,
      receiptStatus: "RECORDED",
      targetSha256: receipt.targetSha256,
      dataSha256: fixed.dataSha256,
      records: receipt.records,
      worldVersion: receipt.worldVersion,
      eventSequence: receipt.eventSequence,
      admitted: receipt.admitted,
    };
  } finally {
    await Promise.allSettled(
      connections.map((connection) => connection.close()),
    );
  }
}
