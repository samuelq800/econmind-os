import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  sealRentCompactNativePlan,
  validateRentCompactNativeReadback,
} from "./rent-compact-native-release.mjs";
import { canonical, FIXED } from "./season1-dual-admin-atomic-import.mjs";
import {
  purpose,
  rentHeads,
  readRentManifest,
  sealRentUnboundReview,
  rentWorldGet,
  verifyRentNativeContext,
  compactPurpose,
  readRentCompactManifest,
  verifyRentCompactNativeContext,
} from "./rent-native-context-review.mjs";
const H = (x) => createHash("sha256").update(x).digest("hex");
const review =
  "307f1bb8319def52081b399056cf4a51f2f0508faee2e8042e24b866d3bb2cfe";
const m = {
  schemaVersion: "season1-native-beneficial-rent-schema-v1",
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
  worldReviewHeads: rentHeads,
  planSqlSha256: review,
  boundSqlSha256:
    "4e8cce11579c9b4dd9e0d35c8f9a0971e7d862011c59fe26a4220eab0f1ba25d",
  readbackSha256:
    "3b35b9b2ba3137261e06c02ee8d5e687159604e4adda9b5e13f6a97979ef70a9",
  protection: "e".repeat(64),
  expiresAt: new Date(Date.now() + 300000).toISOString(),
};
const raw = canonical(m);
const compactManifest = (base) => ({
  ...base,
  schemaVersion: "season1-native-beneficial-rent-compact-publication-v1",
  purpose: compactPurpose,
  schemaInstallNativeRunId: "105",
  schemaInstallManifestSha256: "a".repeat(64),
  compactReviewSqlSha256:
    "6f95352deb99972b22d3c492e9d20de6375c83f654d3fea18f977aef5d381539",
  compactBoundSqlSha256:
    "1d10d905d9a6bee2d1a7f600c3bc2532a67984d99f789179d204e8d752365ca8",
  compactReadbackSha256:
    "01b1822d8d5c34297fec8887910133258a190d42e29362bd28c804440bd04465",
  packetManifestBytesSha256:
    "bfd94ee0041a0a5af16a028b0abe8d8ee9f61e108b678718a69c68cff81a27ba",
  packetBundleSha256:
    "2bb1999d9c2f67277d0252237887a73227fc60909d2883d2eb642e6811c7bf02",
  scopeTupleSha256:
    "03ca2ac49c6021837159fb4fb8a01e26f61e1b24babf623e78cf70a64c26e14a",
});
test("exact compact preparation binds the real 70-country archive, not a simulated success", async () => {
  const cm = compactManifest(m);
  const rawCompact = canonical(cm);
  assert.deepEqual(readRentCompactManifest(rawCompact, H(rawCompact)), cm);
  for (const fields of [
    { schemaInstallNativeRunId: "0" },
    { compactBoundSqlSha256: "0".repeat(64) },
    { packetBundleSha256: "0".repeat(64) },
    { extraGrant: true },
  ]) {
    const invalid = canonical({ ...cm, ...fields });
    assert.throws(
      () => readRentCompactManifest(invalid, H(invalid)),
      /MANIFEST/,
    );
  }
  const manifest = readFileSync(process.argv[3], "utf8"),
    bundle = readFileSync(process.argv[4], "utf8");
  const p = await sealRentCompactNativePlan(
    process.argv[2],
    cm,
    manifest,
    bundle,
    { requireGit: false },
  );
  assert.equal(Buffer.byteLength(p.sql), 65155);
  assert.equal(H(p.sql), cm.compactBoundSqlSha256);
  assert.equal(H(p.readback), cm.compactReadbackSha256);
  assert.ok(!p.sql.includes("REVIEW_ONLY_UNBOUND"));
  assert.ok(!/\b(?:GRANT|CREATE ROLE|SET ROLE|ALTER ROLE)\b/i.test(p.sql));
  await assert.rejects(
    sealRentCompactNativePlan(process.argv[2], cm, manifest + " ", bundle, {
      requireGit: false,
    }),
    /EXACT_PACKET_BYTES/,
  );
  await assert.rejects(
    sealRentCompactNativePlan(process.argv[2], cm, manifest, bundle + " ", {
      requireGit: false,
    }),
    /EXACT_PACKET_BYTES/,
  );
  const row = {
    secure_catalog: true,
    exact_compact: true,
    original_private_acl: true,
    exact_source: true,
    h0_no_start: true,
  };
  assert.equal(validateRentCompactNativeReadback([row]), true);
  assert.throws(
    () => validateRentCompactNativeReadback([{ ...row, h0_no_start: false }]),
    /POSTREADBACK/,
  );
});

