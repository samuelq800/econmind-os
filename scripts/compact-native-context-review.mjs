/** Preparation only. Verifies the original protected lineage. No SQL execution,
 * credential, workflow dispatch or removal of the review-only sentinel. */
import { createHash } from "node:crypto";
import { FIXED, canonical } from "./season1-dual-admin-atomic-import.mjs";
import {
  githubReadOnly,
  validateProtection,
} from "./check-world-v2-season1-install-protection.mjs";
import {
  verifySeason1NativeRun,
  verifySeason1NativeApproval,
} from "./world-v2-season1-490-install-review.mjs";
import { priorExactCNative } from "./season1-native-c-source-release.mjs";
import { verifyIntegratedWorldC } from "./season1-native-integrated-world-review.mjs";
import {
  industryWorldGet,
  verifyIndustryMergeLineage,
} from "./season1-native-industry-context-review.mjs";
import {
  purpose as schemaPurpose,
  validateIndustryManifest,
} from "./season1-native-industry-plan-review.mjs";
import { renderCompactPublicationReview } from "./compact-publication-plan-review.mjs";
const sha = (x) => createHash("sha256").update(x).digest("hex");
const need = (ok, c) => {
  if (!ok) throw Error("NATIVE_INDUSTRY_COMPACT_CONTEXT_" + c);
};
const op = "/repos/" + FIXED.repo;
const workflow = ".github/workflows/release-world-v2-schema.yml";
export const purpose = "PUBLISH_WORLD_SEASON1_NATIVE_INDUSTRY_COMPACT";
const title = (h) => "Season 1 native Industry compact publication " + h;
const exactReview =
  "128c028541866d4dd897ecbf2dd213ccba8654a4a2bc1365960cb56e2b44be7c";
const exactPacket =
  "9eb6da44919dd7561de63346f403458d2b0c4e7249581a8b9183e4963edb4c16";
const hex = /^[a-f0-9]{64}$/u,
  runId = /^[1-9][0-9]{0,15}$/u;
