// Test adapter. GitHub responses and signatures are disposable fixture inputs.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { verifySeason1H0ObserverReview } from "../run-world-v2-season1-h0-managed-enrollment.mjs";
import { observerPrerequisiteIntent } from "../season1-h0-observer-prerequisite-review.mjs";
import { observerInstallSigningBytes } from "../season1-h0-observer.mjs";

export async function observerPlanArchive(
  { registration, os, signed, get },
  protection,
) {
  registration = structuredClone(registration);
  os = structuredClone(os);
  const responses = {};
  await verifySeason1H0ObserverReview(
    async (route) => (responses[route] = await get(route)),
    registration,
  );
  const intent = observerPrerequisiteIntent(
    registration,
    signed.manifest.expiresAt,
    protection,
  );
  registration.authorizedManifestSha256 = intent;
  os.run.display_title = "Season 1 H0 observer installation " + intent;
  const digest = createHash("sha256")
    .update(observerInstallSigningBytes(signed.manifest))
    .digest("hex");
  os.approvals.find((a) =>
    a.environments.some((e) => e.name === "supabase-production"),
  ).comment = "Season1-H0-Observer-Manifest-SHA256: " + digest;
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
