// Actual existing bounded publishers, only isolated PG17 synthetic admissions.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import pg from 'pg';
import {pathToFileURL} from 'node:url';
const {bindCSourceInstall,confirmation,reviewedC}=await import(pathToFileURL(process.env.OS_C_PLAN_MODULE).href);
const {publish,sourceManifestSha,renderPublication,approvedPublicationPlan}=await import(pathToFileURL(process.env.OS_C_PUBLICATION_MODULE).href);
const {canonical}=await import(new URL('./season1-dual-admin-atomic-import.mjs',pathToFileURL(process.env.OS_C_PUBLICATION_MODULE)).href);
const {action:legacyAction,refs:legacyRefs,renderLegacySourcePlan}=await import(pathToFileURL(process.env.OS_LEGACY_PLAN_MODULE).href);
const {RECOVERY}=await import(new URL('./season1-dual-admin-recovery.mjs',pathToFileURL(process.env.OS_C_PLAN_MODULE)).href);
const {deriveOpeningCompactIndexes}=await import(pathToFileURL(process.env.FIXTURE_LEGACY_DERIVE_PATH).href);
import { renderProtectedCSourceReview } from '../../database/proposals/helpers/wrap-reviewed-c-source.mjs';
import { renderFinanceSocialCapacityCompatible } from '../../database/proposals/helpers/render-finance-social-capacity-compatible.mjs';
import { renderPostwarFinanceSocialChunked } from '../../database/proposals/helpers/render-postwar-finance-social-chunked.mjs';
import { renderPostwarSocialStartupChunked } from '../../database/proposals/helpers/render-postwar-social-startup-chunked.mjs';
const host = '127.0.0.1',
  port = Number(process.env.FIXTURE_PORT),
  password = 'disposable-finance-social-fixture';
assert.equal(port, 55510);
const hash = (x) => createHash('sha256').update(x).digest('hex');
const docs = JSON.parse(
  fs.readFileSync(process.env.FIN_SOC_FIXTURE_COUNTRY_FILE, 'utf8'),
);
assert.equal(docs.length, 70);
const manifest = JSON.parse(
  fs.readFileSync(
    new URL(
      '../../config/postwar-genesis/finance-social-source-manifest.beneficial-child.v1.json',
      import.meta.url,
    ),
    'utf8',
  ),
);
for (const q of docs)
  assert.equal(
    hash(q.derivedText),
    manifest.countries.find((c) => c.countryId === q.countryId).derivedSha256,
  );
const world = manifest.worldId,
  seed = manifest.seedId,
  fp = manifest.seedFingerprint,
  digest = manifest.canonicalSeedSha256;
const replay =
  '{"domainRegistryVersion":"world-v2-registry-1","engineVersion":"world-v2-engine-foundation-1","eventSchemaVersion":"event-v1","modelVersion":"world-v2-foundation-1","numericPolicyVersion":"world-decimal-exact-or-reject-1","reducerRegistryVersion":"v07-reducer-registry-1","replaySchemaVersion":"replay-v1","worldSchemaVersion":"world-v2-schema-1"}';
