/** Local source files only. No process-wide state or cross-run decisions. */
import { lstat, readFile, realpath } from "node:fs/promises";
import path from "node:path";

// Two workers, with no array of pending filesystem calls or retained results.
// Do not return a rejected batch until the other outstanding read has settled.
export async function visitInventory(entries, visit) {
  let cursor = 0;
  let failed = false;
  let reason;
  async function worker() {
    while (!failed && cursor < entries.length) {
      const entry = entries[cursor++];
      try {
        await visit(entry);
      } catch (error) {
        if (!failed) reason = error;
        failed = true;
      }
    }
  }
  await Promise.all([worker(), worker()]);
  if (failed) throw reason;
}

function sameFile(a, b) {
  return (
    a.dev === b.dev &&
    a.ino === b.ino &&
    a.size === b.size &&
    a.mtimeNs === b.mtimeNs &&
    a.ctimeNs === b.ctimeNs
  );
}

// The policy names a handful of predecessors used twice during one immutable
// inventory. Retain only these files, checking the path again on each use.
// All callers still compare the bytes to the appropriate pinned digest.
export function createInventoryReader(root, proposals) {
  const wanted = new Set();
  const remember = (relative) => {
    if (wanted.size < 6) wanted.add(relative);
  };
  for (const item of proposals) {
    for (const file of Object.keys(item.requiredPredecessorFiles ?? {}))
      remember(file);
    for (const entry of item.namedFunctionReplacements ?? [])
      remember(entry.baselinePath);
  }
  const cache = new Map();
  let available = 2 * 1024 * 1024;
  return async function read(relative) {
    const target = path.join(root, relative);
    const before = await lstat(target, { bigint: true });
    if (!before.isFile() || (await realpath(target)) !== target)
      throw Error("REGULAR_SOURCE_ARTIFACT_REQUIRED");
    const prior = cache.get(relative);
    if (prior) {
      if (!sameFile(prior.stat, before))
        throw Error("CANDIDATE_CHANGED_DURING_INVENTORY");
      cache.delete(relative);
      available += prior.bytes.length;
      return prior.bytes;
    }
    const bytes = await readFile(target);
    if (wanted.has(relative) && bytes.length <= available) {
      const after = await lstat(target, { bigint: true });
      if (!sameFile(before, after) || BigInt(bytes.length) !== after.size)
        throw Error("CANDIDATE_CHANGED_DURING_INVENTORY");
      // Another worker may have reserved space while the stat was pending.
      if (!cache.has(relative) && bytes.length <= available) {
        available -= bytes.length;
        cache.set(relative, { stat: after, bytes: Buffer.from(bytes) });
      }
    }
    return bytes;
  };
}
