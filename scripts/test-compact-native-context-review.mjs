import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { industryReviewHeads } from "./season1-native-industry-plan-review.mjs";
import { canonical, FIXED } from "./season1-dual-admin-atomic-import.mjs";
import {
  purpose,
  readCompactContext,
  sealCompactReview,
  verifyCompactContext,
} from "./compact-native-context-review.mjs";
const H = (x) => createHash("sha256").update(x).digest("hex");
const review =
  "128c028541866d4dd897ecbf2dd213ccba8654a4a2bc1365960cb56e2b44be7c";
const m = {
  schemaVersion: "season1-native-industry-compact-publication-v1",
  purpose,
  osCommit: "b".repeat(40),
  worldCommit: "c".repeat(40),
  sourceNativeRunId: "51081383307",
  sourceAuthorizationSha256:
    "4577973b3cfcaf9b1337a0ff935418d4aaaffbc07707fab71356d40a235c7a0f",
  admissionNativeRunId: "51331638992",
  admissionManifestSha256:
    "23544119206b76283616bed9fe0ce38c7641346a7736221d44ab42ae5b0aaa30",
  admissionRef:
    "ADMISSION_AF850F6576EE68BB0621AB0F40F9C515EA5B88F0B4E28E968E7571EAF3667D7F",
  worldReviewHeads: industryReviewHeads,
  planSqlSha256: review,
  reviewSqlSha256: review,
  boundSqlSha256:
    "ce5819b90f243f81ef1d58a52114c805064beeb4c89a72c140a4fb84b694c1d1",
  packetSha256:
    "9eb6da44919dd7561de63346f403458d2b0c4e7249581a8b9183e4963edb4c16",
  schemaInstallNativeRunId: "103",
  schemaInstallManifestSha256: "f".repeat(64),
  protection: "e".repeat(64),
  expiresAt: new Date(Date.now() + 300000).toISOString(),
};
const raw = canonical(m);
test("strict original A/admission/heads, fresh schema receipt and sealed abort-first", () => {
  assert.deepEqual(readCompactContext(raw, H(raw)), m);
  const packet = readFileSync(process.argv[2], "utf8"),
    catalog = readFileSync(process.argv[3], "utf8");
  const p = sealCompactReview(m, packet, catalog);
  assert.ok(p.sql.includes("INDUSTRY_COMPACT_REVIEW_ONLY_UNBOUND"));
  assert.equal(p.sha256, review);
  for (const override of [
    { sourceNativeRunId: "9" },
    { admissionNativeRunId: "9" },
    { schemaInstallNativeRunId: "0" },
    { schemaInstallManifestSha256: "" },
    { extraGrant: true },
    { boundSqlSha256: "a".repeat(64) },
    { planSqlSha256: "a".repeat(64) },
    { expiresAt: "2026-01-01T00:00:00.000Z" },
  ]) {
    const b = canonical({ ...m, ...override });
    assert.throws(
      () => readCompactContext(b, H(b)),
      /MANIFEST|EXPIRY|EXACT_A_AND_ADMISSION/,
    );
  }
  assert.throws(
    () => readCompactContext(raw + " ", H(raw + " ")),
    /CANONICAL_MANIFEST/,
  );
  assert.throws(
    () => sealCompactReview(m, packet + " ", catalog),
    /EXACT_PACKET_BYTE_DIGEST/,
  );
});
test("wrong GitHub actor fails before requesting platform or production data", async () => {
  const env = {
    GITHUB_REPOSITORY: FIXED.repo,
    GITHUB_REF: "refs/heads/main",
    GITHUB_EVENT_NAME: "workflow_dispatch",
    GITHUB_RUN_ATTEMPT: "1",
    GITHUB_ACTOR_ID: "999",
    GITHUB_TOKEN: "fixture",
  };
  await assert.rejects(
    verifyCompactContext(m, {
      env,
      get: async () => assert.fail("no network permitted"),
      getWorld: async () => assert.fail("no network permitted"),
    }),
    /ORIGINAL_CONTEXT/,
  );
});
import { integrated } from "./season1-native-integrated-world-review.mjs";
import { validateProtection } from "./check-world-v2-season1-install-protection.mjs";
test("synthetic protected chain: exact prior schema receipt, independent actor and original review gates", async () => {
  const e = {
    name: "supabase-production",
    id: FIXED.envId,
    can_admins_bypass: false,
    deployment_branch_policy: {
      protected_branches: false,
      custom_branch_policies: true,
    },
    protection_rules: [
      {
        id: 1,
        type: "required_reviewers",
        prevent_self_review: true,
        reviewers: [
          {
            type: "User",
            reviewer: { id: FIXED.reviewerId, login: "samuelq800" },
          },
        ],
      },
      { id: 2, type: "branch_policy" },
    ],
  };
  const bp = {
    total_count: 1,
    branch_policies: [{ id: 3, name: "main", type: "branch" }],
  };
  const fm = {
    ...m,
    protection: validateProtection(e, bp, { environmentId: FIXED.envId }),
  };
  const digest = H(canonical(fm)),
    job = "season1-native-industry-compact-protected";
  const env = {
    GITHUB_REPOSITORY: FIXED.repo,
    GITHUB_REF: "refs/heads/main",
    GITHUB_EVENT_NAME: "workflow_dispatch",
    GITHUB_RUN_ATTEMPT: "1",
    GITHUB_ACTOR_ID: String(FIXED.dispatcherId),
    GITHUB_SHA: fm.osCommit,
    GITHUB_WORKFLOW_REF:
      FIXED.repo +
      "/.github/workflows/release-world-v2-schema.yml@refs/heads/main",
    GITHUB_JOB: job,
    GITHUB_RUN_ID: "104",
    SEASON1_MANIFEST_SHA256: digest,
    SEASON1_INDUSTRY_COMPACT_PREFLIGHT_PROTECTION: fm.protection,
    GITHUB_TOKEN: "synthetic",
  };
  const appr = [
    {
      environments: [{ id: FIXED.envId, name: "supabase-production" }],
      state: "approved",
      user: { id: FIXED.reviewerId },
    },
  ];
  const titles = {
    104: "Season 1 native Industry compact publication " + digest,
    103:
      "Season 1 native Industry schema installation " +
      fm.schemaInstallManifestSha256,
    51081383307: "Season 1 490 import " + fm.sourceAuthorizationSha256,
    51331638992:
      "Season 1 native admission publication " + fm.admissionManifestSha256,
  };
  const get = (changes) => async (route) => {
    if (route.endsWith("/branches/main"))
      return { name: "main", commit: { sha: fm.osCommit } };
    if (route.endsWith("/environments/supabase-production"))
      return { ...e, ...changes?.env };
    if (route.includes("/deployment-branch-policies")) return bp;
    const id = route.match(/\/actions\/runs\/(\d+)(\/approvals)?$/);
    assert.ok(id, route);
    if (id[2])
      return id[1] === "103" && changes?.wrongPriorApproval
        ? [{ ...appr[0], user: { id: FIXED.dispatcherId } }]
        : appr;
    const n = id[1];
    assert.ok(titles[n], n);
    return {
      id: Number(n),
      status: n === "104" ? "in_progress" : "completed",
      conclusion: n === "103" && changes?.priorFailed ? "failure" : "success",
      run_attempt: 1,
      repository: { id: 1308370230 },
      head_repository: { id: 1308370230 },
      head_sha: fm.osCommit,
      head_branch: "main",
      event: "workflow_dispatch",
      path: ".github/workflows/release-world-v2-schema.yml",
      actor: { id: FIXED.dispatcherId },
      triggering_actor: { id: FIXED.dispatcherId },
      display_title: titles[n],
    };
  };
  const tree = (sha, t, parents) => ({
    sha,
    tree: { sha: t },
    parents: parents.map((sha) => ({ sha })),
  });
  const commits = {
    [integrated.head]: tree(integrated.head, integrated.tree, [
      integrated.schemaFix,
      integrated.normalBase,
    ]),
    [integrated.sourceMerge]: tree(
      integrated.sourceMerge,
      integrated.sourceTree,
      integrated.parents,
    ),
    [integrated.schemaFix]: tree(
      integrated.schemaFix,
      integrated.schemaFixTree,
      [integrated.originalReview],
    ),
    [integrated.originalReview]: tree(
      integrated.originalReview,
      integrated.originalReviewTree,
      [integrated.sourceMerge],
    ),
    [integrated.normalMerge]: tree(integrated.normalMerge, integrated.tree, [
      integrated.normalBase,
    ]),
  };
  const getWorld = (changes) => async (route) => {
    if (route.endsWith("/branches/main"))
      return { name: "main", commit: { sha: fm.worldCommit } };
    if (route.endsWith("/pulls/281"))
      return {
        merged: true,
        base: { ref: "main" },
        head: { sha: integrated.head },
        merge_commit_sha: integrated.normalMerge,
      };
    if (route.includes("/git/commits/"))
      return commits[route.split("/").at(-1)];
    const pull = route.match(
      /\/pulls\/(270|284|288)(\/reviews\?per_page=100)?$/,
    );
    if (pull) {
      const n = Number(pull[1]),
        head = fm.worldReviewHeads[n];
      return pull[2]
        ? [
            {
              id: 10,
              user: { id: FIXED.dispatcherId },
              state: "APPROVED",
              commit_id: head,
            },
          ]
        : {
            merged: true,
            base: { ref: "main" },
            head: { sha: head },
            user: { id: FIXED.reviewerId },
            merge_commit_sha: head,
          };
    }
    if (route.endsWith("/pulls/281/reviews?per_page=100"))
      return [
        {
          id: 10,
          user: { id: FIXED.reviewerId },
          state: "APPROVED",
          commit_id: integrated.head,
        },
      ];
    if (route.includes("/compare/")) return { behind_by: 0, status: "ahead" };
    if (route.includes("/actions/runs?head_sha=")) {
      const head = route.match(/head_sha=([a-f0-9]{40})/)[1];
      const names =
        head === integrated.head
          ? integrated.workflows
          : [
              "Industry CHUNKED source-only review",
              "V09 PostgreSQL candidate",
              "Office connection contracts and client regressions",
              "Season 1 fixed H0 review",
            ];
      return {
        workflow_runs: names.map((name, i) => ({
          id: i + 1,
          name,
          head_sha: head,
          event: "pull_request",
          status: "completed",
          conclusion:
            changes?.badCI &&
            head === fm.worldReviewHeads[288] &&
            name === "V09 PostgreSQL candidate"
              ? "failure"
              : "success",
        })),
      };
    }
    throw Error(route);
  };
  const result = await verifyCompactContext(fm, {
    env,
    get: get({}),
    getWorld: getWorld({}),
    execute: true,
  });
  assert.equal(result.protection, fm.protection);
  await assert.rejects(
    verifyCompactContext(fm, {
      env,
      get: get({ priorFailed: true }),
      getWorld: getWorld({}),
      execute: true,
    }),
    /PRIOR_NATIVE_RUN/,
  );
  await assert.rejects(
    verifyCompactContext(fm, {
      env,
      get: get({ wrongPriorApproval: true }),
      getWorld: getWorld({}),
      execute: true,
    }),
    /EXACT_NATIVE_APPROVAL_UNVERIFIED/,
  );
  await assert.rejects(
    verifyCompactContext(fm, {
      env,
      get: get({}),
      getWorld: getWorld({ badCI: true }),
      execute: true,
    }),
    /WORLD_CHECKS_288/,
  );
  await assert.rejects(
    verifyCompactContext(fm, {
      env: { ...env, SEASON1_INDUSTRY_COMPACT_PREFLIGHT_PROTECTION: "changed" },
      get: get({}),
      getWorld: getWorld({}),
      execute: true,
    }),
    /PREFLIGHT_DRIFT/,
  );
  await assert.rejects(
    verifyCompactContext(fm, {
      env,
      get: get({ env: { can_admins_bypass: true } }),
      getWorld: getWorld({}),
      execute: true,
    }),
    /ENVIRONMENT_PROTECTION_UNVERIFIED/,
  );
});

