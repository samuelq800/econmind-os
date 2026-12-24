/** Isolated PG17 fixture only; no production connection or authority.
 * Reuse exact World source fixture; substitute only its disposable target identity
 * in the in-memory test program, never in reviewed SQL. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, unlinkSync, realpathSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { renderRentNativeReview } from "./rent-native-protected-review.mjs";
import { renderRentCompactPublicationReview } from "./rent-compact-publication-review.mjs";
const H = (x) => createHash("sha256").update(x).digest("hex");
const [rootArg, rowsPath, manifestPath, bundlePath] = process.argv.slice(2);
assert.ok(!process.env.SUPABASE_ACCESS_TOKEN);
const root = realpathSync(rootArg),
  dir = path.join(root, "database/proposals");
const file = path.join(
  root,
  "tests/support/beneficial-rent-fresh-owner-review.mjs",
);
const fixture = readFileSync(file, "utf8");
assert.equal(
  H(fixture),
  "f44dcc28861057390b5fc851e4064f9f53fbeb0a017e7f5e4dc36489a8b40bcc",
);
assert.equal(
  H(readFileSync(rowsPath)),
  "8c2e002caeab7a59c866e653f29be039bbbd78e2b6f9911658db82c9c39c86ee",
);
const { renderBeneficialRentFreshOwnerReview: render } = await import(
  pathToFileURL(
    path.join(dir, "helpers/render-beneficial-rent-fresh-owner-review.mjs"),
  ).href
);
const original = render(
  ...[
    "postwar-beneficial-housing-rent-custody.sql",
    "postwar-beneficial-rent-paged-custody.sql",
    "beneficial-rent-chunked-opening/beneficial-rent-compact-scope.sql",
    "beneficial-rent-chunked-opening/beneficial-rent-chunked-register-adapter.sql",
  ].map((x) => readFileSync(path.join(dir, x), "utf8")),
);
const p = renderRentNativeReview(original);
const exact = p.sql.replace(
  "DO $review_only$ BEGIN RAISE EXCEPTION 'BENEFICIAL_RENT_FRESH_OWNER_REVIEW_ONLY_UNBOUND'; END $review_only$;\n",
  "",
);
const rx =
  / AND EXISTS\(SELECT FROM pg_control_system\(\) WHERE NOT pg_is_in_recovery\(\) AND inet_server_addr\(\) IS NOT NULL AND encode\(sha256\(convert_to\(jsonb_build_array\(system_identifier::text,current_database\(\),\(select oid::text from pg_database where datname=current_database\(\)\)\)::text,'UTF8'\)\),'hex'\)='[a-f0-9]{64}'\)/g;
assert.equal([...exact.matchAll(rx)].length, 2);
const testBound = exact.replace(
  rx,
  " /* TEST ONLY: exact isolated database identity verified by original fixture */",
);
const manifest = readFileSync(manifestPath, "utf8"),
  bundle = readFileSync(bundlePath, "utf8");
const publication = renderRentCompactPublicationReview(
  original,
  manifest,
  bundle,
);
assert.equal(
  publication.sha256,
  "6f95352deb99972b22d3c492e9d20de6375c83f654d3fea18f977aef5d381539",
);
assert.equal(
  publication.readbackSha256,
  "01b1822d8d5c34297fec8887910133258a190d42e29362bd28c804440bd04465",
);
assert.throws(
  () => renderRentCompactPublicationReview(original, manifest + " ", bundle),
  /EXACT_PACKET_BYTES/,
);
assert.throws(
  () => renderRentCompactPublicationReview(original, manifest, bundle + " "),
  /EXACT_PACKET_BYTES/,
);
const exactPub = publication.sql.replace(
  "DO $review_only$ BEGIN RAISE EXCEPTION 'BENEFICIAL_RENT_COMPACT_PUBLICATION_REVIEW_ONLY_UNBOUND'; END $review_only$;\n",
  "",
);
assert.equal([...exactPub.matchAll(rx)].length, 2);
const testPub = exactPub.replace(
  rx,
  " /* TEST ONLY: disposable target, reviewed real target guard unchanged */ ",
);
const w = "WORLD_POSTWAR_GCU_OPENING_20261029_V1",
  s = "SEED_POSTWAR_GCU_OPENING_20261029_V1",
  fp =
    "sha256:cd6cd0825fd8b15c13dab28f030e2df24b804d5675e132ff77715a20ec67056a",
  a = "4577973b3cfcaf9b1337a0ff935418d4aaaffbc07707fab71356d40a235c7a0f",
  r = "175fb405e6c05953dae9859b301db8efa047a179c2660cf005ab5f0a984c05bd";
