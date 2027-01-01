// Fixed protected entry. No imported executor accepting caller SQL, endpoints,
// callbacks, preapproved results, a writer password or a replacement clock.
import { beginRecoveryProgress } from './recovery-progress.mjs';
import { assertHandoffWindow, recoveryHandoffError } from './handoff-window-review.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { FIXED } from '../season1-dual-admin-atomic-import.mjs';
import { history, need, base, sha, exact, old } from './evidence.mjs';
import { successorParse as parse, successorContext as context, successorCurrent as current } from './consumed-claim-successor-context.mjs';
import { collectActualFailedRecovery } from './consumed-claim-native-failure-readonly.mjs';
import { collectActualSuccessorDiscovery } from './consumed-claim-database-readonly.mjs';
import { catalogPlan, checkSnapshot, fresh, compile } from './consumed-claim-successor-plan.mjs';
import { successorObserve } from './consumed-claim-successor-host.mjs';
import {
  historicalSources,
  handoffGet,
  waitForHandoffRef,
} from '../preopen-first-epoch-native-controller.mjs';
import {
  measureFirstEpochNativeCheckouts,
  isMeasuredFirstEpochNativeCheckout,
  readMeasuredFirstEpochOwnerCandidate,
} from '../preopen-first-epoch-native-checkout-review.mjs';
import { createHandoffChallenge } from '../preopen-ticket-encrypted-handoff-review.mjs';
import { boundedReadback, verifyVirginReadbackPreflight } from '../preopen-first-epoch-native-issuer.mjs';
import { classifyEpochReconciliation } from '../preopen-epoch-executor-review.mjs';

const attempts = new Set(),
  spent = new Set();
const e = process.env;
const query = (sql, timeout) =>
  fetch('https://api.supabase.com/v1/projects/' + FIXED.projectRef + '/database/query', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(timeout),
    headers: { Authorization: 'Bearer ' + e.SUPABASE_ACCESS_TOKEN, 'Content-Type': 'application/json' },
    // Use explicit READ ONLY on the approved postgres connection. The locked
    // rehearsal must be READ WRITE with a final ROLLBACK for FOR UPDATE.
    body: JSON.stringify({ query: sql, read_only: false }),
  });
