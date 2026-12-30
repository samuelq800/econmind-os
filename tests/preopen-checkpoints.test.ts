import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";

it("resumes only immutable offline reviews across process exits", () => {
  const result = execFileSync(
    process.execPath,
    [
      "--test",
      "--test-reporter=tap",
      "tests/support/preopen-checkpoints.test.mjs",
    ],
    { encoding: "utf8", timeout: 90_000, maxBuffer: 256 * 1024 },
  );
  expect(result).toContain("# pass 6");
  expect(result).toContain("# fail 0");
  expect(result).toContain("# skipped 0");
}, 100_000);
