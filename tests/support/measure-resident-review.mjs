// Isolated reader benchmark. No network, service, SQL, or command submission.
// One team, six requests queued at once, one observation in flight. Results
// measure the review path only; they do not describe production settlement.
import { performance } from 'node:perf_hooks';
import { availableParallelism } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { observeResident } from '../../scripts/preopen-recovery/resident-readiness-review.mjs';
import { expected, row, event } from './resident-observation-fixture.mjs';

const batches = 24, teamSize = 6, readMs = 3;
let active = 0, peak = 0, reads = 0;
async function sample(value) {
  ++reads;
  peak = Math.max(peak, ++active);
  try { await delay(readMs); return value; }
  finally { --active; }
}
const probe = {
  unit: () => sample('active'),
  inspect: () => sample(row),
  journal: () => sample([event]),
};
async function complete() {
  const result = await observeResident(probe, expected);
  assert.equal(result.canStart, false);
  assert.equal(result.canIssue, false);
  assert.equal(result.canRegister, false);
}
await complete();
const coldToFirstResultMs = performance.now();
const failedProbe = {...probe, inspect: async () => { throw Error('isolated restart'); }};
const fault = performance.now();
await assert.rejects(observeResident(failedProbe, expected), /isolated restart/);
await complete();
const retryElapsedMs = performance.now() - fault;
assert.equal(active, 0);
reads = 0;
const start = performance.now();
const initialCPU = process.cpuUsage();
const service = [], endToEnd = [];
for (let batch = 0; batch < batches; ++batch) {
  const queued = performance.now();
  for (let member = 0; member < teamSize; ++member) {
    const began = performance.now();
    await complete();
    const at = performance.now();
    service.push(at - began);
    endToEnd.push(at - queued);
  }
}
const wallMs = performance.now() - start;
const cpu = process.cpuUsage(initialCPU);
const cpuMs = (cpu.user + cpu.system) / 1000;
assert.equal(reads, service.length * 5);
assert.ok(peak <= 2);
const p95 = values => values.sort((a,b) => a-b)[Math.ceil(values.length * .95) - 1];
console.log(JSON.stringify({
  node: process.version, logicalCPUs: availableParallelism(),
  scope: 'LOCAL_RESIDENT_REVIEW_ONLY', batches, teamSize, readMs,
  requests: service.length, reads, peakReaders: peak,
  coldToFirstResultMs, retryElapsedMs, wallMs, cpuMs,
  singleCorePercent: 100 * cpuMs / wallMs,
  peakRSSKiB: process.resourceUsage().maxRSS,
  reviewsPerSecond: service.length * 1000 / wallMs,
  serviceP95Ms: p95(service), queuedP95Ms: p95(endToEnd),
}));