test("strict original A/admission/heads and sealed abort-first", async () => {
  assert.deepEqual(readRentManifest(raw, H(raw)), m);
  const p = await sealRentUnboundReview(process.argv[2], m);
  assert.ok(p.sql.includes("BENEFICIAL_RENT_FRESH_OWNER_REVIEW_ONLY_UNBOUND"));
  assert.equal(p.sha256, review);
  for (const override of [
    { sourceNativeRunId: "9" },
    { admissionNativeRunId: "9" },
    { readbackSha256: "a".repeat(64) },
    { boundSqlSha256: "a".repeat(64) },
    { extraGrant: true },
    { planSqlSha256: "a".repeat(64) },
    { expiresAt: "2026-01-01T00:00:00.000Z" },
  ]) {
    const b = canonical({ ...m, ...override });
    assert.throws(
      () => readRentManifest(b, H(b)),
      /MANIFEST|EXPIRY|EXACT_A_AND_ADMISSION/,
    );
  }
  assert.throws(
    () => readRentManifest(raw + " ", H(raw + " ")),
    /CANONICAL_MANIFEST/,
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
    verifyRentNativeContext(m, {
      env,
      get: async () => assert.fail("no network permitted"),
      getWorld: async () => assert.fail("no network permitted"),
    }),
    /ORIGINAL_CONTEXT/,
  );
});
import { integrated } from "./season1-native-integrated-world-review.mjs";
import { validateProtection } from "./check-world-v2-season1-install-protection.mjs";
test("synthetic protected chain: exact prior source and admission, independent actor and original review gates", async () => {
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
    job = "season1-native-rent-protected";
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
    SEASON1_RENT_PREFLIGHT_PROTECTION: fm.protection,
    GITHUB_TOKEN: "synthetic",
  };
  const appr = [
    {
      environments: [{ id: FIXED.envId, name: "supabase-production" }],
      state: "approved",
      user: { id: FIXED.reviewerId },
    },
  ];
  const cm = compactManifest(fm),
    compactDigest = H(canonical(cm));
  const titles = {
    105:
      "Season 1 native beneficial rent schema installation " +
      cm.schemaInstallManifestSha256,
    106: "Season 1 native beneficial rent compact publication " + compactDigest,
    104: "Season 1 native beneficial rent schema installation " + digest,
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
      return (id[1] === "51331638992" && changes?.wrongPriorApproval) ||
        (id[1] === "105" && changes?.wrongSchemaApproval)
        ? [{ ...appr[0], user: { id: FIXED.dispatcherId } }]
        : appr;
    const n = id[1];
    assert.ok(titles[n], n);
    return {
      id: Number(n),
      status: ["104", "106"].includes(n) ? "in_progress" : "completed",
      conclusion:
        (n === "51331638992" && changes?.priorFailed) ||
        (n === "105" && changes?.schemaFailed)
          ? "failure"
          : "success",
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
    const pull = route.match(/\/pulls\/(291|292)(\/reviews\?per_page=100)?$/);
    if (pull) {
      const n = Number(pull[1]),
        head = fm.worldReviewHeads[n];
      return pull[2]
        ? [
            {
              id: 10,
              user: {
                id:
                  changes?.wrongRentReviewer && n === 292
                    ? FIXED.dispatcherId
                    : FIXED.reviewerId,
              },
              state: "APPROVED",
              commit_id: head,
            },
          ]
        : {
            merged: !(changes?.unmergedRent && n === 292),
            base: { ref: "main" },
            head: { sha: head },
            user: { id: FIXED.dispatcherId },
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
              head === fm.worldReviewHeads[291]
                ? "Beneficial rent official source scope (review only)"
                : "Beneficial rent fresh owner schema (review only)",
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
            head === fm.worldReviewHeads[292] &&
            name === "V09 PostgreSQL candidate"
              ? "failure"
              : "success",
        })),
      };
    }
    throw Error(route);
  };
  const result = await verifyRentNativeContext(fm, {
    env,
    get: get({}),
    getWorld: getWorld({}),
    execute: true,
  });
  assert.equal(result.protection, fm.protection);
  const compactEnv = {
    ...env,
    GITHUB_JOB: "season1-native-rent-compact-protected",
    GITHUB_RUN_ID: "106",
    SEASON1_MANIFEST_SHA256: compactDigest,
    SEASON1_RENT_COMPACT_PREFLIGHT_PROTECTION: fm.protection,
  };
  assert.equal(
    (
      await verifyRentCompactNativeContext(cm, {
        env: compactEnv,
        get: get({}),
        getWorld: getWorld({}),
        execute: true,
      })
    ).protection,
    fm.protection,
  );
  for (const [changes, code] of [
    [{ schemaFailed: true }, /PRIOR_NATIVE_RUN/],
    [{ wrongSchemaApproval: true }, /EXACT_NATIVE_APPROVAL_UNVERIFIED/],
  ]) {
    await assert.rejects(
      verifyRentCompactNativeContext(cm, {
        env: compactEnv,
        get: get(changes),
        getWorld: getWorld({}),
        execute: true,
      }),
      code,
    );
  }
  await assert.rejects(
    verifyRentCompactNativeContext(cm, {
      env: { ...compactEnv, GITHUB_JOB: "season1-native-rent-protected" },
      get: async () => assert.fail("no network"),
      getWorld: async () => assert.fail("no network"),
      execute: true,
    }),
    /ORIGINAL_CONTEXT/,
  );
  await assert.rejects(
    verifyRentCompactNativeContext(cm, {
      env: {
        ...compactEnv,
        SEASON1_RENT_COMPACT_PREFLIGHT_PROTECTION: "changed",
      },
      get: get({}),
      getWorld: getWorld({}),
      execute: true,
    }),
    /PREFLIGHT_DRIFT/,
  );

  for (const [changes, code] of [
    [{ wrongRentReviewer: true }, /WORLD_INDEPENDENT_REVIEW_292/],
    [{ unmergedRent: true }, /WORLD_EXACT_MAIN_MERGE_292/],
  ]) {
    await assert.rejects(
      verifyRentNativeContext(fm, {
        env,
        get: get({}),
        getWorld: getWorld(changes),
        execute: true,
      }),
      code,
    );
  }

  await assert.rejects(
    verifyRentNativeContext(fm, {
      env,
      get: get({ priorFailed: true }),
      getWorld: getWorld({}),
      execute: true,
    }),
    /PRIOR_NATIVE_RUN/,
  );
  await assert.rejects(
    verifyRentNativeContext(fm, {
      env,
      get: get({ wrongPriorApproval: true }),
      getWorld: getWorld({}),
      execute: true,
    }),
    /EXACT_NATIVE_APPROVAL_UNVERIFIED/,
  );
  await assert.rejects(
    verifyRentNativeContext(fm, {
      env,
      get: get({}),
      getWorld: getWorld({ badCI: true }),
      execute: true,
    }),
    /WORLD_CHECKS_292/,
  );
  await assert.rejects(
    verifyRentNativeContext(fm, {
      env: { ...env, SEASON1_RENT_PREFLIGHT_PROTECTION: "changed" },
      get: get({}),
      getWorld: getWorld({}),
      execute: true,
    }),
    /PREFLIGHT_DRIFT/,
  );
  await assert.rejects(
    verifyRentNativeContext(fm, {
      env,
      get: get({ env: { can_admins_bypass: true } }),
      getWorld: getWorld({}),
      execute: true,
    }),
    /ENVIRONMENT_PROTECTION_UNVERIFIED/,
  );
});

