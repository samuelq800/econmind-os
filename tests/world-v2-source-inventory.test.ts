import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";

it("bounds local inventory reads without carrying results across reviews", () => {
  const tap = execFileSync(
    process.execPath,
    ["--test", "--test-reporter=tap", "tests/support/world-v2-source-inventory.test.mjs"],
    { encoding: "utf8", timeout: 20_000, maxBuffer: 128 * 1024 },
  );
  expect(tap).toContain("# fail 0");
  expect(tap).toContain("# skipped 0");
}, 25_000);
