import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  githubReadOnly,
  prepareApprovedScopedInstall,
  verifyScopedInstallBoundary,
} from "./check-world-v2-season1-install-protection.mjs";
import { releaseBinding } from "./review-world-v2-season1-scoped-readback.mjs";
import { scopedManifestDigest } from "./season1-scoped-readback-manifest.mjs";

const prefix = "/repos/samuelq800/econmind-os";
const envPath = prefix + "/environments/supabase-production";
const policiesPath = envPath + "/deployment-branch-policies?per_page=100";
const installPath = prefix + "/actions/runs/98765";
const reviewPath = prefix + "/actions/runs/47524389541";
const jobsPath = reviewPath + "/attempts/1/jobs?per_page=100";
const mainPath = prefix + "/branches/main";

function fixture() {
  const sha = "a".repeat(40);
  const repository = { id: 1308370230 };
  const workflow =
    ".github/workflows/install-world-v2-season1-scoped-readback.yml";
  // The Environment and reviewer mirror public GitHub evidence. The
  // dispatcher, run, commit and baseline are synthetic.
  const binding = {
    environmentId: 29683682828,
    reviewerIds: [258837680],
    authorizedDispatcherId: 30003,
    installCommit: sha,
    baselineSha256: "b".repeat(64),
    projectRef: releaseBinding.projectRef,
    auditLogin: releaseBinding.auditLogin,
    forwardSha256: releaseBinding.forwardSha256,
    rollbackSha256: releaseBinding.rollbackSha256,
  };
  const run = {
    repository: "samuelq800/econmind-os",
    repositoryId: repository.id,
    ref: "refs/heads/main",
    event: "workflow_dispatch",
    attempt: 1,
    id: 98765,
    actorId: binding.authorizedDispatcherId,
    sha,
    checkoutSha: sha,
    workflowSha: sha,
    workflowRef: "samuelq800/econmind-os/" + workflow + "@refs/heads/main",
  };
  const ownedRun = {
    repository,
    head_repository: repository,
    event: "workflow_dispatch",
    run_attempt: 1,
  };
  const evidence = new Map([
    [
      prefix,
      {
        ...repository,
        full_name: run.repository,
        private: false,
        default_branch: "main",
        owner: { id: 258837680, type: "User" },
      },
    ],
    [
      envPath,
      {
        id: binding.environmentId,
        name: "supabase-production",
        can_admins_bypass: false,
        deployment_branch_policy: {
          protected_branches: false,
          custom_branch_policies: true,
        },
        protection_rules: [
          { id: 75361182, type: "branch_policy" },
          {
            id: 75361138,
            type: "required_reviewers",
            prevent_self_review: true,
            reviewers: binding.reviewerIds.map((id) => ({
              type: "User",
              reviewer: { id, login: "samuelq800" },
            })),
          },
        ],
      },
    ],
    [
      policiesPath,
      {
        total_count: 1,
        branch_policies: [{ id: 69637180, type: "branch", name: "main" }],
      },
    ],
    [mainPath, { name: "main", commit: { sha } }],
    [
      reviewPath,
      {
        ...ownedRun,
        id: 47524389541,
        path: ".github/workflows/release-world-v2-registered-node-schema.yml",
        head_sha: "619e0ec3a8132b05fd2e0ab4b87dcba3149965b0",
        head_branch: "codex/season1-scoped-readback-release-review",
        status: "completed",
        conclusion: "success",
      },
    ],
    [
      jobsPath,
      {
        total_count: 2,
        jobs: [
          {
            name: "season1-scoped-readback-review",
            run_id: 47524389541,
            status: "completed",
            conclusion: "success",
          },
          {
            name: "release",
            run_id: 47524389541,
            status: "completed",
            conclusion: "skipped",
          },
        ],
      },
    ],
    [
      installPath,
      {
        ...ownedRun,
        id: run.id,
        path: workflow,
        head_sha: sha,
        head_branch: "main",
        status: "in_progress",
        actor: { id: binding.authorizedDispatcherId },
        triggering_actor: { id: binding.authorizedDispatcherId },
      },
    ],
    [
      installPath + "/approvals",
      [
        {
          state: "approved",
          user: { id: binding.reviewerIds[0] },
          environments: [
            { id: binding.environmentId, name: "supabase-production" },
          ],
        },
      ],
    ],
  ]);
  const seen = [];
  const get = async (route) => {
    seen.push(route);
    if (!evidence.has(route)) throw new Error("FIXTURE_READ_INACCESSIBLE");
    return structuredClone(evidence.get(route));
  };
  return { binding, run, evidence, seen, get };
}

