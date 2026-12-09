/** Fixed H0 enrollment only. An independently authorized database observer is required. */
import { season1H0ObserverWorldSource } from "./season1-490-verified-world-source.mjs";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { validateProtection } from "./check-world-v2-season1-install-protection.mjs";
import { forward490Canonical as canonical } from "./season1-490-forward.mjs";
import {
  season1H0WorldProposal,
  verifySeason1H0Proposal,
} from "./world-v2-season1-fixed-h0.mjs";
import {
  season1SimulationSource as fixed,
  verifySeason1NativeApproval,
  verifySeason1NativeRun,
} from "./world-v2-season1-490-install-review.mjs";
import {
  createManagedRegistrarSubmission,
  requireManagedRegistrarPolicy,
} from "./world-v2-managed-registrar.mjs";

export const h0ManagedEnrollment = null;
export const h0ManagedProfile = "h0-managed-enrollment-v1";
const purpose = "ENROLL_FIXED_SEASON1_H0_EXECUTE_ONLY";
const project = "/repos/samuelq800/econmind-os-world-simulation";
const ownerId = 258837680;
const environmentId = 29683682828;
const sha = /^[a-f0-9]{64}$/u;
const commit = /^[a-f0-9]{40}$/u;
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const pins = Object.freeze({
  "database/proposals/season1-fixed-h0-enrollment-companion.sql":
    "111e68b61e1f9a9caf43b28f9f14523f632bed0c43f1174d6ec4bb7afb8e29a9",
  "scripts/season1-fixed-h0-enrollment.mjs":
    "a2911a45cac0e421ff15b0961101983e0d73b05c256f9a35270ded46e467e3ff",
});
const observerPins = Object.freeze({
  "tests/support/season1-fixed-h0-companion-fixture.mjs":
    "1b31a09faf7b6645c51cae1cf037144488839173bef6289cf9107a8c89c82e5d",
  ".github/workflows/season1-fixed-h0-review.yml":
    "764e86c233337bc5aa033b2d0609af5a7d21a814d388cbae183c60d5c8999b1b",
  "tests/support/season1-fixed-h0-observer-fixture.mjs":
    "5e00ba2f7f2d61b18d0337a5ab31b1cad97699da0112758efe1ee2ce35d5abcf",
  "tests/support/season1-fixed-h0-postgres.mjs":
    "e45e2f92cfdb5c3853fd3d312b648405e6b21a77396ad3f48afab06dfe27c2fb",
  "database/proposals/season1-h0-observer/install.sql":
    "31f5023aa546a14b90c9d1fb77d918a1f97b2ff8aa86baa92474c794aeae4d71",
});
const proposalFile = "database/proposals/season1-fixed-h0-initialization.sql";
const proof = (condition, code) => {
  if (!condition) throw new Error("SEASON1_H0_MANAGED_" + code);
};

export function requireH0EnrollmentRegistration(release, openObserver) {
  const registration = release?.registration;
  const world = registration?.companion;
  const pair = registration?.enrollment;
  proof(
    release?.profile === h0ManagedProfile &&
      registration &&
      typeof openObserver === "function" &&
      registration.mergedCommit ===
        "68bc31c47013c1c5cfb3da7df679a7872ec38917" &&
      Number.isSafeInteger(world?.pull) &&
      world.pull > 233 &&
      Number.isSafeInteger(world.reviewId) &&
      world.reviewId > 0 &&
      Number.isSafeInteger(world.reviewerId) &&
      world.reviewerId > 0 &&
      /^[a-zA-Z0-9-]{1,39}$/u.test(world.reviewerLogin ?? "") &&
      commit.test(world.head ?? "") &&
      commit.test(world.merge ?? "") &&
      world.merge !== season1H0WorldProposal.h0ProposalMerge &&
      Array.isArray(world.checks) &&
      world.checks.length > 0 &&
      new Set(world.checks).size === world.checks.length &&
      world.checks.every(
        (name) =>
          typeof name === "string" && name.trim() === name && name.length > 0,
      ) &&
      pair?.writer?.name === "world_v2_season1_h0_writer" &&
      pair?.reader?.name === "world_v2_season1_h0_reader" &&
      pair?.registrar?.name === "postgres" &&
      [pair.registrar.oid, pair.writer.oid, pair.reader.oid].every(
        (oid) => Number.isSafeInteger(oid) && oid > 0 && oid <= 4294967295,
      ) &&
      new Set([pair.registrar.oid, pair.writer.oid, pair.reader.oid]).size ===
        3 &&
      [
        pair.targetSha256,
        pair.writer.bindingSha256,
        pair.reader.bindingSha256,
        registration.observerBindingSha256,
        registration.beforeCatalogSha256,
        registration.afterCatalogSha256,
      ].every((value) => sha.test(value ?? "")) &&
      new Set([
        pair.writer.bindingSha256,
        pair.reader.bindingSha256,
        registration.observerBindingSha256,
      ]).size === 3 &&
      registration.beforeCatalogSha256 !== registration.afterCatalogSha256 &&
      typeof pair.issuerPublicKeyPem === "string",
    "REGISTRATION_UNVERIFIED",
  );
  requireManagedRegistrarPolicy(
    release.managed,
    registration,
    pair.issuerPublicKeyPem,
  );
}

