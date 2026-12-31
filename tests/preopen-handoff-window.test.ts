import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";

it("checks the bounded PREOPEN handoff window without touching production", () => {
  const tap = execFileSync(
    process.execPath,
    ["--test", "--test-reporter=tap", "tests/support/preopen-handoff-window.test.mjs"],
    { encoding: "utf8", timeout: 15_000, maxBuffer: 128 * 1024 },
  );
  expect(tap).toContain("# pass " + (process.platform === "win32" ? 7 : 11));
  expect(tap).toContain("# fail 0");
  expect(tap).toContain("# skipped " + (process.platform === "win32" ? 4 : 0));
}, 20_000);
