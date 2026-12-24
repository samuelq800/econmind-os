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
    "337af5a55e06395bfe29e4e29b7790b3cac55eca02e45a2c8db8f7be30461cd9",
  );
  const pins = {
    "lib/helpers.js": "46d867168ebf20e7da6fbd7a2895271d54a61a62e984075d67b4473f4d4e3127",
    "lib/querying.js": "9c5e3f2ee4de2ca9974cf0c27602f44ff1861b67d88ee5bc1f5b98656d945068",
    "lib/stringify.js": "a007cb7c37753ccef843d6447564b2c207d1aaafb371788fccb735216cc657a4",
    "lib/feeds.js": "71e5798f7d3c3ffdacd87ea9496e7751875f72990417772d8d4bc3fbd09d6625",
    "lib/esm/helpers.js": "f62eef528bbe3e322dc69cb9676496e062eeba2d7b1a27bb18f8e8534086f5c7",
    "lib/esm/querying.js": "b85047ac0fa060fa6ce6502b40d3a597b96e8ee5a9da62e08234c36e7fb2769d",
    "lib/esm/stringify.js": "a4ee9a5c89f93ca16ec131f3634b75b5192d882ba113b88ed9dd3459d12dbe5f",
    "lib/esm/feeds.js": "bb0b110f72a438384542606a9364f0277b5c2113a752018d01a6775466a2ce0a",
  };
  for (const [file, hash] of Object.entries(pins))
    assert.equal(digest(path.join(packageRoot, file)), hash, file);
  const dom = requireParser("domutils");
  const { removeSubsets } = dom;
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
  const { parseDocument } = requireHtmlToText("htmlparser2");
  const nodes = parseDocument(
    "<section><div><span>hello</span></div><div><span>there</span></div></section>",
  ).children;
  const matches = dom.findAll((node) => node.name === "span", nodes);
  assert.equal(matches.length, 2);
  assert.equal(dom.find((node) => node.name === "span", nodes, true, 1)[0], matches[0]);
  assert.equal(dom.findOne((node) => node.name === "span", nodes), matches[0]);
  assert.ok(dom.existsOne((node) => node.name === "span", nodes));
  assert.equal(dom.textContent(nodes), "hellothere");
  assert.ok(dom.compareDocumentPosition(matches[0], matches[1]) & dom.DocumentPosition.PRECEDING);
  const feed = dom.getFeed(
    parseDocument("<rss><channel><title>feed</title><item><title>first</title><item><title>nested</title></item></item></channel></rss>").children,
  );
  assert.equal(feed.items.length, 1);

}
