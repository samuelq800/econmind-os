import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { install,publish,validateFinanceManifest,bindFinanceInstall,validatePlan,worldGet } from "./season1-native-finance-release.mjs";
const sha=x=>createHash("sha256").update(x).digest("hex");
const now=Date.now();
const fixture=()=>({schemaVersion:"season1-native-finance-release-v1",purpose:install,osCommit:"a".repeat(40),worldCommit:"b".repeat(40),worldPrHead:"c".repeat(40),sourceNativeRunId:"123",sourceAuthorizationSha256:"d".repeat(64),admissionNativeRunId:"456",admissionManifestSha256:"e".repeat(64),admissionRef:"ADMISSION_"+"A".repeat(64),planSha256:"f".repeat(64),protection:"1".repeat(64),expiresAt:new Date(now+300000).toISOString()});
test("manifest binds prior native admission and publication install proof",()=>{
 const m=fixture();assert.deepEqual(validateFinanceManifest(m,now),m);
 for(const bad of [{...m,admissionRef:"wrong"},{...m,admissionNativeRunId:"1;drop"},{...m,purpose:publish},{...m,sourceAuthorizationSha256:"bad"},{...m,expiresAt:new Date(now+7200000).toISOString()}])assert.throws(()=>validateFinanceManifest(bad,now),/NATIVE_FINANCE_MANIFEST/);
 const p={...m,purpose:publish,financeInstallNativeRunId:"789",financeInstallManifestSha256:"2".repeat(64)};
 assert.deepEqual(validateFinanceManifest(p,now),p);
});
test("install source guard precedes reviewed transaction body",()=>{
 const sql=bindFinanceInstall("BEGIN;\nSELECT 1;\nCOMMIT;",fixture());
 assert.ok(sql.startsWith("BEGIN;\nLOCK TABLE"));
 assert.ok(sql.includes("NATIVE_FINANCE_ACTUAL_ADMISSION_REQUIRED"));
 assert.ok(sql.includes("NATIVE_FINANCE_INSTALL_UNKNOWN_RECONCILE"));
 assert.ok(sql.indexOf("NATIVE_FINANCE_ACTUAL_ADMISSION_REQUIRED")<sql.indexOf("SELECT 1;\nCOMMIT;"));
});
test("plan requires exact country roster, bounded hashed transactions",()=>{
 const m={...fixture(),purpose:publish,financeInstallNativeRunId:"789",financeInstallManifestSha256:"2".repeat(64)};
 const transactions=Array.from({length:70},(_,i)=>{const sql="begin isolation level read committed;\nselect "+(i+1)+";\ncommit;";return{id:"COUNTRY_"+String(i+1).padStart(2,"0"),sql,sha256:sha(sql)};});
 const plan={purpose:publish,transactions,readback:"select 1"};
 assert.deepEqual(validatePlan(plan,m),plan);
 for(const other of ["begin;","begin isolation level repeatable read;","begin isolation level serializable;"]){
  const sql=transactions[0].sql.replace(/^begin isolation level read committed;/u,other);
  assert.throws(()=>validatePlan({...plan,transactions:[{...transactions[0],sql,sha256:sha(sql)},...transactions.slice(1)]},m),/NATIVE_FINANCE_EXACT_TRANSACTIONS/);
 }
 assert.throws(()=>validatePlan({...plan,transactions:transactions.slice(0,69)},m),/NATIVE_FINANCE_EXACT_TRANSACTIONS/);
 assert.throws(()=>validatePlan({...plan,transactions:[{...transactions[0],sql:"begin; select 900; commit;"},...transactions.slice(1)]},m),/NATIVE_FINANCE_EXACT_TRANSACTIONS/);
});

test("World evidence is an authenticated GET, same host, pinned paths, no redirect",async()=>{
 const token="fixture-token",routes=["/repos/samuelq800/econmind-os-world-simulation/pulls/260","/repos/samuelq800/econmind-os-world-simulation/pulls/263","/repos/samuelq800/econmind-os-world-simulation/compare/"+"a".repeat(40)+"..."+"b".repeat(40)];let calls=0;
 for(const route of routes){const actual=await worldGet(route,token,async(url,options)=>{calls++;assert.equal(url,"https://api.github.com"+route);assert.equal(options.method,"GET");assert.equal(options.redirect,"error");assert.equal(options.headers.Authorization,"Bearer "+token);return{ok:true,json:async()=>({exact:true})}});assert.deepEqual(actual,{exact:true});}assert.equal(calls,3);
});
test("World evidence fails closed for foreign routes, missing token, and rejected response",async()=>{
 const ok="/repos/samuelq800/econmind-os-world-simulation/pulls/260";let calls=0;const fail=async()=>{calls++;return{ok:false,status:403,json:async()=>{throw Error("never read body")}}};
 for(const route of ["https://api.github.com"+ok,ok+"?q=1",ok.replace("260","261"),ok.replace("samuelq800","another"),ok+"/../secrets"])await assert.rejects(worldGet(route,"fixture-token",fail),/WORLD_ROUTE/);
 for(const token of ["","x\ny"])await assert.rejects(worldGet(ok,token,fail),/WORLD_TOKEN/);
 assert.equal(calls,0);const delays=[];await assert.rejects(worldGet(ok,"fixture-token",fail,async ms=>{delays.push(ms)}),/WORLD_EVIDENCE_403/);assert.equal(calls,4);assert.deepEqual(delays,[250,500,1000]);
});

test("transient 403 retries the same exact authenticated request, up to 3 times",async()=>{
 const route="/repos/samuelq800/econmind-os-world-simulation/pulls/260",delays=[];let calls=0;
 const result=await worldGet(route,"fixture-token",async(url,o)=>{assert.equal(url,"https://api.github.com"+route);assert.equal(o.method,"GET");assert.equal(o.redirect,"error");assert.equal(o.headers.Authorization,"Bearer fixture-token");calls++;return calls===4?{ok:true,json:async()=>({merged:true})}:{ok:false,status:403,headers:new Headers()};},async ms=>delays.push(ms));
 assert.deepEqual(result,{merged:true});assert.equal(calls,4);assert.deepEqual(delays,[250,500,1000]);
});
test("explicit quota exhaustion or unavailable retry window fails closed without repeated calls",async()=>{
 const route="/repos/samuelq800/econmind-os-world-simulation/pulls/263";
 for(const headers of [{"x-ratelimit-remaining":"0"},{"retry-after":"60"},{"retry-after":"not-a-date"}]){let calls=0;await assert.rejects(worldGet(route,"fixture-token",async()=>{calls++;return{ok:false,status:403,headers:new Headers(headers)}},async()=>{throw Error("must not retry")}),/WORLD_EVIDENCE_403/);assert.equal(calls,1);}
 let calls=0;await assert.rejects(worldGet(route,"fixture-token",async()=>{calls++;return{ok:false,status:404,headers:new Headers()}},async()=>{throw Error("must not retry")}),/WORLD_EVIDENCE_404/);assert.equal(calls,1);
});
test("short Retry-After is respected without changing route or credentials",async()=>{
 const route="/repos/samuelq800/econmind-os-world-simulation/pulls/260",delays=[];let calls=0;
 const result=await worldGet(route,"fixture-token",async()=>++calls===2?{ok:true,json:async()=>true}:{ok:false,status:403,headers:new Headers({"retry-after":"1"})},async ms=>delays.push(ms));assert.equal(result,true);assert.deepEqual(delays,[1000]);
});