const read = async (sql) => {
  need(sql.startsWith('BEGIN ') && sql.endsWith('ROLLBACK;'), 'READ_FRAME');
  const result = await boundedReadback(await query(sql, 11000));
  need(result.outcome === 'HTTP_OK' && Array.isArray(result.rows), 'READ_TRANSPORT');
  return result.rows;
};
const absence=(a)=>collectActualSuccessorDiscovery({failedRun:a.outer.failedRun,registrationRef:a.i.priorUnregisteredAttemptRef,oldRun:old.run,oldAuthority:old.sha,oldTypedTicket:a.typedTicketSha256},e.SUPABASE_ACCESS_TOKEN);
async function prearm(a, c, db) {
  const [rows, links, streams] = await Promise.all([read(c.query), read(db.linkQuery), db.read(a.i.worldId), absence(a)]);
  fresh(a, c, rows);
  need(
    links.length === 1 && links[0].linked === true && streams.every((r) => r.length === 0),
    'LINK_OR_PRIOR',
  );
  const rehearsal = await read(c.lock);
  need(rehearsal.length === 1 && exact(rehearsal[0], ['checkpoint', 'sources']), 'LOCK_PROBE');
  checkSnapshot(a, rehearsal[0].checkpoint);
}
async function publish(a, arm) {
  const { DefaultArtifactClient } = await import('@actions/artifact');
  const dir = await fs.mkdtemp(path.join(e.RUNNER_TEMP, 'epoch1-recovery-')),
    file = path.join(dir, 'arm.json');
  await fs.writeFile(file, JSON.stringify(arm), { flag: 'wx', mode: 0o600 });
  // No private recipient key is ever written. The single immutable run
  // artifact signals that bound SCRAM sessions and the historical plan are ready.
  const r = await new DefaultArtifactClient().uploadArtifact('preopen-successor-arm-' + a.runId, [file], dir, {
    retentionDays: 1,
  });
  need(
    Number.isSafeInteger(r.id) && r.id > 0 && r.size > 0 && /^[a-f0-9]{64}$/.test(r.digest),
    'ARM_ARTIFACT',
  );
}
async function receive(a, arm) {
  const branch = 'preopen-successor/' + a.manifest + '/' + a.runId;
  const w = assertHandoffWindow(a, arm);
  let ref;
  try {
    ref = await waitForHandoffRef(
      {
        branch,
        challengeExpiresAt: w.pollChallengeExpiresAt,
        intentExpiresAt: a.i.expiresAt,
      },
      () => handoffGet(base + '/git/ref/heads/' + branch, e.GITHUB_TOKEN, true,
        Math.min(8000, w.cutoff - Date.now())),
    );
  } catch (error) {
    if (Date.now() >= w.cutoff) throw Error('RECOVERY_HANDOFF_REF_TIMEOUT');
    throw recoveryHandoffError('ref', error);
  }
  assertHandoffWindow(a, arm);
  let file;
  try {
    file = await handoffGet(
      base + '/contents/preopen-successor.json?ref=' + ref.object.sha,
      e.GITHUB_TOKEN,
      false,
      Math.min(8000, w.cutoff - Date.now()),
    );
  } catch (error) {
    if (Date.now() >= w.cutoff) throw Error('RECOVERY_HANDOFF_WINDOW');
    throw recoveryHandoffError('content', error);
  }
  assertHandoffWindow(a, arm);
  need(
    file.type === 'file' &&
      file.encoding === 'base64' &&
      Number.isInteger(file.size) &&
      file.size > 0 &&
      file.size <= 30000,
    'HANDOFF_FILE',
  );
  const raw = Buffer.from(file.content, 'base64');
  need(raw.length === file.size, 'HANDOFF_SIZE');
  try {
    return raw;
  } catch {
    throw recoveryHandoffError('claim');
  }
}
export function budget(a, arm, reserve, now = Date.now(), ticket = Infinity) {
  need(
    now >= arm.armedAt &&
      arm.armedAt + 120000 - now >= reserve &&
      ticket - now >= reserve &&
      Date.parse(arm.challenge.expiresAt) - now >= 45000 &&
      Date.parse(a.i.expiresAt) - now >= 90000 &&
      Date.parse(a.i.authorityUntil) - now >= reserve + 60000,
    'BUDGET',
  );
}
async function issueAndRead(plan, compiled, transport) {
  // This function is transport-neutral. The entry below is the sole caller
  // with a production transport. It never accepts external SQL or a URL.
  const before = await boundedReadback(await transport.read());
  verifyVirginReadbackPreflight(before);
  transport.check();
  let writeOutcome = 'TRANSPORT_UNKNOWN';
  try {
    const response = await transport.write();
    writeOutcome = response.status === 200 || response.status === 201 ? 'HTTP_OK' : 'HTTP_REJECTED';
    await response.body?.cancel().catch(() => {});
  } catch {}
  let result = { outcome: 'TRANSPORT_UNKNOWN', rows: [] };
  try {
    result = await boundedReadback(await transport.read());
  } catch {}
  const r = classifyEpochReconciliation(plan, {
    bindingSha256: plan.bindingSha256,
    writes: 1,
    writeOutcome,
    readback: { querySha256: compiled.readback.sha256, readOnly: true, ...result },
  });
  return Object.freeze({
    classification: r.classification,
    writeOutcome,
    exactPermit: r.exactPermit,
    neverReplay: true,
    writes: 1,
    transactionSha256: compiled.transactionSha256,
    bindingSha256: plan.bindingSha256,
    canRegister: false,
    canStart: false,
  });
}
async function run(a, prior, progress) {
  progress.enter('SOURCE');
  const proof = measureFirstEpochNativeCheckouts(e, a.i);
  need(isMeasuredFirstEpochNativeCheckout(proof), 'CHECKOUT');
  await current(a, proof, prior);
  const candidate = readMeasuredFirstEpochOwnerCandidate(proof, a.i);
  const c = catalogPlan(a, await historicalSources(e), prior.priorEvidence.C.run.created_at);
  progress.enter('CONNECT');
  const { sessions, verifyRenewal, pair } = await import('./session.mjs');
  const db = await sessions();
  try {
    progress.enter('PREFLIGHT');
    await prearm(a, c, db);
    await current(a, proof, prior);
    const armedAt = Date.now();
    need(Date.parse(a.i.expiresAt) >= armedAt + 210000, 'PREARM_WINDOW');
    const h = createHandoffChallenge(
      {
        runId: a.runId,
        intentSha256: a.manifest,
        hostKeySha256: a.hostKeySha256,
        expiresAt: new Date(armedAt + 175000).toISOString(),
      },
      armedAt,
    );
    const arm = Object.freeze({ armedAt, challenge: h.challenge });
    progress.enter('PUBLISH');
    await publish(a, arm);
    progress.enter('OBSERVE');
    const wire = await receive(a, arm);
    budget(a, arm, 65000);
    const {observation:observed,claimedAt}=successorObserve(a,arm,wire,h.recipientPrivateKey,spent);
    progress.enter('REVALIDATE');
    const [gate, rows] = await Promise.all([current(a, proof, prior), read(c.query), db.probe(), absence(a)]);
    const snapshot = fresh(a, c, rows);
    need(Date.parse(snapshot.observedAt) >= Date.parse(observed.observedAt), 'SNAPSHOT_ORDER');
    const { plan, compiled, validUntil } = compile(
      a,
      c,
      gate,
      observed,
      candidate,
      snapshot,
      armedAt,
      claimedAt,
    );
    progress.enter('ISSUE_READBACK');
    const receipt = await issueAndRead(plan, compiled, {
      read: () => query(compiled.readOnlyTransaction, 8000),
      check: () => {
        // Reserve the configured sequential issuance/readback/verification
        // timeouts (22s + 8s + max(10s, 6.5s) + 11s), plus the existing
        // 15s minimum before registration and 4s local overhead margin.
        // If the handoff consumed too much time, stop BEFORE a new ticket.
        budget(a, arm, 70000, Date.now(), validUntil);
        checkSnapshot(a, snapshot);
        need(
          sha(compiled.transaction) === compiled.transactionSha256 &&
            sha(compiled.readOnlyTransaction) === compiled.readOnlyTransactionSha256,
          'SEAL',
        );
        console.log('RECOVERY_ISSUE_BOUNDARY_NEVER_REPLAY');
      },
      write: () => query(compiled.transaction, 22000),
    });
    console.log(JSON.stringify(receipt));
    // A lost/rejected ACK enters read-only hold even if the exact row is seen.
    need(receipt.writeOutcome === 'HTTP_OK' && receipt.exactPermit === true, 'ISSUE_HOLD_READ_ONLY');
    progress.enter('FINAL_CHECK');
    await Promise.all([current(a, proof, prior), db.probe()]);
    const final = await read(compiled.readOnlyTransaction);
    need(
      final.length === 1 && exact(final[0], ['exact_permit']) && final[0].exact_permit === true,
      'PERMIT_DRIFT',
    );
    progress.enter('REGISTRATION');
    budget(a, arm, 15000, Date.now(), validUntil);
    console.log('RECOVERY_REGISTER_BOUNDARY_NEVER_REPLAY');
    try {
      await db.register(a.i);
    } catch {
      let dualRead = false;
      try {
        dualRead = !!pair(a.i, await db.read(a.i.worldId));
      } catch {}
      console.log(
        JSON.stringify({
          classification: 'REGISTER_ACK_UNKNOWN_READ_ONLY',
          dualRead,
          neverReplay: true,
          canStart: false,
        }),
      );
      throw Error('RECOVERY_REGISTER_HOLD');
    }
    progress.enter('RENEWAL');
    const ordinal = await verifyRenewal(a.i, db);
    console.log(
      JSON.stringify({
        classification: 'PREOPEN_EPOCH1_REGISTERED_RENEWAL_OBSERVED',
        registrationsAttempted: 1,
        ordinal,
        neverReplay: true,
        canStart: false,
      }),
    );
    progress.enter('CLOSE');
  } finally {
    await db.close();
  }
}
export async function main(mode) {
  need(mode === 'preflight' || mode === 'execute', 'MODE');
  const a = parse(e.SUCCESSOR_MANIFEST, e.SUCCESSOR_SHA256, e.GITHUB_RUN_ID);
  context(a, mode === 'execute');
  need(!attempts.has(a.runId) && !attempts.has(a.claimed), 'ATTEMPT');
  attempts.add(a.runId);
  attempts.add(a.claimed);
  const progress = mode === 'execute' ? beginRecoveryProgress() : null;
  try {
    const prior = await history(a);
    await collectActualFailedRecovery({failedRun:a.outer.failedRun,jobId:a.outer.failedJobId,failedManifest:a.outer.failedManifest,expectedLogSha:a.outer.failedLogSha256,osCommit:a.outer.failedOsCommit},e.GITHUB_TOKEN);
    if (mode === 'preflight') {
      await current(a, null, prior);
      await fs.appendFile(
        e.GITHUB_OUTPUT,
        'environment=supabase-production\nprotection=' + a.protection + '\n',
      );
      return;
    }
    const outcome = await run(a, prior, progress);
    progress.finish();
    return outcome;
  } catch (error) {
    progress?.hold();
    throw error;
  }
}
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main(process.argv[2] ?? 'execute').catch((error) => {
    const message = error?.message;
    console.error(/^RECOVERY_[A-Z_]{2,48}$/.test(message) ? message : 'SUCCESSOR_HOLD_NEVER_REPLAY');
    process.exitCode = 1;
  });
}
