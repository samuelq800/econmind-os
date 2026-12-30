import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { beginRecoveryProgress } from '../../scripts/preopen-recovery/recovery-progress.mjs';

const phases = [
  'HISTORY', 'SOURCE', 'CONNECT', 'PREFLIGHT', 'PUBLISH', 'OBSERVE',
  'REVALIDATE', 'ISSUE_READBACK', 'FINAL_CHECK', 'REGISTRATION', 'RENEWAL', 'CLOSE',
];
const marker = /^PREOPEN_PROGRESS_V1 (ENTER|HOLD|UNCONFIRMED|RETURNED) ([A-Z_]+) elapsed_ms=(\d+) since_marker_ms=(\d+)$/;

function capture(t) {
  const lines = [];
  t.mock.method(console, 'error', (...values) => {
    lines.push(values.join(' '));
  });
  return lines;
}

test('closed vocabulary, monotonic elapsed times and one terminal marker', (t) => {
  const lines = capture(t);
  const trace = beginRecoveryProgress();
  for (const phase of phases.slice(1)) trace.enter(phase);
  trace.finish();
  trace.hold();
  trace.enter('CONNECT');
  const fields = lines.map((line) => marker.exec(line));
  assert.deepEqual(fields.slice(0, -1).map((m) => m[2]), phases);
  assert.deepEqual(fields.slice(0, -1).map((m) => m[1]), phases.map(() => 'ENTER'));
  assert.equal(fields.at(-1)[1], 'RETURNED');
  assert.equal(fields.at(-1)[2], 'CLOSE');
  let prior = 0;
  for (const match of fields) {
    assert.ok(Number(match[3]) >= prior);
    assert.ok(Number(match[4]) <= Number(match[3]));
    prior = Number(match[3]);
  }
});

for (const phase of ['ISSUE_READBACK', 'REGISTRATION', 'RENEWAL']) {
  test('ambiguous outcome remains unconfirmed at ' + phase, (t) => {
    const lines = capture(t);
    const trace = beginRecoveryProgress();
    trace.enter(phase);
    trace.hold();
    trace.finish();
    assert.equal(lines.length, 3);
    assert.deepEqual(marker.exec(lines[2]).slice(1, 3), ['UNCONFIRMED', phase]);
  });
  test('a premature return cannot confirm ' + phase, (t) => {
    const lines = capture(t);
    const trace = beginRecoveryProgress();
    trace.enter(phase);
    trace.finish();
    assert.deepEqual(marker.exec(lines.at(-1)).slice(1, 3), ['UNCONFIRMED', phase]);
  });
}

test('no free text or provider errors enter diagnostics', (t) => {
  const lines = capture(t);
  const trace = beginRecoveryProgress();
  trace.enter('OBSERVE');
  trace.enter('CUSTOM\nsecond line');
  trace.enter({ toString() { throw Error('never stringify'); } });
  trace.hold(new Error('omitted local reason'));
  assert.equal(lines.length, 3);
  assert.ok(lines.every((line) => marker.test(line)));
  assert.deepEqual(marker.exec(lines.at(-1)).slice(1, 3), ['HOLD', 'OBSERVE']);
});

test('a premature finish and a duplicate finish cannot imply completion', (t) => {
  const lines = capture(t);
  const trace = beginRecoveryProgress();
  trace.finish();
  trace.finish();
  assert.equal(lines.length, 2);
  assert.equal(marker.exec(lines[1])[1], 'HOLD');
});

test('diagnostic sink failure does not change execution or hide the reason', (t) => {
  t.mock.method(console, 'error', () => { throw Error('sink unavailable'); });
  const original = Error('business failure');
  assert.throws(() => {
    const trace = beginRecoveryProgress();
    try {
      trace.enter('REVALIDATE');
      throw original;
    } catch (error) {
      trace.hold();
      throw error;
    }
  }, (error) => error === original);
});

test('a stopped diagnostic process leaves only the last entered stage', () => {
  // This child imports the reporter alone. No recovery controller is run.
  const url = new URL('../../scripts/preopen-recovery/recovery-progress.mjs', import.meta.url);
  const child = spawnSync(process.execPath, ['--input-type=module', '-e',
    'import { beginRecoveryProgress } from ' + JSON.stringify(url.href) + ';' +
    'const trace=beginRecoveryProgress();trace.enter("OBSERVE");process.exitCode=19;',
  ], { encoding: 'utf8', env: { TZ: 'UTC' }, timeout: 5000, maxBuffer: 4096 });
  assert.equal(child.status, 19);
  assert.equal(child.stdout, '');
  const lines = child.stderr.trim().split(/\r?\n/);
  assert.equal(lines.length, 2);
  assert.deepEqual(marker.exec(lines[1]).slice(1, 3), ['ENTER', 'OBSERVE']);
});

test('the fixed controller marks each phase in order, retaining one registration call', () => {
  const code = readFileSync(new URL('../../scripts/preopen-recovery/controller.mjs', import.meta.url), 'utf8');
  assert.deepEqual(
    [...code.matchAll(/progress\.enter\('([A-Z_]+)'\)/g)].map((hit) => hit[1]),
    phases.slice(1),
  );
  assert.equal(code.match(/await db\.register\(a\.i\)/g)?.length, 1);
  assert.equal(code.match(/await verifyRenewal\(a\.i, db\)/g)?.length, 1);
  assert.ok(code.includes("mode === 'execute' ? beginRecoveryProgress() : null"));
  assert.ok(code.includes("console.log('RECOVERY_REGISTER_BOUNDARY_NEVER_REPLAY')"));
});