test("403 retried four times, wrong repository never requested", async () => {
  let tries = 0;
  const waits = [];
  const route =
    "/repos/samuelq800/econmind-os-world-simulation/pulls/292/reviews?per_page=100";
  assert.deepEqual(
    await rentWorldGet(
      route,
      "fixture-token",
      async (url, options) => {
        assert.equal(url, "https://api.github.com" + route);
        assert.equal(options.method, "GET");
        assert.equal(options.redirect, "error");
        return ++tries === 4
          ? {
              ok: true,
              json: async () => ({ ok: true }),
              headers: { get: () => null },
            }
          : { ok: false, status: 403, headers: { get: () => null } };
      },
      async (ms) => waits.push(ms),
    ),
    { ok: true },
  );
  assert.deepEqual(waits, [250, 500, 1000]);
  await assert.rejects(
    rentWorldGet(
      "/repos/unrelated/repo/branches/main",
      "fixture-token",
      async () => assert.fail("no request"),
    ),
    /FIXED_READ_ROUTE_TOKEN/,
  );
});

import {
  sealRentNativePlan,
  validateRentNativeReadback,
} from "./rent-native-schema-release.mjs";
test("native binding removes only reviewed sentinel; independent five fields fail closed", async () => {
  const review = await sealRentUnboundReview(process.argv[2], m),
    bound = await sealRentNativePlan(process.argv[2], m, { requireGit: false });
  assert.equal(H(bound.sql), m.boundSqlSha256);
  assert.equal(bound.readback, review.readback);
  assert.equal(
    review.sql.replace(
      "DO $review_only$ BEGIN RAISE EXCEPTION 'BENEFICIAL_RENT_FRESH_OWNER_REVIEW_ONLY_UNBOUND'; END $review_only$;\n",
      "",
    ),
    bound.sql,
  );
  await assert.rejects(
    sealRentNativePlan(
      process.argv[2],
      { ...m, boundSqlSha256: "0".repeat(64) },
      { requireGit: false },
    ),
    /MANIFEST/,
  );
  const row = {
    secure_catalog: true,
    empty_compact: true,
    original_private_acl: true,
    exact_source: true,
    h0_no_start: true,
  };
  assert.equal(validateRentNativeReadback([row]), true);
  for (const k of Object.keys(row))
    assert.throws(
      () => validateRentNativeReadback([{ ...row, [k]: false }]),
      /POSTREADBACK/,
    );
  assert.throws(() => validateRentNativeReadback([]), /POSTREADBACK/);
});

