import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";

const [repository, mode] = process.argv.slice(2);
if (!repository || (mode && mode !== "--write"))
  throw new Error(
    "Usage: node scripts/refresh-season1-world-administration-registry.mjs WORLD_CHECKOUT [--write]",
  );
const file = new URL(
  "../lib/season1/world-administration-registry.json",
  import.meta.url,
);
const existing = JSON.parse(readFileSync(file, "utf8"));
assert.match(existing.commit, /^[a-f0-9]{40}$/u);
const read = (path) =>
  execFileSync(
    "git",
    ["-C", repository, "show", `${existing.commit}:${path}`],
    {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    },
  );
const countries = read(existing.countrySource)
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line))
  .filter((row) => row.category === "countryAllocationAndSeats")
  .map((row) => ({
    code: row.openingData.countries[0].number,
    id: row.countryId,
    name: row.countryName,
    regions: row.openingData.countries[0].regionIds,
  }));
const officeSource = read(existing.officeSource);
const offices = Array.from(
  officeSource.matchAll(
    /  ([A-Z_]+): Object\.freeze\(\{\s+displayName: '([^']+)',\s+capabilities: Object\.freeze\(\[([\s\S]*?)\] as const\)/gu,
  ),
  ([, id, name, capabilities]) => ({
    id,
    name,
    capabilities: Array.from(
      capabilities.matchAll(/'([^']+)'/gu),
      (entry) => entry[1],
    ),
  }),
);
assert.deepEqual(
  countries.map((row) => row.id),
  Array.from(
    { length: 70 },
    (_, i) => "COUNTRY_" + String(i + 1).padStart(2, "0"),
  ),
);
assert.deepEqual(
  offices.map((row) => row.id),
  ["CAPTAIN", "CENTRAL_BANK", "FINANCE", "INDUSTRY", "SOCIAL", "TRADE"],
);
const next = { ...existing, countries, offices };
if (mode === "--write")
  writeFileSync(file, JSON.stringify(next, null, 2) + "\n");
else
  assert.deepEqual(
    existing,
    next,
    "Registry projection drifted from the pinned World sources.",
  );
console.log("70 canonical countries, 6 offices with World capability lists.");
