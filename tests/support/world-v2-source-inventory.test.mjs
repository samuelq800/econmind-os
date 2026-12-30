import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { setImmediate as next } from "node:timers/promises";
import {
  createInventoryReader,
  visitInventory,
} from "../../scripts/world-v2-source-inventory.mjs";

async function fixture(t) {
  const root = await fs.realpath(
    await fs.mkdtemp(path.join(os.tmpdir(), "world-inventory-")),
  );
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const write = (file, bytes) => fs.writeFile(path.join(root, file), bytes);
  const readFile = fs.readFile;
  let reads = 0;
  const spy = t.mock.method(fs, "readFile", (...args) => {
    if (args[0].startsWith(root + path.sep)) reads++;
    return readFile(...args);
  });
  syncBuiltinESMExports();
  t.after(() => {
    spy.mock.restore();
    syncBuiltinESMExports();
  });
  return { root, write, reads: () => reads };
}

const policy = [
  { namedFunctionReplacements: [{ baselinePath: "baseline" }] },
  { requiredPredecessorFiles: { predecessor: "digest" } },
];

test("visit the whole inventory once with at most two outstanding reads", async () => {
  const input = Array.from({ length: 120 }, (_, i) => i);
  const done = [];
  let active = 0;
  let peak = 0;
  await visitInventory(input, async (file) => {
    peak = Math.max(peak, ++active);
    await next();
    done.push(file);
    --active;
  });
  assert.equal(peak, 2);
  assert.equal(active, 0);
  assert.deepEqual(done.sort((a, b) => a - b), input);
  await visitInventory([], () => assert.fail("empty batch"));
});

test("stop assigning work on first failure and drain the other read", async () => {
  const seen = [];
  const original = Error("pin mismatch");
  let finished = false;
  await assert.rejects(
    visitInventory([1, 2, 3, 4], async (value) => {
      seen.push(value);
      if (value === 1) throw original;
      await next();
      finished = true;
      throw Error("secondary failure");
    }),
    (error) => error === original,
  );
  assert.equal(finished, true);
  assert.deepEqual(seen, [1, 2]);
});

test("share only named bytes inside one review, never the mutable caller buffer", async (t) => {
  const { root, write, reads } = await fixture(t);
  for (const file of ["baseline", "predecessor", "ordinary"])
    await write(file, file);
  const read = createInventoryReader(root, policy);
  for (const file of ["baseline", "predecessor", "ordinary"]) {
    const first = await read(file);
    first.fill(0);
    assert.equal((await read(file)).toString(), file);
  }
  assert.equal(reads(), 4);
  await createInventoryReader(root, policy)("baseline");
  assert.equal(reads(), 5);
});

test("changed predecessors interrupt the inventory even at equal size", async (t) => {
  const { root, write } = await fixture(t);
  const read = createInventoryReader(root, policy);
  await write("baseline", "A");
  await read("baseline");
  await write("new", "B");
  await fs.rename(path.join(root, "new"), path.join(root, "baseline"));
  await assert.rejects(read("baseline"), /CANDIDATE_CHANGED_DURING_INVENTORY/);
  assert.equal(
    (await createInventoryReader(root, policy)("baseline")).toString(),
    "B",
  );
});

test("regular files and canonical paths are checked again on reuse", async (t) => {
  const { root, write } = await fixture(t);
  await write("predecessor", "same");
  const read = createInventoryReader(root, policy);
  await read("predecessor");
  await fs.rename(path.join(root, "predecessor"), path.join(root, "other"));
  await fs.symlink("other", path.join(root, "predecessor"));
  await assert.rejects(read("predecessor"), /REGULAR_SOURCE_ARTIFACT_REQUIRED/);
});

test("over-budget files use direct reads without truncating source", async (t) => {
  const { root, write, reads } = await fixture(t);
  const large = Buffer.alloc(2 * 1024 * 1024 + 1, 7);
  await write("baseline", large);
  const read = createInventoryReader(root, policy);
  for (let i = 0; i < 2; i++) assert.deepEqual(await read("baseline"), large);
  assert.equal(reads(), 2);
});

test("concurrent retention is capped at 2 MiB and six named entries", async (t) => {
  const { root, write, reads } = await fixture(t);
  const files = Array.from({ length: 7 }, (_, i) => "file-" + i);
  const input = [{ requiredPredecessorFiles: Object.fromEntries(files.map((f) => [f, f])) }];
  for (const f of files) await write(f, f);
  const read = createInventoryReader(root, input);
  await visitInventory(files, read);
  await visitInventory(files, read);
  assert.equal(reads(), 8);
  const heavy = files.slice(0, 2);
  for (const file of heavy) await write(file, Buffer.alloc(1100 * 1024, 1));
  const other = createInventoryReader(root, input);
  await visitInventory(heavy, other);
  await visitInventory(heavy, other);
  assert.equal(reads(), 11);
});
