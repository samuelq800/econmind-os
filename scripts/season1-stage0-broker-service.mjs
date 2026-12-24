// Broker-side only. The host provides its reviewed, pre-dispatch order,
// authenticated native GitHub reader, independent ledger sessions and signer.
// The Actions consumer receives only readBrokerEvidence.
import { createPublicKey } from "node:crypto";
import { link, mkdtemp, open, readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import { validateProtection } from "./check-world-v2-season1-install-protection.mjs";
import { verifySeason1NativeRun } from "./world-v2-season1-490-install-review.mjs";
import {
  observerOwnerRunSha256,
  observerPrerequisiteIntent,
  requireApprovalWindow,
} from "./season1-h0-observer-approval.mjs";
import {
  stage0BrokerEvidenceBytes,
  verifyStage0BrokerEvidence,
} from "./season1-stage0-signed-preflight-evidence.mjs";
import { requireManagedRegistrarPolicy } from "./world-v2-managed-registrar.mjs";

const repo = "/repos/samuelq800/econmind-os";
const environment = repo + "/environments/supabase-production";
const environmentId = 29683682828;
const hex = /^[0-9a-f]{64}$/u;
const requireFact = (fact) => {
  if (!fact) throw Error("SEASON1_STAGE0_BROKER_ISSUANCE_UNVERIFIED");
};

function objectPath(directory, request) {
  requireFact(
    path.isAbsolute(directory) &&
      typeof request?.osCommit === "string" &&
      typeof request.intentSha256 === "string" &&
      Number.isSafeInteger(request.runId) &&
      request.runId > 0 &&
      request.runAttempt === 1 &&
      /^[a-f0-9]{40}$/u.test(request.osCommit) &&
      hex.test(request.intentSha256),
  );
  return path.join(
    directory,
    [
      request.osCommit,
      request.runId,
      request.runAttempt,
      request.intentSha256,
    ].join("-") + ".json",
  );
}

// directory is pinned by the host, private and on one filesystem. A separate
// reader can receive a read-only mount; the final object never changes.
export function readStage0BrokerObject(directory, request) {
  return readFile(objectPath(directory, request), "utf8").then(JSON.parse);
}

async function publish(directory, request, envelope) {
  const target = objectPath(directory, request);
  const metadata = await stat(directory);
  requireFact(metadata.isDirectory() && (metadata.mode & 0o022) === 0);
  const temporary = await mkdtemp(path.join(directory, ".publishing-"));
  try {
    const name = path.join(temporary, "envelope");
    const file = await open(name, "wx", 0o600);
    try {
      await file.writeFile(JSON.stringify(envelope) + "\n");
      await file.sync();
    } finally {
      await file.close();
    }
    try {
      await link(name, target);
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
    const dir = await open(directory, "r");
    try {
      await dir.sync();
    } finally {
      await dir.close();
    }
    return await readStage0BrokerObject(directory, request);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

// Validate the authenticated session, role OID, and the effective privileges on
// both ledger tables inside the very transaction that performs the operation.
async function queryAs(connection, identity, reading, sql, args) {
  return connection.database.transaction(async (tx) => {
    if (reading) await tx.query("SET TRANSACTION READ ONLY");
    requireFact((await connection.verifySession(tx)) === undefined);
    const result = await tx.query(
      `SELECT 1 AS matched FROM pg_catalog.pg_roles r
      WHERE r.rolname = session_user AND current_user = session_user
        AND r.rolname = $1 AND r.oid = $2::oid AND current_database() = 'postgres'
        AND current_setting('role')='none'
        AND NOT EXISTS (SELECT FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid)
        AND r.rolcanlogin AND NOT (r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls)
        AND (current_setting('transaction_read_only') = 'on') = $3::boolean
        AND NOT has_schema_privilege(current_user, 'season1_h0_ticket', 'CREATE')
        AND NOT has_function_privilege(current_user, 'season1_h0_ticket.claim(text,text,text,text)', 'EXECUTE')
        AND NOT EXISTS (
          SELECT 1 FROM unnest(ARRAY['season1_h0_ticket.assignment','season1_h0_ticket.consumption']) t(tbl)
          CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN']) p(perm)
          WHERE has_table_privilege(current_user,t.tbl,p.perm) <>
            (($3 AND p.perm='SELECT') OR (NOT $3 AND t.tbl='season1_h0_ticket.assignment' AND p.perm='INSERT'))
          OR CASE WHEN p.perm IN ('SELECT','INSERT','UPDATE','REFERENCES') THEN
            has_any_column_privilege(current_user,t.tbl,p.perm) <>
            (($3 AND p.perm='SELECT') OR (NOT $3 AND t.tbl='season1_h0_ticket.assignment' AND p.perm='INSERT'))
            ELSE false END)`,
      [identity.name, identity.oid, reading],
    );
    requireFact(result.rows.length === 1);
    return tx.query(sql, args);
  });
}

// Operator-side issuance. The order is commissioned before dispatch; a caller
// can select only a native run ID. An INSERT error is reconciled by a
// separate, committed read. It never selects or allocates a replacement.
export async function issueStage0BrokerOrder({
  order,
  runId,
  get,
  allocator,
  witness,
  sign,
  directory,
}) {
  const { registration, managed, expiresAt, ledger } = structuredClone(order);
  const { policy, attestor } = requireManagedRegistrarPolicy(
    managed,
    registration,
    registration.observerOwner.issuerPublicKeyPem,
  );
  const trust = policy.stage0;
  const brokerKey = createPublicKey(trust.brokerPublicKeyPem);
  requireFact(
    brokerKey.asymmetricKeyType === "ed25519" &&
      !brokerKey.equals(attestor) &&
      !brokerKey.equals(createPublicKey(trust.witnessPublicKeyPem)) &&
      !brokerKey.equals(
        createPublicKey(registration.observerOwner.issuerPublicKeyPem),
      ) &&
      hex.test(trust.brokerPolicySha256) &&
      allocator !== witness &&
      allocator.database !== witness.database &&
      [ledger.allocator, ledger.witness].every(
        (i) =>
          typeof i.name === "string" &&
          /^[a-z][a-z0-9_]{0,62}$/u.test(i.name) &&
          Number.isInteger(i.oid) &&
          i.oid > 0 &&
          i.oid <= 4294967295,
      ) &&
      ledger.allocator.oid !== ledger.witness.oid &&
      ledger.allocator.name !== ledger.witness.name &&
      Number.isSafeInteger(runId) &&
      runId > 0 &&
      path.isAbsolute(directory),
  );
  const runRoute = repo + "/actions/runs/" + runId;
  const [run, branch, env, policies, jobs] = await Promise.all([
    get(runRoute),
    get(repo + "/branches/main"),
    get(environment),
    get(environment + "/deployment-branch-policies?per_page=100"),
    get(runRoute + "/attempts/1/jobs?per_page=100"),
  ]);
  const os = { run, mainCommit: branch.commit.sha };
  verifySeason1NativeRun(registration, os);
  requireFact(
    branch.name === "main" &&
      run.id === runId &&
      jobs.total_count === jobs.jobs.length &&
      jobs.jobs.filter((j) => j.name === "observer-preflight").length === 1,
  );
  const job = jobs.jobs.find((j) => j.name === "observer-preflight");
  requireFact(
    job.run_id === runId &&
      job.head_sha === registration.osCommit &&
      job.status === "in_progress" &&
      job.conclusion === null,
  );
  const protection = validateProtection(env, policies, { environmentId });
  const intentSha256 = observerPrerequisiteIntent(
    registration,
    expiresAt,
    protection,
  );
  requireFact(
    intentSha256 === registration.authorizedManifestSha256 &&
      run.display_title === "Season 1 H0 observer installation " + intentSha256,
  );
  requireApprovalWindow(run.created_at, expiresAt, Date.now());
  const runSha256 = observerOwnerRunSha256(registration, os, protection);
  const ticket = registration.observerOwner.installTicketId;
  const params = [ticket, runSha256, intentSha256, expiresAt];
  try {
    await queryAs(
      allocator,
      ledger.allocator,
      false,
      "INSERT INTO season1_h0_ticket.assignment (ticket_id, run_digest, intent_digest, expires_at) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING",
      params,
    );
  } catch (error) {
    if (!["ECONNRESET", "EPIPE", "08006", "57P01"].includes(error.code))
      throw error;
    // A lost commit response is resolved only by the independent read.
  }
  const confirmed = await queryAs(
    witness,
    ledger.witness,
    true,
    "SELECT 1 AS matched FROM season1_h0_ticket.assignment WHERE ticket_id=$1 AND run_digest=$2 AND intent_digest=$3 AND expires_at=$4 AND expires_at>clock_timestamp()",
    params,
  );
  requireFact(confirmed.rows.length === 1 && confirmed.rows[0].matched === 1);
  const request = {
    runId,
    runAttempt: 1,
    osCommit: registration.osCommit,
    intentSha256,
  };
  const context = {
    registration,
    os,
    protection,
    brokerPublicKeyPem: trust.brokerPublicKeyPem,
    brokerPolicySha256: trust.brokerPolicySha256,
  };
  const verify = (envelope) => {
    verifyStage0BrokerEvidence({ ...context, envelope });
    return envelope;
  };
  try {
    return verify(await readStage0BrokerObject(directory, request));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const issuedAt = Date.now();
  requireApprovalWindow(run.created_at, expiresAt, issuedAt);
  const body = {
    operation: "PROVISION_FIXED_H0_OBSERVER",
    repositoryId: run.repository.id,
    workflowPath: registration.workflowPath,
    environmentId,
    runId,
    runAttempt: 1,
    dispatcherId: registration.dispatcherId,
    osCommit: registration.osCommit,
    brokerPolicySha256: trust.brokerPolicySha256,
    installTicketId: ticket,
    intentSha256,
    runSha256,
    issuedAt: new Date(issuedAt).toISOString(),
    expiresAt,
  };
  const envelope = verify({
    body,
    signature: await sign(stage0BrokerEvidenceBytes(body)),
  });
  return verify(await publish(directory, request, envelope));
}
