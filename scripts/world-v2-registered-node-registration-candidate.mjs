import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { loadPostwarExpandedProposalCandidate } from "./world-v2-postwar-proposal-candidate.mjs";

export const worldRevision = "4831f00cb0006141f19d28a1e8b51dd0dbabbefd";
const registrationSteps = [
  "runtime-read-binding-storage",
  "runtime-admission-publication",
  "world-command-execution-registration",
  "world-actor-identity-registry",
  "postwar-office-seat-admission-once",
];

export async function buildRegistrationCandidate(sourceRoot) {
  const { manifest, pins } = await loadPostwarExpandedProposalCandidate(
    sourceRoot,
    worldRevision,
  );
  const byId = new Map(pins.proposals.map((entry) => [entry.id, entry]));
  const selected = new Set(registrationSteps);
  for (const id of selected) {
    const entry = byId.get(id);
    if (
      !entry ||
      /^(?:EXCLUDED_|OPTIONAL_OFFLINE_ONLY)/u.test(entry.disposition)
    ) {
      throw new Error("REGISTRATION_DEPENDENCY_UNAVAILABLE:" + id);
    }
    for (const dependency of entry.dependencies) selected.add(dependency);
  }

  const ordered = pins.proposals.filter(({ id }) => selected.has(id));
  const inherited = new Set();
  for (const { id, dependencies } of ordered) {
    if (dependencies.some((dependency) => !inherited.has(dependency))) {
      throw new Error("REGISTRATION_DEPENDENCY_OUT_OF_ORDER:" + id);
    }
    inherited.add(id);
  }
  const steps = ordered.map((entry) => ({
    id: entry.id,
    path: entry.path,
    sha256: entry.sha256,
    requires: entry.dependencies,
    relations: entry.createdRelations,
    createsNoLoginRoles: entry.createdRoles,
    reusesRoles: entry.reusedRoles,
  }));
  return {
    schemaVersion: "WORLD_V2_REGISTERED_NODE_REGISTRATION_REVIEW_V1",
    authority: "REVIEW_CANDIDATE_ONLY",
    sourceCommit: worldRevision,
    sourceTree: pins.sourceTree,
    publicationOwner: pins.publicationOwner,
    concurrencyGroup: pins.concurrencyGroup,
    registeredBaseline: manifest.migrations.map(
      ({ migration_id, sha256, artifact_source_commit, release_order }) => ({
        migration_id,
        sha256,
        artifact_source_commit,
        release_order,
      }),
    ),
    steps,
    planSha256: createHash("sha256")
      .update(JSON.stringify(steps))
      .digest("hex"),
    installationAllowed: false,
    loginEnrollmentIncluded: false,
    openingPermitIncluded: false,
    executionRegistrationIncluded: false,
    clockIncluded: false,
  };
}

async function main([sourcePath, outputPath, ...extra]) {
  if (!sourcePath || !outputPath || extra.length > 0) {
    throw new Error("WORLD_SOURCE_AND_NEW_REVIEW_MANIFEST_REQUIRED");
  }
  const sourceRoot = path.resolve(sourcePath);
  const output = path.resolve(outputPath);
  const relative = path.relative(sourceRoot, output);
  if (!relative.startsWith(".." + path.sep) && !path.isAbsolute(relative)) {
    throw new Error("OUTPUT_MUST_BE_OUTSIDE_WORLD_SOURCE");
  }
  const result = await buildRegistrationCandidate(sourceRoot);
  await writeFile(output, JSON.stringify(result, null, 2) + "\n", {
    flag: "wx",
  });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
