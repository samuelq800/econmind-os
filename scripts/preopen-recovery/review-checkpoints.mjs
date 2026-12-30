// Resume only deterministic local regression work. This file is never imported
// by the recovery controller. No output from it is an admission or a receipt.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  existsSync, lstatSync, mkdtempSync, readFileSync, realpathSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const self = fileURLToPath(import.meta.url);
const root = path.resolve(path.dirname(self), '../..');
const scratch = realpathSync(tmpdir());
const filename = 'offline-review.sqlite';
const optional = 'tests/support/resident-sampling-review.test.mjs';
const stages = [
  {
    name: 'CHILD_LIMITS',
    tests: ['tests/support/bounded-readonly-child-review.test.mjs'],
    sources: ['scripts/preopen-recovery/bounded-readonly-child-review.mjs'],
  },
  {
    name: 'LOCAL_READERS',
    tests: ['tests/support/resident-readonly-probes-review.test.mjs'],
    sources: [
      'scripts/preopen-recovery/bounded-readonly-child-review.mjs',
      'scripts/preopen-recovery/resident-readonly-probes-review.mjs',
    ],
  },
  {
    name: 'RESIDENT_REVIEW',
    tests: ['tests/support/resident-readiness-review.test.mjs'],
    sources: [
      'scripts/preopen-recovery/resident-readiness-review.mjs',
      'scripts/preopen-ticket-writer-observation-review.mjs',
    ],
  },
];

function digest(stage) {
  const hash = createHash('sha256');
  hash.update(JSON.stringify([process.version, process.platform, process.arch, stage.name]));
  hash.update(readFileSync(self));
  for (const name of [...stage.sources, ...stage.tests]) {
    const file = path.join(root, name);
    if (!lstatSync(file).isFile() || realpathSync(file) !== file)
      throw Error('SOURCE');
    const data = readFileSync(file);
    hash.update(JSON.stringify([name, data.length]));
    hash.update(data);
  }
  return hash.digest('hex');
}

function stateDirectory(args) {
  if (args.length === 1 && args[0] === '--new') {
    const dir = mkdtempSync(path.join(scratch, 'world-offline-review-'));
    writeFileSync(path.join(dir, filename), '', { flag: 'wx', mode: 0o600 });
    return dir;
  }
  const [mode, dir] = args;
  if (args.length !== 2 || mode !== '--resume' || path.dirname(dir) !== scratch ||
      !/^world-offline-review-[a-zA-Z0-9]{6}$/.test(path.basename(dir)) ||
      realpathSync(dir) !== dir || !lstatSync(dir).isDirectory()) throw Error('DIRECTORY');
  const stat = lstatSync(path.join(dir, filename));
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > 1024 * 1024)
    throw Error('STATE');
  return dir;
}

function runStage(stage, dir) {
  const child = spawnSync(process.execPath,
    ['--test', '--test-reporter=tap', '--test-concurrency=1', ...stage.tests],
    {
      cwd: root, timeout: 20000, maxBuffer: 256 * 1024, encoding: 'utf8',
      env: { HOME: dir, TMPDIR: dir, TZ: 'UTC', CI: '1' },
    },
  );
  const tap = child.stdout ?? '';
  const count = Number(/^# pass (\d+)$/m.exec(tap)?.[1]);
  if (child.error || child.signal || child.status !== 0 ||
      !Number.isSafeInteger(count) || count < 1 ||
      !['fail', 'cancelled', 'skipped', 'todo'].every((key) =>
        tap.split(/\r?\n/).includes('# ' + key + ' 0'))) throw Error('TEST');
  return count;
}

function run() {
  const dir = stateDirectory(process.argv.slice(2));
  const samplePresent = () => existsSync(path.join(root, optional));
  const sampling = samplePresent();
  if (sampling) {
    stages[2].tests.push(optional);
    stages[2].sources.push('tests/support/resident-observation-fixture.mjs');
  }
  const db = new DatabaseSync(path.join(dir, filename), { allowExtension: false });
  const fresh = process.argv[2] === '--new';
  let phase = 'OPEN';
  try {
    if (!fresh && db.prepare('PRAGMA application_id').get()?.application_id !== 1162691908)
      throw Error('STATE');
    // Keep the same exclusive lock across commits. A dead process releases it.
    db.exec(`PRAGMA busy_timeout=0; PRAGMA trusted_schema=OFF;
      PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL;
      PRAGMA locking_mode=EXCLUSIVE; BEGIN EXCLUSIVE;
      PRAGMA application_id=1162691908;
      CREATE TABLE IF NOT EXISTS completed(
        slot INTEGER PRIMARY KEY CHECK(slot BETWEEN 0 AND 2),
        fingerprint TEXT NOT NULL, passed INTEGER NOT NULL CHECK(passed > 0)
      ) STRICT; COMMIT;`);
    const get = db.prepare('SELECT fingerprint, passed FROM completed WHERE slot=?');
    const put = db.prepare('INSERT OR REPLACE INTO completed VALUES (?,?,?)');
    console.log(JSON.stringify({ scope: 'LOCAL_TESTS_ONLY', dir }));
    const snapshots = [];
    for (const [slot, stage] of stages.entries()) {
      phase = stage.name;
      const start = performance.now();
      const fingerprint = digest(stage);
      const prior = get.get(slot);
      const reuse = prior?.fingerprint === fingerprint &&
        Number.isSafeInteger(prior.passed) && prior.passed > 0;
      let passed = prior?.passed;
      if (!reuse) {
        passed = runStage(stage, dir);
        if (digest(stage) !== fingerprint) throw Error('SOURCE_CHANGED');
        db.exec('BEGIN IMMEDIATE');
        put.run(slot, fingerprint, passed);
        db.exec('COMMIT');
      }
      snapshots.push(fingerprint);
      console.log(JSON.stringify({
        phase, mode: reuse ? 'LOCAL_REUSE' : 'RAN', passed,
        elapsedMs: Math.round(performance.now() - start),
      }));
    }
    phase = 'FINAL_RECHECK';
    if (samplePresent() !== sampling ||
        stages.some((stage, i) => digest(stage) !== snapshots[i])) throw Error('SOURCE_CHANGED');
    console.log(JSON.stringify({ scope: 'LOCAL_TESTS_ONLY', stages: snapshots.length }));
  } catch (error) {
    const reason = error?.errcode === 5 ? 'BUSY' : 'INCOMPLETE';
    console.error('OFFLINE_REVIEW_' + reason + ' ' + phase);
    process.exitCode = 1;
  } finally {
    db.close();
  }
}

try { run(); } catch {
  console.error('OFFLINE_REVIEW_UNAVAILABLE');
  process.exitCode = 1;
}
