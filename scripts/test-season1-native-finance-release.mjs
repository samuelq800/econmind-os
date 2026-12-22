import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { install,publish,validateFinanceManifest,bindFinanceInstall,validatePlan } from "./season1-native-finance-release.mjs";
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
 const transactions=Array.from({length:70},(_,i)=>{const sql="begin isolation level repeatable read;\nselect "+(i+1)+";\ncommit;";return{id:"COUNTRY_"+String(i+1).padStart(2,"0"),sql,sha256:sha(sql)};});
 const plan={purpose:publish,transactions,readback:"select 1"};
 assert.deepEqual(validatePlan(plan,m),plan);
 for(const other of ["begin;","begin isolation level read committed;","begin isolation level serializable;"]){
  const sql=transactions[0].sql.replace(/^begin isolation level repeatable read;/u,other);
  assert.throws(()=>validatePlan({...plan,transactions:[{...transactions[0],sql,sha256:sha(sql)},...transactions.slice(1)]},m),/NATIVE_FINANCE_EXACT_TRANSACTIONS/);
 }
 assert.throws(()=>validatePlan({...plan,transactions:transactions.slice(0,69)},m),/NATIVE_FINANCE_EXACT_TRANSACTIONS/);
 assert.throws(()=>validatePlan({...plan,transactions:[{...transactions[0],sql:"begin; select 900; commit;"},...transactions.slice(1)]},m),/NATIVE_FINANCE_EXACT_TRANSACTIONS/);
});
