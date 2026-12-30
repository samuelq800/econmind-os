import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";

it("checks recovery progress reporting without executing recovery", () => {
  const tap = execFileSync(
    process.execPath,
    ["--test", "--test-reporter=tap", "tests/support/preopen-progress.test.mjs"],
    { encoding: "utf8", timeout: 15_000, maxBuffer: 128 * 1024 },
  );
  expect(tap).toContain("# pass 12");
  expect(tap).toContain("# fail 0");
  expect(tap).toContain("# skipped 0");
}, 20_000);
