import assert from "node:assert/strict";
const {createFixedCatalogProvider}= await import("./season1-h0-witness-fixed-catalog-provider.mjs");
const hash="a".repeat(64), l="world_v2_stage0_catalog_witness", t=1760000000000,ledger="530cc4522fe42567d2308f7b514c62c40baf2c076b5171b68d0073cc0af9ed43";
function fixture({existing=false,override={},tls,clock,args=[]}={}) {
 const calls=[];
 const rows={identity:{oid:"42",login:l,effective:l,db:"postgres",valid:true},target:{target:hash},prerequisites:{valid:true},baseline:{count:23,ledger,empty:true,extra:"never returned"},...override};
 const run=(existing?createExistingCatalogPreflight:createFixedCatalogProvider)({enrollment:{before:hash,oid:42,targetSha256:hash},now:clock??(()=>t),connection:{
 verifySession:async()=>{calls.push("tls");return tls},
 database:{transaction:async fn=>fn({query:async (sql,...params)=>{
 assert.deepEqual(params,[]); calls.push(sql); if (sql.startsWith("set ")) return;
 const k=sql.startsWith("-- Source-only")?"profile":sql.startsWith("-- Read-only")?"conflicts":sql.startsWith("select r.oid")?"identity":sql.startsWith("select encode")?"target":sql.startsWith("select not")?"prerequisites":"baseline";
 if (rows[k] instanceof Error) throw rows[k];
 return {rows:Array.isArray(rows[k])?rows[k]:[rows[k]]};
 }})}}});
 return {p:run(...args),calls};
}
const ok=fixture();
assert.deepEqual(await ok.p,{state:"CATALOG_PREREQUISITES_ABSENT",ledger,targetSha256:hash,observedAt:new Date(t).toISOString()});
assert.match(ok.calls[1],/repeatable read read only/);assert.equal(ok.calls[0],"tls");assert.equal(ok.calls.length,9);
let n=0; const cases=[
 {args:[{sql:"NOT ACCEPTED"}]},{tls:true},{override:{target:{target:"b".repeat(64)}}},
 {override:{target:[]}},{override:{identity:{oid:"43"}}},{override:{prerequisites:{valid:false}}},
 {override:{baseline:{count:22,ledger,empty:true}}},{override:{baseline:{count:23,ledger,empty:false}}},
 {override:{baseline:new Error("SECRET")}}, {clock:()=>n++===0?t:t+60000}
];
for(const data of cases) await assert.rejects(fixture(data).p,{message:"SEASON1_H0_FIXED_CATALOG_UNVERIFIED"});
console.log("11 fixed-catalog contract cases passed; no database accessed.");

import {createExistingCatalogPreflight} from "./season1-h0-witness-fixed-catalog-provider.mjs";
import {createHash} from "node:crypto";
const good = {profile:{digest:hash}, conflicts:{conflicts:null}};
const checked = fixture({existing:true,override:good});
assert.equal((await checked.p).state,"EXISTING_CATALOG_PREFLIGHT_ONLY");
assert.match(ok.calls[7], /runtime_opening_admission/);
assert.doesNotMatch(checked.calls[7], /runtime_opening_admission|world_command_execution_registration/);
assert.match(checked.calls[7], /isolated_clock_head/);
function blob(sql) {
  return createHash("sha1").update("blob "+Buffer.byteLength(sql)+"\0"+sql).digest("hex");
}
assert.equal(blob(checked.calls[8]),"78fd6f17d393ce054c95f4bce5fd8ec02668dee4");
assert.equal(blob(checked.calls[9]),"6fb356f17a5ddc9dc9b5cf7087f5e0a50338018f");
assert.throws(()=>createExistingCatalogPreflight({}));
for (const bad of [{profile:{digest:null}}, {profile:{digest:"b".repeat(64)}},
  {profile:[]}, {conflicts:{conflicts:"occupied"}}, {conflicts:{}},
  {prerequisites:{valid:false}}, {target:{target:"wrong"}}, {identity:{oid:"43"}},
  {baseline:{count:23,ledger,empty:false}}]) {
  await assert.rejects(fixture({existing:true,override:{...good,...bad}}).p,
    {message:"SEASON1_H0_FIXED_CATALOG_UNVERIFIED"});
}
console.log("World #248 preflight and negative cases passed; no database accessed.");

// The two catalog shapes must differ only in the two presence checks.
const legacy = ok.calls[7].split("\n");
const excluded = [
  "     or to_regclass('world_v2.runtime_opening_admission') is not null",
  "     or to_regclass('world_v2.world_command_execution_registration') is not null"
];
for (const clause of excluded) assert.equal(legacy.filter(line => line === clause).length, 1);
assert.deepEqual(checked.calls[7].split("\n"), legacy.filter(line => !excluded.includes(line)));

const seedGuard = "     or pg_relation_size('world_v2.opening_seed'::regclass) is distinct from 0::bigint";
for (const sql of [ok.calls[7], checked.calls[7]]) {
  assert.equal(sql.split("\n").filter(line => line === seedGuard).length, 1);
}
