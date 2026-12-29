import { createHash } from 'node:crypto';
import { canonical } from '../season1-dual-admin-atomic-import.mjs';
import { validateEpochEnvelope } from '../preopen-epoch-native-issuer-review.mjs';
import { fixed } from '../preopen-ticket-native-review.mjs';
import { reviewExpiredEpochProtectedRun } from '../preopen-epoch-native-run-review.mjs';
import { validateProtection } from '../check-world-v2-season1-install-protection.mjs';
import {
  verifyEpochRecoveryNativeRun,
  verifySeason1NativeApproval,
} from '../world-v2-season1-490-install-review.mjs';
import { jsonGet, getJobLog } from '../preopen-first-epoch-protected-readonly-http.mjs';
import {
  collectFirstEpochPriorEvidence,
  isCollectedFirstEpochPriorEvidence,
} from '../preopen-first-epoch-readonly-native-evidence.mjs';
import { normalizeExactCompare } from '../preopen-first-epoch-native-collector-review.mjs';
import { reviewPriorChain } from '../preopen-first-epoch-native-preflight-review.mjs';
export const repo = 'samuelq800/econmind-os',
  base = '/repos/' + repo,
  path = '.github/workflows/recover-preopen-epoch1.yml';
export const old = Object.freeze({
  run: '52318077733',
  job: '161805666126',
  sha: '40207a5c3285549a08ced0fa277de8386bb013ae57a14fe1f8f8b1e0d382964f',
  from: '2026-12-28T14:53:33.775Z',
  until: '2026-12-28T14:55:33.775Z',
  authority: '2026-12-29T13:43:00.808Z',
});
const owner = 'fdaedd54b74a720d61dc09b3805b067cc5fb7732599b8d8a400a0e87655bbe8a';
export const sha = (x) => createHash('sha256').update(x).digest('hex');
export const need = (v, code) => {
  if (!v) throw Error('RECOVERY_' + code);
};
export const exact = (x, k) =>
  x &&
  Object.getPrototypeOf(x) === Object.prototype &&
  JSON.stringify(Object.keys(x).sort()) === JSON.stringify(k.slice().sort());
