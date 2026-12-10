// Test adapter. GitHub responses and signatures are disposable fixture inputs.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { verifySeason1H0ObserverReview } from "../run-world-v2-season1-h0-managed-enrollment.mjs";
export async function observerPlanArchive({ registration, os, signed, get }) {
  const responses = {};
  await verifySeason1H0ObserverReview(
    async (route) => (responses[route] = await get(route)),
    registration,
  );
  return { registration, os, signed, responses };
}

export function observerPlanCli(input, mode = "review-plan") {
  return spawnSync(
    process.execPath,
    [
      fileURLToPath(
        new URL("../run-world-v2-season1-490.mjs", import.meta.url),
      ),
      mode,
      "provision-h0-observer",
    ],
    { env: {}, input: JSON.stringify(input), encoding: "utf8", timeout: 10000 },
  );
}