test("preflight independently binds the exact protection and runs before Environment approval", async () => {
  const input = fixture();
  const decision = await verifyScopedInstallBoundary(input);
  assert.equal(decision.environment, "supabase-production");
  assert.match(decision.protection, /^[a-f0-9]{64}$/u);
  assert.equal(input.seen[0], envPath);
  assert(!input.seen.some((route) => route.endsWith("/approvals")));
  assert.deepEqual(
    await verifyScopedInstallBoundary({
      ...input,
      priorProtection: decision.protection,
    }),
    decision,
  );
  assert(input.seen.includes(installPath + "/approvals"));
});

test("missing Environment or unavailable protection facts cannot produce an Environment output", async (t) => {
  const cases = [
    [
      "missing Environment",
      (f) => f.evidence.delete(envPath),
      /FIXTURE_READ_INACCESSIBLE/,
    ],
    [
      "different Environment identity",
      (f) => {
        f.evidence.get(envPath).id++;
      },
      /PROTECTION_UNVERIFIED/,
    ],
    [
      "unreported admin bypass",
      (f) => {
        delete f.evidence.get(envPath).can_admins_bypass;
      },
      /PROTECTION_UNVERIFIED/,
    ],
    [
      "admin bypass enabled",
      (f) => {
        f.evidence.get(envPath).can_admins_bypass = true;
      },
      /PROTECTION_UNVERIFIED/,
    ],
    [
      "self review enabled",
      (f) => {
        f.evidence.get(envPath).protection_rules[1].prevent_self_review = false;
      },
      /REVIEWERS_UNVERIFIED/,
    ],
    [
      "reviewer not delegated",
      (f) => {
        f.evidence.get(envPath).protection_rules[1].reviewers[0].reviewer.id++;
      },
      /REVIEWERS_UNVERIFIED/,
    ],
    [
      "wrong allowed branch",
      (f) => {
        f.evidence.get(policiesPath).branch_policies[0].name = "main*";
      },
      /MAIN_ONLY_POLICY_UNVERIFIED/,
    ],
    [
      "undocumented rule type",
      (f) => {
        delete f.evidence.get(policiesPath).branch_policies[0].type;
      },
      /MAIN_ONLY_POLICY_UNVERIFIED/,
    ],
    [
      "also allows a tag",
      (f) => {
        f.evidence.get(policiesPath).total_count = 2;
      },
      /MAIN_ONLY_POLICY_UNVERIFIED/,
    ],
  ];
  for (const [label, mutate, expected] of cases)
    await t.test(label, async () => {
      const input = fixture();
      mutate(input);
      await assert.rejects(verifyScopedInstallBoundary(input), expected);
      assert(!input.seen.includes(installPath));
    });
});

test("scope, reviewed commit, unpublished source and run drift fail closed", async (t) => {
  const cases = [
    [
      "missing reviewer binding",
      (f) => {
        f.binding.reviewerIds = [];
      },
      /OWNER_RELEASE_BINDING_UNVERIFIED/,
    ],
    [
      "additional reviewer in owner binding",
      (f) => {
        f.binding.reviewerIds.push(30004);
      },
      /OWNER_RELEASE_BINDING_UNVERIFIED/,
    ],
    [
      "different environment in owner binding",
      (f) => {
        f.binding.environmentId++;
      },
      /OWNER_RELEASE_BINDING_UNVERIFIED/,
    ],
    [
      "altered forward pin",
      (f) => {
        f.binding.forwardSha256 = "0".repeat(64);
      },
      /OWNER_RELEASE_BINDING_UNVERIFIED/,
    ],
    [
      "altered rollback pin",
      (f) => {
        f.binding.rollbackSha256 = "0".repeat(64);
      },
      /OWNER_RELEASE_BINDING_UNVERIFIED/,
    ],
    [
      "unapproved target",
      (f) => {
        f.binding.projectRef = "wrong";
      },
      /OWNER_RELEASE_BINDING_UNVERIFIED/,
    ],
    [
      "unapproved checkout",
      (f) => {
        f.run.checkoutSha = "0".repeat(40);
      },
      /INSTALL_RUN_BINDING_MISMATCH/,
    ],
    [
      "branch changed",
      (f) => {
        f.evidence.get(mainPath).commit.sha = "0".repeat(40);
      },
      /GITHUB_REVIEW_OR_INSTALL_RUN_UNVERIFIED/,
    ],
    [
      "mismatched review commit",
      (f) => {
        f.evidence.get(reviewPath).head_sha = f.run.sha;
      },
      /GITHUB_REVIEW_OR_INSTALL_RUN_UNVERIFIED/,
    ],
    [
      "publisher did not skip",
      (f) => {
        f.evidence.get(jobsPath).jobs[1].conclusion = "success";
      },
      /NONPRODUCTION_REVIEW_JOBS_UNVERIFIED/,
    ],
    [
      "retry attempt",
      (f) => {
        f.run.attempt = 2;
      },
      /INSTALL_RUN_BINDING_MISMATCH/,
    ],
  ];
  for (const [label, mutate, expected] of cases)
    await t.test(label, async () => {
      const input = fixture();
      mutate(input);
      await assert.rejects(verifyScopedInstallBoundary(input), expected);
    });
});