const setup = `
SET SESSION AUTHORIZATION supabase_admin;
-- Test-only: reproduce Supabase existing inherited administrative role.
GRANT pg_read_all_data TO postgres WITH ADMIN TRUE, INHERIT TRUE, SET TRUE GRANTED BY supabase_admin;
GRANT SELECT ON world_v2.runtime_admission_publication_permit,world_v2.runtime_admission_publication_revocation TO postgres;
INSERT INTO world_v2.runtime_admission_publication_permit VALUES ('${w}','${s}','${fp}','model','replay','AF850F6576EE68BB0621AB0F40F9C515EA5B88F0B4E28E968E7571EAF3667D7F','fixture_exact_permit','DUAL_ADMIN_NATIVE','2026-01-01T00:00Z','2026-01-01T00:05Z');
SET SESSION AUTHORIZATION postgres;
INSERT INTO world_v2.opening_seed VALUES ('${w}','${s}','${fp}','replay',NULL,'CHUNKED',0);
INSERT INTO world_v2.opening_seed_payload_manifest VALUES ('${w}','${fp}','fda043f64940ef8429ac98cc04c5f803fa5e93b84475509e43e8311cf06493f4',51081383307,'${a}','${r}',60,125315740);
INSERT INTO world_v2.runtime_opening_admission VALUES ('${w}','${s}','${fp}','model','replay','ADMISSION_AF850F6576EE68BB0621AB0F40F9C515EA5B88F0B4E28E968E7571EAF3667D7F','DUAL_ADMIN_NATIVE','2026-01-01T00:01Z');
`;
const anchor = "await db.exec(unbound);";
assert.equal(fixture.split(anchor).length, 2);
const injected = `
await db.exec(${JSON.stringify(setup)});
const actual490=await load(${JSON.stringify(realpathSync(rowsPath))});
await db.query("INSERT INTO world_v2.opening_seed_simulation_source VALUES('${w}','${fp}',51081383307,'${a}','${r}',$1)",[actual490]);
await assert.rejects(db.exec(${JSON.stringify(exact)}));await db.exec('ROLLBACK');
await db.exec("UPDATE world_v2.world_head SET world_version=1 WHERE world_id='${w}'");
await assert.rejects(db.exec(${JSON.stringify(testBound)}),/BENEFICIAL_RENT_NATIVE_EXACT_TARGET_SOURCE_H0_REQUIRED/);await db.exec('ROLLBACK');
await db.exec("UPDATE world_v2.world_head SET world_version=0 WHERE world_id='${w}'");
await db.exec(${JSON.stringify(testBound)});
const independent=(await db.query(${JSON.stringify(p.readback)})).rows;
assert.equal(independent.length,1);assert.ok(Object.values(independent[0]).every(x=>x===true));
assert.equal(Object.keys(independent[0]).length,5);
// Existing effective admin SELECT is true with no explicit table or column ACL.
assert.equal((await db.query("select pg_has_role('postgres','pg_read_all_data','USAGE') as inherited, has_table_privilege('postgres','world_v2.postwar_beneficial_rent_source','SELECT') as effective")).rows[0].inherited,true,"fixture admin must inherit pg_read_all_data");
assert.equal((await db.query("select has_table_privilege('postgres','world_v2.postwar_beneficial_rent_source','SELECT') as effective")).rows[0].effective,true,"fixture inherited effective SELECT must be true");
for (const grant of ["GRANT SELECT ON world_v2.postwar_beneficial_rent_source TO postgres", "GRANT SELECT(world_id) ON world_v2.postwar_beneficial_rent_source TO postgres"]) {
  await db.exec("BEGIN;SET SESSION AUTHORIZATION supabase_admin;"+grant+";SET SESSION AUTHORIZATION postgres;");
  const leaked=(await db.query(${JSON.stringify(p.readback)})).rows[0];
  assert.equal(leaked.original_private_acl,false,"explicit table/column grant must fail independently");
  await db.exec('ROLLBACK;SET SESSION AUTHORIZATION postgres;');
  assert.equal((await db.query(${JSON.stringify(p.readback)})).rows[0].original_private_acl,true,"rollback must restore owner-only ACL");
}
console.log('RENT_EXISTING_ADMIN_INHERITANCE_DIRECT_TABLE_AND_COLUMN_NEGATIVES_PASS');
console.log('RENT_NATIVE_PROTECTED_SCHEMA_DISPOSABLE_PASS',JSON.stringify(independent[0]));
await assert.rejects(db.exec(${JSON.stringify(publication.sql)}),/BENEFICIAL_RENT_COMPACT_PUBLICATION_REVIEW_ONLY_UNBOUND/);await db.exec('ROLLBACK');
await assert.rejects(db.exec(${JSON.stringify(exactPub)}));await db.exec('ROLLBACK');
await db.exec("UPDATE world_v2.world_head SET world_version=1 WHERE world_id='${w}'");
await assert.rejects(db.exec(${JSON.stringify(testPub)}),/BENEFICIAL_RENT_NATIVE_EXACT_TARGET_SOURCE_H0_REQUIRED/);await db.exec('ROLLBACK');
await db.exec("UPDATE world_v2.world_head SET world_version=0 WHERE world_id='${w}'");
await db.exec(${JSON.stringify(testPub)});
const pubRead=(await db.query(${JSON.stringify(publication.readback)})).rows;
assert.equal(pubRead.length,1);assert.equal(Object.keys(pubRead[0]).length,5);assert.ok(Object.values(pubRead[0]).every(x=>x===true));
await assert.rejects(db.exec(${JSON.stringify(testPub)}),/BENEFICIAL_RENT_COMPACT_PUBLICATION_EMPTY_SCHEMA_REQUIRED/);await db.exec('ROLLBACK');
console.log('RENT_COMPACT_PUBLICATION_70_SCOPE_DISPOSABLE_PASS',JSON.stringify(pubRead[0]));
await db.exec('SET SESSION AUTHORIZATION supabase_admin;REVOKE pg_read_all_data FROM postgres;SET SESSION AUTHORIZATION postgres;');

`;
const tmp = path.join(
  root,
  "tests/support/beneficial-rent-compact-publication-disposable-fixture.mjs",
);
writeFileSync(
  tmp,
  fixture
    .replace(anchor, () => injected)
    .replace(
      "Number((await db.query('select count(*) n from world_v2.' + f)).rows[0].n),\n    0,",
      "Number((await db.query('select count(*) n from world_v2.' + f)).rows[0].n),\n    f==='beneficial_rent_compact_scope'?1:0,",
    ),
  { flag: "wx", mode: 0o600 },
);
try {
  const out = execFileSync(process.execPath, [tmp], {
    encoding: "utf8",
    env: { ...process.env, SUPABASE_ACCESS_TOKEN: "" },
    timeout: 90000,
  });
  assert.match(out, /RENT_NATIVE_PROTECTED_SCHEMA_DISPOSABLE_PASS/);
  assert.match(out, /RENT_COMPACT_PUBLICATION_70_SCOPE_DISPOSABLE_PASS/);
  console.log(out);
} finally {
  unlinkSync(tmp);
}
