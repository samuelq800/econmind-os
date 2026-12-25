/** Render the exact source-registration transaction for review only.
 * It never creates, grants, or changes a role. A separately approved existing
 * publisher session is required. The abort sentinel and ROLLBACK are permanent
 * in this source renderer. Owner-scoped exact readback requires existing approved owner role. No DB connection or production execution. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { splitCOriginalReadbackReview } from "./split-c-registrar-owner-readback-review.mjs";
import { prepareNativeRegistrarParameters } from "./c-native-registrar-parameter-plan.mjs";
const H = (x) => createHash("sha256").update(x).digest("hex");
const W = "WORLD_POSTWAR_GCU_OPENING_20261029_V1";
const P = {
  industry: "814dee6a139bbe1c102e60e35509cf4c0e1da5fdf2746d3be7d9915984ddb867",
  rent: "6ddc350b45b3b56ad515ace9779f3b3e51caa6c92726e1f67352b4f6b227044a",
  readback: "48dc597289e269b162017b4ad0d5e560d2c4a86d62ab3c4b72059e2338245698",
};
const literal = (s) => {
  assert.equal(typeof s, "string");
  let tag = "$c_source_" + H(s).slice(0, 16) + "$";
  assert.ok(!s.includes(tag));
  return tag + s + tag;
};
const exact = (b, h) => {
  assert.equal(H(b), h, "EXACT_REVIEW_DIGEST");
  return b.toString("utf8");
};
const stop =
  "DO $review_only$ BEGIN RAISE EXCEPTION 'C_REGISTRAR_REVIEW_ONLY_UNBOUND'; END $review_only$;";
const roleGuard = (scope) =>
  `DO $role_guard$ BEGIN IF current_user<>'world_v2_${scope}_source_publisher' OR session_user<>'postgres' OR current_setting('transaction_isolation')<>'serializable' OR current_setting('transaction_read_only')<>'off' THEN RAISE EXCEPTION 'EXISTING_AUTHORIZED_PUBLISHER_REQUIRED'; END IF; END $role_guard$;`;
export function renderRegistrarTransactionReview(
  scope,
  { industryBytes, rentBytes, industryPlanBytes, rentPlanBytes, readbackBytes },
) {
  assert.ok(["industry", "rent"].includes(scope));
  const params = prepareNativeRegistrarParameters(industryBytes, rentBytes);
  const i = JSON.parse(exact(industryPlanBytes, P.industry)),
    r = JSON.parse(exact(rentPlanBytes, P.rent));
  const read = exact(readbackBytes, P.readback);
  assert.ok(
    read.startsWith("BEGIN READ ONLY;\n") && read.endsWith(";\nROLLBACK;\n"),
  );
  const scoped = splitCOriginalReadbackReview(readbackBytes);
  const body = scoped[scope].query;
  assert.ok(body.startsWith("WITH expected_") && !body.includes(";"));
  const ig = i.reviewSteps.find((x) => x.id === "review-only-native-txn").query,
    rg = r.reviewQueries.lockedGate;
  assert.equal(ig, rg);
  assert.equal(ig.split("$1").length, 2);
  const locked = ig.replace("$1", literal(W));
  const gates = `DO $gate$ DECLARE x record; BEGIN SELECT * INTO STRICT x FROM (${locked}) g; IF x.locked_transaction IS DISTINCT FROM TRUE OR x.installer IS DISTINCT FROM TRUE OR x.target IS DISTINCT FROM TRUE OR x.h0 IS DISTINCT FROM TRUE OR x.post_b_history_empty IS DISTINCT FROM TRUE OR x.runtime_empty IS DISTINCT FROM TRUE THEN RAISE EXCEPTION 'C_REGISTRAR_EXACT_LOCKED_GATE'; END IF; END $gate$;`;
  const role = scope === "industry" ? "industry" : "beneficial_rent";
  const graph =
    scope === "industry"
      ? i.reviewSteps.find((x) => x.id === "capture-graph").query
      : r.reviewQueries.graph;
  const attrs =
    scope === "industry"
      ? i.reviewSteps.find((x) => x.id === "capture-graph").roleShapeQuery
      : r.reviewQueries.roleShape;
  assert.ok(graph.startsWith("SELECT ") && attrs.startsWith("SELECT "));
  const before = `CREATE TEMP TABLE c_review_graph ON COMMIT DROP AS ${graph};\nCREATE TEMP TABLE c_review_roles ON COMMIT DROP AS ${attrs};`;
  const after = `DO $acl$ BEGIN IF EXISTS ((SELECT * FROM c_review_graph EXCEPT ALL SELECT * FROM (${graph}) a) UNION ALL (SELECT * FROM (${graph}) a EXCEPT ALL SELECT * FROM c_review_graph)) OR EXISTS ((SELECT * FROM c_review_roles EXCEPT ALL SELECT * FROM (${attrs}) a) UNION ALL (SELECT * FROM (${attrs}) a EXCEPT ALL SELECT * FROM c_review_roles)) THEN RAISE EXCEPTION 'C_REGISTRAR_ROLE_GRAPH_DRIFT'; END IF; END $acl$;`;
  // Use existing authorized session only. No temporary role edge is opened by this renderer.
  let action = "";
  if (scope === "industry") {
    const [world, checksums, originals] = params.industry.temporaryInputValues;
    const groups = params.industry.groups.flatMap((g) =>
      g.countries.map((country) => ({
        country,
        facilities: g.expected
          .filter((x) => x.country_id === country)
          .map((x) => x.facility_id)
          .sort(),
      })),
    );
    action = `DO $industry$ DECLARE c jsonb; got text[]; total int:=0; BEGIN FOR c IN SELECT value FROM jsonb_array_elements(${literal(JSON.stringify(groups))}::jsonb) LOOP SELECT array_agg(facility_id ORDER BY facility_id) INTO got FROM world_v2.register_postwar_industry_originals(${literal(world)},c->>'country',${literal(checksums)},${literal(originals)}::jsonb); IF coalesce(to_jsonb(got),'[]'::jsonb) IS DISTINCT FROM c->'facilities' THEN RAISE EXCEPTION 'C_INDUSTRY_COUNTRY_ROSTER_MISMATCH'; END IF; total:=total+coalesce(cardinality(got),0); END LOOP; IF total<>238 THEN RAISE EXCEPTION 'C_INDUSTRY_TOTAL_MISMATCH'; END IF; END $industry$;`;
  } else {
    const [world, bundle, digest] = params.rent.values;
    action = `DO $rent$ DECLARE n int; BEGIN SELECT world_v2.register_postwar_beneficial_rent_source(${literal(world)},${literal(bundle)},${literal(digest)}) INTO STRICT n; IF n<>70 THEN RAISE EXCEPTION 'C_RENT_COUNTRY_COUNT_MISMATCH'; END IF; END $rent$;`;
  }
  const criteria =
    scope === "industry"
      ? "x.valid_owner_context AND x.facility_count=238 AND x.deposit_count=140 AND x.industry_exact AND x.deposit_exact AND x.no_revocations"
      : "x.valid_owner_context AND x.rent_count=70 AND x.rent_exact AND x.no_revocations";
  const post = `DO $post$ DECLARE x record; BEGIN SELECT * INTO STRICT x FROM (${body}) proof; IF (${criteria}) IS DISTINCT FROM TRUE THEN RAISE EXCEPTION 'C_REGISTRAR_ORIGINAL_READBACK_MISMATCH'; END IF; END $post$;`;
  const emptyCriteria =
    scope === "industry"
      ? "x.valid_owner_context AND x.facility_count=0 AND x.deposit_count=0 AND x.no_revocations"
      : "x.valid_owner_context AND x.rent_count=0 AND x.no_revocations";
  const empty = `DO $empty$ DECLARE x record; BEGIN SELECT * INTO STRICT x FROM (${body}) proof; IF (${emptyCriteria}) IS DISTINCT FROM TRUE THEN RAISE EXCEPTION 'C_REGISTRAR_EXISTING_ORIGINAL_OR_INVALID_OWNER_CONTEXT'; END IF; END $empty$;`;
  const ownerRole = `SET LOCAL ROLE world_v2_${role}_source_owner;`;
  const ownerWorld = `SELECT set_config('econmind.${scope === "industry" ? "industry_source_world" : "beneficial_rent_world"}',${literal(W)},true);`;

  const sql = [
    "BEGIN ISOLATION LEVEL SERIALIZABLE;",
    stop,
    gates,
    before,
    `SELECT world_id FROM world_v2.world_head WHERE world_id=${literal(W)} AND world_version=0 AND event_sequence=0 FOR UPDATE;`,
    gates,
    ownerRole,
    ownerWorld,
    empty,
    "RESET ROLE;",
    gates,
    `SET LOCAL ROLE world_v2_${role}_source_publisher;`,
    roleGuard(role),
    action,
    "RESET ROLE;",
    gates,
    // Already-authorized owner scope only; without SET permission this fails.
    `SET LOCAL ROLE world_v2_${role}_source_owner;`,
    `SELECT set_config('econmind.${scope === "industry" ? "industry_source_world" : "beneficial_rent_world"}',${literal(W)},true);`,
    post,
    "RESET ROLE;",
    gates,
    after,
    "ROLLBACK;",
    "",
  ].join("\n");
  assert.ok(sql.startsWith("BEGIN ISOLATION LEVEL SERIALIZABLE;\n" + stop));
  assert.ok(sql.endsWith("\nROLLBACK;\n"));
  assert.doesNotMatch(
    sql,
    /\b(?:GRANT|REVOKE|CREATE ROLE|ALTER ROLE|SET SESSION AUTHORIZATION|COMMIT)\s+(?!DROP)/i,
  );
  return Object.freeze({
    classification: "REVIEW_ONLY_ABORT_AND_ROLLBACK",
    sql,
    sha256: H(sql),
    canRegister: false,
    canIssue: false,
    canStart: false,
    requiresExistingApprovedRole: true,
  });
}
if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  const [ip, rp, ipl, rpl, rb, outPrefix] = process.argv.slice(2);
  assert.ok(ip && rp && ipl && rpl && rb && outPrefix);
  const input = {
    industryBytes: readFileSync(ip),
    rentBytes: readFileSync(rp),
    industryPlanBytes: readFileSync(ipl),
    rentPlanBytes: readFileSync(rpl),
    readbackBytes: readFileSync(rb),
  };
  for (const scope of ["industry", "rent"]) {
    const p = renderRegistrarTransactionReview(scope, input);
    assert.equal(p.canRegister, false);
    writeFileSync(outPrefix + "-" + scope + ".sql", p.sql, { flag: "wx" });
    console.log({
      scope,
      sha256: p.sha256,
      bytes: Buffer.byteLength(p.sql),
      authority: "NONE",
    });
  }
  assert.throws(() =>
    renderRegistrarTransactionReview("industry", {
      ...input,
      readbackBytes: Buffer.concat([input.readbackBytes, Buffer.from(" ")]),
    }),
  );
}
