import pg from 'pg';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath,pathToFileURL } from 'node:url';
const {renderPreopenInstall,purpose,sourceSha,bridgeSha}=await import(pathToFileURL(process.env.NATIVE_PREOPEN_RENDERER_PATH).href);
const { Client } = pg;
const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..',
);
const world = 'WORLD_POSTWAR_GCU_OPENING_20261029_V1',
  seed = 'SEED_POSTWAR_GCU_OPENING_20261029_V1',
  fp =
    'sha256:cd6cd0825fd8b15c13dab28f030e2df24b804d5675e132ff77715a20ec67056a';
const data = fs.readFileSync(process.env.PREOPEN_FIXTURE_JSONL, 'utf8');
const host = '127.0.0.1',
  port = Number(process.env.FIXTURE_PORT);
const password = 'isolated-fixture-password-lease-only';
const c = (user) =>
  new Client({
    host,
    port,
    database: 'postgres',
    user,
    password,
    statement_timeout: 10000,
  });
const src = (id) =>
  fs.readFileSync(path.join(root, 'database/migrations/artifacts', id), 'utf8');
const qq = (s) => "'" + s.replaceAll("'", "''") + "'";
const hex = 'a'.repeat(64),
  auth = 'b'.repeat(64),
  batch = 'DUALADMIN_' + auth.toUpperCase(),
  admission = 'ADMISSION_' + hex.toUpperCase();
const conf = {
  w: 'world_v2_preopen_writer',
  r: 'world_v2_preopen_release',
  f: 'world_v2_preopen_fact',
  s: 'world_v2_preopen_state',
};
const baseMigration = fs.readFileSync(
  path.join(root, 'database/proposals/preopen-owner/registered-preopen.sql'),
  'utf8',
);
const bridgeTest = process.env.CONTINUOUS_PREOPEN_BRIDGE_TEST === '1';
const splice =
  'reset role;\nrevoke create on schema world_v2 from world_v2_preopen_owner;';
assert.equal(baseMigration.split(splice).length, 2);
const migration = bridgeTest
  ? baseMigration.replace(
      splice,
      () =>
        fs.readFileSync(
          path.join(
            root,
            'database/proposals/continuous-owner/preopen-bridge.sql',
          ),
          'utf8',
        ) +
        '\n' +
        splice,
    )
  : baseMigration;
