import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  assertHandoffWindow,
  recoveryHandoffError,
  recoveryHandoffWindow,
} from '../../scripts/preopen-recovery/handoff-window-review.mjs';
import { host, verifyClaim } from '../../scripts/preopen-recovery/host-claim.mjs';
import { old } from '../../scripts/preopen-recovery/evidence.mjs';
import { handoffGet, waitForHandoffRef } from '../../scripts/preopen-first-epoch-native-controller.mjs';
import {
  createHandoffChallenge,
  hostKeySha256,
} from '../../scripts/preopen-ticket-encrypted-handoff-review.mjs';

const iso = (t) => new Date(t).toISOString();
const h = (digit) => digit.repeat(64);
function fixture(start) {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const pub = publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
  const a = {
    runId: '12345678',
    manifest: h('a'),
    claimed: h('b'),
    typedTicketSha256: h('c'),
    hostKeySha256: hostKeySha256(pub),
    envelope: { hostAttestation: { hostPublicKey: pub } },
    i: { expiresAt: iso(start + 300000), authorityUntil: iso(start + 600000) },
  };
  const { challenge } = createHandoffChallenge({
    runId: a.runId,
    intentSha256: a.manifest,
    hostKeySha256: a.hostKeySha256,
    expiresAt: iso(start + 175000),
  }, start);
  return { a, arm: { armedAt: start, challenge }, privateKey };
}
const invalidWindow = /RECOVERY_HANDOFF_WINDOW/;
const posix = typeof process.getuid === 'function';
function scratch(t) {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'econmind-handoff-test-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('49s remains admitted; 50/51/55s cannot reach the existing hard write boundary', () => {
  const start = Date.now();
  const { a, arm } = fixture(start);
  const w = recoveryHandoffWindow(a, arm);
  assert.equal(w.cutoff, start + 50000);
  assert.equal(Date.parse(w.pollChallengeExpiresAt) - 45000, w.cutoff);
  for (const ms of [0, 49000, 49999])
    assert.equal(assertHandoffWindow(a, arm, start + ms).cutoff, w.cutoff);
  for (const ms of [50000, 51000, 55000])
    assert.throws(() => assertHandoffWindow(a, arm, start + ms), invalidWindow);
});

test('earlier original challenge/intent/authority bounds remain binding', () => {
  const start = Date.now();
  const { a, arm } = fixture(start);
  const shortened = { ...arm, challenge: { ...arm.challenge, expiresAt: iso(start + 80000) } };
  assert.equal(recoveryHandoffWindow(a, shortened).cutoff, start + 35000);
  assert.equal(recoveryHandoffWindow({
    ...a, i: { ...a.i, expiresAt: iso(start + 120000) },
  }, arm).cutoff, start + 30000);
  assert.equal(recoveryHandoffWindow({
    ...a, i: { ...a.i, authorityUntil: iso(start + 150000) },
  }, arm).cutoff, start + 20000);
});

test('clock reversal, invalid inputs and exhausted windows reject', () => {
  const start = Date.now();
  const { a, arm } = fixture(start);
  assert.throws(() => assertHandoffWindow(a, arm, start - 1), invalidWindow);
  assert.throws(() => assertHandoffWindow(a, arm, Number.NaN), invalidWindow);
  assert.throws(() => recoveryHandoffWindow(a, { ...arm, armedAt: 1.5 }), invalidWindow);
  assert.throws(() => recoveryHandoffWindow(a, {
    ...arm, challenge: { ...arm.challenge, expiresAt: 'invalid' },
  }), invalidWindow);
  assert.throws(() => recoveryHandoffWindow({
    ...a, i: { ...a.i, authorityUntil: iso(start + 130000) },
  }, arm), invalidWindow);
});

test('real shared polling helper stops at the earlier hard deadline', async () => {
  const start = Date.now();
  const { a, arm } = fixture(start);
  const w = recoveryHandoffWindow(a, arm);
  const policy = {
    branch: 'test-immutable-branch',
    challengeExpiresAt: w.pollChallengeExpiresAt,
    intentExpiresAt: a.i.expiresAt,
  };
  const exact = { ref: 'refs/heads/test-immutable-branch', object: { sha: 'a'.repeat(40) } };
  let now = start + 49000;
  assert.equal(await waitForHandoffRef(policy, async () => exact, () => now), exact);
  now = start + 49000;
  await assert.rejects(waitForHandoffRef(policy, async () => {
    now = start + 51000;
    return exact;
  }, () => now), /NATIVE_EPOCH_CONTROLLER_HANDOFF_TIMEOUT/);
  now = start;
  await assert.rejects(waitForHandoffRef(policy, async () => null, () => now,
    async (ms) => { now += ms; }), /NATIVE_EPOCH_CONTROLLER_HANDOFF_TIMEOUT/);
  assert.equal(now, start + 50000);
});