const replaySha = hash(replay);
assert.equal(
  replaySha,
  'bf881d8b9a0b0be24366148b669ebe08674154a229a1415be5d7b4ae1b7576cc',
);
const sessions = [];
async function open(user) {
  const c = new pg.Client({
    host,
    port,
    user,
    password,
    database: 'postgres',
    statement_timeout: 15000,
  });
  await c.connect();
  sessions.push(c);
  return c;
}
const root = await open('supabase_admin');
try {
  const check = (
    await root.query(
      "select current_setting('cluster_name') cluster,host(inet_server_addr()) host,version() version",
    )
  ).rows[0];
  assert.equal(check.cluster, 'econmind_protected_c_target_guard_disposable');
  assert.equal(check.host, host);
  assert.match(check.version, /PostgreSQL 17\./);
  await root.query(`create role postgres login noinherit createrole createdb bypassrls password 'disposable-finance-social-fixture';grant create on database postgres to postgres;
 create role anon;create role authenticated;create role service_role;
 create role world_v2_finance_budget_source_owner nologin;create role world_v2_finance_budget_source_publisher nologin;create role world_v2_finance_budget_source_reader nologin;
 create role world_v2_social_source_owner nologin;create role world_v2_social_source_publisher nologin;create role world_v2_social_source_reader nologin;
 grant world_v2_finance_budget_source_owner,world_v2_social_source_owner to postgres with admin option;
 grant world_v2_finance_budget_source_owner,world_v2_social_source_owner to postgres with inherit true;
 create role fixture_finance_publisher login password 'disposable-finance-social-fixture';create role fixture_social_publisher login password 'disposable-finance-social-fixture';create role fixture_finance_reader login password 'disposable-finance-social-fixture';create role fixture_social_reader login password 'disposable-finance-social-fixture';create role fixture_rogue login password 'disposable-finance-social-fixture';
 grant world_v2_finance_budget_source_publisher to fixture_finance_publisher;grant world_v2_social_source_publisher to fixture_social_publisher;grant world_v2_finance_budget_source_reader to fixture_finance_reader;grant world_v2_social_source_reader to fixture_social_reader;`);
  const admin = await open('postgres');
  await admin.query(`create schema world_v2;
 grant usage,create on schema world_v2 to world_v2_finance_budget_source_owner,world_v2_social_source_owner;
 grant usage on schema world_v2 to world_v2_finance_budget_source_publisher,world_v2_finance_budget_source_reader,world_v2_social_source_publisher,world_v2_social_source_reader,fixture_rogue;
 create table world_v2.world_head(world_id text primary key,world_version bigint,event_sequence bigint);
 create table world_v2.opening_seed(world_id text primary key,seed_id text,seed_fingerprint text,payload_storage text,canonical_payload text,replay_binding text,opening_world_version bigint,unique(world_id,seed_fingerprint));
 create table world_v2.opening_seed_payload_manifest(world_id text,seed_fingerprint text,canonical_sha256 text,replay_sha256 text,canonical_bytes bigint,chunk_count int,authorization_manifest_sha256 text,release_manifest_sha256 text,native_run_id bigint);
 create table world_v2.opening_seed_simulation_source(world_id text,seed_fingerprint text,authorization_manifest_sha256 text,release_manifest_sha256 text,native_run_id bigint,rows_jsonl text);
 create table world_v2.runtime_opening_admission(world_id text primary key,admission_ref text unique,seed_id text,seed_fingerprint text,model_version text,replay_binding text,admitted_at_real timestamptz,authorization_kind text);
 create table world_v2.runtime_admission_publication_permit(authorization_id text primary key,authorization_sha256 text,world_id text,seed_id text,seed_fingerprint text,model_version text,replay_binding text,source_bundle_sha256 text,valid_from timestamptz,valid_until timestamptz,authorization_kind text);
 create table world_v2.runtime_admission_publication_revocation(authorization_id text);
 create function world_v2.reject_authoritative_history_mutation() returns trigger language plpgsql as $$begin raise exception 'immutable fixture' using errcode='55000';end$$;
 create trigger opening_seed_is_immutable before update or delete on world_v2.opening_seed for each row execute function world_v2.reject_authoritative_history_mutation();
 create trigger opening_simulation_immutable before update or delete on world_v2.opening_seed_simulation_source for each row execute function world_v2.reject_authoritative_history_mutation();
 create trigger opening_simulation_no_truncate before truncate on world_v2.opening_seed_simulation_source for each statement execute function world_v2.reject_authoritative_history_mutation();
 create trigger opening_seed_payload_manifest_no_truncate before truncate on world_v2.opening_seed_payload_manifest for each statement execute function world_v2.reject_authoritative_history_mutation();
 create trigger opening_seed_payload_manifest_immutable before update or delete on world_v2.opening_seed_payload_manifest for each row execute function world_v2.reject_authoritative_history_mutation();
 alter table world_v2.opening_seed_payload_manifest enable row level security;
 alter table world_v2.opening_seed_payload_manifest force row level security;
 revoke all on world_v2.opening_seed_payload_manifest from public,anon,authenticated,service_role;
 grant select on world_v2.world_head,world_v2.opening_seed,world_v2.runtime_opening_admission,world_v2.runtime_admission_publication_permit,world_v2.runtime_admission_publication_revocation to world_v2_finance_budget_source_owner;
 grant update(world_version) on world_v2.world_head to world_v2_finance_budget_source_owner;
 grant update(authorization_id) on world_v2.runtime_admission_publication_permit to world_v2_finance_budget_source_owner;
 grant select on world_v2.world_head,world_v2.opening_seed,world_v2.runtime_opening_admission,world_v2.runtime_admission_publication_permit,world_v2.runtime_admission_publication_revocation to world_v2_social_source_owner;
 grant update(world_version) on world_v2.world_head to world_v2_social_source_owner;
 grant update(seed_id) on world_v2.runtime_opening_admission to world_v2_social_source_owner;
 grant update(authorization_id) on world_v2.runtime_admission_publication_permit to world_v2_social_source_owner;`);
  // Exact table definitions from the existing source proposals, isolated owner.
  const capacitySql = fs.readFileSync(
    new URL(
      '../../database/proposals/finance-budget-capacity-source.sql',
      import.meta.url,
    ),
    'utf8',
  );
  const mixedSql = fs.readFileSync(
    new URL(
      '../../database/proposals/finance-budget-mixed-source.sql',
      import.meta.url,
    ),
    'utf8',
  );
  const socialSql = fs.readFileSync(
    new URL(
      '../../database/proposals/social-operating-custody.sql',
      import.meta.url,
    ),
    'utf8',
  );
  function definitions(source, first, end) {
    const a = source.indexOf(first),
      b = source.indexOf(end, a);
    assert(a >= 0 && b > a);
    return source.slice(a, b);
  }
  await admin.query(
    definitions(
      capacitySql,
      'create table world_v2.finance_budget_capacity_original(',
      'alter table world_v2.finance_budget_capacity_original',
    ),
  );
  await admin.query(
    definitions(
      mixedSql,
      'create table world_v2.finance_budget_mixed_social_original(',
      'alter table world_v2.finance_budget_mixed_social_original',
    ),
  );
  await admin.query(
    definitions(
      socialSql,
      'create table world_v2.social_operating_source_registration(',
      'alter table world_v2.social_operating_source_registration',
    ),
  );
  for (const [table, owner] of [
    [
      'finance_budget_capacity_original',
      'world_v2_finance_budget_source_owner',
    ],
    [
      'finance_budget_capacity_revocation',
      'world_v2_finance_budget_source_owner',
    ],
    [
      'finance_budget_mixed_social_original',
      'world_v2_finance_budget_source_owner',
    ],
    ['social_operating_source_registration', 'world_v2_social_source_owner'],
    ['social_operating_source_revocation', 'world_v2_social_source_owner'],
  ]) {
    await admin.query(
      `alter table world_v2.${table} owner to ${owner};revoke all on world_v2.${table} from public;`,
    );
  }
  await admin.query(
    definitions(
      socialSql,
      'create function world_v2.social_source_admission(',
      'create function world_v2.register_social_operating_source(',
    ),
  );
  await admin.query(
    definitions(
      socialSql,
      'create function world_v2.lock_social_operating_source(',
      '-- Fixed lock-read only.',
    ),
  );
  await admin.query(
    'revoke all on function world_v2.social_source_admission(text),world_v2.lock_social_operating_source(text,text) from public;grant execute on function world_v2.lock_social_operating_source(text,text) to world_v2_social_source_reader',
  );
  const originalStartup = fs.readFileSync(
    new URL(
      '../../database/proposals/postwar-social-startup-seed-header.sql',
      import.meta.url,
    ),
    'utf8',
  );
  await admin.query(originalStartup);
  // Temporary fixture install scope for the following original Finance/Social DDL.
  await admin.query(
    'grant create on schema world_v2 to world_v2_social_source_owner',
  );
  const canonicalSql = fs
    .readFileSync(
      new URL(
        '../../database/migrations/artifacts/0009_world_v2_posting_payload_integrity.sql',
        import.meta.url,
      ),
      'utf8',
    )
    .split('create or replace function world_v2.authoritative_sha256')[0];
  await admin.query(canonicalSql);
  const a = '1'.repeat(64),
    rel = '2'.repeat(64),
    pn = '3'.repeat(64),
    bundle = '4'.repeat(64);
  const permit = 'ADMISSION_' + pn.toUpperCase();
  await admin.query('insert into world_v2.world_head values($1,0,0)', [world]);
  await admin.query(
    "insert into world_v2.opening_seed values($1,$2,$3,'CHUNKED',null,$4,0)",
    [world, seed, fp, replay],
  );
  const actual490=fs.readFileSync(process.env.FIXTURE_490_FILE,'utf8');
  assert.equal(hash(actual490),'8c2e002caeab7a59c866e653f29be039bbbd78e2b6f9911658db82c9c39c86ee');
  await admin.query(
    'insert into world_v2.opening_seed_simulation_source values($1,$2,$3,$4,10,$5)',
    [world, fp, a, rel, actual490],
  );
  await admin.query(
    "insert into world_v2.runtime_opening_admission values($1,$2,$3,$4,'world-v2-foundation-1',$5,clock_timestamp(),'DUAL_ADMIN_NATIVE')",
    [world, permit, seed, fp, replay],
  );
  await admin.query(
    "insert into world_v2.runtime_admission_publication_permit values('TEST_AUTH',$1,$2,$3,$4,'world-v2-foundation-1',$5,$6,clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 hour','DUAL_ADMIN_NATIVE')",
    [pn, world, seed, fp, replay, bundle],
  );
  const source = fs.readFileSync(
      new URL(
        '../../database/proposals/postwar-finance-social-source-publication.sql',
        import.meta.url,
      ),
      'utf8',
    ),
    helper = fs.readFileSync(
      new URL(
        '../../database/proposals/postwar-finance-social-chunked-opening-header.sql',
        import.meta.url,
      ),
      'utf8',
    );
  const finance = await open('fixture_finance_publisher'),
    social = await open('fixture_social_publisher'),
    reader = await open('fixture_finance_reader'),
    socialReader = await open('fixture_social_reader'),
    rogue = await open('fixture_rogue');
  await socialReader.query('set role world_v2_social_source_reader');
  const pFinance =
      'select * from world_v2.publish_postwar_finance_source_bounded($1)',
    pSocial =
      'select * from world_v2.publish_postwar_social_source_bounded($1)';
  // Exact original source: this test ONLY demonstrates NULL three-valued
  // logic, without making a real source or committing any publication.
  await admin.query(source);
  await social.query('begin');
  assert.equal(
    (await social.query(pSocial, [docs[0].derivedText])).rows.length,
    1,
  );
  await social.query('rollback');
  console.log('TEST_ONLY_ORIGINAL_NULL_RAW_SHA_BYPASS_REPRODUCED');
  // Replace only this owned disposable fixture's three original functions.
  await admin.query(
    'drop function world_v2.publish_postwar_social_source_bounded(text);drop function world_v2.publish_postwar_finance_source_bounded(text);drop function world_v2.verify_postwar_finance_social_publication(text,text)',
  );
  await admin.query(renderPostwarFinanceSocialChunked(source, helper));
  await admin.query(
    'revoke create on schema world_v2 from world_v2_finance_budget_source_owner,world_v2_social_source_owner',
  );
  await root.query(
    'grant world_v2_finance_budget_source_owner,world_v2_social_source_owner to postgres with inherit false',
  );
  // Missing manifest cannot produce a legitimate source.
  await assert.rejects(social.query(pSocial, [docs[0].derivedText]));
  await admin.query(
    'insert into world_v2.opening_seed_payload_manifest values($1,$2,$3,$4,125315740,60,$5,$6,10)',
    [world, fp, digest, replaySha, a, rel],
  );
  const tampered = {
    ...JSON.parse(docs[0].derivedText),
    canonicalSeedSha256: '0'.repeat(64),
  };
  await assert.rejects(finance.query(pFinance, [JSON.stringify(tampered)]), {
    code: '23514',
  });
  // Actual #260 capsule publisher, with only its admission helper mocked by
  // this isolated fixture's already-bound synthetic admission and manifest.
  const bSql = fs.readFileSync(process.env.B_CAPSULE_SOURCE_FILE, 'utf8'),
    caps = JSON.parse(fs.readFileSync(process.env.B_CAPSULES_FILE, 'utf8'));
  const compatPins = fs.readFileSync(
    new URL(
      '../../config/postwar-genesis/world-bc-capacity-codec-pins.v1.json',
      import.meta.url,
    ),
    'utf8',
  );
  const pin = JSON.parse(compatPins);
  assert.equal(hash(bSql), pin.bCapacitySqlSha256);
  assert.equal(pin.countries.length, 70);
  await root.query(
    'grant world_v2_finance_budget_source_owner to postgres with inherit true',
  );
  await admin.query(`create function world_v2.season1_lock_native_capacity_admission(p_admission text)returns jsonb language sql security definer set search_path=pg_catalog as $$select jsonb_build_object('worldId',a.world_id,'seedId',a.seed_id,'seedFingerprint',a.seed_fingerprint,'admissionRef',a.admission_ref,'modelVersion',a.model_version,'canonicalSeedSha256',m.canonical_sha256)from world_v2.runtime_opening_admission a join world_v2.opening_seed_payload_manifest m using(world_id,seed_fingerprint)where a.admission_ref=p_admission$$;
  revoke all on function world_v2.season1_lock_native_capacity_admission(text) from public;grant execute on function world_v2.season1_lock_native_capacity_admission(text) to world_v2_finance_budget_source_owner;`);
  await admin.query(bSql);
  await root.query(
    'grant world_v2_finance_budget_source_owner to postgres with inherit false',
  );
  const nativeWrite =
    'select world_v2.publish_season1_finance_capacity_capsule($1,$2,$3) as receipt';
  const legacyProof = [];
  for (let j = 0; j < 70; j++) {
    const rec = pin.countries[j],
      capText = caps[rec.countryId],
      cap = JSON.parse(capText);
    assert.equal(hash(capText), rec.capsuleSha256);
    const derived = JSON.parse(docs[j].derivedText).capacity;
    assert.equal(
      derived.openingFunding.recordsSha256,
      rec.canonicalFundingSha256,
    );
    const hashRow = (
      await admin.query(
        "select encode(sha256(convert_to($1::jsonb::text,'UTF8')),'hex') as h",
        [
          JSON.stringify(
            cap.funding
              .slice()
              .sort((a, b) => a.fundingId.localeCompare(b.fundingId)),
          ),
        ],
      )
    ).rows[0];
    assert.equal('sha256:' + hashRow.h, rec.postgresFundingSha256);
    const receipt = (
      await finance.query(nativeWrite, [rec.countryId, permit, capText])
    ).rows[0].receipt;
    legacyProof.push(receipt);
  }
  await admin.query('set role world_v2_finance_budget_source_owner');
  const before = (
    await admin.query(
      'select * from world_v2.finance_budget_capacity_original order by country_id',
    )
  ).rows;
  assert.equal(before.length, 70);
  assert.equal(
    (
      await admin.query(
        'select count(*)::int n from world_v2.finance_budget_mixed_social_original',
      )
    ).rows[0].n,
    0,
  );
  for (let j = 0; j < 70; j++) {
    assert.equal(before[j].source_sha256, legacyProof[j]);
    assert.equal(hash(before[j].source_text), legacyProof[j]);
  }
  await admin.query('reset role');
  await assert.rejects(finance.query(pFinance, [docs[0].derivedText]), {
    code: '23514',
  });
  console.log(
    'TEST_ONLY_NATIVE_B_C_ORIGINAL_IMMUTABLE_CAPACITY_CODEC_CONFLICT_REPRODUCED',
  );
  await root.query(
    'grant world_v2_finance_budget_source_owner,world_v2_social_source_owner to postgres with inherit true',
  );
  await admin.query(
    'drop function world_v2.publish_postwar_finance_source_bounded(text);drop function world_v2.publish_postwar_social_source_bounded(text);drop function world_v2.verify_postwar_finance_social_publication(text,text);drop function world_v2.finance_social_exact_chunked_opening_sha(text,text);drop table world_v2.finance_budget_mixed_social_original',
  );
  await root.query(
    'grant world_v2_finance_budget_source_owner,world_v2_social_source_owner to postgres with inherit false,set true',
  );
  const bridge = renderFinanceSocialCapacityCompatible(
    source,
    helper,
    compatPins,
  );
  assert.throws(
    () => renderProtectedCSourceReview('273-278-finance-social', bridge + ' '),
    /EXACT_REVIEWED_C_SOURCE_SHA_REQUIRED/,
  );
  const wrapped = renderProtectedCSourceReview(
    '273-278-finance-social',
    bridge,
  );
  await assert.rejects(
    admin.query(wrapped),
    /C_SOURCE_PROTECTED_BASELINE_OWNER_DRIFT/,
  );
  await admin.query('rollback');
  await root.query(
    'grant world_v2_finance_budget_source_owner,world_v2_social_source_owner to postgres with inherit false,set false',
  );
  const edges = async () =>
    (
      await admin.query(
        "select r.rolname,g.rolname grantor,m.admin_option,m.set_option,m.inherit_option from pg_auth_members m join pg_roles r on r.oid=m.roleid join pg_roles g on g.oid=m.grantor where m.member='postgres'::regrole and r.rolname in('world_v2_finance_budget_source_owner','world_v2_social_source_owner') order by r.rolname,g.rolname",
      )
    ).rows;
  const baseline = await edges();
  assert.equal(baseline.length, 2);
  assert.ok(
    baseline.every(
      (x) =>
        x.grantor === 'supabase_admin' &&
        x.admin_option &&
        !x.set_option &&
        !x.inherit_option,
    ),
  );
  // Exact source-bound OS guard must refuse a disposable target before any
  // source function DDL, even with the correct source owner graph.
  await root.query('grant execute on function pg_control_system() to postgres');
  await admin.query(`create table if not exists world_v2.world_writer_lease(world_id text);
  create table if not exists world_v2.command_submission(world_id text);
  create table if not exists world_v2.authoritative_event(world_id text);
  create table if not exists world_v2.runtime_read_seat(world_id text);`);
  const preview={schemaVersion:'season1-native-c-source-install-v1',purpose:confirmation,sourceKind:reviewedC.sourceKind,worldReviewHead:reviewedC.worldReviewHead,wrappedSqlSha256:reviewedC.wrappedSqlSha256,osCommit:'1'.repeat(40),worldCommit:'2'.repeat(40),sourceNativeRunId:'10',admissionNativeRunId:'100',financeNativeRunId:'101',sourceAuthorizationSha256:'1'.repeat(64),admissionManifestSha256:'3'.repeat(64),financeManifestSha256:'4'.repeat(64),capacityDigest:'5'.repeat(64),protection:'6'.repeat(64),admissionRef:permit,expiresAt:new Date(Date.now()+300000).toISOString()};
  const bound=bindCSourceInstall(wrapped,preview);
  await assert.rejects(admin.query(bound),/NATIVE_C_SOURCE_ACTUAL_H0_REQUIRED/);
  await admin.query('rollback');
  assert.deepEqual(await edges(),baseline);
  assert.equal((await admin.query("select to_regprocedure('world_v2.publish_postwar_finance_source_bounded(text)') is null absent")).rows[0].absent,true);
  console.log('TEST_ONLY_OS_C_BOUND_PRODUCTION_TARGET_REFUSES_DISPOSABLE_ROLLBACK_GRAPH_NO_SOURCE_DDL_PASS');
  // Positive fixture-only validation: use actual A raw490 and compact
  // originals, exact legacy guard, exact B 70 rows. Replace the single
  // production target literal only in this disposable native fixture;
  // there is no production code override.
  await admin.query('alter table world_v2.opening_seed_payload_manifest add unique(world_id)');
  await admin.query(fs.readFileSync(new URL('../../database/proposals/chunked-opening-compact-indexes.sql',import.meta.url),'utf8'));
  const seedOriginal=JSON.parse(fs.readFileSync(process.env.FIXTURE_CHILD_SEED,'utf8'));
  const {fingerprint:actualFp,...seedIntent}=seedOriginal;
  assert.equal(actualFp,fp);
  const derivedIndexes=deriveOpeningCompactIndexes({seed:JSON.stringify(seedIntent),replay:JSON.stringify(seedOriginal.replayBinding)},{canonicalSha256:digest,replaySha256:replaySha,seedFingerprint:fp,countryCount:70});
  for(const [kind,field] of [['FINANCE_COUNTRY_IDENTITY','finance'],['SOCIAL_REGISTRATION','social'],['INVENTORY_BATCH_IDS','inventory']]){
    const raw=derivedIndexes.derivatives[field],v=JSON.parse(raw);
    const rows=field==='finance'?v.countries.map(x=>[x.countryId,x.governmentEntityId,x.currency]):field==='social'?v.countryIds.map(x=>[x,v.sourceId,v.sourcePayloadHash]):v.batchIds.map(x=>[x]);
    await admin.query('insert into world_v2.opening_seed_derivative_manifest values($1,$2,$3,$4,$5,$6,$7)',[world,kind,digest,hash(raw),rows.length,raw,JSON.stringify(rows)]);
    for(const row of rows){if(field==='finance')await admin.query('insert into world_v2.opening_finance_identity_index(world_id,country_id,government_entity_id,currency) values($1,$2,$3,$4)',[world,...row]);else if(field==='social')await admin.query('insert into world_v2.opening_social_registration_index(world_id,country_id,source_id,source_payload_hash) values($1,$2,$3,$4)',[world,...row]);else await admin.query('insert into world_v2.opening_inventory_batch_index(world_id,batch_id) values($1,$2)',[world,...row]);}
  }
  const readers=fs.readFileSync(process.env.FIXTURE_LEGACY_READERS,'utf8'),legacyGuard=fs.readFileSync(process.env.FIXTURE_LEGACY_GUARD,'utf8');
  assert.equal(hash(readers),'df8af432b87d3fccc40727123dd4db0332c663f24f88ee03b9156b7289f80132');assert.equal(hash(legacyGuard),'8992f7b93e9023c7af34c9a402c693222d4311d7be4e41d5b7f3109f6aacf5b7');
  // The real A release installed all three deny-only preactivation
  // triggers. Establish the exact old public bodies and ACL in this fixture.
  await root.query('create role world_v2_postwar_projection_owner nologin');
  await root.query('create table world_v2.postwar_office_projection_document(world_id text);alter table world_v2.postwar_office_projection_document owner to world_v2_postwar_projection_owner');
  const fOriginal=fs.readFileSync(new URL('../../database/proposals/finance-budget-custody.sql',import.meta.url),'utf8');
  const immutable=fOriginal.match(/create function world_v2\.finance_budget_original_immutable\(\)[^\n]+/)[0];
  await admin.query(immutable);await admin.query('revoke all on function world_v2.finance_budget_original_immutable() from public');
  await admin.query(definitions(fOriginal,'create table world_v2.finance_budget_policy_original(','alter table world_v2.finance_budget_policy_original'));
  await root.query('alter table world_v2.finance_budget_policy_original owner to world_v2_finance_budget_source_owner;alter table world_v2.finance_budget_policy_revocation owner to world_v2_finance_budget_source_owner;revoke all on world_v2.finance_budget_policy_original,world_v2.finance_budget_policy_revocation from public');
  for(const [src,name,args,owner,publisher] of [[fOriginal,'publish_finance_budget_policy','text,text,text,text,text,text','world_v2_finance_budget_source_owner','world_v2_finance_budget_source_publisher'],[socialSql,'register_social_operating_source','text,text','world_v2_social_source_owner','world_v2_social_source_publisher'],[socialSql,'register_social_operating_source_world','text','world_v2_social_source_owner','world_v2_social_source_publisher']]){
   const a=src.indexOf('create function world_v2.'+name+'('),b=src.indexOf('$$',a),e=src.indexOf('$$;',b+2);assert.ok(a>=0&&b>a&&e>b);
   await admin.query(src.slice(a,e+3));await root.query("alter function world_v2."+name+"("+args+") owner to "+owner+";revoke all on function world_v2."+name+"("+args+") from public;grant execute on function world_v2."+name+"("+args+") to "+publisher);
  }
  const preactivation=fs.readFileSync(process.env.FIXTURE_PREACTIVATION_SQL,'utf8');
  await root.query(preactivation);await root.query('alter function world_v2.reject_unconverted_chunked_publication() owner to postgres');
  const legacyManifest={schemaVersion:'season1-native-legacy-finance-social-v1',purpose:legacyAction,osCommit:'1'.repeat(40),worldCommit:'2'.repeat(40),reviewHead:legacyRefs[279],sourceNativeRunId:'10',sourceAuthorizationSha256:'1'.repeat(64),planSqlSha256:'5'.repeat(64),protection:'6'.repeat(64),expiresAt:new Date(Date.now()+300000).toISOString()};
  const legacySql=await renderLegacySourcePlan(process.env.LEGACY_REVIEW_ROOT,legacyManifest);
  await assert.rejects(admin.query(legacySql),/NATIVE_LEGACY_EXACT_A_H0_COMPACT_REQUIRED/);await admin.query('rollback');assert.deepEqual(await edges(),baseline);
  const legacyTarget=(await admin.query("select encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),(select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex') target from pg_control_system()")).rows[0].target;
  assert.equal(legacySql.split(RECOVERY.target).length,3);
  const localLegacy=legacySql.replaceAll(RECOVERY.target,legacyTarget);
  await admin.query(localLegacy);
  const t=(await admin.query("select tgname,tgfoid::regprocedure::text f from pg_trigger where tgname like 'aa_chunked_%' order by tgname,tgrelid")).rows;
  assert.equal(t.filter(x=>x.tgname==='aa_chunked_legacy_guard').length,2);
  assert.equal(t.filter(x=>x.tgname==='aa_chunked_projection_preactivation_guard').length,1);
  assert.equal(t.filter(x=>x.tgname==='aa_chunked_finance_policy_preactivation_guard'||x.tgname==='aa_chunked_social_registration_preactivation_guard').length,0);
  console.log('TEST_ONLY_NATIVE_LEGACY_EXACT_A_COMPACT_PUBLIC_BODIES_TWO_ATOMIC_TRIGGER_REPLACEMENTS_PROJECTION_HOLD_PRESERVED_PASS');
  assert.deepEqual(await edges(),baseline);
  const target=(await admin.query("select encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),(select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex') target from pg_control_system()")).rows[0].target;
  assert.notEqual(target,RECOVERY.target);
  const capDigest=(await admin.query("select encode(sha256(convert_to($1::jsonb::text,'UTF8')),'hex') h",[JSON.stringify(before.map(row=>[row.country_id,row.source_sha256]))])).rows[0].h;
  const fixtureBound=(p)=>{const sql=bindCSourceInstall(wrapped,p);assert.equal(sql.split(RECOVERY.target).length,2);return sql.replace(RECOVERY.target,()=>target);};
  await assert.rejects(admin.query(fixtureBound(preview)),/NATIVE_C_SOURCE_EXACT_EXISTING_B_CAPACITY_REQUIRED/);await admin.query('rollback');
  assert.deepEqual(await edges(),baseline);
  // A same-named but widened legacy function must not pass the C guard.
  await admin.query('begin;grant execute on function world_v2.guard_chunked_legacy_source_publication() to anon');
  await assert.rejects(admin.query(fixtureBound({...preview,capacityDigest:capDigest})),/NATIVE_C_SOURCE_FRESH_CATALOG_OR_GUARD_REQUIRED/);
  await admin.query('rollback');assert.deepEqual(await edges(),baseline);
  assert.equal((await admin.query("select to_regclass('world_v2.finance_budget_mixed_social_original') is null absent")).rows[0].absent,true);
  await admin.query(fixtureBound({...preview,capacityDigest:capDigest}));
  assert.equal((await admin.query("select to_regclass('world_v2.finance_budget_mixed_social_original') is not null installed")).rows[0].installed,true);
  console.log('TEST_ONLY_OS_C_BOUND_ACTUAL_A_B_LEGACY_GUARD_NATIVE_POSITIVE_POSTREADBACK_PASS');
  await social.query('set role world_v2_social_source_publisher');
  assert.deepEqual(await edges(), baseline);
  const priv = (
    await admin.query(
      "select has_schema_privilege('world_v2_finance_budget_source_owner','world_v2','CREATE') f,has_schema_privilege('world_v2_social_source_owner','world_v2','CREATE') s",
    )
  ).rows[0];
  assert.deepEqual(priv, { f: false, s: false });
  console.log(
    'TEST_ONLY_PROTECTED_C_SOURCE_EXACT_OWNER_EDGES_RESTORED_NO_ROLE_CREATE_OR_ACL_DRIFT_PASS',
  );
  // Grant only the synthetic pre-existing ADMIN-only publisher edges.
  await root.query('grant world_v2_finance_budget_source_publisher,world_v2_social_source_publisher to postgres with admin true,inherit false,set false');
  const allEdges=async()=> (await admin.query("select r.rolname,g.rolname grantor,m.admin_option,m.set_option,m.inherit_option from pg_auth_members m join pg_roles r on r.oid=m.roleid join pg_roles g on g.oid=m.grantor where m.member='postgres'::regrole and r.rolname in('world_v2_finance_budget_source_owner','world_v2_social_source_owner','world_v2_finance_budget_source_publisher','world_v2_social_source_publisher') order by r.rolname,g.rolname")).rows;
  const fourBaseline=await allEdges();assert.equal(fourBaseline.length,4);
  const rawManifest=fs.readFileSync(new URL('../../config/postwar-genesis/finance-social-source-manifest.beneficial-child.v1.json',import.meta.url),'utf8');
  const pubManifest={...preview,schemaVersion:'season1-native-c-source-publication-v1',purpose:publish,capacityDigest:capDigest,cInstallNativeRunId:'102',cInstallManifestSha256:'7'.repeat(64),sourceManifestSha256:sourceManifestSha,planSha256:'8'.repeat(64)};
  const plan=renderPublication(rawManifest,docs,pubManifest);
  assert.equal(plan.transactions.length,70);
  const sealed={...pubManifest,planSha256:hash(canonical(plan))};assert.deepEqual(approvedPublicationPlan(rawManifest,docs,sealed),plan);
  await assert.rejects(async()=>approvedPublicationPlan(rawManifest,[{...docs[0],derivedText:docs[0].derivedText+' '},...docs.slice(1)],sealed),/EXACT_COUNTRY/);
  await assert.rejects(admin.query(plan.transactions[0].sql),/NATIVE_C_SOURCE_ACTUAL_H0_REQUIRED/);
  await admin.query('rollback');assert.deepEqual(await allEdges(),fourBaseline);
  const localSql=part=>{assert.equal(part.sql.split(RECOVERY.target).length,3);return part.sql.replaceAll(RECOVERY.target,target);};
  await assert.rejects(admin.query(localSql(plan.transactions[1])),/NATIVE_C_PUBLICATION_PARTIAL_RECONCILE/);
  await admin.query('rollback');assert.deepEqual(await allEdges(),fourBaseline);
  for(const part of plan.transactions){
    await admin.query(localSql(part));assert.deepEqual(await allEdges(),fourBaseline);
  }
  await assert.rejects(admin.query(plan.readback),/NATIVE_C_SOURCE_ACTUAL_H0_REQUIRED/);await admin.query('rollback');
  assert.equal(plan.readback.split(RECOVERY.target).length,2);await admin.query(plan.readback.replace(RECOVERY.target,target));assert.deepEqual(await allEdges(),fourBaseline);
  await assert.rejects(admin.query(localSql(plan.transactions[0])),/NATIVE_C_PUBLICATION_PARTIAL_RECONCILE/);
  await admin.query('rollback');assert.deepEqual(await allEdges(),fourBaseline);
  console.log('TEST_ONLY_OS_C_PUBLICATION_NATIVE_ALL70_SCOPE_AND_REGISTRATION_EXACT_B_UNCHANGED_FOUR_EDGES_RESTORED_NO_START_PASS');
  await root.query(
    'grant world_v2_finance_budget_source_owner,world_v2_social_source_owner to postgres with inherit false,set true',
  );
  const fRows = [],
    sRows = [];
  for (const doc of docs) {
    const f = (await finance.query(pFinance, [doc.derivedText])).rows,
      sr = (await social.query(pSocial, [doc.derivedText])).rows;
    assert.equal(f.length, 1);
    assert.equal(sr.length, 1);
    fRows.push(f[0]);
    sRows.push(sr[0]);
  }
  assert.equal(new Set(fRows.map((x) => x.source_ref)).size, 70);
  assert.equal(new Set(sRows.map((x) => x.source_ref)).size, 70);
  assert.deepEqual(
    (await finance.query(pFinance, [docs[0].derivedText])).rows,
    [fRows[0]],
  );
  assert.deepEqual((await social.query(pSocial, [docs[0].derivedText])).rows, [
    sRows[0],
  ]);
  await admin.query('set role world_v2_finance_budget_source_owner');
  const fRead = (
    await admin.query(
      'select * from world_v2.finance_budget_capacity_original order by country_id',
    )
  ).rows;
  const mixed = (
    await admin.query(
      'select * from world_v2.finance_budget_mixed_social_original order by country_id',
    )
  ).rows;
  assert.equal(fRead.length, 70);
  assert.equal(mixed.length, 70);
  for (let i = 0; i < 70; i++) {
    assert.equal(hash(fRead[i].source_text), fRows[i].source_sha256);
    assert.equal(
      fRead[i].source_ref ?? fRead[i].capacity_ref,
      fRows[i].source_ref,
    );
    assert.equal(hash(mixed[i].source_text), mixed[i].source_sha256);
    assert.equal(hash(mixed[i].scope_document), mixed[i].scope_sha256);
    assert.deepEqual(
      JSON.parse(mixed[i].scope_document),
      JSON.parse(docs[i].derivedText).scope,
    );
    const expected = {
      ...JSON.parse(docs[i].derivedText).capacity,
      admissionRef: permit,
    };
    expected.openingFunding.recordsSha256 =
      pin.countries[i].postgresFundingSha256;
    assert.deepEqual(JSON.parse(fRead[i].source_text), expected);
    assert.equal(fRead[i].source_text, before[i].source_text);
    assert.equal(fRead[i].source_sha256, before[i].source_sha256);
  }
  await assert.rejects(
    admin.query('select * from world_v2.opening_seed_payload_manifest'),
    { code: '42501' },
  );
  await admin.query('reset role;set role world_v2_social_source_owner');
  const sr = (
    await admin.query(
      'select * from world_v2.social_operating_source_registration order by country_id',
    )
  ).rows;
  assert.equal(sr.length, 70);
  for (let i = 0; i < 70; i++)
    assert.equal(sr[i].registration_ref, sRows[i].source_ref);
  await assert.rejects(
    admin.query('select * from world_v2.opening_seed_payload_manifest'),
    { code: '42501' },
  );
  await admin.query('reset role');
  const startup =
    'select * from world_v2.lock_social_startup_seed_header($1,$2)';
  // Prove the original header returns NULL despite a genuine bounded source
  // registration in this disposable fixture, then install original-owner splice.
  assert.equal(
    (await socialReader.query(startup, [world, docs[0].countryId])).rows[0]
      .canonical_seed_sha256,
    null,
  );
  await root.query(
    'grant world_v2_social_source_owner to postgres with inherit true',
  );
  await admin.query(
    'drop function world_v2.lock_social_startup_seed_header(text,text)',
  );
  await admin.query(renderPostwarSocialStartupChunked(originalStartup));
  await root.query(
    'grant world_v2_social_source_owner to postgres with inherit false',
  );
  for (const doc of docs) {
    const startupRows = (
      await socialReader.query(startup, [world, doc.countryId])
    ).rows;
    assert.equal(startupRows.length, 1);
    assert.equal(startupRows[0].canonical_seed_sha256, digest);
    assert.equal(startupRows[0].seed_fingerprint, fp);
    assert.equal(startupRows[0].admission_ref, permit);
  }
  await assert.rejects(social.query(startup, [world, docs[0].countryId]), {
    code: '42501',
  });
  await assert.rejects(
    socialReader.query(
      'select world_v2.finance_social_exact_chunked_opening_sha($1,$2)',
      [world, fp],
    ),
    { code: '42501' },
  );
  console.log(
    'TEST_ONLY_PG17_SOCIAL_COLD_STARTUP_ALL_70_EXACT_CHUNKED_HEADER_PASS',
  );
  await assert.rejects(finance.query(pSocial, [docs[0].derivedText]), {
    code: '42501',
  });
  await assert.rejects(social.query(pFinance, [docs[0].derivedText]), {
    code: '42501',
  });
  await assert.rejects(reader.query(pFinance, [docs[0].derivedText]), {
    code: '42501',
  });
  await assert.rejects(rogue.query(pFinance, [docs[0].derivedText]), {
    code: '42501',
  });
  for (const c of [finance, social, reader, rogue]) {
    await assert.rejects(
      c.query(
        'select world_v2.finance_social_exact_chunked_opening_sha($1,$2)',
        [world, fp],
      ),
      { code: '42501' },
    );
    await assert.rejects(
      c.query('select * from world_v2.opening_seed_payload_manifest'),
      { code: '42501' },
    );
  }
  await admin.query(
    'alter table world_v2.opening_seed_payload_manifest disable trigger opening_seed_payload_manifest_immutable',
  );
  await admin.query(
    'update world_v2.opening_seed_payload_manifest set canonical_sha256=$1',
    ['0'.repeat(64)],
  );
  await admin.query(
    'alter table world_v2.opening_seed_payload_manifest enable trigger opening_seed_payload_manifest_immutable',
  );
  await assert.rejects(finance.query(pFinance, [docs[0].derivedText]), {
    code: '23514',
  });
  await assert.rejects(social.query(pSocial, [docs[0].derivedText]), {
    code: '23514',
  });
  await assert.rejects(
    socialReader.query(startup, [world, docs[0].countryId]),
    { code: '23514' },
  );
  console.log(
    'TEST_ONLY_ACTUAL_B_CAPSULE_PUBLISHER_C_COMPATIBLE_70_IMMUTABLE_EXACT_ROWS_PRESERVED_PASS',
  );
  console.log(
    'TEST_ONLY_PG17_REAL_FINANCE_SOCIAL_70_CAPACITY_MIXED_REGISTRATION_EXACT_ACL_NULL_BYPASS_REPAIR_PASS',
  );
} finally {
  await Promise.allSettled(sessions.map((c) => c.end()));
}