function splitManifest(m, now) {
  const {
    schemaInstallNativeRunId,
    schemaInstallManifestSha256,
    reviewSqlSha256,
    packetSha256,
    boundSqlSha256,
    ...base
  } = m;
  need(
    m.purpose === purpose &&
      m.schemaVersion === "season1-native-industry-compact-publication-v1" &&
      typeof schemaInstallNativeRunId === "string" &&
      runId.test(schemaInstallNativeRunId) &&
      Number.isSafeInteger(Number(schemaInstallNativeRunId)) &&
      hex.test(schemaInstallManifestSha256 ?? "") &&
      reviewSqlSha256 === exactReview &&
      packetSha256 === exactPacket &&
      boundSqlSha256 ===
        "ce5819b90f243f81ef1d58a52114c805064beeb4c89a72c140a4fb84b694c1d1",
    "EXTRA_MANIFEST_FIELDS",
  );
  // Original schema manifest validates exact current main pins and bounded
  // future expiry. Its planSqlSha256 field in this derived base remains a
  // digest only; no authorization or installation claim is inferred from it.
  need(
    base.sourceNativeRunId === "51081383307" &&
      base.sourceAuthorizationSha256 ===
        "4577973b3cfcaf9b1337a0ff935418d4aaaffbc07707fab71356d40a235c7a0f" &&
      base.admissionNativeRunId === "51331638992" &&
      base.admissionManifestSha256 ===
        "23544119206b76283616bed9fe0ce38c7641346a7736221d44ab42ae5b0aaa30" &&
      base.admissionRef ===
        "ADMISSION_AF850F6576EE68BB0621AB0F40F9C515EA5B88F0B4E28E968E7571EAF3667D7F" &&
      base.planSqlSha256 === exactReview,
    "EXACT_A_AND_ADMISSION_AND_REVIEW_PLAN",
  );
  const candidate = {
    ...base,
    schemaVersion: "season1-native-industry-schema-v1",
    purpose: schemaPurpose,
  };
  return validateIndustryManifest(candidate, now);
}
export function readCompactContext(raw, digest, now = Date.now()) {
  const m = JSON.parse(raw);
  splitManifest(m, now);
  need(raw === canonical(m) && sha(raw) === digest, "CANONICAL_MANIFEST");
  return m;
}
export async function verifyCompactContext(
  m,
  {
    env: e,
    get = githubReadOnly(e.GITHUB_TOKEN),
    getWorld = (route) => industryWorldGet(route, e.GITHUB_TOKEN),
    execute = false,
    now = Date.now(),
  } = {},
) {
  const base = splitManifest(m, now);
  need(
    e.GITHUB_REPOSITORY === FIXED.repo &&
      e.GITHUB_REF === "refs/heads/main" &&
      e.GITHUB_EVENT_NAME === "workflow_dispatch" &&
      e.GITHUB_RUN_ATTEMPT === "1" &&
      e.GITHUB_ACTOR_ID === String(FIXED.dispatcherId) &&
      e.GITHUB_SHA === m.osCommit &&
      e.GITHUB_WORKFLOW_REF ===
        FIXED.repo + "/" + workflow + "@refs/heads/main" &&
      e.GITHUB_JOB ===
        (execute
          ? "season1-native-industry-compact-protected"
          : "season1-native-industry-compact-preflight") &&
      runId.test(e.GITHUB_RUN_ID ?? ""),
    "ORIGINAL_CONTEXT",
  );
  const route = op + "/actions/runs/" + e.GITHUB_RUN_ID;
  const [run, main, environment, branchPolicies] = await Promise.all([
    get(route),
    get(op + "/branches/main"),
    get(op + "/environments/supabase-production"),
    get(
      op +
        "/environments/supabase-production/deployment-branch-policies?per_page=100",
    ),
  ]);
  need(
    main?.name === "main" &&
      main.commit?.sha === m.osCommit &&
      String(run.id) === e.GITHUB_RUN_ID &&
      run.display_title === title(e.SEASON1_MANIFEST_SHA256),
    "CURRENT_MAIN_TITLE",
  );
  const protection = validateProtection(environment, branchPolicies, {
    environmentId: FIXED.envId,
  });
  need(protection === m.protection, "PROTECTION");
  const os = { run, mainCommit: main.commit.sha, environment, branchPolicies };
  verifySeason1NativeRun(
    {
      osCommit: m.osCommit,
      dispatcherId: FIXED.dispatcherId,
      workflowPath: workflow,
    },
    os,
  );
  await verifyIndustryMergeLineage(base, getWorld, now);
  need(
    await verifyIntegratedWorldC(base, getWorld),
    "ORIGINAL_INTEGRATED_WORLD",
  );
  await priorExactCNative(
    get,
    m.sourceNativeRunId,
    m.sourceAuthorizationSha256,
    "Season 1 490 import " + m.sourceAuthorizationSha256,
  );
  await priorExactCNative(
    get,
    m.admissionNativeRunId,
    m.admissionManifestSha256,
    "Season 1 native admission publication " + m.admissionManifestSha256,
  );
  await priorExactCNative(
    get,
    m.schemaInstallNativeRunId,
    m.schemaInstallManifestSha256,
    "Season 1 native Industry schema installation " +
      m.schemaInstallManifestSha256,
  );
  if (execute) {
    need(
      e.SEASON1_INDUSTRY_COMPACT_PREFLIGHT_PROTECTION === protection,
      "PREFLIGHT_DRIFT",
    );
    os.approvals = await get(route + "/approvals");
    verifySeason1NativeApproval(
      { authorizedManifestSha256: e.SEASON1_MANIFEST_SHA256 },
      os,
      e.SEASON1_MANIFEST_SHA256,
      title(e.SEASON1_MANIFEST_SHA256),
    );
  }
  return { classification: "REVIEW_ONLY_CONTEXT", protection };
}
export function sealCompactReview(m, packet, catalog, now = Date.now()) {
  splitManifest(m, now);
  const p = renderCompactPublicationReview(packet, catalog);
  need(
    p.classification === "REVIEW_ONLY_UNBOUND_NOT_EXECUTABLE" &&
      p.sha256 === m.reviewSqlSha256 &&
      sha(p.sql) === m.reviewSqlSha256 &&
      p.requiresSeparateReaderApproval === true &&
      p.sql.includes("INDUSTRY_COMPACT_REVIEW_ONLY_UNBOUND"),
    "EXACT_ABORT_FIRST_REVIEW",
  );
  return p;
}
