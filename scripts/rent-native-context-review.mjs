/** Source-only context review. No native workflow dispatch, credential,
 * SQL execution or removal of the reviewed abort-first sentinel. */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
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
import {
  worldEvidenceRoute,
  verifyIntegratedWorldC,
} from "./season1-native-integrated-world-review.mjs";
import { renderRentNativeReview } from "./rent-native-protected-review.mjs";
const sha = (x) => createHash("sha256").update(x).digest("hex");
const need = (ok, c) => {
  if (!ok) throw Error("NATIVE_BENEFICIAL_RENT_CONTEXT_" + c);
};
const wp = "/repos/samuelq800/econmind-os-world-simulation",
  op = "/repos/" + FIXED.repo,
  workflow = ".github/workflows/release-world-v2-schema.yml";
const hex = /^[a-f0-9]{64}$/u,
  commit = /^[a-f0-9]{40}$/u,
  runId = /^[1-9][0-9]{0,15}$/u;
export const purpose = "INSTALL_WORLD_SEASON1_NATIVE_BENEFICIAL_RENT_SCHEMA";
const title = (d) => "Season 1 native beneficial rent schema installation " + d;
export const rentHeads = Object.freeze({
  291: "94d9bcef7b106cdf39d688b51f81fc2bb930f127",
  292: "d128a8758885c2d6c2a8eb5ea9a1c5952be240b1",
});
const exactReview =
    "307f1bb8319def52081b399056cf4a51f2f0508faee2e8042e24b866d3bb2cfe",
  exactReadback =
    "3b35b9b2ba3137261e06c02ee8d5e687159604e4adda9b5e13f6a97979ef70a9";
