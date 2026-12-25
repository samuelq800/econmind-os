/** SOURCE REVIEW ONLY -- no DB client, no credential access, no execution path. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const sha = (b) => createHash("sha256").update(b).digest("hex");
const PINS = Object.freeze({
  archive: "2101f72431484957742d087070dd434b8c78c09ff994e723ca7e61e6ec52ad72",
  compact: "9eb6da44919dd7561de63346f403458d2b0c4e7249581a8b9183e4963edb4c16",
  registrar: "53f233e12a9398bd6b54fb85b0c19046ed76a864fcc369d1ea42b4a9fb06af9b",
  scope: "ceafc141673a3e2080874ea22d2dbfe39e2b48fba5d36a36a2a537c4546566b5",
  input: "af6c9e705ff49db080c3db89d977cdfb75f57eb60357c8393ad3152022bf7d6c",
  catalog: "428dc0156b77a17e707deedad5ca436a036819aba1c1496adfe54c040d1547d0",
  compactCatalog:
    "aef2b7db2be82558069203d0acf7b2a58d55e92c99f228eb464b2cf56f9acd10",
  target: "f19109e34a8f2683159d903443bc840c739d6b5d2cbd582debb4e16b72100da7",
  os: "b2d0033f2249b61e898a3d614339e5099e2d9fe9",
  world: "f8aafb518182fa6c9e321e7f0fd8623ffebc2ef0",
});
const expectedCountry = (i) => "COUNTRY_" + String(i + 1).padStart(2, "0");
export function review(regBytes, compactBytes, scopeBytes) {
  assert.equal(sha(regBytes), PINS.registrar);
  assert.equal(sha(compactBytes), PINS.compact);
  assert.equal(sha(scopeBytes), PINS.scope);
  const reg = JSON.parse(regBytes),
    cp = JSON.parse(compactBytes),
    scope = JSON.parse(scopeBytes);
  assert.equal(
    reg.classification,
    "REVIEW_ONLY_NO_DATABASE_OR_RUNTIME_AUTHORITY",
  );
  assert.equal(reg.registrationInputSha256, PINS.input);
  assert.equal(sha(JSON.stringify(reg.originals)), PINS.input);
  assert.equal(reg.archiveSha256, PINS.archive);
  assert.equal(reg.compactPacketSha256, PINS.compact);
  assert.equal(reg.countries.length, 70);
  assert.equal(cp.rows.length, 70);
  assert.equal(scope.qualified.length, 21);
  const ids = new Set();
  let facilities = 0,
    deposits = 0;
  for (let i = 0; i < 70; i++) {
    const c = reg.countries[i],
      r = cp.rows[i];
    assert.equal(c.countryId, expectedCountry(i));
    assert.equal(r.country_id, c.countryId);
    assert.equal(sha(r.capsule_text), r.capsule_sha256);
    const a = JSON.parse(r.capsule_text);
    assert.deepEqual(
      a.facilityMappings.map((x) => x.facilityId).sort(),
      c.expectedFacilityIds,
    );
    assert.equal(a.depositPairs.length, 2);
    assert.ok(a.depositPairs.every((x) => x.zeroOriginal === false));
    for (const f of c.expectedFacilityIds) {
      assert.ok(!ids.has(f));
      ids.add(f);
      facilities++;
    }
    deposits += a.depositPairs.length;
  }
  assert.equal(facilities, 238);
  assert.equal(deposits, 140);
  const groups = Array.from({ length: 14 }, (_, i) =>
    reg.countries.slice(i * 5, i * 5 + 5).map((c) => ({
      country: c.countryId,
      facilityCount: c.expectedFacilityIds.length,
    })),
  );
  const fixedRoles = [
    "world_v2_industry_source_owner",
    "world_v2_industry_source_publisher",
    "world_v2_industry_source_reader",
  ];
  const roleList = fixedRoles.map((r) => "'" + r + "'::regrole").join(",");
  const graph =
    "SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM pg_auth_members WHERE roleid IN (" +
    roleList +
    ") OR member IN (" +
    roleList +
    ") ORDER BY roleid,member,grantor";
  const roleShape =
    "SELECT oid,rolname,rolcanlogin,rolinherit,rolsuper,rolcreaterole,rolcreatedb,rolreplication,rolbypassrls FROM pg_roles WHERE oid IN (" +
    roleList +
    ") ORDER BY oid";
  const postBEmpty = [
    "preopen_ticket",
    "preopen_registration",
    "preopen_lease_fact",
    "preopen_epoch_ticket",
    "preopen_epoch_registration",
    "preopen_epoch_revocation",
    "preopen_epoch_lease_fact",
    "world_writer_lease",
  ]
    .map((t) => "NOT EXISTS(SELECT FROM world_v2." + t + ")")
    .join(" AND ");
  const runtimeEmpty = [
    "command_submission",
    "authoritative_event",
    "runtime_read_seat",
    "world_command_execution_registration",
  ]
    .map((t) => "NOT EXISTS(SELECT FROM world_v2." + t + ")")
    .join(" AND ");
  const gate =
    "current_user='postgres' AND session_user='postgres' AND current_setting('role')='none' AS installer, EXISTS(SELECT FROM pg_control_system() WHERE NOT pg_is_in_recovery() AND inet_server_addr() IS NOT NULL AND encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),(SELECT oid::text FROM pg_database WHERE datname=current_database()))::text,'UTF8')),'hex')='" +
    PINS.target +
    "') AS target, EXISTS(SELECT FROM world_v2.world_head WHERE world_id=$1 AND world_version=0 AND event_sequence=0) AS h0, (" +
    postBEmpty +
    ") AS post_b_history_empty, (" +
    runtimeEmpty +
    ") AS runtime_empty";
  const readOnlyGate =
    "SELECT current_setting('transaction_read_only')='on' AS read_only, " +
    gate;
  const lockedGate =
    "SELECT current_setting('transaction_read_only')='off' AND current_setting('transaction_isolation')='serializable' AS locked_transaction, " +
    gate;

  return {
    classification: "REVIEW_ONLY_ABORT_BEFORE_ANY_EXECUTION",
    authority: "NONE",
    executionDisabled: true,
    requiresIndependentProtectedNativeApproval: true,
    pins: PINS,
    worldId: reg.worldId,
    counts: {
      countries: 70,
      facilities,
      deposits,
      batches: 14,
      firstDayEligible: 21,
      firstDayIsSeparate: true,
    },
    groups,
    reviewSteps: [
      {
        id: "read-only-preflight",
        query: readOnlyGate,
        params: ["worldId"],
        expected:
          "all true; opening admission and 70 compact capsules exact; registry/deposit/revocations empty; exact function hashes/EXEC and fixed role graph",
      },
      {
        id: "capture-graph",
        query: graph,
        roleShapeQuery: roleShape,
        expected:
          "both directional edges and exact fixed role attributes; existing grants preserved; no new login",
      },
      {
        id: "review-only-native-txn",
        query: lockedGate,
        params: ["worldId"],
        expected:
          "one serializable bounded transaction, acquire H0 world_head lock then repeat lockedGate and bidirectional graph/capsule/ACL/emptiness checks; statically bound params; existing owner EXEC preserved; no persistent DDL; only ON COMMIT DROP temp input and temporary SET-only non-INHERIT non-ADMIN edge allowed; no writes outside two custody tables",
      },
      {
        id: "register-14-groups",
        query:
          "SELECT c.country_id,r.* FROM pg_temp.industry_registrar_input i CROSS JOIN unnest($1::text[]) c(country_id) CROSS JOIN LATERAL world_v2.register_postwar_industry_originals(i.world,c.country_id,i.checksums,i.originals) r",
        params: ["each fixed group of five countries"],
        expected:
          "compare exact original facility roster 238 unique and hashes; 140 original deposit account pairs; no duplicate or mutation of money",
      },
      {
        id: "verify-before-commit",
        query: lockedGate,
        params: ["worldId"],
        expected:
          "reset role; revoke only temporary exact grantor edge; compare original graph and permanent owner EXEC; compare full deposit pairs and each document SHA; H0 and no ticket/activity; any mismatch ROLLBACK",
      },
      {
        id: "post-commit-fresh-read",
        query: readOnlyGate,
        params: ["worldId"],
        expected:
          "238/140 exact owner custody and zero revocations; no lease/start; avoid retry on uncertain commit; readback before further changes",
      },
      {
        id: "first-day-HOLD",
        expected:
          "separate fixed-role approval; no eligible unprivileged session exists now. No session-authorization substitution or NOLOGIN activation.",
      },
    ],
  };
}
const [reg, compact, scope, out] = process.argv.slice(2);
if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  assert.ok(
    reg && compact && scope && out,
    "four explicit source-review arguments required",
  );
  const a = readFileSync(reg),
    b = readFileSync(compact),
    c = readFileSync(scope);
  const result = review(a, b, c);
  for (const [x, y, z] of [
    [Buffer.concat([a, Buffer.from(" ")]), b, c],
    [a, Buffer.concat([b, Buffer.from(" ")]), c],
    [a, b, Buffer.concat([c, Buffer.from(" ")])],
  ])
    assert.throws(() => review(x, y, z));
  const bytes = Buffer.from(JSON.stringify(result));
  writeFileSync(out, bytes, { flag: "wx" });
  console.log(
    JSON.stringify({
      pass: true,
      negative: 3,
      counts: result.counts,
      sha: sha(bytes),
      bytes: bytes.length,
      authority: result.authority,
    }),
  );
}