export function verifySeason1H0CompanionReview(get, candidate) {
  return verifySeason1H0SourceReview(
    get,
    candidate,
    pins,
    "Season1-H0-Companion-SHA256",
  );
}

async function verifySeason1H0SourceReview(get, candidate, files, marker) {
  proof(
    Number.isSafeInteger(candidate?.pull) &&
      candidate.pull > 233 &&
      Number.isSafeInteger(candidate.reviewId) &&
      candidate.reviewId > 0 &&
      Number.isSafeInteger(candidate.reviewerId) &&
      candidate.reviewerId > 0 &&
      /^[a-zA-Z0-9-]{1,39}$/u.test(candidate.reviewerLogin ?? "") &&
      commit.test(candidate.head ?? "") &&
      commit.test(candidate.merge ?? "") &&
      Array.isArray(candidate.checks) &&
      candidate.checks.length > 0 &&
      new Set(candidate.checks).size === candidate.checks.length &&
      candidate.checks.every(
        (name) => typeof name === "string" && name.length > 0,
      ),
    "WORLD_SOURCE_REGISTRATION_UNVERIFIED",
  );
  const pullPath = `${project}/pulls/${candidate.pull}`;
  const [pr, reviews, checks, head, merged, ancestry, permission, timeline] =
    await Promise.all([
      get(pullPath),
      get(pullPath + "/reviews?per_page=100"),
      get(
        project +
          `/commits/${candidate.head}/check-runs?filter=latest&per_page=100`,
      ),
      get(project + `/git/commits/${candidate.head}`),
      get(project + `/git/commits/${candidate.merge}`),
      get(project + `/compare/${candidate.merge}...main`),
      get(project + `/collaborators/${candidate.reviewerLogin}/permission`),
      get(project + `/issues/${candidate.pull}/timeline?per_page=100`),
    ]);
  const review = reviews
    .filter(
      (item) =>
        item.user?.id === candidate.reviewerId &&
        ["APPROVED", "CHANGES_REQUESTED", "DISMISSED"].includes(item.state),
    )
    .at(-1);
  const reviewedAt = Date.parse(review?.submitted_at);
  const nominated = timeline
    .filter(
      (event) =>
        event.requested_reviewer?.id === candidate.reviewerId &&
        ["review_requested", "review_request_removed"].includes(event.event) &&
        Date.parse(event.created_at) < reviewedAt,
    )
    .at(-1);
  const scope = digest(
    canonical({ head: candidate.head, files, checks: candidate.checks }),
  );
  proof(
    pr.number === candidate.pull &&
      pr.state === "closed" &&
      pr.merged === true &&
      pr.draft === false &&
      pr.base?.ref === "main" &&
      pr.base?.repo?.id === 1360383200 &&
      pr.head?.repo?.id === 1360383200 &&
      pr.base.repo.owner?.id === ownerId &&
      pr.head.sha === candidate.head &&
      pr.merge_commit_sha === candidate.merge &&
      pr.user?.id !== candidate.reviewerId &&
      review?.id === candidate.reviewId &&
      review.state === "APPROVED" &&
      review.commit_id === candidate.head &&
      review.user?.login === candidate.reviewerLogin &&
      reviewedAt < Date.parse(pr.merged_at) &&
      review.body
        ?.split(/\r?\n/u)
        .filter((line) => line === `${marker}: ${scope}`).length === 1 &&
      (candidate.reviewerId === ownerId ||
        (nominated?.event === "review_requested" &&
          nominated.actor?.id === ownerId)) &&
      permission.user?.id === candidate.reviewerId &&
      ["write", "maintain", "admin"].includes(permission.permission) &&
      head.sha === candidate.head &&
      merged.sha === candidate.merge &&
      commit.test(head.tree?.sha ?? "") &&
      head.tree.sha === merged.tree?.sha &&
      merged.parents?.length === 2 &&
      merged.parents[1].sha === candidate.head &&
      (marker !== "Season1-H0-Observer-SHA256" ||
        (pr.base.sha === candidate.base &&
          merged.parents[0].sha === candidate.base &&
          merged.tree.sha === candidate.tree &&
          scope === candidate.scopeSha256 &&
          checks.check_runs?.every(
            (check) =>
              check.conclusion === "skipped" ||
              candidate.checks.includes(check.name),
          ))) &&
      ancestry.merge_base_commit?.sha === candidate.merge &&
      ["identical", "ahead"].includes(ancestry.status) &&
      checks.total_count === checks.check_runs?.length &&
      candidate.checks.every(
        (name) =>
          checks.check_runs.filter((check) => check.name === name).length === 1,
      ) &&
      checks.check_runs.every(
        (check) =>
          (check.conclusion === "skipped" &&
            !candidate.checks.includes(check.name)) ||
          (check.head_sha === candidate.head &&
            check.app?.slug === "github-actions" &&
            check.status === "completed" &&
            check.conclusion === "success" &&
            Date.parse(check.completed_at) < reviewedAt),
      ),
    "WORLD_COMPANION_REVIEW_UNVERIFIED",
  );
  await Promise.all(
    Object.entries(files).map(async ([file, pin]) => {
      const meta = await get(
        project + `/contents/${file}?ref=${candidate.merge}`,
      );
      proof(
        meta.path === file &&
          meta.encoding === "base64" &&
          digest(Buffer.from(meta.content, "base64")) === pin,
        "WORLD_COMPANION_SOURCE_UNVERIFIED",
      );
    }),
  );
  return scope;
}