test("workflow only exposes fixed two-stage protected routes; no production secret in preflight or render", () => {
  const y = readFileSync(
    new URL(
      "../.github/workflows/release-world-v2-schema.yml",
      import.meta.url,
    ),
    "utf8",
  );
  for (const [suffix, confirmation, file] of [
    ["rent", purpose, "rent-native-schema-release.mjs"],
    ["rent-compact", compactPurpose, "rent-compact-native-release.mjs"],
  ]) {
    const id = "season1-native-" + suffix;
    const preflight = y
      .split("  " + id + "-preflight:\n")[1]
      .split("\n  " + id + "-protected:")[0];
    const protectedJob = y
      .split("  " + id + "-protected:\n")[1]
      .split(/\n  [a-z][a-z0-9-]+:\n/)[0];
    assert.ok(
      preflight.includes("inputs.confirmation == '" + confirmation + "'"),
    );
    assert.ok(preflight.includes("github.ref == 'refs/heads/main'"));
    assert.ok(preflight.includes("run: node scripts/" + file + " preflight"));
    assert.ok(!preflight.includes("SUPABASE_ACCESS_TOKEN"));
    assert.ok(protectedJob.includes("needs: " + id + "-preflight"));
    assert.ok(
      protectedJob.includes(
        "environment: ${{ needs." + id + "-preflight.outputs.environment }}",
      ),
    );
    assert.ok(
      protectedJob.includes("outputs.environment == 'supabase-production'"),
    );
    assert.ok(protectedJob.includes("run: node scripts/" + file + " render"));
    assert.ok(protectedJob.includes("run: node scripts/" + file + " execute"));
    const afterRender = protectedJob.split(
      "run: node scripts/" + file + " render",
    );
    assert.equal(afterRender.length, 2);
    assert.ok(!afterRender[0].includes("SUPABASE_ACCESS_TOKEN"));
    assert.equal(
      (afterRender[1].match(/SUPABASE_ACCESS_TOKEN:/g) || []).length,
      1,
    );
    assert.ok(protectedJob.includes("persist-credentials: false"));
  }
});

// The original management API masks raw details; expose only known, fixed
// install guards without changing the protected plan or transaction.
import { rentSchemaGuard } from "./rent-schema-safe-diagnostic.mjs";
test("rent diagnostic names only exact schema guards and never raw details", () => {
  const name = "BENEFICIAL_RENT_FRESH_ROLE_RESTORE";
  assert.equal(
    rentSchemaGuard(
      JSON.stringify({ code: "P0001", message: name, detail: "secret" }),
    ),
    name,
  );
  assert.equal(
    rentSchemaGuard(
      JSON.stringify({ error: `ERROR:  P0001: ${name}\nCONTEXT: secret` }),
    ),
    name,
  );
  assert.equal(rentSchemaGuard(`ERROR:  ${name}\nDETAIL: secret`), name);
  for (const input of [
    JSON.stringify({ message: "unrelated", detail: name }),
    JSON.stringify({ message: `${name}_SUFFIX` }),
    JSON.stringify({ message: `secret ${name}` }),
    JSON.stringify({ message: { guard: name } }),
    JSON.stringify({ message: "BENEFICIAL_RENT_SOURCE_CONFLICT" }),
    "ERROR:  secret",
    null,
    {},
  ])
    assert.equal(rentSchemaGuard(input), null);
});
