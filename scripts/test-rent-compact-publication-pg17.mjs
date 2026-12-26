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
const [rootArg, rowsPath, manifestPath, bundlePath, dueSqlPath] =
  process.argv.slice(2);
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
INSERT INTO world_v2.runtime_admission_publication_permit VALUES ('${w}','${s}','${fp}','model','{"modelVersion":"model"}','AF850F6576EE68BB0621AB0F40F9C515EA5B88F0B4E28E968E7571EAF3667D7F','fixture_exact_permit','DUAL_ADMIN_NATIVE','2026-01-01T00:00Z','2026-01-01T00:05Z');
SET SESSION AUTHORIZATION postgres;
INSERT INTO world_v2.opening_seed VALUES ('${w}','${s}','${fp}','{"modelVersion":"model"}',NULL,'CHUNKED',0);
INSERT INTO world_v2.opening_seed_payload_manifest VALUES ('${w}','${fp}','fda043f64940ef8429ac98cc04c5f803fa5e93b84475509e43e8311cf06493f4',51081383307,'${a}','${r}',60,125315740);
INSERT INTO world_v2.runtime_opening_admission VALUES ('${w}','${s}','${fp}','model','{"modelVersion":"model"}','ADMISSION_AF850F6576EE68BB0621AB0F40F9C515EA5B88F0B4E28E968E7571EAF3667D7F','DUAL_ADMIN_NATIVE','2026-01-01T00:01Z');
`;
const anchor = "await db.exec(unbound);";
assert.equal(fixture.split(anchor).length, 2);
const scopedReviewPath=process.env.C_SCOPED_READBACK_REVIEW_JSON;
const scopedReadback=scopedReviewPath?JSON.parse(readFileSync(scopedReviewPath,"utf8"))["rent"]:null;
if(scopedReadback){assert.equal(createHash("sha256").update(scopedReadback.query).digest("hex"),"36bf5a4561950d0d8e0eb533ebfc4268d0a6791956914430d553d87ddd872702");}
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

// Test-only: exact minimal helper privileges and actual immutable 70 original receipts.
const rbundle=${JSON.stringify(bundle)}, bsha='2bb1999d9c2f67277d0252237887a73227fc60909d2883d2eb642e6811c7bf02';
const regQ='select world_v2.register_postwar_beneficial_rent_source($1,$2,$3) as n';
const args=['${w}',rbundle,bsha];
let preExistingHelpersRead;
if (${process.env.ECONMIND_RENT_EXISTING_HELPERS_FIXTURE === "1"}) {
await db.exec('GRANT EXECUTE ON FUNCTION world_v2.read_beneficial_rent_compact_scope(text,text,text,text,text,integer),world_v2.beneficial_rent_compact_canonical_json(jsonb) TO world_v2_beneficial_rent_source_owner;');
const grantGraph="SELECT roleid::regrole::text AS role,member::regrole::text AS member,grantor::regrole::text AS grantor,admin_option,inherit_option,set_option FROM pg_auth_members WHERE roleid IN ('world_v2_beneficial_rent_source_owner'::regrole,'world_v2_beneficial_rent_source_publisher'::regrole,'world_v2_beneficial_rent_source_reader'::regrole) OR member IN ('world_v2_beneficial_rent_source_owner'::regrole,'world_v2_beneficial_rent_source_publisher'::regrole,'world_v2_beneficial_rent_source_reader'::regrole) ORDER BY roleid,member,grantor";
const graphBefore=(await db.query(grantGraph)).rows;
const roleShape="SELECT oid,rolname,rolcanlogin,rolinherit,rolsuper,rolcreaterole,rolcreatedb,rolreplication,rolbypassrls FROM pg_roles WHERE rolname IN ('world_v2_beneficial_rent_source_owner','world_v2_beneficial_rent_source_publisher','world_v2_beneficial_rent_source_reader') ORDER BY oid";
const roleBefore=(await db.query(roleShape)).rows;assert.equal(roleBefore.length,3);assert.ok(roleBefore.every(x=>!x.rolcanlogin&&!x.rolsuper&&!x.rolcreaterole&&!x.rolcreatedb&&!x.rolreplication&&!x.rolbypassrls));
preExistingHelpersRead=(await db.query(${JSON.stringify(publication.readback)})).rows; assert.equal(preExistingHelpersRead.length,1); assert.equal(preExistingHelpersRead[0].exact_compact,true); assert.equal(preExistingHelpersRead[0].original_private_acl,true); assert.equal(preExistingHelpersRead[0].exact_source,true); assert.equal(preExistingHelpersRead[0].h0_no_start,true);
const ownerHelpers="SELECT has_function_privilege('world_v2_beneficial_rent_source_owner','world_v2.read_beneficial_rent_compact_scope(text,text,text,text,text,integer)','EXECUTE') AND has_function_privilege('world_v2_beneficial_rent_source_owner','world_v2.beneficial_rent_compact_canonical_json(jsonb)','EXECUTE') AS owner_ok";
const helperAcl="SELECT p.oid::regprocedure::text AS routine,p.proowner::regrole::text AS owner,COALESCE(array_agg(acl.grantee::text||':'||acl.grantor::text||':'||acl.privilege_type||':'||acl.is_grantable::text ORDER BY acl.grantee,acl.grantor,acl.privilege_type) FILTER(WHERE acl.privilege_type IS NOT NULL),ARRAY[]::text[]) AS grants,bool_or(acl.grantee=0) AS public_exec,bool_or(acl.grantee='world_v2_beneficial_rent_source_publisher'::regrole OR acl.grantee='world_v2_beneficial_rent_source_reader'::regrole) AS other_source_exec FROM pg_proc p CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl,acldefault('f',p.proowner))) acl WHERE p.oid IN ('world_v2.read_beneficial_rent_compact_scope(text,text,text,text,text,integer)'::regprocedure,'world_v2.beneficial_rent_compact_canonical_json(jsonb)'::regprocedure) GROUP BY p.oid,p.proowner ORDER BY p.oid";
const aclBefore=(await db.query(helperAcl)).rows;assert.equal(aclBefore.length,2);assert.ok(aclBefore.every(x=>x.public_exec===false&&x.other_source_exec===false));

assert.equal((await db.query(ownerHelpers)).rows[0].owner_ok,true);
if (process.env.C_ORIGINAL_NATIVE_INPUT_DIR) {
  const {testOriginalCandidate}=await import(${JSON.stringify(new URL("./test-c-original-native-disposable.mjs",import.meta.url).href)});
  await testOriginalCandidate(db,"rent",process.env.C_ORIGINAL_NATIVE_INPUT_DIR);
}
await db.exec('BEGIN ISOLATION LEVEL SERIALIZABLE;LOCK TABLE world_v2.world_head IN SHARE ROW EXCLUSIVE MODE;GRANT world_v2_beneficial_rent_source_publisher TO postgres WITH ADMIN FALSE,INHERIT FALSE,SET TRUE GRANTED BY postgres;SET LOCAL ROLE world_v2_beneficial_rent_source_publisher;SAVEPOINT bad_bundle;');
await assert.rejects(db.query(regQ,['${w}',rbundle+' ',bsha]),/BENEFICIAL_RENT_EXACT_BUNDLE_REQUIRED/);
await db.exec('ROLLBACK TO SAVEPOINT bad_bundle;RELEASE SAVEPOINT bad_bundle;');
assert.equal(Number((await db.query(regQ,args)).rows[0].n),70);
assert.equal(Number((await db.query(regQ,args)).rows[0].n),70);
await db.exec('RESET ROLE;REVOKE world_v2_beneficial_rent_source_publisher FROM postgres GRANTED BY postgres;GRANT world_v2_beneficial_rent_source_owner TO postgres WITH ADMIN FALSE,INHERIT FALSE,SET TRUE GRANTED BY postgres;SET LOCAL ROLE world_v2_beneficial_rent_source_owner;');
await db.query("select set_config('econmind.beneficial_rent_world',$1,true)",['${w}']);
const rr=(await db.query("select country_id,receipt_bytes,receipt_fingerprint,bundle_sha256 from world_v2.postwar_beneficial_rent_source where world_id=$1",['${w}'])).rows;
const originals=new Map(JSON.parse(rbundle).receipts.map(x=>[x.countryId,x]));
assert.equal(rr.length,70);let leases=0,groups=0,subaccounts=0;
for(const r of rr){const original=originals.get(r.country_id);assert.ok(original);const read=JSON.parse(r.receipt_bytes);assert.deepEqual(read,original);assert.equal(r.receipt_fingerprint,original.fingerprint);assert.equal(r.bundle_sha256,bsha);assert.equal(read.rentPaidAtOpening,'0');assert.equal(read.rentAccruedAtOpening,'0');leases+=read.leases.length;groups+=read.groups.length;subaccounts+=read.subaccounts.length;originals.delete(r.country_id);}
assert.equal(originals.size,0);assert.equal(leases,244);assert.equal(groups,488);assert.equal(subaccounts,488);
  if (${JSON.stringify(Boolean(scopedReviewPath))}) {
    const scoped=${JSON.stringify(scopedReadback)};
    const {createHash:scopedCreateHash}=await import('node:crypto');
    assert.equal(scopedCreateHash('sha256').update(scoped.query).digest('hex'),scoped.sha256);
    const result=(await db.query(scoped.query)).rows[0];
    const got=Object.fromEntries(Object.entries(result).map(([k,v])=>[k,k.endsWith('_count')?Number(v):v]));
    assert.deepEqual(got,scoped.expected);
    console.log('C_EXACT_NATIVE_RENT_SCOPED_OWNER_READBACK_PASS',JSON.stringify(got));
  }

await db.exec('RESET ROLE;REVOKE world_v2_beneficial_rent_source_owner FROM postgres GRANTED BY postgres;');
assert.deepEqual((await db.query(grantGraph)).rows,graphBefore);
assert.deepEqual((await db.query(roleShape)).rows,roleBefore);
assert.deepEqual((await db.query(helperAcl)).rows,aclBefore);
assert.equal((await db.query(ownerHelpers)).rows[0].owner_ok,true);
await db.exec('COMMIT;');
assert.deepEqual((await db.query(grantGraph)).rows,graphBefore);
assert.deepEqual((await db.query(roleShape)).rows,roleBefore);
assert.deepEqual((await db.query(helperAcl)).rows,aclBefore);
assert.equal((await db.query(ownerHelpers)).rows[0].owner_ok,true);
console.log('RENT_PRODUCTION_SHAPE_ATOMIC_ROLE_RESTORE_PASS',{ownerHelpersPreserved:true,graphRestored:true,noNewLogin:true});

console.log('ACTUAL_RENT_REGISTRAR_70_ORIGINALS_DISPOSABLE_PASS',JSON.stringify({countries:rr.length,leases,groups,subaccounts,exactOriginals:true,productionShapeOwnerHelpersPreserved:true,noOpeningRentPayment:true,duplicateNoNewRows:true}));

} else {
await db.exec('SET SESSION AUTHORIZATION supabase_admin;SET SESSION AUTHORIZATION world_v2_beneficial_rent_source_publisher;BEGIN;');
await assert.rejects(db.query(regQ,args),/permission denied for function read_beneficial_rent_compact_scope/);
await db.exec('ROLLBACK;SET SESSION AUTHORIZATION supabase_admin;SET SESSION AUTHORIZATION postgres;');
await db.exec('GRANT EXECUTE ON FUNCTION world_v2.read_beneficial_rent_compact_scope(text,text,text,text,text,integer) TO world_v2_beneficial_rent_source_owner;');
await db.exec('SET SESSION AUTHORIZATION supabase_admin;SET SESSION AUTHORIZATION world_v2_beneficial_rent_source_publisher;BEGIN;');
await assert.rejects(db.query(regQ,args),/permission denied for function beneficial_rent_compact_canonical_json/);
await db.exec('ROLLBACK;SET SESSION AUTHORIZATION supabase_admin;SET SESSION AUTHORIZATION postgres;');
await db.exec('GRANT EXECUTE ON FUNCTION world_v2.beneficial_rent_compact_canonical_json(jsonb) TO world_v2_beneficial_rent_source_owner;');
await db.exec('SET SESSION AUTHORIZATION supabase_admin;SET SESSION AUTHORIZATION world_v2_beneficial_rent_source_publisher;BEGIN;SAVEPOINT bad_bundle;');
await assert.rejects(db.query(regQ,['${w}',rbundle+' ',bsha]),/BENEFICIAL_RENT_EXACT_BUNDLE_REQUIRED/);
await db.exec('ROLLBACK TO SAVEPOINT bad_bundle;RELEASE SAVEPOINT bad_bundle;');
assert.equal(Number((await db.query(regQ,args)).rows[0].n),70);
assert.equal(Number((await db.query(regQ,args)).rows[0].n),70);
await db.exec('COMMIT;SET SESSION AUTHORIZATION supabase_admin;SET SESSION AUTHORIZATION postgres;BEGIN;GRANT world_v2_beneficial_rent_source_owner TO postgres WITH ADMIN FALSE,INHERIT FALSE,SET TRUE GRANTED BY postgres;SET LOCAL ROLE world_v2_beneficial_rent_source_owner;');
await db.query("select set_config('econmind.beneficial_rent_world',$1,true)",['${w}']);
const rr=(await db.query("select country_id,receipt_bytes,receipt_fingerprint,bundle_sha256 from world_v2.postwar_beneficial_rent_source where world_id=$1",['${w}'])).rows;
const originals=new Map(JSON.parse(rbundle).receipts.map(x=>[x.countryId,x]));
assert.equal(rr.length,70);let leases=0,groups=0,subaccounts=0;
for(const r of rr){const original=originals.get(r.country_id);assert.ok(original);const read=JSON.parse(r.receipt_bytes);assert.deepEqual(read,original);assert.equal(r.receipt_fingerprint,original.fingerprint);assert.equal(r.bundle_sha256,bsha);assert.equal(read.rentPaidAtOpening,'0');assert.equal(read.rentAccruedAtOpening,'0');leases+=read.leases.length;groups+=read.groups.length;subaccounts+=read.subaccounts.length;originals.delete(r.country_id);}
assert.equal(originals.size,0);assert.equal(leases,244);assert.equal(groups,488);assert.equal(subaccounts,488);
await db.exec('RESET ROLE;REVOKE world_v2_beneficial_rent_source_owner FROM postgres GRANTED BY postgres;COMMIT;REVOKE EXECUTE ON FUNCTION world_v2.read_beneficial_rent_compact_scope(text,text,text,text,text,integer),world_v2.beneficial_rent_compact_canonical_json(jsonb) FROM world_v2_beneficial_rent_source_owner;');
const finalRead=(await db.query(${JSON.stringify(publication.readback)})).rows;
assert.equal(finalRead.length,1);assert.ok(Object.values(finalRead[0]).every(x=>x===true));
const acl=(await db.query("select count(*)::int as leaks from (values ('world_v2_beneficial_rent_source_owner'),('world_v2_beneficial_rent_source_reader'),('world_v2_beneficial_rent_source_publisher')) a(n) where has_function_privilege(a.n,'world_v2.read_beneficial_rent_compact_scope(text,text,text,text,text,integer)','EXECUTE') or has_function_privilege(a.n,'world_v2.beneficial_rent_compact_canonical_json(jsonb)','EXECUTE')")).rows[0];
assert.equal(Number(acl.leaks),0);
console.log('ACTUAL_RENT_REGISTRAR_70_ORIGINALS_DISPOSABLE_PASS',JSON.stringify({countries:rr.length,leases,groups,subaccounts,exactOriginals:true,bothHelperDenyProof:true,noOpeningRentPayment:true,duplicateNoNewRows:true}));

}
// Exact existing review-only due function: bind only in this disposable fixture.
const dueSource=${JSON.stringify(readFileSync(dueSqlPath, "utf8"))};
await db.exec("SET SESSION AUTHORIZATION supabase_admin;CREATE SCHEMA IF NOT EXISTS private;REVOKE ALL ON SCHEMA private FROM PUBLIC;SET SESSION AUTHORIZATION postgres;");
await assert.rejects(db.exec(dueSource),/CONTINUOUS_RENT_DUE_ORIGINAL_REVIEW_ONLY_UNBOUND/);await db.exec('ROLLBACK');
assert.equal(${JSON.stringify(H(readFileSync(dueSqlPath)))},'a856efdb0b7fa0f7d709b6de80df4fa67e1247c4ec03551fd600ecb7297410fb');
const dueBound=dueSource.replace("DO $review_only$ BEGIN RAISE EXCEPTION 'CONTINUOUS_RENT_DUE_ORIGINAL_REVIEW_ONLY_UNBOUND'; END $review_only$;\\n","");
await db.exec(dueBound);
await db.exec("SET SESSION AUTHORIZATION supabase_admin;SET SESSION AUTHORIZATION world_v2_beneficial_rent_source_reader;BEGIN;");
const qDue='select world_v2.read_continuous_beneficial_rent_due_original($1,$2,$3,$4,$5,$6) as result';
let total=0,boundary=0,h0=0,later=0;
for(const receipt of JSON.parse(rbundle).receipts){
 for(const lease of receipt.leases){
  const t=BigInt(lease.startTick)+BigInt(lease.periodTicks);
  for(const tick of ['0',(t-1n).toString(),t.toString()]){
   const result=(await db.query(qDue,['${w}',receipt.countryId,lease.leaseId,tick,'0','0'])).rows[0].result;
   assert.equal(result.classification,'SQL_RENT_DUE_ORIGINAL_DATA_NOT_EXECUTION_AUTHORITY');
   assert.equal(result.periodIndex,'0');assert.equal(result.dueSimTime,t.toString());
   assert.equal(result.genesisReceiptFingerprint,receipt.fingerprint);
   assert.equal(result.state,BigInt(tick)<t?'NOT_DUE':'DUE');
   if(tick==='0')h0++;if(tick===t.toString())boundary++;
  }
  if(t>86400001n)later++;
  total++;
 }
}
assert.equal(total,244);assert.equal(boundary,244);assert.equal(h0,244);assert.equal(later,122);
await db.exec('SAVEPOINT stale_head;');
const sample=JSON.parse(rbundle).receipts.find(x=>x.leases.length>0);
await assert.rejects(db.query(qDue,['${w}',sample.countryId,sample.leases[0].leaseId,'0','1','0']),/CONTINUOUS_RENT_DUE_HEAD_CHANGED/);
await db.exec('ROLLBACK TO SAVEPOINT stale_head;RELEASE SAVEPOINT stale_head;ROLLBACK;SET SESSION AUTHORIZATION supabase_admin;SET SESSION AUTHORIZATION postgres;');
const finalDueCheck=(await db.query(${JSON.stringify(publication.readback)})).rows;
assert.equal(finalDueCheck.length,1);if(preExistingHelpersRead){assert.deepEqual(finalDueCheck,preExistingHelpersRead);console.log("RENT_PRODUCTION_SHAPE_CATALOG_UNCHANGED",JSON.stringify(finalDueCheck[0]));}else{assert.ok(Object.values(finalDueCheck[0]).every(x=>x===true));}
// Remove only the disposable review function; no runtime or production activation.
await db.exec('SET SESSION AUTHORIZATION supabase_admin;DROP FUNCTION world_v2.read_continuous_beneficial_rent_due_original(text,text,text,bigint,bigint,bigint);SET SESSION AUTHORIZATION postgres;');
console.log('ACTUAL_RENT_DUE_244_ORIGINAL_BOUNDARIES_DISPOSABLE_PASS',JSON.stringify({leases:total,h0NotDue:h0,exactBoundary:boundary,firstDay:122,later:122,staleHeadRejected:true,noCommands:true}));
if(preExistingHelpersRead){await db.exec('REVOKE EXECUTE ON FUNCTION world_v2.read_beneficial_rent_compact_scope(text,text,text,text,text,integer),world_v2.beneficial_rent_compact_canonical_json(jsonb) FROM world_v2_beneficial_rent_source_owner;');}
await db.exec('SET SESSION AUTHORIZATION supabase_admin;REVOKE pg_read_all_data FROM postgres;SET SESSION AUTHORIZATION postgres;');

`;
const tmp = path.join(
  root,
  "tests/support/beneficial-rent-due-original-disposable-fixture.mjs",
);
writeFileSync(
  tmp,
  fixture
    .replace(anchor, () => injected)
    .replace(
      "Number((await db.query('select count(*) n from world_v2.' + f)).rows[0].n),\n    0,",
      "Number((await db.query('select count(*) n from world_v2.' + f)).rows[0].n),\n    f==='beneficial_rent_compact_scope'?1:f==='postwar_beneficial_rent_source'?70:0,",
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
  assert.match(out, /ACTUAL_RENT_REGISTRAR_70_ORIGINALS_DISPOSABLE_PASS/);
  if (process.env.C_ORIGINAL_NATIVE_INPUT_DIR) assert.match(out,/C_ORIGINAL_EXACT_NATIVE_PROTECTED_CANDIDATE_PASS rent/);
  if (scopedReviewPath) assert.match(out,/C_EXACT_NATIVE_RENT_SCOPED_OWNER_READBACK_PASS/);
  assert.match(out, /ACTUAL_RENT_DUE_244_ORIGINAL_BOUNDARIES_DISPOSABLE_PASS/);
  console.log(out);
} finally {
  unlinkSync(tmp);
}