import {
  sealCompactNativePlan,
  validateCompactNativeReadback,
} from "./compact-native-publication-release.mjs";
test("native binding changes only exact abort sentinel and requires four positive readback fields", () => {
  const packet = readFileSync(process.argv[2], "utf8"),
    catalog = readFileSync(process.argv[3], "utf8");
  const review = sealCompactReview(m, packet, catalog),
    bound = sealCompactNativePlan(m, packet, catalog);
  assert.equal(H(bound.sql), m.boundSqlSha256);
  assert.equal(
    review.sql.replace(
      " DO $review_only$ BEGIN RAISE EXCEPTION 'INDUSTRY_COMPACT_REVIEW_ONLY_UNBOUND'; END $review_only$;\n",
      "",
    ),
    bound.sql,
  );
  assert.equal(bound.readback, review.readback);
  assert.throws(
    () =>
      sealCompactNativePlan(
        { ...m, boundSqlSha256: "0".repeat(64) },
        packet,
        catalog,
      ),
    /MANIFEST/,
  );
  assert.throws(
    () => sealCompactNativePlan(m, packet + " ", catalog),
    /EXACT_PACKET/,
  );
  const row = {
    manifest_exact: true,
    rows_exact: true,
    secure_schema: true,
    h0_no_start: true,
  };
  assert.equal(validateCompactNativeReadback([row]), true);
  for (const k of Object.keys(row))
    assert.throws(
      () => validateCompactNativeReadback([{ ...row, [k]: false }]),
      /POSTREADBACK/,
    );
  assert.throws(() => validateCompactNativeReadback([]), /POSTREADBACK/);
});
