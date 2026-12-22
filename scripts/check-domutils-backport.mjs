import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const digest = (file) =>
  createHash("sha256").update(readFileSync(file)).digest("hex");

// Backport the exact upstream domutils 4.1.0 removeSubsets algorithm to the
// 3.x API required by html-to-text/HTMLParser2. The advisory has no 3.x fix.
// https://github.com/advisories/GHSA-42h4-gpjh-8xhf
export function checkDomutilsBackport() {
  const root = process.cwd();
  const requireWorker = createRequire(path.join(root, "package.json"));
  const requireHtmlToText = createRequire(requireWorker.resolve("html-to-text"));
  const requireParser = createRequire(requireHtmlToText.resolve("htmlparser2"));
  const entry = realpathSync(requireParser.resolve("domutils"));
  const packageRoot = path.dirname(path.dirname(entry));
  const meta = JSON.parse(
    readFileSync(path.join(packageRoot, "package.json"), "utf8"),
  );
  assert.equal(meta.name, "domutils");
  assert.equal(meta.version, "3.2.2");
  assert.equal(
    digest(path.join(root, "patches", "domutils@3.2.2.patch")),
    "bcca317d6388b3f80a121c23d77dacbc13be42c74647b5376b598da7e06ed1b7",
  );
  const pins = {
    "lib/helpers.js":
      "63122e87c82ff177ad671a713563aa95b38df9c84a53144a49e89c76669dbc18",
    "lib/esm/helpers.js":
      "4a17e393c37440a0283e7a18f6296542f7fee73b063b848f0e45afab2f355cb1",
  };
  for (const [file, hash] of Object.entries(pins))
    assert.equal(digest(path.join(packageRoot, file)), hash, file);
  const { removeSubsets } = requireParser("domutils");
  const a = { parent: null };
  const b = { parent: a };
  const c = { parent: null };
  const sample = [b, c, a, b, c];
  assert.equal(removeSubsets(sample), sample);
  assert.deepEqual(sample, [c, a]);
  assert.deepEqual(removeSubsets(Object.freeze([a])), [a]);
  // Bound parent walks by the distinct graph nodes, rather than a fragile
  // wall-clock benchmark. This is a synthetic non-network regression.
  let reads = 0;
  const parentNode = (parent) => ({
    get parent() {
      reads++;
      return parent;
    },
  });
  let ancestor = parentNode(null);
  for (let i = 0; i < 400; i++) ancestor = parentNode(ancestor);
  const roots = Array.from({ length: 400 }, () => parentNode(ancestor));
  const expected = [...roots];
  assert.equal(removeSubsets(roots), roots);
  assert.equal(roots.length, expected.length);
  assert.ok(roots.every((node, i) => node === expected[i]));
  assert.ok(reads < 5000, "domutils shared-parent work must stay bounded");
}
