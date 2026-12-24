/** Disposable native PG17 integration after the exact Office fixture.
 * Actual A and Office rows already exist; B/C originals are regenerated from
 * official country source documents, with explicit synthetic admission.
 * No production connection or release action. */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
import pg from "pg";
const url=pathToFileURL(process.env.SOCIAL_PLAN_MODULE);
const {action,renderSocialSourcePlan}=await import(url);
const {FIXED}=await import(new URL("./season1-dual-admin-atomic-import.mjs",url));
const {RECOVERY}=await import(new URL("./season1-dual-admin-recovery.mjs",url));
const sha=x=>createHash("sha256").update(x).digest("hex");
const port=Number(process.env.FIXTURE_PORT);assert.equal(port,55511);
const connect=user=>new pg.Client({host:"127.0.0.1",port,user,password:"disposable-projection-fixture",database:"postgres",statement_timeout:120000});
const root=connect("supabase_admin"),admin=connect("postgres");
await root.connect();
try{
 const probe=(await root.query("select current_setting('cluster_name') cluster,host(inet_server_addr()) host,current_user u,version() v")).rows[0];
 assert.equal(probe.cluster,"econmind_native_projection_target_disposable");assert.equal(probe.host,"127.0.0.1");assert.equal(probe.u,"supabase_admin");assert.match(probe.v,/PostgreSQL 17\./u);
 await admin.connect();
 const q=(s,a)=>admin.query(s,a),rq=(s,a)=>root.query(s,a);
 const base=path.resolve(process.env.SOCIAL_WORLD_ROOT),read=f=>fs.readFile(path.join(base,"database/proposals",f),"utf8");
 const extract=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert(i>=0&&j>i);return s.slice(i,j);};
 const world=FIXED.worldId,seed=FIXED.seedId,fp=FIXED.seedFingerprint,admission="ADMISSION_"+"A".repeat(64),bundle="b".repeat(64),auth="4577973b3cfcaf9b1337a0ff935418d4aaaffbc07707fab71356d40a235c7a0f",nativeRun=51081383307;
 assert.equal((await rq("select count(*)::int n from world_v2.postwar_office_projection_document")).rows[0].n,1120);
 assert.equal((await rq("select count(*)::int n from world_v2.command_submission")).rows[0].n,0);
 const finance=["world_v2_finance_budget_source_owner","world_v2_finance_budget_source_publisher","world_v2_finance_budget_source_reader"],social=["world_v2_social_source_owner","world_v2_social_source_publisher","world_v2_social_source_reader"];
 for(const role of [...finance,...social]){
  await rq("create role "+role+" nologin nosuperuser nobypassrls nocreatedb nocreaterole noreplication");
  await rq("grant usage on schema world_v2 to "+role);
  await rq("grant "+role+" to postgres with admin true,inherit false,set false granted by supabase_admin");
 }
 // Only disposable fixture empty placeholders are replaced.
 assert.equal((await rq("select count(*)::int n from world_v2.social_operating_source_registration")).rows[0].n,0);
 await rq("drop table world_v2.social_operating_source_registration");
 await rq(`alter table world_v2.command_submission add column command_id text, add column actor_id text;alter table world_v2.command_submission add primary key(world_id,command_id);
 create table world_v2.command_queue(world_id text,command_id text);
 create table world_v2.command_receipt(world_id text,command_id text,primary key(world_id,command_id));
 alter table world_v2.authoritative_event add column event_id text;alter table world_v2.authoritative_event add primary key(world_id,event_id);
 create table world_v2.inventory_posting(world_id text);
 create table world_v2.financial_posting_batch(world_id text);
 alter table world_v2.command_queue owner to postgres;alter table world_v2.command_receipt owner to postgres;alter table world_v2.inventory_posting owner to postgres;alter table world_v2.financial_posting_batch owner to postgres;
 create trigger opening_seed_is_immutable before update or delete on world_v2.opening_seed for each row execute function world_v2.reject_authoritative_history_mutation();
 create trigger opening_simulation_immutable before update or delete on world_v2.opening_seed_simulation_source for each row execute function world_v2.reject_authoritative_history_mutation();
 create trigger opening_simulation_no_truncate before truncate on world_v2.opening_seed_simulation_source for each statement execute function world_v2.reject_authoritative_history_mutation();`);
 const cap=await read("finance-budget-capacity-source.sql"),mix=await read("finance-budget-mixed-source.sql"),soc=await read("social-operating-custody.sql"),cust=await read("finance-budget-custody.sql");
 await q(extract(cap,"create table world_v2.finance_budget_capacity_original(","alter table world_v2.finance_budget_capacity_original"));
 await q(extract(mix,"create table world_v2.finance_budget_mixed_social_original(","alter table world_v2.finance_budget_mixed_social_original"));
 await q(extract(soc,"create table world_v2.social_operating_source_registration(","alter table world_v2.social_operating_source_registration"));
 await q(extract(cust,"create function world_v2.finance_budget_original_immutable()","create trigger budget_policy_immutable"));
 for(const [table,owner] of [["finance_budget_capacity_original",finance[0]],["finance_budget_capacity_revocation",finance[0]],["finance_budget_mixed_social_original",finance[0]],["social_operating_source_registration",social[0]],["social_operating_source_revocation",social[0]]]){
  await rq("alter table world_v2."+table+" owner to "+owner+";revoke all on world_v2."+table+" from public");
 }
 await rq(`create trigger budget_mixed_original_immutable before update or delete on world_v2.finance_budget_mixed_social_original for each row execute function world_v2.finance_budget_original_immutable();
 create trigger budget_mixed_original_truncate_immutable before truncate on world_v2.finance_budget_mixed_social_original for each statement execute function world_v2.finance_budget_original_immutable();
 create trigger social_operating_source_registration_immutable before update or delete on world_v2.social_operating_source_registration for each row execute function world_v2.reject_authoritative_history_mutation();
 create trigger social_operating_source_registration_no_truncate before truncate on world_v2.social_operating_source_registration for each statement execute function world_v2.reject_authoritative_history_mutation();
 grant select on world_v2.world_head,world_v2.opening_seed,world_v2.runtime_opening_admission,world_v2.runtime_admission_publication_permit,world_v2.runtime_admission_publication_revocation to ${finance[0]},${social[0]};
 grant update(world_version) on world_v2.world_head to ${finance[0]},${social[0]};
 grant update(authorization_id) on world_v2.runtime_admission_publication_permit to ${finance[0]},${social[0]};
 grant update(seed_id) on world_v2.runtime_opening_admission to ${social[0]};
 grant usage on schema world_v2 to ${finance[0]},${social[0]};`);
 const canonicalSql=(await fs.readFile(path.join(base,"database/migrations/artifacts/0009_world_v2_posting_payload_integrity.sql"),"utf8")).split("create or replace function world_v2.authoritative_sha256")[0];await q(canonicalSql);
 await rq(extract(soc,"create function world_v2.social_source_admission(","create function world_v2.register_social_operating_source("));
 const repo=await read("postwar-office-derived-read.sql");
 await rq(extract(repo,"create function world_v2.read_postwar_office_projection_page(","create function world_v2.revoke_postwar_office_projection("));
 await rq("revoke all on function world_v2.read_postwar_office_projection_page(text,text,text,integer,integer,text) from public; grant execute on function world_v2.read_postwar_office_projection_page(text,text,text,integer,integer,text) to world_v2_postwar_projection_reader");
 await q(await read("postwar-finance-social-chunked-opening-header.sql"));
 const docs=JSON.parse(await fs.readFile(process.env.SOCIAL_FINANCE_DOCS,"utf8"));assert.equal(docs.length,70);
 for(const x of docs){
  const d=JSON.parse(x.derivedText);assert.equal(sha(x.derivedText),x.derivedSha256);
  await rq(`WITH d AS(SELECT $1::jsonb v),b AS(SELECT v->'capacity'::text AS unused,v FROM d),w AS(SELECT (v->'capacity')::text bytes,v FROM d)
 INSERT INTO world_v2.finance_budget_capacity_original SELECT $2,v->>'countryId','BUDGET_CAPACITY_SOURCE_'||upper(encode(sha256(convert_to($3||chr(10)||(v->>'countryId'),'UTF8')),'hex')),$3,$4,$5,bytes,encode(sha256(convert_to(bytes,'UTF8')),'hex') FROM w`,[x.derivedText,world,fp,admission,RECOVERY.seedSha256]);
  await rq(`WITH d AS(SELECT $1::jsonb v),s AS(SELECT world_v2.canonical_json(v->'scope') scope,v FROM d),b AS(SELECT scope,encode(sha256(convert_to(scope,'UTF8')),'hex') sh,v FROM s),
 w AS(SELECT scope,sh,v,world_v2.canonical_json(jsonb_build_object('schemaVersion','finance-budget-mixed-social-source-v1','worldId',v->>'worldId','countryId',v->>'countryId','seedId',v->>'seedId','seedFingerprint',v->>'seedFingerprint','admissionRef',$4::text,'canonicalSeedSha256','sha256:'||(v->>'canonicalSeedSha256'),'sourceBundleSha256',$6::text,'operatingSourceId',v->>'operatingSourceId','operatingSourcePayloadHash',v->>'operatingSourcePayloadHash','state',v->'state','offers',v->'offers','fundingAccounts',v->'fundingAccounts','scopeSha256',sh)) bytes FROM b)
 INSERT INTO world_v2.finance_budget_mixed_social_original SELECT $2,v->>'countryId','BUDGET_MIXED_SOCIAL_'||upper(encode(sha256(convert_to($3||chr(10)||(v->>'countryId'),'UTF8')),'hex')),$3,$4,$5,bytes,encode(sha256(convert_to(bytes,'UTF8')),'hex'),scope,sh FROM w`,[x.derivedText,world,fp,admission,RECOVERY.seedSha256,bundle]);
  await rq(`INSERT INTO world_v2.social_operating_source_registration(world_id,country_id,registration_ref,seed_fingerprint,source_id,source_payload_hash,admission_ref,issuer_role) VALUES($1,$2,'SOCIAL_REG_'||upper(encode(sha256(convert_to(jsonb_build_array($1::text,$2::text,$3::text,$4::text)::text,'UTF8')),'hex')),$3,$4,$5,$6,'world_v2_social_source_publisher')`,[world,d.countryId,fp,d.operatingSourceId,d.operatingSourcePayloadHash,admission]);
 }
 const capDigest=(await rq("select encode(sha256(convert_to(jsonb_agg(jsonb_build_array(country_id,source_sha256) order by country_id)::text,'UTF8')),'hex') d from world_v2.finance_budget_capacity_original")).rows[0].d;
 const target=(await q("select encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),(select oid::text from pg_database where datname=current_database()))::text,'UTF8')),'hex') d from pg_control_system()")).rows[0].d;
 const h="a".repeat(64),m={schemaVersion:"season1-native-social-source-v1",purpose:action,osCommit:"a".repeat(40),worldCommit:"b".repeat(40),sourceNativeRunId:String(nativeRun),admissionNativeRunId:"1",financeNativeRunId:"2",cPublicationNativeRunId:"3",projectionPublicationNativeRunId:"4",sourceAuthorizationSha256:auth,admissionManifestSha256:h,financeManifestSha256:h,cPublicationManifestSha256:h,projectionPublicationManifestSha256:h,capacityDigest:capDigest,sourceBundleSha256:bundle,planSha256:h,protection:h,admissionRef:admission,expiresAt:new Date(Date.now()+300000).toISOString()};
 const plan=await renderSocialSourcePlan(base,await fs.readFile(path.join(base,"config/postwar-genesis/social-employment-creation-chunked-pins.v1.json"),"utf8"),await fs.readFile(process.env.SOCIAL_LICENCE_DOCS,"utf8"),m);
 await assert.rejects(q(plan.transactions[0].sql),/NATIVE_SOCIAL_ACTUAL_H0_REQUIRED/);await q("rollback");
 const replace=s=>{assert.equal(s.split(RECOVERY.target).length,2);return s.replace(RECOVERY.target,target);};
 const graph=async()=> (await rq("select roleid::regrole::text role,pg_get_userbyid(grantor) grantor,admin_option,inherit_option,set_option from pg_auth_members where member='postgres'::regrole and roleid in ('world_v2_finance_budget_source_owner'::regrole,'world_v2_social_source_owner'::regrole,'world_v2_social_source_publisher'::regrole,'world_v2_postwar_projection_owner'::regrole,'world_v2_postwar_projection_publisher'::regrole) order by role")).rows;
 const before=await graph();assert.equal(before.length,5);assert(before.every(r=>r.grantor==="supabase_admin"&&r.admin_option&&!r.inherit_option&&!r.set_option));
 for(const p of plan.transactions){await q(replace(p.sql));console.log("SOCIAL_FIXTURE_ACCEPTED",p.id);}
 await q(replace(plan.readback));assert.deepEqual(await graph(),before);
 await assert.rejects(q(replace(plan.transactions[0].sql)),/NATIVE_SOCIAL_FRESH_RECONCILE_REQUIRED/);await q("rollback");
 const counts=(await rq("select (select count(*)::int from world_v2.postwar_social_prefix_scope) prefixes,(select count(*)::int from world_v2.postwar_social_employment_creation_licence) licences,(select count(*)::int from world_v2.social_operating_match_publisher) matches,(select count(*)::int from world_v2.world_writer_lease) leases,(select count(*)::int from world_v2.command_submission) commands,(select count(*)::int from world_v2.authoritative_event) events")).rows[0];
 assert.deepEqual(counts,{prefixes:70,licences:122,matches:70,leases:0,commands:0,events:0});console.log("SOCIAL_FIXTURE_70_PREFIX_122_LIC_70_MATCH_EXACT_H0_PASS",JSON.stringify(counts));
}finally{await admin.end().catch(()=>{});await root.end().catch(()=>{});}
