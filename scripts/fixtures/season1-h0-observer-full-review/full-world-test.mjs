import A from "node:assert/strict";
import * as C from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const [driver, fixtureRoot, logPath] = process.argv.slice(2, 5);
const dockerFixture = process.argv[5] === "--docker" && /^season1-h0-scram-fixture-[0-9]+-[0-9]+$/u.test(logPath);
A(process.argv.length === 5 || (process.argv.length === 6 && dockerFixture));
const resolvedDriver =
  fs.statSync(driver).isDirectory() && fs.existsSync(path.join(driver, "pnpm-workspace.yaml"))
    ? createRequire(path.join(path.resolve(driver), "package.json")).resolve("pg")
    : path.resolve(driver);
const driverModule = await import(pathToFileURL(resolvedDriver));
const Client = driverModule.Client ?? driverModule.default?.Client;
A.equal(typeof Client, "function");
const [obs,boot,writer,reader,owner]=['world_v2_season1_h0_observer','world_v2_h0_observer_bootstrap','world_v2_season1_h0_writer','world_v2_season1_h0_reader','world_v2_h0_observer_owner'];
const sha=x=>C.createHash('sha256').update(x).digest('hex'), p=C.randomBytes(32).toString('base64url'), salt=C.randomBytes(16);
const key=C.pbkdf2Sync(p,salt,4096,32,'sha256'), sk=l=>C.createHmac('sha256',key).update(l).digest();
const verifier='SCRAM-SHA-256$4096:'+salt.toString('base64')+'$'+C.createHash('sha256').update(sk('Client Key')).digest('base64')+':'+sk('Server Key').toString('base64');
const file=f=>fs.readFileSync(path.join(fixtureRoot,f),'utf8');
const connect=(user,password)=>new Client({host:'127.0.0.1',port:57483,database:'postgres',user,password,connectionTimeoutMillis:5000});
const observe='select world_v2.observe_season1_h0_enrollment() as observation';
(async()=>{
const a=connect('fixture_admin','disposable-admin-test'),r=connect('postgres','disposable-registrar-test'); await a.connect();
const fixture=(await a.query("select current_setting('h0.observer_commission_fixture',true) as mode, current_setting('server_version_num')::int as v,to_regnamespace('world_v2') as existing")).rows[0];
A.equal(fixture.mode,'isolated-only'); A.equal(Math.floor(fixture.v/10000),17); A.equal(fixture.existing,null);
const baseline=file('database/migrations/manifest.json');A.equal(sha(baseline),'e675bd8bd18ba6c51aeffa674320dba3ac79299b7e12eeef834fe28547f9025e');
const {migrations}=JSON.parse(baseline);A.equal(migrations.length,23);
await a.query('create role anon nologin; create role authenticated nologin; create schema storage; create table storage.objects(bucket_id text)');
for(const m of migrations){
  const sql=file(m.path);A.equal(sha(sql),m.sha256);await a.query(sql);
  await a.query('insert into world_v2.schema_release(migration_id,artifact_sha256,source_repo_commit,release_order) values($1,$2,$3,$4)',[m.migration_id,m.sha256,m.artifact_source_commit,m.release_order]);
}
await a.query(`create role postgres login createrole nosuperuser bypassrls password 'disposable-registrar-test';
alter schema world_v2 owner to postgres;
alter table world_v2.world_head owner to postgres;
alter table world_v2.opening_seed owner to postgres;
grant select on world_v2.schema_release, world_v2.command_submission,world_v2.authoritative_event,world_v2.world_writer_lease to postgres with grant option;
grant execute on function world_v2.reject_authoritative_history_mutation() to postgres;
revoke all on function pg_catalog.pg_control_system() from public;
grant execute on function pg_catalog.pg_control_system() to postgres`);
await r.connect();
const proof=(await r.query(`select oid::int, rolcreaterole, rolsuper, rolbypassrls, has_function_privilege('pg_catalog.pg_control_system()', 'EXECUTE WITH GRANT OPTION') as delegate, inet_client_addr() is not null as tcp,
 encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),(select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex') as target
 from pg_roles cross join pg_control_system() where rolname=session_user`)).rows[0];
A(proof.rolcreaterole&&!proof.rolsuper&&proof.rolbypassrls&&!proof.delegate&&proof.tcp);
const template=file('database/proposals/season1-h0-observer/install.sql');A.equal(sha(template),'31f5023aa546a14b90c9d1fb77d918a1f97b2ff8aa86baa92474c794aeae4d71');
const binding=sha('isolated full observer credential ingress test');
const render=(patch={})=>template.replace(/@([A-Z_]+)@/gu,(_,k)=>{const args={TARGET:proof.target,REGISTRAR_OID:proof.oid,OBSERVER_BINDING:binding,EXPIRES_AT:new Date(Date.now()+600000).toISOString(),...patch};A(Object.hasOwn(args,k));return String(args[k]);});
const withoutCommit=sql=>{A.match(sql,/\ncommit;\s*$/u);return sql.replace(/\ncommit;\s*$/u,'');};
const roles=()=>a.query('select r.oid::int,rolname,rolpassword,not exists(select from pg_auth_members m where r.oid in (m.member,m.roleid)) as isolated from pg_authid r where rolname=any($1)',[[obs,boot,writer,reader,owner]]);
const settled=async()=>{A.equal((await roles()).rowCount,0);const x=(await a.query("select to_regprocedure('world_v2.observe_season1_h0_enrollment()') as o,to_regprocedure('world_v2.h0_observer_target_and_ticket()') as t")).rows[0];A.deepEqual(x,{o:null,t:null});};
const noLogin=async (name,password)=>{const x=connect(name,password);try{await A.rejects(x.connect(),{code:'28P01'});}finally{await x.end();}};
await A.rejects(r.query(render({TARGET:'0'.repeat(64)})),/SEASON1_H0_OBSERVER_INSTALL_DENIED/);await r.query('rollback');await settled();
await A.rejects(r.query(render({EXPIRES_AT:new Date(0).toISOString()})),/SEASON1_H0_OBSERVER_INSTALL_DENIED/);await r.query('rollback');await settled();
await r.query(withoutCommit(render())); await noLogin(obs,p); await r.query('rollback');await settled();
const marker='create role world_v2_season1_h0_writer login';
const tempHelper=`create function pg_temp.activate_observer(verifier text) returns void
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $body$
begin
 if current_user <> '${boot}' or verifier is null or verifier !~ '^SCRAM-SHA-256[$]4096:[A-Za-z0-9+/]{22}==[$][A-Za-z0-9+/]{43}=:[A-Za-z0-9+/]{43}=$' then raise exception 'OBSERVER_CREDENTIAL_INPUT_REJECTED'; end if;
 execute format('ALTER ROLE ${obs} PASSWORD %L',verifier);
exception when others then raise exception 'OBSERVER_CREDENTIAL_INPUT_REJECTED'; end $body$;`;
for(const mode of ['malformed','rollback','commit']){
 const parts=withoutCommit(render()).split(marker);A.equal(parts.length,2);
 await r.query(parts[0]+tempHelper);
 if(mode==='malformed'){await A.rejects(r.query('select pg_temp.activate_observer($1::text)',['invalid-'+verifier]),/OBSERVER_CREDENTIAL_INPUT_REJECTED/);}
 else{
  await r.query('select pg_temp.activate_observer($1::text)',[verifier]);
  await r.query('drop function pg_temp.activate_observer(text);'+marker+parts[1]);
  await settled(); await noLogin(obs,p);
  if(mode==='rollback') await A.rejects(r.query("do $$ begin raise exception 'INDUCED_FAILURE_AFTER_BOUNDARIES'; end $$;"),/INDUCED_FAILURE_AFTER_BOUNDARIES/);
 }
 if(mode!=='commit'){await r.query('rollback');await settled();await noLogin(obs,p);}else await r.query('commit');
}
const catalog=(await roles()).rows;A.equal(catalog.length,4);A(catalog.every(x=>x.isolated));A(!catalog.some(x=>x.rolname===boot));
const oid=name=>catalog.find(x=>x.rolname===name).oid;
A(catalog.every(x=>x.rolpassword===(x.rolname===obs?verifier:null)));
await noLogin(obs,'wrong'+p); await noLogin(writer,p); await noLogin(reader,p);
const o=connect(obs,p);await o.connect();
await A.rejects(o.query(observe),/SEASON1_H0_OBSERVATION_UNVERIFIED/);
await o.query('begin isolation level repeatable read read only');
const identity=(await o.query("select session_user as s,current_user as u,current_setting('role') as role,session_user::regrole::oid::int as oid,inet_client_addr() is not null as tcp")).rows[0];
A.deepEqual(identity,{s:obs,u:obs,role:'none',oid:oid(obs),tcp:true});
const out=(await o.query(observe)).rows[0].observation;
A.equal(out.state,'ABSENT');A.equal(out.ticketState,'ABSENT');A.equal(out.ticketRows,null);A.equal(out.targetSha256,proof.target);A.equal(out.bindingSha256,binding);A.equal(out.worldInitialized,false);A.equal(out.worldVersion,null);A.equal(out.eventSequence,null);A.equal(out.simulationRows,0);A.equal(out.readOnly,true);A.equal(out.rolesScoped,true);
A.equal(out.writerOid,oid(writer));A.equal(out.readerOid,oid(reader));A.match(out.catalogSha256,/^[0-9a-f]{64}$/);
await o.query('rollback');
await A.rejects(o.query('select world_v2.h0_observer_target_and_ticket()'),{code:'42501'});
await A.rejects(o.query('select * from world_v2.schema_release'),{code:'42501'});
await A.rejects(o.query('set role postgres'),{code:'42501'});
await A.rejects(r.query(`alter role ${obs} nologin`),{code:'42501'});
await o.end();await r.end();await a.end();
const captured = dockerFixture
  ? spawnSync("docker", ["logs", logPath], { encoding: "utf8", maxBuffer: 20 * 1024 * 1024 })
  : null;
if (captured) A.equal(captured.status, 0);
const log = captured ? captured.stdout + captured.stderr : fs.readFileSync(logPath, "utf8");
A(log.includes("select pg_temp.activate_observer"));A(!log.includes(p));A(!log.includes(verifier));A(!log.includes(salt.toString('base64')));
console.log('PASS full World observer SQL / native PG 17.12: 23 pinned migration hashes; wrong target/expired denied; exact template baseline exercised; rollback leaves no observer role or routines; real independent TCP/SCRAM read returns ABSENT and satisfies original ACL/catalog checks; no observer secret in captured core log.');
})().catch(e=>{console.error('FAIL',e.code??e.name,e.stack?.split('\n').slice(1,3).join('\n'));process.exit(1)});