test("only the independently authorized dispatcher can pass preflight", async (t) => {
  const cases = [
    [
      "dispatcher not registered",
      (f) => {
        f.binding.authorizedDispatcherId = null;
      },
    ],
    [
      "sole reviewer registered as dispatcher",
      (f) => {
        f.binding.authorizedDispatcherId = f.binding.reviewerIds[0];
        f.run.actorId = f.binding.reviewerIds[0];
      },
    ],
    [
      "sole reviewer initiates the workflow",
      (f) => {
        f.run.actorId = f.binding.reviewerIds[0];
      },
    ],
    [
      "runner actor ID unavailable",
      (f) => {
        delete f.run.actorId;
      },
    ],
    [
      "GitHub run actor differs",
      (f) => {
        f.evidence.get(installPath).actor.id++;
      },
    ],
    [
      "GitHub triggering actor differs",
      (f) => {
        f.evidence.get(installPath).triggering_actor.id++;
      },
    ],
    [
      "GitHub triggering actor unavailable",
      (f) => {
        delete f.evidence.get(installPath).triggering_actor;
      },
    ],
  ];
  for (const [label, mutate] of cases)
    await t.test(label, async () => {
      const input = fixture();
      mutate(input);
      await assert.rejects(
        verifyScopedInstallBoundary(input),
        /INDEPENDENT_INSTALL_DISPATCHER_UNVERIFIED/,
      );
      assert(!input.seen.includes(installPath + "/approvals"));
    });
});

test("post-protection render requires native approval for the same Environment and preflight", async (t) => {
  const cases = [
    [
      "no approval",
      (f) => f.evidence.set(installPath + "/approvals", []),
      /APPROVAL_UNVERIFIED/,
    ],
    [
      "approval by initiator",
      (f) => {
        f.evidence.get(installPath + "/approvals")[0].user.id = f.run.actorId;
      },
      /APPROVAL_UNVERIFIED/,
    ],
    [
      "other Environment",
      (f) => {
        f.evidence.get(installPath + "/approvals")[0].environments[0].id++;
      },
      /APPROVAL_UNVERIFIED/,
    ],
    [
      "wrong reviewer",
      (f) => {
        f.evidence.get(installPath + "/approvals")[0].user.id = 90001;
      },
      /APPROVAL_UNVERIFIED/,
    ],
    [
      "rejected",
      (f) => {
        f.evidence.get(installPath + "/approvals")[0].state = "rejected";
      },
      /APPROVAL_UNVERIFIED/,
    ],
    [
      "catalog binding changed",
      (f) => {
        f.binding.baselineSha256 = "c".repeat(64);
      },
      /CHANGED_SINCE_PREFLIGHT/,
    ],
    [
      "dispatcher binding changed",
      (f) => {
        f.binding.authorizedDispatcherId++;
        f.run.actorId++;
        f.evidence.get(installPath).actor.id++;
        f.evidence.get(installPath).triggering_actor.id++;
      },
      /CHANGED_SINCE_PREFLIGHT/,
    ],
    [
      "branch rule recreated",
      (f) => {
        f.evidence.get(policiesPath).branch_policies[0].id++;
      },
      /CHANGED_SINCE_PREFLIGHT/,
    ],
  ];
  for (const [label, mutate, expected] of cases)
    await t.test(label, async () => {
      const input = fixture();
      const { protection } = await verifyScopedInstallBoundary(input);
      mutate(input);
      await assert.rejects(
        prepareApprovedScopedInstall({ ...input, priorProtection: protection }),
        expected,
      );
    });
});

