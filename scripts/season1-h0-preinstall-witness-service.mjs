/** Candidate service boundary; not a route or production registration. */
import { createPublicKey, verify } from "node:crypto";
import { forward490Canonical as canonical } from "./season1-490-forward.mjs";

const domain = "EconMindOS/season1-observer-preinstall-witness/v1\n";
const operation = "CATALOG_PREREQUISITES_ABSENT";
const ledger = "530cc4522fe42567d2308f7b514c62c40baf2c076b5171b68d0073cc0af9ed43";
const fixedRepo = "samuelq800/econmind-os";
const fixedWorkflow = ".github/workflows/release-world-v2-schema.yml";
const keys = ["installTicketId","ledger","manifestSha256","nativeApprovalSha256","runSha256","state","targetSha256","witnessPolicySha256"];
const sha = /^[a-f0-9]{64}$/u;
const oid = /^[1-9][0-9]{0,17}$/u;
const commit = /^[a-f0-9]{40}$/u;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const fail = () => new Error("SEASON1_H0_WITNESS_SERVICE_DENIED");
const same = (a,b) => canonical(a ?? null) === canonical(b ?? null);

export function createSeason1H0CatalogWitnessService({
  policy,
  authenticateActions,
  verifyNativeApproval,
  readFixedCatalog,
  sign,
  now = Date.now,
}) {
  const callbacks = [authenticateActions, verifyNativeApproval, readFixedCatalog, sign, now];
  if (
    !callbacks.every((f) => typeof f === "function") ||
    !sha.test(policy?.targetSha256 ?? "") || !sha.test(policy?.witnessPolicySha256 ?? "") ||
    typeof policy?.actionsAudience !== "string" || !policy.actionsAudience ||
    typeof policy?.publicKeyPem !== "string"
  ) throw fail();
  const fixed = Object.freeze({...policy});
  const publicKey = createPublicKey(fixed.publicKeyPem);
  if (publicKey.asymmetricKeyType !== "ed25519") throw fail();

  return async function attest({ bodyBytes, authorization }) {
    if (
      !Buffer.isBuffer(bodyBytes) || !bodyBytes.length || bodyBytes.length > 4096 ||
      typeof authorization !== "string" || !authorization || authorization.length > 8192
    ) throw fail();
    let body;
    try { body = JSON.parse(bodyBytes.toString("utf8")); } catch { throw fail(); }
    if (
      !body || Object.keys(body).sort().join(",") !== keys.join(",") ||
      !bodyBytes.equals(Buffer.from(canonical(body))) ||
      body.state !== operation || body.ledger !== ledger ||
      !uuid.test(body.installTicketId ?? "") || body.targetSha256 !== fixed.targetSha256 ||
      body.witnessPolicySha256 !== fixed.witnessPolicySha256 ||
      ![body.runSha256, body.manifestSha256, body.nativeApprovalSha256].every(x => sha.test(x ?? ""))
    ) throw fail();
    const caller = await authenticateActions(authorization, fixed.actionsAudience);
    if (
      caller?.repo !== fixedRepo || caller?.repositoryId !== 1308370230 ||
      caller?.workflowRef !== fixedRepo + "/" + fixedWorkflow + "@refs/heads/main" ||
      caller?.ref !== "refs/heads/main" || caller?.event !== "workflow_dispatch" ||
      caller?.environment !== "supabase-production" || caller?.audience !== fixed.actionsAudience ||
      caller?.attempt !== 1 || !oid.test(caller?.runId ?? "") ||
      !oid.test(caller?.checkRunId ?? "") || !commit.test(caller?.sha ?? "") ||
      !Number.isSafeInteger(caller?.dispatcherId) || caller.dispatcherId <= 0 ||
      caller.dispatcherId === 258837680
    ) throw fail();
    // Independently retrieve the original native run, deployment review and
    // signed manifest (e.g. prepareScopedH0ObserverProgram). The caller's
    // requested digests or an Actions identity alone never authorize a proof.
    const native = await verifyNativeApproval(Object.freeze({
      runId: caller.runId, checkRunId: caller.checkRunId,
      sha: caller.sha, dispatcherId: caller.dispatcherId,
    }));
    const expires = Date.parse(native?.expiresAt);
    if (
      !Number.isFinite(expires) || expires <= now() ||
      native?.runId !== caller.runId || native?.checkRunId !== caller.checkRunId ||
      native?.mainSha !== caller.sha ||
      native?.dispatcherId !== caller.dispatcherId || native?.environmentId !== 29683682828 ||
      native?.approvedBy !== 258837680 || !same(native?.expected, body)
    ) throw fail();

    // No caller-supplied arguments: the service owns TLS, DB login, exact fixed
    // read-only transaction and SQL, and checks the unchanging target itself.
    const observed = await readFixedCatalog();
    const observedMs = Date.parse(observed?.observedAt);
    const statement = {
      state: operation, ledger, targetSha256: fixed.targetSha256,
      observedAt: observed?.observedAt,
    };
    if (
      !Number.isFinite(observedMs) || new Date(observedMs).toISOString() !== observed.observedAt ||
      !same(observed, statement) || observedMs > now() || now() - observedMs >= 60000 || now() >= expires
    ) throw fail();
    const proof = Object.freeze({ ...body, observedAt: observed.observedAt });
    const bytes = Buffer.from(domain + canonical(proof));
    const signature = await sign(Buffer.from(bytes));
    const raw = Buffer.from(typeof signature === "string" ? signature : "", "base64url");
    if (
      raw.length !== 64 || raw.toString("base64url") !== signature ||
      now() - observedMs >= 60000 || now() >= expires || !verify(null,bytes,publicKey,raw)
    ) throw fail();
    return { body: proof, signature };
  };
}
