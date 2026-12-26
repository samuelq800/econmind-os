/** Disposable test only. No production connection or credentials. */
import { readFileSync, writeFileSync, unlinkSync, realpathSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { renderCompactPublicationReview } from "./compact-publication-plan-review.mjs";
const [rootArg, packetPath, rowsPath, pgModule, registrarPacket, domesticPacket, firstDayScope] = process.argv.slice(2);
assert.equal(process.env.ECONMIND_COMPACT_PG17_TEST, "1");
assert.equal(process.env.FIXTURE_PORT, "55489");
assert.ok(!process.env.SUPABASE_ACCESS_TOKEN);
const root = realpathSync(rootArg);
const h = (x) => createHash("sha256").update(x).digest("hex");
const file = path.join(
  root,
  "tests/support/industry-fresh-owner-catalog-review.mjs",
);
const w = readFileSync(file, "utf8");
assert.equal(
  h(w),
  "bdc1b5a4e7641138bef1d33f85b7ae138f99f2d25a3794883e982c639190e084",
);
const catalog = readFileSync(
  path.join(
    root,
    "database/proposals/industry-chunked-opening/industry-fresh-catalog-readback-review.sql",
  ),
  "utf8",
);
const packet = readFileSync(packetPath, "utf8");
const canon = path.join(
  root,
  "database/proposals/canonical-json-scalar-fast-path.sql",
);
assert.equal(
  h(readFileSync(canon)),
  "6f59c3975c1c8ca093ecaeb36fefecec049411e545256ecf1c05732296fa39b6",
);
assert.equal(
  h(readFileSync(rowsPath)),
  "8c2e002caeab7a59c866e653f29be039bbbd78e2b6f9911658db82c9c39c86ee",
);
const p = renderCompactPublicationReview(packet, catalog);
const exact = p.sql.replace(
  " DO $review_only$ BEGIN RAISE EXCEPTION 'INDUSTRY_COMPACT_REVIEW_ONLY_UNBOUND'; END $review_only$;\n",
  "",
);
const target =
  / AND EXISTS\(SELECT FROM pg_control_system\(\) WHERE NOT pg_is_in_recovery\(\) AND inet_server_addr\(\) IS NOT NULL AND encode\(sha256\(convert_to\(jsonb_build_array\(system_identifier::text,current_database\(\),\(select oid::text from pg_database where datname=current_database\(\)\)\)::text,'UTF8'\)\),'hex'\)='[a-f0-9]{64}'\)/g;
if ([...exact.matchAll(target)].length !== 2) throw Error("target shape");
const isolated = exact.replace(
  target,
  " /* TEST ONLY: disposable PGlite target, production target guard untouched in source */",
);
const setup = `
ALTER TABLE world_v2.opening_seed_payload_manifest ADD COLUMN chunk_count integer,ADD COLUMN canonical_bytes bigint;
ALTER TABLE world_v2.runtime_opening_admission ADD COLUMN authorization_kind text;
SET SESSION AUTHORIZATION supabase_admin;
ALTER TABLE world_v2.runtime_admission_publication_permit ADD COLUMN authorization_kind text;
GRANT SELECT ON world_v2.runtime_admission_publication_permit,world_v2.runtime_admission_publication_revocation TO postgres;
INSERT INTO world_v2.runtime_admission_publication_permit VALUES ('permit_exact_industry','AF850F6576EE68BB0621AB0F40F9C515EA5B88F0B4E28E968E7571EAF3667D7F','WORLD_POSTWAR_GCU_OPENING_20261029_V1','SEED_POSTWAR_GCU_OPENING_20261029_V1','sha256:cd6cd0825fd8b15c13dab28f030e2df24b804d5675e132ff77715a20ec67056a','model','replay','2026-01-01T00:00Z','2026-01-01T00:05Z','DUAL_ADMIN_NATIVE');
SET SESSION AUTHORIZATION postgres;
CREATE TABLE world_v2.opening_seed_simulation_source(world_id text,seed_fingerprint text,native_run_id bigint,authorization_manifest_sha256 text,rows_jsonl text);
CREATE TABLE world_v2.world_writer_lease(world_id text);
CREATE TABLE world_v2.authoritative_event(world_id text);
INSERT INTO world_v2.world_head VALUES ('WORLD_POSTWAR_GCU_OPENING_20261029_V1',0,0);
INSERT INTO world_v2.opening_seed VALUES ('WORLD_POSTWAR_GCU_OPENING_20261029_V1','SEED_POSTWAR_GCU_OPENING_20261029_V1','sha256:cd6cd0825fd8b15c13dab28f030e2df24b804d5675e132ff77715a20ec67056a',NULL,'CHUNKED');
INSERT INTO world_v2.opening_seed_payload_manifest VALUES ('WORLD_POSTWAR_GCU_OPENING_20261029_V1','fda043f64940ef8429ac98cc04c5f803fa5e93b84475509e43e8311cf06493f4','sha256:cd6cd0825fd8b15c13dab28f030e2df24b804d5675e132ff77715a20ec67056a',51081383307,'4577973b3cfcaf9b1337a0ff935418d4aaaffbc07707fab71356d40a235c7a0f','175fb405e6c05953dae9859b301db8efa047a179c2660cf005ab5f0a984c05bd',60,125315740);
INSERT INTO world_v2.runtime_opening_admission VALUES ('ADMISSION_AF850F6576EE68BB0621AB0F40F9C515EA5B88F0B4E28E968E7571EAF3667D7F','WORLD_POSTWAR_GCU_OPENING_20261029_V1','SEED_POSTWAR_GCU_OPENING_20261029_V1','sha256:cd6cd0825fd8b15c13dab28f030e2df24b804d5675e132ff77715a20ec67056a','model','replay','2026-01-01T00:01Z','DUAL_ADMIN_NATIVE');
`;
const scopedReviewPath=process.env.C_SCOPED_READBACK_REVIEW_JSON;
const scopedReadback=scopedReviewPath?JSON.parse(readFileSync(scopedReviewPath,"utf8"))["industry"]:null;
if(scopedReadback){assert.equal(createHash("sha256").update(scopedReadback.query).digest("hex"),"6ec228bd81d3741d8948eef6d5117b50e0fbfc8c816e067675c9f19b1046021e");}
const append = `
  await db.exec(${JSON.stringify(setup)});
  await db.exec(readFileSync(${JSON.stringify(canon)},'utf8'));
  const actualRows=readFileSync(${JSON.stringify(rowsPath)},'utf8');
  assert.equal(createHash('sha256').update(actualRows).digest('hex'),'8c2e002caeab7a59c866e653f29be039bbbd78e2b6f9911658db82c9c39c86ee');
  await db.query("INSERT INTO world_v2.opening_seed_simulation_source VALUES('WORLD_POSTWAR_GCU_OPENING_20261029_V1','sha256:cd6cd0825fd8b15c13dab28f030e2df24b804d5675e132ff77715a20ec67056a',51081383307,'4577973b3cfcaf9b1337a0ff935418d4aaaffbc07707fab71356d40a235c7a0f',$1)",[actualRows]);
  const bound=${JSON.stringify(isolated)};
  // Wrong target must reject in the actual unmodified SQL.
  await assert.rejects(db.exec(${JSON.stringify(exact)}));await db.exec('ROLLBACK');
  await db.exec("UPDATE world_v2.world_head SET world_version=1 WHERE world_id='WORLD_POSTWAR_GCU_OPENING_20261029_V1'");
  await assert.rejects(db.exec(bound),/INDUSTRY_COMPACT_PUBLICATION_TARGET_SOURCE_SCHEMA_H0/);await db.exec('ROLLBACK');
  await db.exec("UPDATE world_v2.world_head SET world_version=0 WHERE world_id='WORLD_POSTWAR_GCU_OPENING_20261029_V1'");
  await db.exec(bound);
  const rb=await db.query(${JSON.stringify(p.readback)});assert.equal(rb.rows.length,1);assert.ok(Object.values(rb.rows[0]).every(Boolean));
  await assert.rejects(db.exec(bound),/INDUSTRY_COMPACT_PUBLICATION_TARGET_NOT_EMPTY/);await db.exec('ROLLBACK');
  console.log('REAL_70_COUNTRY_238_FACILITY_140_DEPOSIT_COMPACT_PG17_PASS',JSON.stringify(rb.rows[0]));
  const registerBytes=readFileSync(${JSON.stringify(realpathSync(registrarPacket))},'utf8');
  assert.equal(createHash('sha256').update(registerBytes).digest('hex'),'53f233e12a9398bd6b54fb85b0c19046ed76a864fcc369d1ea42b4a9fb06af9b');
  const packet=JSON.parse(registerBytes), world=packet.worldId;
  const stmt='select * from world_v2.register_postwar_industry_originals($1,$2,$3,$4::jsonb)';
  const raw=JSON.stringify(packet.originals);
  const first=packet.countries[0];
  // Test-only isolated role edge, strictly restored. Production still denies this reader.
  await db.exec("BEGIN;GRANT world_v2_industry_source_publisher TO postgres WITH ADMIN FALSE,INHERIT FALSE,SET TRUE GRANTED BY postgres;SET LOCAL ROLE world_v2_industry_source_publisher;");
  await assert.rejects(db.query(stmt,[world,first.countryId,packet.checksumsText,raw]),/permission denied.*read_industry_compact_opening_country/i);
  await db.exec("ROLLBACK;");
  if (process.env.C_ORIGINAL_NATIVE_INPUT_DIR) {
    // Only disposable fixture: reproduce the installed owner helper ACL.
    await db.exec("GRANT EXECUTE ON FUNCTION world_v2.read_industry_compact_opening_country(text,text,text,text,text) TO world_v2_industry_source_owner;");
    const {testOriginalCandidate}=await import(${JSON.stringify(new URL("./test-c-original-native-disposable.mjs",import.meta.url).href)});
    await testOriginalCandidate(db,"industry",process.env.C_ORIGINAL_NATIVE_INPUT_DIR);
  }
  await db.exec("BEGIN;CREATE TEMP TABLE industry_registrar_input(world text,checksums text,originals jsonb) ON COMMIT DROP;GRANT SELECT ON pg_temp.industry_registrar_input TO world_v2_industry_source_publisher;GRANT EXECUTE ON FUNCTION world_v2.read_industry_compact_opening_country(text,text,text,text,text) TO world_v2_industry_source_owner;GRANT world_v2_industry_source_publisher TO postgres WITH ADMIN FALSE,INHERIT FALSE,SET TRUE GRANTED BY postgres;SET LOCAL ROLE world_v2_industry_source_publisher;");
  await db.exec('RESET ROLE');await db.query('insert into pg_temp.industry_registrar_input values($1,$2,$3::jsonb)',[world,packet.checksumsText,raw]);await db.exec('SET LOCAL ROLE world_v2_industry_source_publisher');
  let facilities=0; const started=Date.now(); const unique=new Set();
  const batchStmt='select c.country_id,r.* from pg_temp.industry_registrar_input i cross join unnest($1::text[]) as c(country_id) cross join lateral world_v2.register_postwar_industry_originals(i.world,c.country_id,i.checksums,i.originals) r';
  let batches=0;
  for(let i=0;i<packet.countries.length;i+=5) {
    const subset=packet.countries.slice(i,i+5);
    const result=await db.query(batchStmt,[subset.map(x=>x.countryId)]);
    for(const row of subset){
      const rs=result.rows.filter(x=>x.country_id===row.countryId);
      assert.deepEqual(rs.map(x=>x.facility_id).sort(),row.expectedFacilityIds);
    }
    for(const x of result.rows){assert.match(x.document_sha256,/^[a-f0-9]{64}$/);assert.ok(!unique.has(x.registration_ref));unique.add(x.registration_ref)}
    facilities+=result.rows.length;batches++;
  }
  assert.equal(batches,14);
  const duplicate=await db.query(batchStmt,[[first.countryId]]);
  assert.deepEqual(duplicate.rows.map(x=>x.facility_id).sort(),first.expectedFacilityIds);
  await db.exec("RESET ROLE;REVOKE world_v2_industry_source_publisher FROM postgres GRANTED BY postgres;REVOKE EXECUTE ON FUNCTION world_v2.read_industry_compact_opening_country(text,text,text,text,text) FROM world_v2_industry_source_owner;GRANT world_v2_industry_source_owner TO postgres WITH ADMIN FALSE,INHERIT FALSE,SET TRUE GRANTED BY postgres;SET LOCAL ROLE world_v2_industry_source_owner;");
  await db.query("select set_config('econmind.industry_source_world',$1,true)",[world]);
  const rows=await db.query("select count(*)::int as rows,count(distinct country_id)::int as countries,count(distinct registration_ref)::int as unique_ids,bool_and(document_sha256=encode(sha256(convert_to(document_text,'UTF8')),'hex')) as hashes from world_v2.postwar_industry_original where world_id=$1",[world]);
  const pairs=await db.query("select count(*)::int as rows from world_v2.postwar_industry_deposit_original where world_id=$1",[world]);
  const expectedDeposits=new Map(JSON.parse(readFileSync(${JSON.stringify(realpathSync(packetPath))},'utf8')).rows.flatMap(row=>JSON.parse(row.capsule_text).depositPairs.map(pair=>[row.country_id+':'+pair.kind,pair])));
  const actualDeposits=await db.query("select country_id,kind,asset_account,liability_account,opening_amount::text as amount from world_v2.postwar_industry_deposit_original where world_id=$1",[world]);
  const normNumber=s=>String(s).includes('.')?String(s).replace(/0+$/,'').replace(/\.$/,''):String(s);
  assert.equal(expectedDeposits.size,140);
  for(const row of actualDeposits.rows){
    const exp=expectedDeposits.get(row.country_id+':'+row.kind);
    assert.ok(exp);assert.deepEqual(row.asset_account,exp.assetLeg.account);assert.deepEqual(row.liability_account,exp.liabilityLeg.account);
    assert.equal(normNumber(row.amount),normNumber(exp.book.amount));expectedDeposits.delete(row.country_id+':'+row.kind);
  }
  assert.equal(expectedDeposits.size,0);

  assert.equal(facilities,238);assert.deepEqual(rows.rows[0],{rows:238,countries:70,unique_ids:238,hashes:true});assert.equal(pairs.rows[0].rows,140);
  if (${JSON.stringify(Boolean(scopedReviewPath))}) {
    const scoped=${JSON.stringify(scopedReadback)};
    assert.equal(createHash('sha256').update(scoped.query).digest('hex'),scoped.sha256);
    const result=(await db.query(scoped.query)).rows[0];
    const got=Object.fromEntries(Object.entries(result).map(([k,v])=>[k,k.endsWith('_count')?Number(v):v]));
    assert.deepEqual(got,scoped.expected);
    console.log('C_EXACT_NATIVE_INDUSTRY_SCOPED_OWNER_READBACK_PASS',JSON.stringify(got));
  }

  await db.exec("RESET ROLE;REVOKE world_v2_industry_source_owner FROM postgres GRANTED BY postgres;COMMIT;");
  assert.equal((await db.query("select to_regclass('pg_temp.industry_registrar_input') as relation")).rows[0].relation,null);
  assert.deepEqual(await fxGraph(),installed);
  console.log('ACTUAL_70_COUNTRY_INDUSTRY_REGISTRAR_DISPOSABLE_PASS',JSON.stringify({countries:70,facilities,depositPairs:pairs.rows[0].rows,elapsedMs:Date.now()-started,batches,parameterBytes:Buffer.byteLength(raw)+Buffer.byteLength(packet.checksumsText),exactHashes:true,duplicateNoNewRows:true}));

  // Isolated only: exact adopted first-day source DDL and original receipt scope.
  const worldFixture=${JSON.stringify(root)};
  const firstSql=readFileSync(worldFixture+'/database/proposals/postwar-industry-first-day-source.sql','utf8');
  assert.equal(createHash('sha256').update(firstSql).digest('hex'),'cb45c39d0f8ff968a0f28ece812a2695e938a4d60f6a7e5d03e5003d67c0efb8');
  const schemaOnly=firstSql.replace(/^begin;$/mi,'').replace(/^commit;$/mi,'').replace(/^grant create on schema world_v2 to world_v2_industry_source_owner;$/mi,'').replace(/^revoke create on schema world_v2 from world_v2_industry_source_owner;$/mi,'');
  await db.exec("BEGIN;GRANT world_v2_industry_source_owner TO postgres WITH ADMIN FALSE,INHERIT FALSE,SET TRUE GRANTED BY postgres;GRANT CREATE ON SCHEMA world_v2 TO world_v2_industry_source_owner;SET LOCAL ROLE world_v2_industry_source_owner;"+schemaOnly+";RESET ROLE;REVOKE CREATE ON SCHEMA world_v2 FROM world_v2_industry_source_owner;REVOKE world_v2_industry_source_owner FROM postgres GRANTED BY postgres;COMMIT;");
  const rawPolicy=readFileSync(worldFixture+'/config/postwar-genesis/industry-first-day.v1.json','utf8'),rawAdopt=readFileSync(worldFixture+'/docs/governance/owner-inputs/2026-11-01/INDUSTRY_FIRST_DAY_USER_ADOPTION.original.json','utf8'),rawDomestic=readFileSync(${JSON.stringify(realpathSync(domesticPacket))},'utf8'),scopeRaw=readFileSync(${JSON.stringify(realpathSync(firstDayScope))},'utf8');
  assert.equal(createHash('sha256').update(rawPolicy).digest('hex'),'99ede2cbf1bb7b04d3fe5d99cf101c47ed055b2e12b8ca9080cfc2a43b3d086c');
  assert.equal(createHash('sha256').update(rawAdopt).digest('hex'),'8d5fb70a2b2250201d623aa7898a95d48540083d6fa316a1b8e920abca0fd9d6');
  assert.equal(createHash('sha256').update(rawDomestic).digest('hex'),'2b8e6102479031314ca91560a81f485edb671ab74d233c70e1da40da0be32a09');
  assert.equal(createHash('sha256').update(scopeRaw).digest('hex'),'ceafc141673a3e2080874ea22d2dbfe39e2b48fba5d36a36a2a537c4546566b5');
  const fdScope=JSON.parse(scopeRaw);assert.equal(fdScope.qualified.length,21);assert.equal(fdScope.countriesWithoutRefinery.length,49);
  // Production owner ADMIN membership must not be bypassed by SET ROLE.
  await db.exec("BEGIN;GRANT world_v2_industry_source_publisher TO postgres WITH ADMIN FALSE,INHERIT FALSE,SET TRUE GRANTED BY postgres;SET LOCAL ROLE world_v2_industry_source_publisher;");
  await assert.rejects(db.query("select * from world_v2.publish_postwar_industry_first_day_source($1,$2,$3,$4,$5,$6,$7)",[world,fdScope.qualified[0].countryId,fdScope.qualified[0].facilityId,rawPolicy,rawAdopt,packet.checksumsText,rawDomestic]),/INDUSTRY_FIRST_DAY_FIXED_PUBLISHER_REQUIRED/);
  await db.exec("ROLLBACK;");
  // Only the disposable superuser can switch session identity here; a production
  // release requires separately authorized actual publisher technical login.
  await db.exec("SET SESSION AUTHORIZATION supabase_admin;SET SESSION AUTHORIZATION world_v2_industry_source_publisher;BEGIN;CREATE TEMP TABLE industry_first_day_fixture_input(world text,policy text,adoption text,checksums text,domestic text) ON COMMIT DROP;");
  await db.query("insert into pg_temp.industry_first_day_fixture_input values($1,$2,$3,$4,$5)",[world,rawPolicy,rawAdopt,packet.checksumsText,rawDomestic]);
  await db.exec("SAVEPOINT test_tamper;");
  const row1=fdScope.qualified[0];
  await assert.rejects(db.query("select * from world_v2.publish_postwar_industry_first_day_source($1,$2,$3,$4,$5,$6,$7)",[world,row1.countryId,row1.facilityId,rawPolicy+' ',rawAdopt,packet.checksumsText,rawDomestic]),/INDUSTRY_FIRST_DAY_EXACT_ADOPTED_BYTES_REQUIRED/);
  await db.exec("ROLLBACK TO SAVEPOINT test_tamper;RELEASE SAVEPOINT test_tamper;");
  const q="select * from pg_temp.industry_first_day_fixture_input i cross join lateral world_v2.publish_postwar_industry_first_day_source(i.world,$1,$2,i.policy,i.adoption,i.checksums,i.domestic)";
  const rr=new Map();
  for(const site of fdScope.qualified){ const result=await db.query(q,[site.countryId,site.facilityId]);assert.equal(result.rows.length,1);const ref=result.rows[0].source_ref;assert.match(ref,/^INDUSTRY_FIRST_DAY_[A-F0-9]{64}$/);assert.match(result.rows[0].source_sha256,/^[a-f0-9]{64}$/);assert.ok(!rr.has(ref));rr.set(ref,site);}
  const duplicateFirstDay=await db.query(q,[row1.countryId,row1.facilityId]);assert.equal(duplicateFirstDay.rows.length,1);assert.ok(rr.has(duplicateFirstDay.rows[0].source_ref));
  await db.exec("COMMIT;SET SESSION AUTHORIZATION supabase_admin;SET SESSION AUTHORIZATION postgres;BEGIN;GRANT world_v2_industry_source_owner TO postgres WITH ADMIN FALSE,INHERIT FALSE,SET TRUE GRANTED BY postgres;SET LOCAL ROLE world_v2_industry_source_owner;");
  await db.query("select set_config('econmind.industry_source_world',$1,true)",[world]);
  const rr2=await db.query("select country_id,facility_id,source_ref,source_text,source_sha256 from world_v2.postwar_industry_first_day_source where world_id=$1",[world]);
  assert.equal(rr2.rows.length,21);let zero=0;
  for(const item of rr2.rows){const site=rr.get(item.source_ref);assert.ok(site);assert.equal(item.country_id,site.countryId);assert.equal(item.facility_id,site.facilityId);assert.equal(createHash('sha256').update(item.source_text).digest('hex'),item.source_sha256);const d=JSON.parse(item.source_text);assert.equal(d.classification,'ADOPTED_OPENING_RULE_SOURCE_NOT_EXECUTION_OR_COMMIT_AUTHORITY');assert.equal(d.domesticAccess.id,site.domesticAccessId);if(d.domesticAccess.distanceKmEstimate===0)zero++;assert.ok(Object.entries(d.execution).filter(([k])=>k!=='classification').every(([,v])=>v===null));}
  assert.equal(zero,1);
  await db.exec("RESET ROLE;REVOKE world_v2_industry_source_owner FROM postgres GRANTED BY postgres;COMMIT;");
  assert.equal((await db.query("select to_regclass('pg_temp.industry_first_day_fixture_input') as relation")).rows[0].relation,null);
  assert.deepEqual(await fxGraph(),installed);
  console.log('ACTUAL_FIRST_DAY_21_SOURCES_DISPOSABLE_PASS',JSON.stringify({eligible:rr2.rows.length,unqualifiedCountries:49,zeroDistancePreserved:zero,noExecution:true,duplicateNoNewRows:true,roleRestore:true}));

`;
const anchor = "  await db.exec(review);";
if (w.split(anchor).length !== 2) throw Error("anchor");

const bootstrap =
  "    'CREATE ROLE fixture_super SUPERUSER LOGIN;SET SESSION AUTHORIZATION fixture_super;ALTER ROLE postgres RENAME TO supabase_admin;SET SESSION AUTHORIZATION supabase_admin;',";
assert.equal(w.split(bootstrap).length, 2);
const dbAnchor = "const db = new PGlite();";
assert.equal(w.split(dbAnchor).length, 2);
const native = `assert.deepEqual(pg.types.getTypeParser(1034)('{world_v2_industry_source_owner=X/world_v2_industry_source_owner}'),['world_v2_industry_source_owner=X/world_v2_industry_source_owner']);
assert.deepEqual(pg.types.getTypeParser(1034)('{=X/world_v2_industry_source_owner}'),['=X/world_v2_industry_source_owner']);
const client=new Client({host:'127.0.0.1',port:55489,database:'postgres',user:'supabase_admin',password:'disposable-industry-compact-fixture-password',statement_timeout:25000});
await client.connect();
const p=(await client.query("select current_setting('cluster_name') cluster,current_setting('server_version_num') version,session_user,host(inet_server_addr()) ip,inet_server_port() port,current_database() db,pg_is_in_recovery() recovery")).rows[0];
assert.equal(p.cluster,'econmind_industry_compact_disposable_fixture');assert.equal(p.session_user,'supabase_admin');assert.equal(p.ip,'127.0.0.1');assert.equal(p.port,55489);assert.equal(p.db,'postgres');assert.equal(p.recovery,false);assert.match(p.version,/^17[0-9]{4}$/);
assert.equal(Number((await client.query("select count(*) n from pg_namespace where nspname='world_v2'")).rows[0].n),0);
const db={exec:s=>client.query(s),query:(s,v)=>client.query(s,v),close:()=>client.end()};`;
const body = w
  .replace(
    "import { PGlite } from '@electric-sql/pglite';",
    "import pg from " +
      JSON.stringify(pathToFileURL(realpathSync(pgModule)).href) +
      "; const {Client}=pg; pg.types.setTypeParser(1034,pg.types.getTypeParser(1009));",
  )
  .replace(dbAnchor, () => native)
  .replace(bootstrap, "    'SELECT 1;',")
  .replace(anchor, () => anchor + append);
const tmp = path.join(
  root,
  "tests/support/industry-native-compact-disposable-fixture.mjs",
);
writeFileSync(tmp, body, { flag: "wx", mode: 0o600 });
try {
  const out = execFileSync(process.execPath, [tmp], {
    encoding: "utf8",
    env: { ...process.env, SUPABASE_ACCESS_TOKEN: "" },
    timeout: 240000,
  });
  assert.match(
    out,
    /REAL_70_COUNTRY_238_FACILITY_140_DEPOSIT_COMPACT_PG17_PASS/,
  );
  assert.match(out,/ACTUAL_70_COUNTRY_INDUSTRY_REGISTRAR_DISPOSABLE_PASS/);
  if (process.env.C_ORIGINAL_NATIVE_INPUT_DIR) assert.match(out,/C_ORIGINAL_EXACT_NATIVE_PROTECTED_CANDIDATE_PASS industry/);
  if (scopedReviewPath) assert.match(out,/C_EXACT_NATIVE_INDUSTRY_SCOPED_OWNER_READBACK_PASS/);
  assert.match(out,/ACTUAL_FIRST_DAY_21_SOURCES_DISPOSABLE_PASS/);
  console.log(out);
} finally {
  unlinkSync(tmp);
}
