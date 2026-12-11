import assert from "node:assert/strict";
const {createFixedCatalogProvider}= await import("./season1-h0-witness-fixed-catalog-provider.mjs");
const hash="a".repeat(64), l="world_v2_stage0_catalog_witness", t=1760000000000,ledger="530cc4522fe42567d2308f7b514c62c40baf2c076b5171b68d0073cc0af9ed43";
function fixture({override={},tls,clock,args=[]}={}) {
 const calls=[];
 const rows={identity:{oid:"42",login:l,effective:l,db:"postgres",valid:true},target:{target:hash},prerequisites:{valid:true},baseline:{count:23,ledger,empty:true,extra:"never returned"},...override};
 const run=createFixedCatalogProvider({enrollment:{oid:42,targetSha256:hash},now:clock??(()=>t),connection:{
 verifySession:async()=>{calls.push("tls");return tls},
 database:{transaction:async fn=>fn({query:async (sql,...params)=>{
 assert.deepEqual(params,[]); calls.push(sql); if (sql.startsWith("set ")) return;
 const k=sql.startsWith("select r.oid")?"identity":sql.startsWith("select encode")?"target":sql.startsWith("select not")?"prerequisites":"baseline";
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
