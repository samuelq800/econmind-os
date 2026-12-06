import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { transactionBody } from "./release-world-v2-registered-node-schema.mjs";

export const releaseBinding = Object.freeze({
  projectRef: "vimksjrhaxdpnkvgsavz",
  database: "postgres",
  auditLogin: "world_v2_season1_audit_login",
  world: "WORLD_POSTWAR_GCU_OPENING_20261029_V1",
  seed: "SEED_POSTWAR_GCU_OPENING_20261029_V1",
  seedFingerprint:
    "sha256:cd6cd0825fd8b15c13dab28f030e2df24b804d5675e132ff77715a20ec67056a",
  sourceCommit: "562690d87f56526c85c471c65ce7cb6b117c7d63",
  forwardSha256:
    "09be6f0ff3d3858e11d2245bd4b42cb004c4aa0f44efecc976616157c88dd24c",
  rollbackSha256:
    "2b2cf99fcab8d319057aee814c0b3432fe4650435e11cc3fead572efc89a8bdb",
});

const section = "./season1-scoped-readback-review/";
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const digestPattern = /^[0-9a-f]{64}$/u;
const quote = (literal) => "'" + literal.replaceAll("'", "''") + "'";
const file = (name) => readFile(new URL(section + name, import.meta.url));

function assertReleaseTarget(binding) {
  if (
    binding?.projectRef !== releaseBinding.projectRef ||
    binding.database !== releaseBinding.database ||
    binding.auditLogin !== releaseBinding.auditLogin
  )
    throw new Error("SCOPED_READBACK_TARGET_BINDING_MISMATCH");
}

export async function prepareScopedReadbackReview(
  binding,
  forwardBytes,
  rollbackBytes,
) {
  assertReleaseTarget(binding);
  // Render only from the pinned files in this checkout. Optional bytes are an
  // extra verification boundary for a release artifact, never execution input.
  const [forward, rollback, catalog] = await Promise.all([
    file("forward.sql"),
    file("rollback.sql"),
    file("catalog.sql"),
  ]);
  if (
    sha256(forward) !== releaseBinding.forwardSha256 ||
    sha256(rollback) !== releaseBinding.rollbackSha256 ||
    (forwardBytes !== undefined &&
      sha256(forwardBytes) !== releaseBinding.forwardSha256) ||
    (rollbackBytes !== undefined &&
      sha256(rollbackBytes) !== releaseBinding.rollbackSha256)
  )
    throw new Error("SCOPED_READBACK_SQL_HASH_MISMATCH");
  const body = forward.toString("utf8").split("$readback$");
  if (body.length !== 3)
    throw new Error("SCOPED_READBACK_FUNCTION_BODY_MISSING");
  const placeholder = "__FUNCTION_BODY_SHA256__";
  const sections = catalog.toString("utf8").split(placeholder);
  if (sections.length !== 2)
    throw new Error("SCOPED_READBACK_CATALOG_PIN_MISSING");

  return {
    binding: releaseBinding,
    catalog: sections.join(sha256(body[1])).trim(),
    forward: transactionBody(
      forward.toString("utf8"),
      "season1-scoped-forward",
    ),
    rollback: transactionBody(
      rollback.toString("utf8"),
      "season1-scoped-rollback",
    ),
  };
}

/** Render a review artifact only. The caller must obtain the original catalog
 * digest through a separately authorized publisher before this may be run. */
export async function renderScopedReadbackTransition({
  binding,
  operation,
  baselineSha256,
}) {
  if (typeof baselineSha256 !== "string" || !digestPattern.test(baselineSha256))
    throw new Error("VERIFIED_SCOPED_READBACK_BASELINE_REQUIRED");
  if (operation !== "forward" && operation !== "rollback")
    throw new Error("SCOPED_READBACK_OPERATION_INVALID");
  const plan = await prepareScopedReadbackReview(binding);
  const expected =
    operation === "forward"
      ? ["UNINSTALLED", "INSTALLED_EXACT"]
      : ["INSTALLED_EXACT", "UNINSTALLED"];
  const assertState = (state) => `do $review_guard$
begin
  if (select evidence from (${plan.catalog}) observed) is distinct from
    jsonb_build_object('state', ${quote(state)}, 'baselineSha256', ${quote(baselineSha256)})
  then raise exception 'SCOPED_READBACK_CATALOG_UNKNOWN_OR_DRIFT' using errcode='55000';
  end if;
end $review_guard$;`;

  return `begin;
set local search_path = pg_catalog;
set local lock_timeout = '5s';
set local statement_timeout = '30s';
select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('econmind.world-v2.registered-node-schema'));
lock table world_v2.schema_release,world_v2.opening_seed,world_v2.world_command_execution_registration
  in share row exclusive mode;
${assertState(expected[0])}
${plan[operation]}
${assertState(expected[1])}
commit;
`;
}

/** Evaluate the independent audit-login result, not a publisher catalog row. */
export function requireScopedReadbackEvidence(rows) {
  const s = rows?.[0]?.snapshot;
  const keys = [
    "status",
    "head",
    "seed",
    "seedFingerprint",
    "admission",
    "databaseControls",
    "runtimeSwitches",
    "writeAuthorized",
  ];
  const flags = [
    "activePlayerAuthorityPresent",
    "executionRegistrationPresent",
    "writerLeasePresent",
  ];
  if (
    !Array.isArray(rows) ||
    rows.length !== 1 ||
    !s ||
    Object.keys(s).length !== keys.length ||
    keys.some((key) => !Object.hasOwn(s, key)) ||
    s.status !== "OBSERVED" ||
    !["H0", "ADVANCED", "ABSENT"].includes(s.head) ||
    !["ABSENT", "EXACT", "CONFLICT"].includes(s.seed) ||
    s.seedFingerprint !==
      (s.seed === "EXACT" ? releaseBinding.seedFingerprint : null) ||
    (s.head === "ABSENT" && s.seed !== "ABSENT") ||
    s.admission !== "UNKNOWN" ||
    s.runtimeSwitches !== "UNKNOWN" ||
    s.writeAuthorized !== false ||
    !s.databaseControls ||
    Object.keys(s.databaseControls).length !== flags.length ||
    flags.some(
      (key) =>
        !Object.hasOwn(s.databaseControls, key) ||
        typeof s.databaseControls[key] !== "boolean",
    )
  )
    throw new Error("SCOPED_READBACK_UNKNOWN_HOLD");
  return s;
}

async function main() {
  if (process.argv.length !== 3 || process.argv[2] !== "--dry-run")
    throw new Error("SCOPED_READBACK_REVIEW_DRY_RUN_ONLY");
  const plan = await prepareScopedReadbackReview(releaseBinding);
  process.stdout.write(
    JSON.stringify(
      {
        ...plan.binding,
        action: "REVIEW_WORLD_V2_SEASON1_SCOPED_READBACK",
        reviewStatus: "SOURCE_PINS_VERIFIED",
        proposedProtectedEnvironment: "supabase-production",
        authorization: "HOLD_ENVIRONMENT_AND_ACCOUNT_UNVERIFIED",
        productionRequests: 0,
      },
      null,
      2,
    ) + "\n",
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  main().catch((error) => {
    process.stderr.write(
      (/^[A-Z0-9_]+$/u.test(error?.message)
        ? error.message
        : "SCOPED_READBACK_REVIEW_FAILED") + "\n",
    );
    process.exitCode = 1;
  });
}