(async () => {
  const superuser = c('supabase_admin');
  await superuser.connect();
  const check = (
    await superuser.query(
      "select current_setting('cluster_name') as cluster, current_database() as db, host(inet_server_addr()) as host",
    )
  ).rows[0];
  if (
    check.cluster !== 'econmind_preopen_disposable_fixture' ||
    check.db !== 'postgres' ||
    check.host !== '127.0.0.1'
  ) {
    await superuser.end();
    throw Error('DISPOSABLE_PREOPEN_FIXTURE_REQUIRED');
  }
  let all = [superuser];
  await superuser.query(
    "create role postgres login noinherit createrole createdb bypassrls password '" +
      password +
      "'; grant create on database postgres to postgres; grant pg_read_all_stats to postgres with inherit true; grant execute on function pg_control_system() to postgres",
  );
  const admin = c('postgres');
  await admin.connect();
  all.push(admin);
  try {
    assert.match(
      (await admin.query('select version()')).rows[0].version,
      /PostgreSQL 17\./,
    );
    await admin.query(`
create schema world_v2;
create table world_v2.world_head(world_id text primary key,world_version bigint,event_sequence bigint);
create function world_v2.reject_authoritative_history_mutation() returns trigger language plpgsql as $$begin raise exception 'immutable' using errcode='55000'; end$$;
create table world_v2.runtime_read_seat(world_id text);
create table world_v2.command_submission(world_id text);
create table world_v2.authoritative_event(world_id text);
create table world_v2.world_command_execution_registration(world_id text);
create table world_v2.opening_seed(world_id text,seed_fingerprint text,seed_id text,opening_world_version bigint);
create table world_v2.opening_seed_simulation_source(world_id text,seed_fingerprint text,authorization_reference text,release_manifest_sha256 text,authorization_manifest_sha256 text,target_sha256 text,native_run_id bigint,approval_actor_id bigint,rows_jsonl text);
create table world_v2.runtime_opening_admission(world_id text,admission_ref text,seed_id text,seed_fingerprint text,model_version text,replay_binding text,admitted_at_real timestamptz,authorization_kind text);
create table world_v2.runtime_admission_publication_permit(authorization_id text,authorization_sha256 text,world_id text,seed_id text,seed_fingerprint text,model_version text,replay_binding text,valid_from timestamptz,valid_until timestamptz,authorization_kind text);
create table world_v2.runtime_admission_publication_revocation(authorization_id text);
create table world_v2.finance_budget_capacity_original(world_id text,country_id text,capacity_ref text,seed_fingerprint text,admission_ref text,source_sha256 text,source_text text,canonical_seed_sha256 text);
create table world_v2.finance_budget_capacity_revocation(capacity_ref text);
${src('0005_world_v2_writer_lease_fencing.sql')}
${src('0006_world_v2_writer_lease_lineage_guard.sql')}
insert into world_v2.world_head values(${qq(world)},0,0);
insert into world_v2.opening_seed values(${qq(world)},${qq(fp)},${qq(seed)},0);
insert into world_v2.runtime_opening_admission values(${qq(world)},${qq(admission)},${qq(seed)},${qq(fp)},'MODEL_FIXTURE','REPLAY_FIXTURE',clock_timestamp(),'DUAL_ADMIN_NATIVE');
insert into world_v2.runtime_admission_publication_permit values('TEST_ONLY_ID',${qq(hex)},${qq(world)},${qq(seed)},${qq(fp)},'MODEL_FIXTURE','REPLAY_FIXTURE',clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 hour','DUAL_ADMIN_NATIVE');
insert into world_v2.finance_budget_capacity_original select ${qq(world)},'COUNTRY_'||lpad(i::text,2,'0'),'TEST_CAPACITY_'||i,${qq(fp)},${qq(admission)},encode(sha256(convert_to(i::text,'UTF8')),'hex'),i::text,'fda043f64940ef8429ac98cc04c5f803fa5e93b84475509e43e8311cf06493f4' from generate_series(1,70) i;
`);
    // Reproduce the observed production actor/owner graph, not a fixture in
    // which postgres owns the authority tables or has UPDATE by coincidence.
    await admin.query(
      "set createrole_self_grant=''; create role world_v2_admission_owner nologin; create role world_v2_finance_budget_source_owner nologin; grant usage on schema world_v2 to world_v2_admission_owner,world_v2_finance_budget_source_owner",
    );
    await superuser.query(`alter table world_v2.runtime_admission_publication_permit owner to world_v2_admission_owner;
      alter table world_v2.runtime_admission_publication_revocation owner to world_v2_admission_owner;
      alter table world_v2.finance_budget_capacity_original owner to world_v2_finance_budget_source_owner;
      alter table world_v2.finance_budget_capacity_revocation owner to world_v2_finance_budget_source_owner;
      grant select on world_v2.runtime_opening_admission to world_v2_admission_owner;
      alter table world_v2.runtime_opening_admission enable row level security;
      alter table world_v2.runtime_opening_admission force row level security;
      create policy admission_owner_read on world_v2.runtime_opening_admission for select to world_v2_admission_owner using (true);`);
    const ownerGraph = async () =>
      (
        await admin.query(`select r.rolname,
      pg_get_userbyid(m.grantor) grantor,m.admin_option,m.inherit_option,m.set_option,
      pg_has_role('postgres',r.oid,'SET') can_set,pg_has_role('postgres',r.oid,'USAGE') can_inherit,
      has_schema_privilege(r.oid,'world_v2','CREATE') schema_create
      from pg_auth_members m join pg_roles r on r.oid=m.roleid where m.member='postgres'::regrole
      and r.rolname in ('world_v2_admission_owner','world_v2_finance_budget_source_owner') order by r.rolname,m.grantor`)
      ).rows;
    const graphBaseline = await ownerGraph();
    assert.deepEqual(
      graphBaseline.map(({ rolname, ...row }) => row),
      Array(2).fill({
        grantor: 'supabase_admin',
        admin_option: true,
        inherit_option: false,
        set_option: false,
        can_set: false,
        can_inherit: false,
        schema_create: false,
      }),
    );
    const tableAcl = async () =>
      (
        await admin.query(`select n,has_table_privilege('postgres',n,'SELECT') sel,
        has_any_column_privilege('postgres',n,'UPDATE') upd from unnest(array['world_v2.runtime_admission_publication_permit','world_v2.finance_budget_capacity_original']) n order by n`)
      ).rows;
    const aclBaseline = await tableAcl();
    assert.deepEqual(
      aclBaseline.map(({ n, ...row }) => row),
      Array(2).fill({ sel: false, upd: false }),
    );
    for (const table of aclBaseline)
      await assert.rejects(
        admin.query('select 1 from ' + table.n + ' for share'),
        { code: '42501' },
      );
    const t = (
      await admin.query(
        `select encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),(select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex') target from pg_control_system()`,
      )
    ).rows[0].target;
    await admin.query(
      'insert into world_v2.opening_seed_simulation_source values ($1,$2,$3,$4,$5,$6,1001,258837680,$7)',
      [world, fp, batch, hex, auth, t, data],
    );
    assert.equal((await admin.query("select has_table_privilege('postgres','world_v2.finance_budget_capacity_original','SELECT') b")).rows[0].b,false);
    const d=(await superuser.query("select encode(sha256(convert_to(jsonb_agg(jsonb_build_array(country_id,source_sha256) order by country_id)::text,'UTF8')),'hex') digest from world_v2.finance_budget_capacity_original")).rows[0].digest;
    const commit='c'.repeat(40), pin='d'.repeat(64);
    const manifest={schemaVersion:'season1-native-preopen-install-v1',purpose,osCommit:commit,worldCommit:commit,world260Head:commit,world269Head:commit,sourceNativeRunId:'1001',admissionNativeRunId:'2121',financeNativeRunId:'3232',sourceAuthorizationSha256:auth,admissionManifestSha256:pin,financeManifestSha256:pin,admissionRef:admission,capacityDigest:d,sourceSqlSha256:sourceSha,bridgeSqlSha256:bridgeSha,planSha256:pin,protection:pin,expiresAt:new Date(Date.now()+300000).toISOString()};
    const actualBridge=fs.readFileSync(path.join(root,'database/proposals/continuous-owner/preopen-bridge.sql'),'utf8');
    const exact=renderPreopenInstall(baseMigration,actualBridge,manifest);
    const productionTarget='f19109e34a8f2683159d903443bc840c739d6b5d2cbd582debb4e16b72100da7';
    assert.equal(exact.split(productionTarget).length,2);
    // Only isolated fixture physical target is substituted, never production.
    await admin.query(exact.replace(productionTarget,()=>t));
    console.log('TEST_ONLY_NATIVE_PREOPEN_RENDER_OWNER_GUARDS_NO_SELECT_PASS');
    assert.deepEqual(await ownerGraph(), graphBaseline);
    assert.deepEqual(await tableAcl(), aclBaseline);
    for (const table of aclBaseline)
      await assert.rejects(
        admin.query('select 1 from ' + table.n + ' for share'),
        { code: '42501' },
      );
    const helpers = (
      await admin.query(`select p.proname,pg_get_userbyid(p.proowner) owner,p.prosecdef,
       has_function_privilege('postgres',p.oid,'EXECUTE') admin_exec,
       has_function_privilege('world_v2_preopen_owner',p.oid,'EXECUTE') custodian_exec,
       has_function_privilege('world_v2_preopen_writer',p.oid,'EXECUTE') writer_exec
       from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='world_v2'
         and p.proname in ('preopen_admission_scope','preopen_capacity_scope') order by p.proname`)
    ).rows;
    assert.deepEqual(helpers, [
      {
        proname: 'preopen_admission_scope',
        owner: 'world_v2_admission_owner',
        prosecdef: true,
        admin_exec: false,
        custodian_exec: true,
        writer_exec: false,
      },
      {
        proname: 'preopen_capacity_scope',
        owner: 'world_v2_finance_budget_source_owner',
        prosecdef: true,
        admin_exec: false,
        custodian_exec: true,
        writer_exec: false,
      },
    ]);
    for (const n of Object.values(conf))
      await superuser.query(
        'alter role ' + n + ' login password ' + qq(password),
      );
    const writer = c(conf.w),
      release = c(conf.r),
      fact = c(conf.f),
      state = c(conf.s);
    all.push(writer, release, fact, state);
    await Promise.all([writer, release, fact, state].map((x) => x.connect()));
    const ident = (
      await writer.query(
        'select pg_backend_pid() pid,pg_postmaster_start_time()::text started,backend_start::text backend,usesysid::text oid,system_user auth from pg_stat_activity where pid=pg_backend_pid()',
      )
    ).rows[0];
    assert.equal(ident.auth, 'scram-sha-256:' + conf.w);
    const witness = (
      await admin.query(
        `select encode(sha256(convert_to(jsonb_agg(jsonb_build_array(line::json->>'recordId',encode(sha256(convert_to(line,'UTF8')),'hex')) order by n)::text,'UTF8')),'hex') digest from world_v2.opening_seed_simulation_source s cross join lateral string_to_table(left(s.rows_jsonl,-1),E'\\n') with ordinality as records(line,n)`,
      )
    ).rows[0].digest;
    const cap = (
      await superuser.query(
        `select encode(sha256(convert_to(jsonb_agg(jsonb_build_array(country_id,source_sha256) order by country_id)::text,'UTF8')),'hex') digest from world_v2.finance_budget_capacity_original`,
      )
    ).rows[0].digest;
    const params = [
      world,
      'TEST_ONLY_REG',
      'TEST_HOLDER',
      batch,
      admission,
      cap,
      t,
      hex,
      witness,
      hex,
      ident.oid,
      ident.pid,
      ident.started,
      ident.backend,
    ];
    // The actual publisher must lock the original admission and capacity
    // against revocation before inserting the immutable ticket. Re-use the
    // exact owner guard fragments of the already reviewed native install
    // renderer, without creating any functions or granting schema access.
    // This exercise is strictly inside the disposable cluster checked above;
    // it neither seals the production ticket review nor grants authority.
    const oneFragment = (from, until, includeEnd = false) => {
      assert.equal(exact.split(from).length, 2, from);
      assert.equal(exact.split(until).length, 2, until);
      const begin = exact.indexOf(from), end = exact.indexOf(until, begin);
      assert.ok(end > begin);
      return exact.slice(begin, end + (includeEnd ? until.length : 0));
    };
    const issuerLocks = [
      oneFragment('do $owner_baseline$', 'grant create on schema world_v2 to world_v2_admission_owner'),
      oneFragment('grant world_v2_admission_owner,world_v2_finance_budget_source_owner to postgres', 'set local role world_v2_admission_owner;'),
      'set local role world_v2_admission_owner;',
      oneFragment('DO $native_preopen_admission$', 'END $native_preopen_admission$;', true),
      'reset role;',
      'set local role world_v2_finance_budget_source_owner;',
      oneFragment('DO $native_preopen_finance$', 'END $native_preopen_finance$;', true),
      'reset role;',
      oneFragment('revoke world_v2_admission_owner,world_v2_finance_budget_source_owner from postgres granted by postgres;', 'revoke create on schema world_v2 from world_v2_admission_owner'),
    ].join('\n');
    await admin.query("begin isolation level read committed; set local lock_timeout='500ms';");
    try {
      await admin.query(issuerLocks);
      assert.deepEqual(await ownerGraph(), graphBaseline);
      assert.deepEqual(await tableAcl(), aclBaseline);
      // A different session uses the exact FOR UPDATE conflict mode of the
      // original revocation RPC after the issuer has restored its role graph.
      for (const table of aclBaseline) {
        await superuser.query("begin; set local lock_timeout='150ms';");
        try {
          await assert.rejects(superuser.query('select 1 from ' + table.n + ' for update'), { code: '55P03' });
        } finally {
          await superuser.query('rollback');
        }
      }
      await admin.query(
        `insert into world_v2.preopen_ticket (world_id,registration_ref,holder_id,batch_id,admission_ref,capacity_binding_sha256,target_sha256,release_sha256,witness_sha256,instance_sha256,login_oid,session_pid,server_start,backend_start,revision,ttl_ms,valid_from,valid_until) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,7,30000,clock_timestamp()-interval '1 min',clock_timestamp()+interval '1 hour')`,
        params,
      );
      await admin.query('commit');
    } catch (error) {
      await admin.query('rollback');
      throw error;
    }
    assert.deepEqual(await ownerGraph(), graphBaseline);
    assert.deepEqual(await tableAcl(), aclBaseline);
    for (const table of aclBaseline) {
      await superuser.query("begin; set local lock_timeout='150ms';");
      try {
        await superuser.query('select 1 from ' + table.n + ' for update');
      } finally {
        await superuser.query('rollback');
      }
    }
    console.log('TEST_ONLY_TICKET_ISSUER_ORIGINAL_LOCKS_BEFORE_INSERT_ROLE_GRAPH_RESTORED');

    await assert.rejects(
      writer.query('select * from world_v2.preopen_ticket'),
      { code: '42501' },
    );
    await assert.rejects(
      writer.query('select world_v2.register_preopen($1,$2)', [
        world,
        'TEST_ONLY_REG',
      ]),
      { code: '42501' },
    );
    const checkScopes = (
      await superuser.query(
        'select world_v2.preopen_admission_scope($1,$2,false) admission, world_v2.preopen_capacity_scope($1,$2,$3,false) capacity, world_v2.preopen_scope_current($1,true) source',
        [world, admission, cap],
      )
    ).rows[0];
    assert.deepEqual(checkScopes, {
      admission: true,
      capacity: true,
      source: true,
    });
    await release.query('select world_v2.register_preopen($1,$2)', [
      world,
      'TEST_ONLY_REG',
    ]);
    const queryf = 'select * from world_v2.read_preopen_fact($1)',
      querys = 'select * from world_v2.read_preopen_current($1)';
    const read = async () => [
      (await fact.query(queryf, [world])).rows[0],
      (await state.query(querys, [world])).rows[0],
    ];
    let [f, s] = await read();
    assert.equal(f.ordinal, '1');
    assert.equal(s.revoked, false);
    assert.equal(f.expiry, s.expiry);
    if (bridgeTest) {
      await assert.rejects(
        admin.query(
          'select world_v2.inspect_continuous_preopen_predecessor($1,$2,false)',
          [world, 'TEST_ONLY_REG'],
        ),
        { code: '55000' },
      );
      await assert.rejects(
        writer.query(
          'select world_v2.inspect_continuous_preopen_predecessor($1,$2,false)',
          [world, 'TEST_ONLY_REG'],
        ),
        { code: '42501' },
      );
      await assert.rejects(
        release.query(
          'select world_v2.consume_continuous_preopen_predecessor($1,$2,$3,$4)',
          [world, 'TEST_ONLY_REG', 'a'.repeat(64), 'START_' + 'A'.repeat(64)],
        ),
        { code: '42501' },
      );
    }
    await new Promise((r) => setTimeout(r, 50));
    const extend =
      'select world_v2.extend_preopen_held($1,$2,$3,$4,$5,$6,$7,$8)';
    const args = [
      world,
      f.holder_id,
      f.registration_ref,
      f.revision,
      '2',
      f.acquired,
      f.renewed,
      f.expiry,
    ];
    // A real concurrent write lock with the same lock mode as each
    // revocation RPC must block while renewal holds the original owner locks.
    await writer.query('begin');
    await writer.query(extend, args);
    for (const table of aclBaseline) {
      await superuser.query('begin; set local lock_timeout=150');
      await assert.rejects(
        superuser.query('select 1 from ' + table.n + ' for update'),
        { code: '55P03' },
      );
      await superuser.query('rollback');
    }
    await writer.query('rollback');
    assert.equal((await read())[0].ordinal, '1');
    await writer.query(extend, args);
    let [next, snext] = await read();
    assert.equal(next.ordinal, '2');
    assert.equal(next.expiry, snext.expiry);
    assert(Date.parse(next.expiry) > Date.parse(f.expiry));
    assert.equal(next.acquired, f.acquired);
    await assert.rejects(writer.query(extend, args), { code: '55000' });
    await assert.rejects(
      release.query('select world_v2.register_preopen($1,$2)', [
        world,
        'TEST_ONLY_REG',
      ]),
      { code: '23505' },
    );
    if (bridgeTest) {
      const inspect =
        'select world_v2.inspect_continuous_preopen_predecessor($1,$2,$3) proof';
      const consume =
        'select world_v2.consume_continuous_preopen_predecessor($1,$2,$3,$4)';
      const pred = (await admin.query(inspect, [world, 'TEST_ONLY_REG', false]))
        .rows[0].proof;
      assert.equal(pred.latestFact.ordinal, 2);
      assert.equal(pred.ticket.session_pid, ident.pid);
      assert.match(pred.bindingSha256, /^[a-f0-9]{64}$/);
      assert.equal(
        (
          await admin.query(
            'select world_v2.continuous_opening_authority($1,$2,$3,false) ok',
            [world, admission, cap],
          )
        ).rows[0].ok,
        true,
      );
      const receipt = 'START_' + 'A'.repeat(64);
      await assert.rejects(
        admin.query(consume, [world, 'TEST_ONLY_REG', '0'.repeat(64), receipt]),
        /CONTINUOUS_PREDECESSOR_CHANGED/,
      );
      await admin.query('begin');
      try {
        await admin.query(consume, [
          world,
          'TEST_ONLY_REG',
          pred.bindingSha256,
          receipt,
        ]);
        await assert.rejects(
          admin.query(inspect, [world, 'TEST_ONLY_REG', false]),
          { code: '55000' },
        );
      } finally {
        await admin.query('rollback');
      }
      assert.equal((await read())[1].revoked, false);
      assert.equal(
        (await admin.query(inspect, [world, 'TEST_ONLY_REG', false])).rows[0]
          .proof.bindingSha256,
        pred.bindingSha256,
      );
      const acl = (
        await admin.query(
          "select pg_get_userbyid(proowner) owner,has_function_privilege('world_v2_preopen_writer',oid,'EXECUTE') writer,has_function_privilege('world_v2_preopen_release',oid,'EXECUTE') release from pg_proc where proname in ('inspect_continuous_preopen_predecessor','consume_continuous_preopen_predecessor','continuous_opening_authority') order by proname",
        )
      ).rows;
      assert.equal(acl.length, 3);
      assert(
        acl.every(
          (r) =>
            r.owner === 'world_v2_preopen_owner' && !r.writer && !r.release,
        ),
      );
      console.log(
        'TEST_ONLY_PG17_ATOMIC_PREOPEN_BRIDGE_ROLLBACK_AND_SCOPE_PASS',
      );
    }
    const revokeMode = process.env.REVOKE_MODE || 'registration';
    if (revokeMode === 'admission')
      await superuser.query(
        "begin; select 1 from world_v2.runtime_admission_publication_permit for update; insert into world_v2.runtime_admission_publication_revocation values('TEST_ONLY_ID'); commit",
      );
    else if (revokeMode === 'capacity')
      await superuser.query(
        "begin; select 1 from world_v2.finance_budget_capacity_original where country_id='COUNTRY_01' for update; insert into world_v2.finance_budget_capacity_revocation values('TEST_CAPACITY_1'); commit",
      );
    else
      await release.query('select world_v2.revoke_preopen($1,$2,$3)', [
        world,
        'TEST_ONLY_REG',
        'TEST_ONLY',
      ]);
    const [fr, sr] = await read();
    assert.equal(sr.revoked, true);
    assert.equal(fr.ordinal, '2');
    await assert.rejects(
      writer.query(extend, [
        world,
        next.holder_id,
        next.registration_ref,
        next.revision,
        '3',
        next.acquired,
        next.renewed,
        next.expiry,
      ]),
      { code: revokeMode === 'registration' ? '42501' : '55000' },
    );
    assert.equal((await read())[0].ordinal, '2');
    const head = (
      await admin.query(
        'select world_version,event_sequence from world_v2.world_head',
      )
    ).rows[0];
    assert.deepEqual(head, { world_version: '0', event_sequence: '0' });
    const role = (
      await admin.query(
        "select count(*)::int n from pg_auth_members where roleid='world_v2_preopen_owner'::regrole or member='world_v2_preopen_owner'::regrole",
      )
    ).rows[0];
    assert.equal(role.n, 0);
    console.log(
      'PASS: PG17 production-shaped ACL; direct locks denied, original memberships restored; true scoped lock blocks both revokers; rollback, first issue, real 490, dual readers, renew/replay, revoke=' +
        revokeMode +
        ', H0 unchanged',
    );
  } finally {
    await Promise.allSettled(all.map((x) => x.end()));
  }
})().catch((e) => {
  console.error(e.message, e.code, e.where, e.position);
  process.exitCode = 1;
});
