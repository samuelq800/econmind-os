import A from 'node:assert/strict';
import C from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const loadDriver = createRequire(import.meta.url);
const { Client } = loadDriver(process.argv[2]);
const [obs,boot,reg]=['world_v2_season1_h0_observer','world_v2_h0_observer_bootstrap','fixture_registrar'];
const p=C.randomBytes(32).toString('base64url'),s=C.randomBytes(16),k=C.pbkdf2Sync(p,s,4096,32,'sha256'), hk=t=>C.createHmac('sha256',k).update(t).digest();
const v='SCRAM-SHA-256$4096:'+s.toString('base64')+'$'+C.createHash('sha256').update(hk('Client Key')).digest('base64')+':'+hk('Server Key').toString('base64');
const cli=(user,password)=>new Client({host:'127.0.0.1',port:57483,database:'postgres',user,password});
const start=`begin; set local search_path=pg_catalog,pg_temp; set local createrole_self_grant='';
create role ${boot} nologin createrole noinherit nosuperuser nobypassrls nocreatedb noreplication;
grant ${boot} to session_user with set true, inherit false, admin false;
set local role ${boot};
create role ${obs} login noinherit nocreaterole nosuperuser nobypassrls nocreatedb noreplication password null;
create function pg_temp.activate_observer(verifier text) returns void language plpgsql security invoker set search_path=pg_catalog,pg_temp as $body$
begin
 if current_user <> '${boot}' or verifier is null or verifier !~ '^SCRAM-SHA-256[$]4096:[A-Za-z0-9+/]{22}==[$][A-Za-z0-9+/]{43}=:[A-Za-z0-9+/]{43}=$' then raise exception 'OBSERVER_CREDENTIAL_INPUT_REJECTED'; end if;
 execute format('ALTER ROLE ${obs} PASSWORD %L',verifier);
exception when others then raise exception 'OBSERVER_CREDENTIAL_INPUT_REJECTED'; end $body$;`;
const revoke=`drop function pg_temp.activate_observer(text); reset role; revoke ${boot} from session_user; drop role ${boot};`;
(async()=>{const a=cli('fixture_admin','disposable-admin-test'),r=cli(reg,'disposable-registrar-test'); await a.connect();
A.equal((await a.query("select current_setting('h0.observer_commission_fixture',true) as mode")).rows[0].mode,'isolated-only');
await a.query(`create role ${reg} login noinherit nosuperuser createrole bypassrls password 'disposable-registrar-test'`);await r.connect();
const active=()=>a.query(`select r.oid::int,rolname,rolpassword,not exists(select from pg_auth_members m where r.oid in (m.member,m.roleid)) isolated from pg_authid r where rolname in ($1,$2)`,[obs,boot]);
const denied=async pw=>{const c=cli(obs,pw);try{await A.rejects(c.connect(),{code:'28P01'});}finally{await c.end();}};
for(const mode of ['bad','rollback','commit']){
 await r.query(start);
 if(mode==='bad'){await A.rejects(r.query('select pg_temp.activate_observer($1::text)',['invalid-'+v]),/OBSERVER_CREDENTIAL_INPUT_REJECTED/);await r.query('rollback');}
 else{await r.query('select pg_temp.activate_observer($1::text)',[v]);await r.query(revoke);
 A.equal((await active()).rowCount,0);await denied(p);
 if(mode==='rollback'){await A.rejects(r.query("do $$ begin raise exception 'INDUCED_INSTALL_FAILURE'; end $$;"),/INDUCED_INSTALL_FAILURE/);await r.query('rollback');}
 else await r.query('commit');}
 if(mode!=='commit'){A.equal((await active()).rowCount,0);await denied(p);}
}
const [row,...extra]=(await active()).rows;A.equal(extra.length,0);A.equal(row.rolname,obs);A(row.rolpassword===v);A(row.isolated);
await denied('wrong'+p);const w=cli(obs,p);await w.connect(); await w.query('begin isolation level repeatable read read only');
A.deepEqual((await w.query("select session_user as login,current_user as effective,current_setting('role') as role,current_setting('transaction_read_only') as ro,session_user::regrole::oid::int as oid,inet_client_addr() is not null as tcp")).rows[0],{login:obs,effective:obs,role:'none',ro:'on',oid:row.oid,tcp:true});
await w.query('rollback');await A.rejects(w.query(`set role ${reg}`),{code:'42501'});await A.rejects(r.query(`alter role ${obs} nologin`),{code:'42501'});
const ver=(await a.query('show server_version')).rows[0].server_version;
await w.end();await a.end();await r.end();
const log=fs.readFileSync(process.argv[3],'utf8');
A(!log.includes(p)); A(!log.includes(v)); A(!log.includes(s.toString('base64')));A(log.includes('select pg_temp.activate_observer'));
console.log('PASS PostgreSQL '+ver+': TCP SCRAM right/wrong; exact role/OID, read-only; precommit invisible; rollback retained no role; bootstrap gone and registrar cannot alter; no observer password or verifier in core logs.');
})().catch(e=>{console.error('FAIL:',e.code||e.name,e.stack?.split('\n').slice(1,3).join('\n'));process.exit(1)});