test("read-only transport rejects redirects, access errors and incomplete pages", async () => {
  const reads = [];
  const get = githubReadOnly("fixture-token", async (url, options) => {
    reads.push([url, options]);
    return new Response("{}", { status: 200 });
  });
  assert.deepEqual(await get(envPath), {});
  assert.equal(reads[0][0], "https://api.github.com" + envPath);
  assert.equal(reads[0][1].method, "GET");
  assert.equal(reads[0][1].redirect, "error");
  await assert.rejects(get("/repos/other/repo/environments/x"), /INACCESSIBLE/);
  assert.equal(reads.length, 1);
  for (const status of [302, 403, 404]) {
    const denied = githubReadOnly(
      "fixture-token",
      async () => new Response("{}", { status }),
    );
    await assert.rejects(denied(envPath), /INACCESSIBLE/);
  }
  const incomplete = githubReadOnly(
    "fixture-token",
    async () =>
      new Response("{}", {
        headers: { link: '<https://example.com/page>; rel="next"' },
      }),
  );
  await assert.rejects(incomplete(envPath), /INACCESSIBLE/);
});

test("a verified approval renders only the guarded forward readback DDL", async () => {
  const input = fixture();
  await assert.rejects(
    prepareApprovedScopedInstall(input),
    /PREFLIGHT_REQUIRED/,
  );
  const { protection } = await verifyScopedInstallBoundary(input);
  const sql = await prepareApprovedScopedInstall({
    ...input,
    priorProtection: protection,
  });
  assert.match(
    sql,
    /create function world_v2_season1_audit\.read_seed_snapshot/u,
  );
  assert.match(sql, /SCOPED_READBACK_CATALOG_UNKNOWN_OR_DRIFT/u);
  assert.match(sql, /begin;[\s\S]*commit;\n$/u);
  assert.doesNotMatch(sql, /^\s*(insert|update|delete|truncate|drop)\s/mu);
});

test("workflow template has no registered dispatch and requires a verified dynamic Environment name", async () => {
  const candidate = await readFile(
    new URL(
      "../docs/templates/install-world-v2-season1-scoped-readback.yml",
      import.meta.url,
    ),
    "utf8",
  );
  const [preflight, gated] = candidate.split("\n  prepare-install:");
  assert.doesNotMatch(preflight, /^    environment:/mu);
  assert.match(gated, /needs: verify-environment/u);
  assert.match(
    gated,
    /success\(\) && needs\.verify-environment\.result == 'success'/u,
  );
  assert.match(gated, /outputs\.environment == 'supabase-production'/u);
  assert.match(
    gated,
    /name: \$\{\{ needs\.verify-environment\.outputs\.environment \}\}/u,
  );
  assert.doesNotMatch(candidate, /secrets\.|SUPABASE_ACCESS_TOKEN|\bpsql\b/u);
  assert.match(
    candidate,
    /run-name: Scoped readback manifest \$\{\{ inputs\.manifest_sha256 \}\}/u,
  );
  await assert.rejects(
    readFile(
      new URL(
        "../.github/workflows/install-world-v2-season1-scoped-readback.yml",
        import.meta.url,
      ),
    ),
    { code: "ENOENT" },
  );
});

test("the native approval is bound to a specific reviewed rollback manifest and run title", async () => {
  const input = fixture();
  const manifest = {
    ...Object.fromEntries(
      Object.entries(releaseBinding).filter(([key]) => key !== "sourceCommit"),
    ),
    repository: input.run.repository,
    ref: input.run.ref,
    environmentId: input.binding.environmentId,
    commit: input.binding.installCommit,
    baselineSha256: input.binding.baselineSha256,
    operation: "rollback",
    installerLogin: "fixture_release_installer",
    targetBindingRef: "fixture-target",
    installerBindingRef: "fixture-installer",
    auditBindingRef: "fixture-audit",
    expiresAt: new Date(Date.now() + 600_000).toISOString(),
  };
  const manifestSha256 = scopedManifestDigest(manifest);
  input.binding.authorizedManifestSha256 = manifestSha256;
  await assert.rejects(
    verifyScopedInstallBoundary(input),
    /GITHUB_REVIEW_OR_INSTALL_RUN_UNVERIFIED/,
  );
  input.evidence.get(installPath).display_title =
    "Scoped readback manifest " + manifestSha256;
  const { protection } = await verifyScopedInstallBoundary(input);
  const args = { ...input, priorProtection: protection };
  await assert.rejects(
    prepareApprovedScopedInstall({
      ...args,
      manifest: { ...manifest, operation: "install" },
    }),
    /MANIFEST_UNREVIEWED/,
  );
  const sql = await prepareApprovedScopedInstall({ ...args, manifest });
  assert.match(
    sql,
    /drop function world_v2_season1_audit\.read_seed_snapshot/u,
  );
  assert.doesNotMatch(sql, /create role world_v2_season1_audit_owner/u);
});