const keys = [
  "admissionManifestSha256",
  "admissionNativeRunId",
  "admissionRef",
  "boundSqlSha256",
  "expiresAt",
  "osCommit",
  "planSqlSha256",
  "protection",
  "purpose",
  "readbackSha256",
  "schemaVersion",
  "sourceAuthorizationSha256",
  "sourceNativeRunId",
  "worldCommit",
  "worldReviewHeads",
].sort();
export function validateRentManifest(m, now = Date.now()) {
  need(
    m &&
      Object.keys(m).sort().join(",") === keys.join(",") &&
      m.schemaVersion === "season1-native-beneficial-rent-schema-v1" &&
      m.purpose === purpose &&
      [m.osCommit, m.worldCommit].every(
        (x) => commit.test(x ?? "") && !/^0+$/.test(x),
      ) &&
      hex.test(m.protection ?? "") &&
      m.planSqlSha256 === exactReview &&
      m.boundSqlSha256 ===
        "4e8cce11579c9b4dd9e0d35c8f9a0971e7d862011c59fe26a4220eab0f1ba25d" &&
      m.readbackSha256 === exactReadback,
    "EXACT_MANIFEST",
  );
  need(
    m.sourceNativeRunId === "51081383307" &&
      m.sourceAuthorizationSha256 ===
        "4577973b3cfcaf9b1337a0ff935418d4aaaffbc07707fab71356d40a235c7a0f" &&
      m.admissionNativeRunId === "51331638992" &&
      m.admissionManifestSha256 ===
        "23544119206b76283616bed9fe0ce38c7641346a7736221d44ab42ae5b0aaa30" &&
      m.admissionRef ===
        "ADMISSION_AF850F6576EE68BB0621AB0F40F9C515EA5B88F0B4E28E968E7571EAF3667D7F",
    "EXACT_A_AND_ADMISSION",
  );
  need(
    m.worldReviewHeads &&
      Object.keys(m.worldReviewHeads).sort().join(",") === "291,292" &&
      Object.keys(rentHeads).every(
        (k) => m.worldReviewHeads[k] === rentHeads[k],
      ),
    "EXACT_WORLD_HEADS",
  );
  const expiry = Date.parse(m.expiresAt);
  need(
    Number.isFinite(expiry) &&
      new Date(expiry).toISOString() === m.expiresAt &&
      expiry > now &&
      expiry <= now + 3600000,
    "MANIFEST_EXPIRY",
  );
  return m;
}
export function readRentManifest(raw, digest, now = Date.now()) {
  const m = validateRentManifest(JSON.parse(raw), now);
  need(raw === canonical(m) && sha(raw) === digest, "CANONICAL_MANIFEST");
  return m;
}
export function rentWorldEvidenceRoute(route) {
  const more = Object.keys(rentHeads).flatMap((n) => [
    wp + "/pulls/" + n + "/reviews?per_page=100",
    wp +
      "/actions/runs?head_sha=" +
      rentHeads[n] +
      "&event=pull_request&per_page=100",
  ]);
  return more.includes(route) || worldEvidenceRoute(route);
}
export async function rentWorldGet(
  route,
  token,
  request = fetch,
  pause = (ms) => new Promise((r) => setTimeout(r, ms)),
) {
  need(
    rentWorldEvidenceRoute(route) &&
      typeof token === "string" &&
      token.length > 0 &&
      !/\s/u.test(token),
    "FIXED_READ_ROUTE_TOKEN",
  );
  for (let i = 0; i < 4; i++) {
    const r = await request("https://api.github.com" + route, {
      method: "GET",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        Authorization: "Bearer " + token,
      },
    });
    if (r.ok) {
      need(
        !r.headers?.get("link")?.includes('rel="next"'),
        "PAGINATION_UNVERIFIED",
      );
      return r.json();
    }
    if (
      r.status !== 403 ||
      i === 3 ||
      r.headers?.get("x-ratelimit-remaining") === "0"
    )
      throw Error("NATIVE_BENEFICIAL_RENT_WORLD_EVIDENCE_" + r.status);
    const hint = r.headers?.get("retry-after"),
      ms = hint
        ? /^\d+$/u.test(hint)
          ? Number(hint) * 1000
          : Date.parse(hint) - Date.now()
        : 0;
    need(Number.isFinite(ms) && ms <= 2000, "WORLD_RETRY_BUDGET");
    await pause(Math.max([250, 500, 1000][i], ms, 0));
  }
}
export async function verifyRentMergeLineage(m, get, now = Date.now()) {
  validateRentManifest(m, now);
  const main = await get(wp + "/branches/main");
  need(
    main?.name === "main" && main.commit?.sha === m.worldCommit,
    "WORLD_CURRENT_MAIN",
  );
  for (const n of [291, 292]) {
    const head = rentHeads[n],
      pr = await get(wp + "/pulls/" + n);
    // Lagesan authored these two exact source heads. Samuel is the only
    // existing independent source reviewer, and normal main merge is mandatory.
    need(
      pr?.merged === true &&
        pr.base?.ref === "main" &&
        pr.head?.sha === head &&
        pr.user?.id === FIXED.dispatcherId &&
        commit.test(pr.merge_commit_sha ?? ""),
      "WORLD_EXACT_MAIN_MERGE_" + n,
    );
    const [cmp, rs, ci] = await Promise.all([
      get(wp + "/compare/" + pr.merge_commit_sha + "..." + m.worldCommit),
      get(wp + "/pulls/" + n + "/reviews?per_page=100"),
      get(
        wp +
          "/actions/runs?head_sha=" +
          head +
          "&event=pull_request&per_page=100",
      ),
    ]);
    need(
      cmp?.behind_by === 0 && ["ahead", "identical"].includes(cmp.status),
      "WORLD_ANCESTRY_" + n,
    );
    const decisions = Array.isArray(rs)
      ? rs
          .filter(
            (x) =>
              x.user?.id === FIXED.reviewerId &&
              ["APPROVED", "CHANGES_REQUESTED", "DISMISSED"].includes(x.state),
          )
          .sort((a, b) => Number(b.id) - Number(a.id))
      : [];
    need(
      decisions[0]?.state === "APPROVED" && decisions[0]?.commit_id === head,
      "WORLD_INDEPENDENT_REVIEW_" + n,
    );
    const names = [
      n === 291
        ? "Beneficial rent official source scope (review only)"
        : "Beneficial rent fresh owner schema (review only)",
      "V09 PostgreSQL candidate",
    ];
    need(Array.isArray(ci?.workflow_runs), "WORLD_CHECKS_" + n);
    for (const name of names) {
      const latest = ci.workflow_runs
        .filter(
          (r) =>
            r.name === name &&
            r.head_sha === head &&
            r.event === "pull_request",
        )
        .sort((a, b) => Number(b.id) - Number(a.id))[0];
      need(
        latest?.status === "completed" && latest.conclusion === "success",
        "WORLD_CHECKS_" + n,
      );
    }
  }
  return true;
}
async function verifyRentContextCore(
  m,
  full,
  routeSpec,
  {
    env: e,
    get = githubReadOnly(e.GITHUB_TOKEN),
    getWorld = (route) => rentWorldGet(route, e.GITHUB_TOKEN),
    execute = false,
    now = Date.now(),
  } = {},
) {
  validateRentManifest(m, now);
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
        (execute ? routeSpec.protectedJob : routeSpec.preflightJob) &&
      runId.test(e.GITHUB_RUN_ID ?? "") &&
      e.SEASON1_MANIFEST_SHA256 === sha(canonical(full)),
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
      run.display_title === routeSpec.title(e.SEASON1_MANIFEST_SHA256),
    "RUN_MAIN_TITLE",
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
  await verifyRentMergeLineage(m, getWorld, now);
  need(
    await verifyIntegratedWorldC(m, getWorld),
    "ORIGINAL_INTEGRATED_WORLD_REQUIRED",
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
  if (routeSpec.compact) {
    await priorExactCNative(
      get,
      full.schemaInstallNativeRunId,
      full.schemaInstallManifestSha256,
      title(full.schemaInstallManifestSha256),
    );
  }
  if (execute) {
    need(e[routeSpec.protectionVariable] === protection, "PREFLIGHT_DRIFT");
    os.approvals = await get(route + "/approvals");
    verifySeason1NativeApproval(
      { authorizedManifestSha256: e.SEASON1_MANIFEST_SHA256 },
      os,
      e.SEASON1_MANIFEST_SHA256,
      routeSpec.title(e.SEASON1_MANIFEST_SHA256),
    );
  }
  return { classification: "REVIEW_ONLY_NATIVE_CONTEXT", protection };
}
const schemaRoute = Object.freeze({
  title,
  preflightJob: "season1-native-rent-preflight",
  protectedJob: "season1-native-rent-protected",
  protectionVariable: "SEASON1_RENT_PREFLIGHT_PROTECTION",
  compact: false,
});
export async function verifyRentNativeContext(m, options) {
  return verifyRentContextCore(m, m, schemaRoute, options);
}

export const compactPurpose =
  "PUBLISH_WORLD_SEASON1_NATIVE_BENEFICIAL_RENT_COMPACT";
const compactRoute = Object.freeze({
  title: (digest) =>
    "Season 1 native beneficial rent compact publication " + digest,
  preflightJob: "season1-native-rent-compact-preflight",
  protectedJob: "season1-native-rent-compact-protected",
  protectionVariable: "SEASON1_RENT_COMPACT_PREFLIGHT_PROTECTION",
  compact: true,
});
function compactBase(m, now) {
  const {
    schemaInstallNativeRunId,
    schemaInstallManifestSha256,
    compactReviewSqlSha256,
    compactBoundSqlSha256,
    compactReadbackSha256,
    packetManifestBytesSha256,
    packetBundleSha256,
    scopeTupleSha256,
    ...base
  } = m;
  need(
    m.schemaVersion ===
      "season1-native-beneficial-rent-compact-publication-v1" &&
      m.purpose === compactPurpose &&
      typeof schemaInstallNativeRunId === "string" &&
      runId.test(schemaInstallNativeRunId) &&
      Number.isSafeInteger(Number(schemaInstallNativeRunId)) &&
      hex.test(schemaInstallManifestSha256 ?? "") &&
      compactReviewSqlSha256 ===
        "6f95352deb99972b22d3c492e9d20de6375c83f654d3fea18f977aef5d381539" &&
      compactBoundSqlSha256 ===
        "1d10d905d9a6bee2d1a7f600c3bc2532a67984d99f789179d204e8d752365ca8" &&
      compactReadbackSha256 ===
        "01b1822d8d5c34297fec8887910133258a190d42e29362bd28c804440bd04465" &&
      packetManifestBytesSha256 ===
        "bfd94ee0041a0a5af16a028b0abe8d8ee9f61e108b678718a69c68cff81a27ba" &&
      packetBundleSha256 ===
        "2bb1999d9c2f67277d0252237887a73227fc60909d2883d2eb642e6811c7bf02" &&
      scopeTupleSha256 ===
        "03ca2ac49c6021837159fb4fb8a01e26f61e1b24babf623e78cf70a64c26e14a",
    "EXACT_COMPACT_MANIFEST",
  );
  return validateRentManifest(
    {
      ...base,
      schemaVersion: "season1-native-beneficial-rent-schema-v1",
      purpose,
    },
    now,
  );
}
export function readRentCompactManifest(raw, digest, now = Date.now()) {
  const m = JSON.parse(raw);
  compactBase(m, now);
  need(raw === canonical(m) && sha(raw) === digest, "CANONICAL_MANIFEST");
  return m;
}
export async function verifyRentCompactNativeContext(m, options) {
  return verifyRentContextCore(
    compactBase(m, options?.now ?? Date.now()),
    m,
    compactRoute,
    options,
  );
}
export function rentCompactSchemaBase(m, now = Date.now()) {
  return compactBase(m, now);
}
const pins = Object.freeze({
  "helpers/render-beneficial-rent-fresh-owner-review.mjs":
    "51c5fb77d4a91f19ebadf41ed4ddee32976121a4630e06c4961b46d24f3d8cdf",
  "postwar-beneficial-housing-rent-custody.sql":
    "f5e0eb573d5ab1a28819d56a58d8f6d4c41683639b2001d11bc7bf6e80114da0",
  "postwar-beneficial-rent-paged-custody.sql":
    "8f4c02eb97c7d6b937886e1efbdf1b7e90ec34572bdfcebad79c121e7d66fc7f",
  "beneficial-rent-chunked-opening/beneficial-rent-compact-scope.sql":
    "f70c4f80253990d5e41421b4aac0c48410d8a2fe0878a3696006f65a4ce2bd3c",
  "beneficial-rent-chunked-opening/beneficial-rent-chunked-register-adapter.sql":
    "3f7ede04398844a6e9972d362148cf9b4f067a4ee2eb880ed6eccde5bbfdad6d",
});
export async function loadExactRentOriginal(root, m, now = Date.now()) {
  validateRentManifest(m, now);
  const dir = path.join(root, "database/proposals");
  const entries = await Promise.all(
    Object.entries(pins).map(async ([f, h]) => {
      const x = await readFile(path.join(dir, f), "utf8");
      need(sha(x) === h, "EXACT_SOURCE_BYTES");
      return [f, x];
    }),
  );
  const data = Object.fromEntries(entries);
  const helper = await import(
    pathToFileURL(path.join(dir, Object.keys(pins)[0])).href
  );
  return helper.renderBeneficialRentFreshOwnerReview(
    ...Object.keys(pins)
      .slice(1)
      .map((f) => data[f]),
  );
}
export async function sealRentUnboundReview(root, m, now = Date.now()) {
  const p = renderRentNativeReview(await loadExactRentOriginal(root, m, now));
  need(
    p.classification === "REVIEW_ONLY_NOT_EXECUTABLE" &&
      sha(p.sql) === m.planSqlSha256 &&
      sha(p.readback) === m.readbackSha256 &&
      p.sql.startsWith(
        "BEGIN ISOLATION LEVEL READ COMMITTED;\nDO $review_only$ BEGIN RAISE EXCEPTION 'BENEFICIAL_RENT_FRESH_OWNER_REVIEW_ONLY_UNBOUND'; END $review_only$;\n",
      ),
    "EXACT_ABORT_FIRST",
  );
  return p;
}