test('handoff diagnostics are distinct fixed codes without raw provider inputs', () => {
  assert.equal(recoveryHandoffError('ref', Error('NATIVE_EPOCH_CONTROLLER_HANDOFF_TIMEOUT')).message,
    'RECOVERY_HANDOFF_REF_TIMEOUT');
  assert.equal(recoveryHandoffError('ref', Error('sensitive transport body')).message, 'RECOVERY_HANDOFF_REF_READ');
  assert.equal(recoveryHandoffError('content', Error('sensitive content')).message, 'RECOVERY_HANDOFF_CONTENT_READ');
  assert.equal(recoveryHandoffError('claim', Error('sensitive claim')).message, 'RECOVERY_HANDOFF_CLAIM_INVALID');
});

test('bounded GitHub read honors remaining runner time and keeps the old default', async (t) => {
  const timeouts = [];
  const timeout = AbortSignal.timeout;
  t.mock.method(AbortSignal, 'timeout', (ms) => {
    timeouts.push(ms);
    return timeout(ms);
  });
  t.mock.method(globalThis, 'fetch', async () => ({ status: 404 }));
  assert.equal(await handoffGet('/fixture', 'synthetic', true, 234), null);
  assert.equal(await handoffGet('/fixture', 'synthetic', true), null);
  await assert.rejects(handoffGet('/fixture', 'synthetic', true, 0), /HANDOFF_WINDOW/);
  await assert.rejects(handoffGet('/fixture', 'synthetic', true, 8001), /HANDOFF_WINDOW/);
  assert.deepEqual(timeouts, [234, 8000]);
});

test('host-local 51s retains the original claim tolerance for a potentially fast host clock', { skip: !posix }, (t) => {
  const dir = scratch(t);
  const now = Date.now();
  const { a, arm, privateKey } = fixture(now - 51000);
  // Only the issuer's own arm clock defines the tighter runner deadline.
  // Host-local +51s could still be runner +46s; do not narrow host clocks.
  assert.equal(host('claim', dir, privateKey, a, arm, null, now), 'RECOVERY_CLAIM_DURABLE');
  assert.equal(readdirSync(dir).length, 4);
});

test('the original host 55s rejection still leaves the persistent slot untouched', { skip: !posix }, (t) => {
  const dir = scratch(t);
  const now = Date.now();
  const { a, arm, privateKey } = fixture(now - 55000);
  assert.throws(() => host('claim', dir, privateKey, a, arm, null, now), /RECOVERY_ARM/);
  assert.deepEqual(readdirSync(dir), []);
});

test('a preexisting predecessor claim is never removed or replaced', { skip: !posix }, (t) => {
  const dir = scratch(t);
  const now = Date.now();
  const { a, arm, privateKey } = fixture(now);
  const name = 'predecessor-' + old.run;
  const original = Buffer.from('previously consumed fixture');
  writeFileSync(path.join(dir, name), original, { flag: 'wx', mode: 0o600 });
  assert.throws(() => host('claim', dir, privateKey, a, arm, null, now), { code: 'EEXIST' });
  assert.deepEqual(readdirSync(dir), [name]);
  assert.deepEqual(readFileSync(path.join(dir, name)), original);
});

test('valid host claim and seal still verify; invalid signature and predecessor binding fail', { skip: !posix }, (t) => {
  const dir = scratch(t);
  const { a, arm, privateKey } = fixture(Date.now());
  assert.equal(host('claim', dir, privateKey, a, arm, null), 'RECOVERY_CLAIM_DURABLE');
  const original = readFileSync(path.join(dir, 'predecessor-' + old.run));
  const wire = host('seal', dir, privateKey, a, arm, Buffer.from('synthetic handoff fixture'));
  const verified = verifyClaim(a, arm, Buffer.from(wire));
  assert.ok(Buffer.isBuffer(verified.raw));
  assert.ok(verified.claimedAt >= arm.armedAt);
  const tampered = JSON.parse(wire);
  tampered.signature = Buffer.alloc(64, 99).toString('base64');
  assert.throws(() => verifyClaim(a, arm, Buffer.from(JSON.stringify(tampered))), /RECOVERY_HOST_SEAL/);
  assert.throws(() => verifyClaim({ ...a, typedTicketSha256: h('d') }, arm, Buffer.from(wire)), /RECOVERY_HOST_SEAL/);
  assert.throws(() => host('claim', dir, privateKey, a, arm, null), { code: 'EEXIST' });
  assert.deepEqual(readFileSync(path.join(dir, 'predecessor-' + old.run)), original);
});

test('fixed controller retains independent checks and reserve; original host claim window is untouched', () => {
  const controller = readFileSync(new URL('../../scripts/preopen-recovery/controller.mjs', import.meta.url), 'utf8');
  const claim = readFileSync(new URL('../../scripts/preopen-recovery/host-claim.mjs', import.meta.url), 'utf8');
  assert.ok(controller.includes('budget(a, arm, 70000, Date.now(), validUntil)'));
  assert.ok(controller.includes('await current(a, proof, prior)'));
  assert.ok(controller.includes('verifyClaim(a, arm, raw)'));
  assert.equal(controller.match(/await db\.register\(a\.i\)/g)?.length, 1);
  assert.equal(controller.match(/RECOVERY_ISSUE_BOUNDARY_NEVER_REPLAY/g)?.length, 1);
  assert.ok(claim.includes('now - arm.armedAt < 55000'));
  assert.ok(!claim.includes('assertHandoffWindow'));
});
