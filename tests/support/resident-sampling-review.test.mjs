import assert from 'node:assert/strict';
import { test } from 'node:test';
import { observeResident } from '../../scripts/preopen-recovery/resident-readiness-review.mjs';
import { expected, row, event } from './resident-observation-fixture.mjs';

const review = (probe, options = {}) => observeResident(probe, expected, {
  budgetMs: 1500, callMs: 500, pollMs: 5, ...options,
});

test('overlap independent reads, then order the journal and both fresh final reads', async () => {
  const order = [];
  let unblock;
  const entered = new Promise(resolve => { unblock = resolve; });
  let units = 0, inspections = 0;
  const result = await review({
    async unit() {
      if (++units === 1) { order.push('unit'); await entered; }
      else order.push('final-unit');
      return 'active';
    },
    async inspect() {
      if (++inspections === 1) { order.push('inspect'); unblock(); }
      else order.push('final-inspect');
      return row;
    },
    async journal(id) {
      assert.equal(id, row.id);
      order.push('journal');
      return [event];
    },
  });
  assert.deepEqual(order, ['unit', 'inspect', 'journal', 'final-inspect', 'final-unit']);
  assert.equal(result.containerId, row.id);
  assert.deepEqual([result.canIssue, result.canRegister, result.canStart], [false, false, false]);
});

for (const failed of ['inspect', 'unit']) {
  test('cancel the sibling after ' + failed + ' fails; never read the journal', async () => {
    let cancelled = false, journals = 0;
    const wait = signal => new Promise((_, reject) => {
      signal.addEventListener('abort', () => { cancelled = true; reject(Error('cancelled')); }, {once: true});
    });
    const fail = async () => { throw Error('read failed'); };
    await assert.rejects(review({
      unit: failed === 'unit' ? fail : wait,
      inspect: failed === 'inspect' ? fail : wait,
      journal() { journals++; return []; },
    }), /read failed/);
    assert.equal(cancelled, true);
    assert.equal(journals, 0);
  });
}

test('the remaining budget caps the final sleep, without a late extra read', async () => {
  let time = 0, samples = 0;
  const sleeps = [];
  await assert.rejects(review({
    unit: () => 'activating', inspect: () => { ++samples; return null; },
    journal: () => assert.fail('no running container'),
  }, {
    budgetMs: 205, pollMs: 100, clock: () => time,
    sleep: async delay => { time += delay; sleeps.push(delay); },
  }), /HOLD_DEADLINE/);
  assert.deepEqual(sleeps, [100, 100, 5]);
  assert.equal(samples, 3);
});

test('a stopped service interrupts the pair immediately', async () => {
  let cancelled = false;
  await assert.rejects(review({
    unit: () => 'inactive',
    inspect: signal => new Promise(resolve => {
      signal.addEventListener('abort', () => { cancelled = true; resolve(null); }, {once: true});
    }),
  }), /HOLD_UNIT/);
  assert.equal(cancelled, true);
});

test('a restart in the final sample invalidates the entire observation', async () => {
  let reads = 0;
  await assert.rejects(review({
    unit: () => 'active',
    inspect: () => ++reads === 1 ? row : {...row, id: 'c'.repeat(64)},
    journal: () => [event],
  }), /HOLD_FINAL/);
  assert.equal(reads, 2);
});

test('a different observation never inherits a completed sample', async () => {
  let reads = 0;
  const probe = {
    unit: () => 'active', inspect: () => row, journal: () => { ++reads; return [event]; },
  };
  await review(probe);
  await review(probe);
  assert.equal(reads, 2);
});

test('a fast failed read drains asynchronous sibling cleanup before retry', async () => {
  let pending = 0;
  const probe = {
    unit: async signal => {
      ++pending;
      await new Promise(resolve => signal.addEventListener('abort', () => setImmediate(resolve), {once: true}));
      --pending;
      return 'active';
    },
    inspect: async () => { throw Error('reader closed'); },
  };
  await assert.rejects(review(probe), /reader closed/);
  assert.equal(pending, 0);
});
