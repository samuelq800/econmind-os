import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";

it("keeps the bounded resident sampling contract on the normal CI path", () => {
  const result = execFileSync(
    process.execPath,
    [
      "--test",
      "--test-reporter=tap",
      "--test-concurrency=1",
      "tests/support/resident-readiness-review.test.mjs",
      "tests/support/resident-sampling-review.test.mjs",
    ],
    { encoding: "utf8", timeout: 20_000, maxBuffer: 128 * 1024 },
  );
  expect(result).toContain("# fail 0");
  expect(result).toContain("# skipped 0");
}, 25_000);