export function verifySeason1H0ObserverReview(get, registration) {
  const source = registration.observer?.source;
  proof(
    canonical(source ?? null) === canonical(season1H0ObserverWorldSource) &&
      source.base === registration.companion?.merge &&
      source.pull > registration.companion.pull &&
      source.merge !== registration.companion.merge &&
      source.checks?.includes("Fixed H0 disposable PostgreSQL"),
    "OBSERVER_SOURCE_REGISTRATION_UNVERIFIED",
  );
  return verifySeason1H0SourceReview(
    get,
    source,
    observerPins,
    "Season1-H0-Observer-SHA256",
  );
}

export async function preflightH0ManagedEnrollment({ get, registration, os }) {
  verifySeason1NativeRun(registration, os);
  await verifySeason1H0Proposal(get, {
    ...registration,
    ...season1H0WorldProposal,
  });
  const scope = await verifySeason1H0CompanionReview(
    get,
    registration.companion,
  );
  if (registration.observer)
    await verifySeason1H0ObserverReview(get, registration);
  return scope;
}

export async function runH0ManagedEnrollment({
  release,
  registration,
  os,
  get,
  sourceRoot,
  bundle,
  openObserver,
  acquireCredential,
  request,
}) {
  requireH0EnrollmentRegistration(release, openObserver);
  const protection = validateProtection(os.environment, os.branchPolicies, {
    environmentId,
  });
  const scopeSha256 = await preflightH0ManagedEnrollment({
    get,
    registration,
    os,
  });
  const pair = registration.enrollment;
  const manifest = bundle?.manifest;
  const expected = {
    purpose,
    osCommit: registration.osCommit,
    environmentId,
    protection,
    worldMerge: registration.companion.merge,
    scopeSha256,
    projectRef: fixed.projectRef,
    targetSha256: pair.targetSha256,
    registrar: pair.registrar,
    writer: pair.writer,
    reader: pair.reader,
    observerBindingSha256: registration.observerBindingSha256,
    ...(registration.observer && {
      observer: {
        oid: registration.observer.oid,
        prerequisiteManifestSha256:
          registration.observer.prerequisiteManifestSha256,
        routineDefinitionsSha256:
          registration.observer.routineDefinitionsSha256,
        transport: registration.observer.transport,
        sourceMerge: registration.observer.source.merge,
        sourceReviewId: registration.observer.source.reviewId,
      },
    }),
    beforeCatalogSha256: registration.beforeCatalogSha256,
    afterCatalogSha256: registration.afterCatalogSha256,
    executorPolicySha256: registration.executorPolicySha256,
    programSha256: manifest?.programSha256 ?? null,
    expiresAt: manifest?.expiresAt ?? null,
  };
  proof(
    sha.test(expected.programSha256 ?? "") &&
      canonical(manifest ?? null) === canonical(expected),
    "MANIFEST_UNVERIFIED",
  );
  const manifestSha256 = digest(canonical(expected));
  verifySeason1NativeApproval(
    registration,
    os,
    manifestSha256,
    `Season 1 H0 companion enrollment ${manifestSha256}`,
  );
  const runId = String(os.run.id);
  const approvedRegistrarRunSha256 = digest(
    canonical({
      runId,
      runAttempt: os.run.run_attempt,
      environmentId,
      protection,
      osCommit: registration.osCommit,
      dispatcherId: registration.dispatcherId,
      reviewerId: ownerId,
      manifestSha256,
    }),
  );
  await Promise.all(
    Object.entries(pins).map(async ([file, pin]) => {
      proof(
        digest(await readFile(path.join(sourceRoot, file))) === pin,
        "CHECKOUT_BYTES_UNVERIFIED",
      );
    }),
  );
  // Import only the byte-pinned, review-bound compiler. It accepts no custom program.
  const compilerPath = "scripts/season1-fixed-h0-enrollment.mjs";
  const compiler = await import(
    pathToFileURL(path.resolve(sourceRoot, compilerPath))
  );
  const program = compiler.authorizeSeason1H0EnrollmentSql(
    {
      proposal: await readFile(path.join(sourceRoot, proposalFile)),
      baseline: await readFile(path.join(sourceRoot, fixed.baselinePath)),
      expiresAt: expected.expiresAt,
      registration: {
        ...pair,
        composerSha256: pins[compilerPath],
        authorizationContext: {
          forwardReviewedMerge: registration.companion.merge,
          approvedRegistrarRunSha256,
        },
      },
    },
    bundle.enrollment,
  );
  proof(digest(program) === expected.programSha256, "PROGRAM_UNVERIFIED");
  const claims = {
    runId,
    runAttempt: os.run.run_attempt,
    protection,
    manifestSha256,
    programSha256: expected.programSha256,
    targetSha256: pair.targetSha256,
    writerBindingSha256: pair.writer.bindingSha256,
    readerBindingSha256: pair.reader.bindingSha256,
    approvedRegistrarRunSha256,
  };
  const transport = createManagedRegistrarSubmission({
    purpose: "h0-enrollment",
    managed: release.managed,
    registration,
    issuerPublicKeyPem: pair.issuerPublicKeyPem,
    authorizationExpiresAt: expected.expiresAt,
    acquireCredential,
    request,
  });

  function inspect(observation, state, catalogSha256) {
    return (
      observation?.state === state &&
      observation.readOnly === true &&
      observation.bindingSha256 === registration.observerBindingSha256 &&
      observation.targetSha256 === pair.targetSha256 &&
      observation.catalogSha256 === catalogSha256 &&
      observation.writerOid === pair.writer.oid &&
      observation.readerOid === pair.reader.oid &&
      observation.rolesScoped === true &&
      observation.ticketRows === 0 &&
      observation.worldInitialized === false &&
      observation.simulationRows === 0 &&
      (state === "ABSENT" || observation.exactRuntimeAcl === true)
    );
  }
  const observer = await openObserver();
  try {
    const before = await observer.read();
    if (inspect(before, "INSTALLED", registration.afterCatalogSha256))
      return {
        status: "ALREADY_ENROLLED",
        manifestSha256,
        programSha256: claims.programSha256,
      };
    proof(
      inspect(before, "ABSENT", registration.beforeCatalogSha256),
      "INDEPENDENT_PREFLIGHT_UNVERIFIED",
    );
    await transport.authorize(claims);
    let acknowledgementMissing = false;
    try {
      await transport.submit({ program, claims });
    } catch {
      acknowledgementMissing = true;
    }
    let after;
    try {
      after = await observer.read();
    } catch {
      throw new Error("SEASON1_H0_MANAGED_OUTCOME_UNCONFIRMED");
    }
    proof(
      inspect(after, "INSTALLED", registration.afterCatalogSha256),
      "OUTCOME_UNCONFIRMED",
    );
    return {
      status: "ENROLLED_BY_INDEPENDENT_READBACK",
      acknowledgementMissing,
      manifestSha256,
      programSha256: claims.programSha256,
    };
  } finally {
    transport.clear();
    await observer.close();
  }
}