const hash = (x) => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x) && !/^0+$/.test(x);
const id = (x) => typeof x === 'string' && /^[1-9]\d{0,15}$/.test(x) && Number.isSafeInteger(Number(x));
const freeze = (x) => {
  if (x && typeof x === 'object') {
    Object.values(x).forEach(freeze);
    Object.freeze(x);
  }
  return x;
};
export function validateDispatch(raw, manifest, now = Date.now()) {
  need(typeof raw === 'string' && raw.length <= 20000 && hash(manifest) && sha(raw) === manifest, 'MANIFEST');
  const x = JSON.parse(raw);
  need(
    raw === canonical(x) &&
      exact(x, [
        'purpose',
        'envelope',
        'claimed',
        'B',
        'C',
        'cEnvelope',
        'cClaimed',
        'typedTicketSha256',
        'protection',
      ]) &&
      x.purpose === 'RECOVER_EXPIRED_PREOPEN_EPOCH1_REGISTER_NO_START',
    'FORMAT',
  );
  const i = x.envelope?.intent;
  need(
    i?.authorityEpoch === '1' &&
      typeof i.priorUnregisteredAttemptRef === 'string' &&
      i.priorUnregisteredAttemptRef.length > 0 &&
      i.priorUnregisteredAttemptRunId === old.run &&
      i.priorUnregisteredAttemptSha256 === old.sha,
    'OLD_REF_RUN_AUTHORITY',
  );
  need(
    hash(x.typedTicketSha256) &&
      x.typedTicketSha256 !== old.sha &&
      hash(x.protection) &&
      hash(x.claimed) &&
      x.claimed !== old.sha,
    'DIGEST',
  );
  const { hostKeySha256 } = validateEpochEnvelope(x.envelope, x.claimed, now);
  const ids = [old.run, i.priorLoginRunId, x.B?.runId, x.C?.runId];
  need(ids.every(id) && new Set(ids).size === ids.length, 'RUN');
  const m = x.cEnvelope?.manifest;
  need(
    i.expectedCandidateSqlSha256 === owner &&
      x.cClaimed === x.C.manifestSha256 &&
      m?.capacitySha256 === i.capacityBindingSha256 &&
      m.admissionRef === fixed.admissionRef &&
      m.protection === x.protection,
    'SCOPE',
  );
  need(
    x.cClaimed === sha(canonical(x.cEnvelope)) &&
      m.worldReviewHead === '30f633014e1babf5ee42fa89c28713f29ab365ad' &&
      m.osCommit === x.C.osCommit &&
      m.worldCommit === x.C.worldCommit &&
      m.priorEpochRunId === x.B.runId &&
      m.priorEpochManifestSha256 === x.B.manifestSha256,
    'C_HISTORY',
  );
  return freeze({ ...x, manifest, hostKeySha256, i });
}
export function parse(raw, manifest, runId, now = Date.now()) {
  const x = validateDispatch(raw, manifest, now),
    i = x.i;
  need(id(runId) && ![old.run, i.priorLoginRunId, x.B.runId, x.C.runId].includes(runId), 'RUN');
  const binding = {
    issuerRunId: runId,
    issuerOsCommit: i.osCommit,
    issuerWorldCommit: i.worldCommit,
    B: x.B,
    C: x.C,
  };
  return freeze({ ...x, runId, binding });
}
function verify58(r, approvals, jobs, log) {
  const job = jobs.jobs?.filter((j) => j.name === 'season1-native-epoch-protected');
  const ok = (j) => j?.run_attempt === 1 && j.status === 'completed' && j.conclusion === 'success';
  need(
    ok(r) &&
      String(r.id) === old.run &&
      r.run_number === 58 &&
      r.repository?.id === 1308370230 &&
      r.head_repository?.id === 1308370230 &&
      r.event === 'workflow_dispatch' &&
      r.actor?.id === 134145263 &&
      r.triggering_actor?.id === 134145263 &&
      r.head_branch === 'main' &&
      r.path === '.github/workflows/release-world-v2-schema.yml' &&
      /^[a-f0-9]{40}$/.test(r.head_sha),
    'OLD_RUN',
  );
  verifySeason1NativeApproval(
    { authorizedManifestSha256: old.sha },
    { run: r, approvals },
    old.sha,
    'Season 1 native PREOPEN epoch issuance ' + old.sha,
  );
  need(
    jobs.total_count === jobs.jobs.length &&
      job.length === 1 &&
      ok(job[0]) &&
      String(job[0].id) === old.job &&
      String(job[0].run_id) === old.run &&
      job[0].head_sha === r.head_sha,
    'OLD_JOB',
  );
  const receipts = [];
  for (const line of log.split(/\r?\n/)) {
    const body = line.replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z\s+/, '').trim();
    if (!body.startsWith('{') || !body.includes('"exactPermit"')) continue;
    const parsed = JSON.parse(body);
    need(JSON.stringify(parsed) === body, 'OLD_LOG');
    receipts.push(parsed);
  }
  const t = receipts[0];
  need(
    receipts.length === 1 &&
      exact(t, [
        'classification',
        'exactPermit',
        'neverReplay',
        'writes',
        'transactionSha256',
        'bindingSha256',
        'canRegister',
        'canStart',
      ]) &&
      t.classification === 'EXACT_PERMIT_READBACK_REVIEW' &&
      t.exactPermit === true &&
      t.neverReplay === true &&
      t.writes === 1 &&
      hash(t.transactionSha256) &&
      hash(t.bindingSha256) &&
      t.canRegister === false &&
      t.canStart === false,
    'OLD_RECEIPT',
  );
}
const get = (route) => jsonGet(route, process.env.GITHUB_TOKEN, globalThis.fetch);
const body = async (route) => (await get(route)).body;
const log = (route) => getJobLog(route, process.env.GITHUB_TOKEN, globalThis.fetch);
const runs = base + '/actions/runs/';
export async function history(a) {
  const login = runs + a.i.priorLoginRunId,
    previous = runs + old.run;
  const [priorLogin, priorLoginApprovals, priorLoginJobs, r, ap, jobs, receipt, bc] = await Promise.all([
    body(login),
    body(login + '/approvals'),
    body(login + '/jobs?per_page=100'),
    body(previous),
    body(previous + '/approvals'),
    body(previous + '/jobs?per_page=100'),
    log(base + '/actions/jobs/' + old.job + '/logs'),
    collectFirstEpochPriorEvidence(a.binding, { get, getJobLog: log }),
  ]);
  verify58(r, ap, jobs, receipt);
  need(
    isCollectedFirstEpochPriorEvidence(bc) &&
      Date.parse(bc.evidence.C.job.completed_at) <= Date.parse(r.created_at) &&
      Date.parse(priorLogin.updated_at) <= Date.parse(r.created_at),
    'HISTORY_ORDER',
  );
  const compare = async (from, to) => {
    need(/^[a-f0-9]{40}$/.test(from), 'HEAD');
    const c = await body(base + '/compare/' + from + '...' + to + '?per_page=100');
    normalizeExactCompare(from, to, c, true);
    return c;
  };
  const [priorLoginCompare] = await Promise.all([
    compare(priorLogin.head_sha, a.i.osCommit),
    compare(r.head_sha, a.i.osCommit),
  ]);
  const evidence = {
    priorLogin,
    priorLoginApprovals,
    priorLoginJobs,
    priorLoginCompare,
    priorLoginCompareComplete: true,
    priorEvidence: bc.evidence,
  };
  reviewPriorChain({ ...a, context: process.env, evidence }, a.protection, Date.now());
  return freeze(evidence);
}
export function context(a, protectedJob, e = process.env) {
  const job = protectedJob ? 'season1-native-epoch-protected' : 'epoch1-recovery-preflight';
  need(
    e.GITHUB_ACTIONS === 'true' &&
      e.GITHUB_REPOSITORY === repo &&
      e.GITHUB_REPOSITORY_ID === '1308370230' &&
      e.GITHUB_EVENT_NAME === 'workflow_dispatch' &&
      e.GITHUB_JOB === job &&
      e.GITHUB_REF === 'refs/heads/main' &&
      e.GITHUB_RUN_ATTEMPT === '1' &&
      e.GITHUB_ACTOR_ID === '134145263' &&
      e.GITHUB_SHA === a.i.osCommit &&
      e.GITHUB_WORKFLOW_SHA === a.i.osCommit &&
      e.GITHUB_WORKFLOW_REF === repo + '/' + path + '@refs/heads/main' &&
      e.GITHUB_RUN_ID === a.runId &&
      e.GITHUB_TOKEN,
    'CONTEXT',
  );
  const secrets = [
    e.SUPABASE_ACCESS_TOKEN,
    e.RECOVERY_RELEASE_PASSWORD,
    e.RECOVERY_FACT_PASSWORD,
    e.RECOVERY_STATE_PASSWORD,
  ];
  need(
    protectedJob
      ? secrets.every(Boolean) && new Set(secrets).size === 4 && e.PREARM_PROTECTION === a.protection
      : !secrets.some(Boolean),
    'SECRET_BOUNDARY',
  );
}
export async function current(a, proof, prior) {
  const e = process.env,
    protectedJob = !!proof;
  context(a, protectedJob);
  const route = runs + a.runId,
    env = base + '/environments/supabase-production';
  const [run, main, world, environment, branchPolicies, approvals] = await Promise.all([
    body(route),
    body(base + '/branches/main'),
    body(base + '-world-simulation/branches/main'),
    body(env),
    body(env + '/deployment-branch-policies?per_page=100'),
    protectedJob ? body(route + '/approvals') : null,
  ]);
  const osMain = main.commit?.sha,
    worldMain = world.commit?.sha;
  need(
    String(run.id) === a.runId &&
      worldMain === a.i.worldCommit &&
      run.display_title === 'Season 1 PREOPEN epoch1 recovery ' + a.manifest &&
      validateProtection(environment, branchPolicies, { environmentId: 29683682828 }) === a.protection,
    'CURRENT',
  );
  verifyEpochRecoveryNativeRun(
    { osCommit: a.i.osCommit, dispatcherId: 134145263, workflowPath: path },
    { run, mainCommit: osMain },
  );
  if (!protectedJob) return;
  const ctx = {
    repository: repo,
    ref: e.GITHUB_REF,
    event: e.GITHUB_EVENT_NAME,
    attempt: e.GITHUB_RUN_ATTEMPT,
    sha: e.GITHUB_SHA,
    actorId: e.GITHUB_ACTOR_ID,
    workflowRef: e.GITHUB_WORKFLOW_REF,
    job: e.GITHUB_JOB,
    runId: a.runId,
    ...proof,
    preflightProtection: e.PREARM_PROTECTION,
  };
  return reviewExpiredEpochProtectedRun(
    a.envelope,
    a.claimed,
    ctx,
    { ...prior, run, approvals, environment, branchPolicies, osMain, worldMain },
    a.manifest,
  );
}
