/** Adapter for a separately approved registrar service. No CLI, database
 * transport, managed API key or deployable registration is provided here.
 */
import { createHash, createPublicKey, verify } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { validateProtection } from "./check-world-v2-season1-install-protection.mjs";
import {
  forward490Canonical,
  loadForward490Source,
  renderForward490Installation,
  verifyForward490Readback,
} from "./season1-490-forward.mjs";
import {
  verifySeason1NativeApproval,
  verifySeason1NativeRun,
  season1SimulationSource as fixed,
} from "./world-v2-season1-490-install-review.mjs";
import { verifyRegisteredWorldSeason1Release } from "./world-v2-season1-forward-review.mjs";
import { verifySeason1H0BeforeInstall } from "./world-v2-season1-fixed-h0.mjs";

export const forward490ProtectedInstaller = null;
export const forward490InstallExecutionDomain =
  "EconMindOS/season1-490-forward-protected-install-execution/v1\n";

const environmentId = 29683682828;
const git = promisify(execFile);
const sha = /^[a-f0-9]{64}$/u;
const requireProof = (condition, code) => {
  if (!condition) throw new Error("SEASON1_490_FORWARD_INSTALL_" + code);
};
const digest = (value) =>
  createHash("sha256").update(forward490Canonical(value)).digest("hex");

export async function runForward490ProtectedInstallation({
  sourceRoot,
  registration = forward490ProtectedInstaller,
  os,
  world,
  bundle,
  verifyExecutor,
  executeTopLevel,
  openIndependentReader,
  now = Date.now(),
}) {
  requireProof(
    registration &&
      sha.test(registration.executorPolicySha256 ?? "") &&
      sha.test(registration.readerBindingSha256 ?? "") &&
      registration.readerBindingSha256 !== registration.executorPolicySha256 &&
      registration.manifestRegistration?.worldCommit ===
        registration.mergedCommit &&
      registration.manifestRegistration?.osCommit === registration.osCommit,
    "NOT_REGISTERED",
  );
  verifySeason1NativeRun(registration, os);
  const protection = validateProtection(os.environment, os.branchPolicies, {
    environmentId,
  });
  verifyRegisteredWorldSeason1Release(registration, world);
  const [head, changes] = await Promise.all([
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
    head.stdout.trim() === registration.mergedCommit &&
      changes.stdout.trim() === "",
    "SOURCE_REVISION_UNVERIFIED",
  );
  const manifest = bundle?.manifest;
  requireProof(
    registration.h0Receipt &&
      registration.h0Receipt.manifestSha256 === manifest?.h0ManifestSha256 &&
      registration.h0Receipt.brokerSha256 === manifest.h0BrokerSha256 &&
      registration.h0Receipt.targetSha256 === manifest.targetSha256,
    "H0_BINDING_UNVERIFIED",
  );
  const source = await loadForward490Source(sourceRoot);
  const scope = JSON.parse(Buffer.from(world.scope.content, "base64"));
  requireProof(
    scope.sql.includes(
      `database/proposals/season1-490-forward/install.sql sha256:${source.manifest.programSha256}`,
    ) &&
      scope.data_digests.includes(
        `docs/reports/world-connection/season1-adr21-conversion/review-package/season1-production-simulation.jsonl sha256:${fixed.dataSha256}`,
      ),
    "WORLD_SCOPE_UNVERIFIED",
  );
  const signedInstall = {
    manifest,
    signature: bundle?.signature,
    permit: bundle?.permit,
    enrollment: registration.manifestRegistration,
  };
  const rendered = renderForward490Installation({
    ...signedInstall,
    source,
    now,
  });
  verifySeason1NativeApproval(
    registration,
    os,
    rendered.manifestSha256,
    `Season 1 490 installation ${rendered.manifestSha256}`,
  );
  const claims = {
    schemaVersion: "season1-490-forward-protected-install-execution-v1",
    runId: String(os.run.id),
    runAttempt: os.run.run_attempt,
    environmentId,
    protection,
    manifestSha256: rendered.manifestSha256,
    programSha256: rendered.programSha256,
    targetSha256: manifest.targetSha256,
    executorPolicySha256: registration.executorPolicySha256,
    readerBindingSha256: registration.readerBindingSha256,
  };
  requireProof(
    forward490Canonical(bundle?.execution ?? null) ===
      forward490Canonical(claims),
    "RUN_BINDING_UNVERIFIED",
  );
  const key = createPublicKey(registration.manifestRegistration.publicKeyPem);
  const sig = Buffer.from(bundle?.executionSignature ?? "", "base64url");
  requireProof(
    key.asymmetricKeyType === "ed25519" &&
      sig.length === 64 &&
      sig.toString("base64url") === bundle.executionSignature &&
      verify(
        null,
        Buffer.from(
          forward490InstallExecutionDomain + forward490Canonical(claims),
        ),
        key,
        sig,
      ),
    "EXECUTION_ISSUER_UNVERIFIED",
  );

  // Capabilities come from the reviewed host adapter, not dispatch or a bundle.
  const expectedExecutor = {
    policySha256: registration.executorPolicySha256,
    operation: "INSTALL_SEASON1_490_SCHEMA_AND_REGISTER_ONE_PERMIT",
    login: manifest.registrar,
    targetSha256: manifest.targetSha256,
  };
  requireProof(
    forward490Canonical(await verifyExecutor(claims)) ===
      forward490Canonical(expectedExecutor),
    "EXECUTOR_UNVERIFIED",
  );
  const reader = await openIndependentReader();
  try {
    requireProof(
      reader.bindingSha256 === registration.readerBindingSha256 &&
        reader.login === manifest.reader,
      "INDEPENDENT_READER_UNVERIFIED",
    );
    const read = (inspect) =>
      reader.database.transaction(async (tx) => {
        await tx.query(
          "set transaction isolation level repeatable read read only",
        );
        await reader.verifySession(tx);
        return inspect(tx);
      });
    requireProof(
      await read(async (tx) => {
        const { rows } = await tx.query(
          `select session_user as login,
            current_user=session_user and current_setting('role')='none' as scoped,
            to_regclass('world_v2.opening_seed_simulation_source') is null
              and to_regclass('world_v2.season1_490_forward_installation') is null as fresh`,
        );
        return (
          rows.length === 1 &&
          rows[0].login === manifest.reader &&
          rows[0].scoped === true &&
          rows[0].fresh === true
        );
      }),
      "INDEPENDENT_READER_UNVERIFIED",
    );
    await verifySeason1H0BeforeInstall(
      reader.database,
      registration,
      manifest.targetSha256,
      sourceRoot,
      reader.verifySession,
    );
    let acknowledgementMissing = false;
    try {
      // Submit the byte-pinned top-level transaction once. SQL enforces the
      // live registrar, physical target, H0, ledger, ACLs and deadline.
      await executeTopLevel({ program: rendered.program, claims });
    } catch {
      acknowledgementMissing = true;
    }
    let receipt;
    try {
      receipt = await read((tx) =>
        verifyForward490Readback({ tx, ...signedInstall }),
      );
    } catch (cause) {
      throw new Error("SEASON1_490_FORWARD_INSTALL_OUTCOME_UNCONFIRMED", {
        cause,
      });
    }
    return {
      status: "INSTALLATION_VERIFIED_BY_READBACK",
      acknowledgementMissing,
      manifestSha256: rendered.manifestSha256,
      programSha256: rendered.programSha256,
      installationReceiptSha256: digest(receipt),
      receipt,
    };
  } finally {
    await reader.close();
  }
}
