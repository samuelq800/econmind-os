import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const cli = 'scripts/preopen-recovery/review-checkpoints.mjs';
const repository = fileURLToPath(new URL('../../', import.meta.url));
const baseline = [
  cli,
  'scripts/preopen-recovery/bounded-readonly-child-review.mjs',
  'scripts/preopen-recovery/resident-readonly-probes-review.mjs',
  'scripts/preopen-recovery/resident-readiness-review.mjs',
  'scripts/preopen-ticket-writer-observation-review.mjs',
  'tests/support/bounded-readonly-child-review.test.mjs',
  'tests/support/resident-readonly-probes-review.test.mjs',
  'tests/support/resident-readiness-review.test.mjs',
];

function fixture(t) {
  const root = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'world-review-suite-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const name of baseline) {
    const dest = path.join(root, name);
    mkdirSync(path.dirname(dest), { recursive: true });
    copyFileSync(path.join(repository, name), dest);
  }
  function run(...args) {
    const child = spawnSync(process.execPath, [cli, ...args], {
      cwd: root, encoding: 'utf8', timeout: 30000, maxBuffer: 65536,
      env: { TMPDIR: root, HOME: root, TZ: 'UTC' },
    });
    assert.ifError(child.error);
    const rows = child.stdout.trim().split('\n').filter(Boolean).map((line) => JSON.parse(line));
    return {
      status: child.status, error: child.stderr, rows, dir: rows[0]?.dir,
      modes: rows.filter((row) => row.mode).map((row) => row.mode),
    };
  }
  return { root, run };
}

test('completed local checks resume, with selective invalidation on source change', (t) => {
  const { root, run } = fixture(t);
  const first = run('--new');
  assert.equal(first.status, 0, first.error);
  assert.deepEqual(first.modes, ['RAN', 'RAN', 'RAN']);
  assert.equal(first.rows.at(-1).scope, 'LOCAL_TESTS_ONLY');
  const second = run('--resume', first.dir);
  assert.equal(second.status, 0, second.error);
  assert.deepEqual(second.modes, ['LOCAL_REUSE', 'LOCAL_REUSE', 'LOCAL_REUSE']);
  appendFileSync(path.join(root, baseline[1]), '\n// changed source\n');
  const third = run('--resume', first.dir);
  assert.equal(third.status, 0, third.error);
  assert.deepEqual(third.modes, ['RAN', 'RAN', 'LOCAL_REUSE']);
});

test('failure does not mark an unfinished check or run later checks', (t) => {
  const { root, run } = fixture(t);
  const target = baseline[6];
  appendFileSync(path.join(root, target), "\nthrow Error('isolated interruption');\n");
  const broken = run('--new');
  assert.equal(broken.status, 1);
  assert.deepEqual(broken.modes, ['RAN']);
  assert.match(broken.error, /INCOMPLETE LOCAL_READERS/);
  assert.doesNotMatch(broken.error, /isolated interruption/);
  copyFileSync(path.join(repository, target), path.join(root, target));
  const after = run('--resume', broken.dir);
  assert.equal(after.status, 0, after.error);
  assert.deepEqual(after.modes, ['LOCAL_REUSE', 'RAN', 'RAN']);
});

test('one process owns the local checkpoint and uncommitted changes roll back on exit', (t) => {
  const { root, run } = fixture(t);
  const first = run('--new');
  assert.equal(first.status, 0, first.error);
  const dbfile = path.join(first.dir, 'offline-review.sqlite');
  const owner = new DatabaseSync(dbfile);
  try {
    owner.exec('BEGIN EXCLUSIVE');
    const busy = run('--resume', first.dir);
    assert.equal(busy.status, 1);
    assert.match(busy.error, /OFFLINE_REVIEW_BUSY/);
    assert.deepEqual(busy.modes, []);
  } finally { owner.close(); }
  // A separate process exits with one committed change and one open transaction.
  const code = [
    "import { DatabaseSync } from 'node:sqlite';",
    "const db = new DatabaseSync(process.argv[1]);",
    "db.exec('DELETE FROM completed WHERE slot=2; BEGIN IMMEDIATE; DELETE FROM completed;');",
    "process.exit(23);",
  ].join('\n');
  const crashed = spawnSync(process.execPath, ['--input-type=module', '-e', code, dbfile], {
    cwd: root, timeout: 5000, env: { TMPDIR: root, HOME: root },
  });
  assert.equal(crashed.status, 23);
  const after = run('--resume', first.dir);
  assert.equal(after.status, 0, after.error);
  assert.deepEqual(after.modes, ['LOCAL_REUSE', 'LOCAL_REUSE', 'RAN']);
});

test('unknown inputs neither create a database nor produce completion', (t) => {
  const { root, run } = fixture(t);
  for (const args of [[], ['--new', 'extra'], ['--resume', root], ['--resume', '/']]) {
    const bad = run(...args);
    assert.equal(bad.status, 1);
    assert.deepEqual(bad.rows, []);
  }
  assert.equal(existsSync(path.join(root, 'offline-review.sqlite')), false);
});

test('a late edit of an earlier input prevents a completion report', (t) => {
  const { root, run } = fixture(t);
  const target = path.join(root, baseline[7]);
  // Change the earlier stage only inside this test's disposable source copy.
  appendFileSync(target, [
    '',
    "import { appendFileSync as editFixture } from 'node:fs';",
    "editFixture('scripts/preopen-recovery/bounded-readonly-child-review.mjs', '\\n// next revision\\n');",
    '',
  ].join('\n'));
  const changed = run('--new');
  assert.equal(changed.status, 1);
  assert.match(changed.error, /INCOMPLETE FINAL_RECHECK/);
  assert.ok(!changed.rows.some((row) => row.stages));
  const resumed = run('--resume', changed.dir);
  assert.equal(resumed.status, 0, resumed.error);
  assert.deepEqual(resumed.modes, ['RAN', 'RAN', 'LOCAL_REUSE']);
});

test('adding or removing optional sampling changes just its owning stage', (t) => {
  const { root, run } = fixture(t);
  const first = run('--new');
  assert.equal(first.status, 0, first.error);
  const optional = path.join(root, 'tests/support/resident-sampling-review.test.mjs');
  const helper = path.join(root, 'tests/support/resident-observation-fixture.mjs');
  appendFileSync(helper, 'export const observed = 1;\n');
  appendFileSync(optional, [
    "import { observed } from './resident-observation-fixture.mjs';",
    "import assert from 'node:assert/strict';",
    'assert.equal(observed, 1);',
    '',
  ].join('\n'));
  const added = run('--resume', first.dir);
  assert.equal(added.status, 0, added.error);
  assert.deepEqual(added.modes, ['LOCAL_REUSE', 'LOCAL_REUSE', 'RAN']);
  assert.equal(added.rows[3].passed, first.rows[3].passed + 1);
  rmSync(optional);
  rmSync(helper);
  const removed = run('--resume', first.dir);
  assert.equal(removed.status, 0, removed.error);
  assert.deepEqual(removed.modes, added.modes);
  assert.equal(removed.rows[3].passed, first.rows[3].passed);
});
