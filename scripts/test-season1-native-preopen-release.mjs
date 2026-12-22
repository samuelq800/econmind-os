import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {purpose,sourceSha,bridgeSha,validatePreopenManifest,renderPreopenInstall} from "./season1-native-preopen-release.mjs";
const now=Date.now(),hex="a".repeat(64),commit="b".repeat(40);
const fixture=()=>({schemaVersion:"season1-native-preopen-install-v1",purpose,osCommit:commit,worldCommit:commit,world260Head:commit,world269Head:commit,
 sourceNativeRunId:"123",admissionNativeRunId:"456",financeNativeRunId:"789",sourceAuthorizationSha256:hex,admissionManifestSha256:hex,financeManifestSha256:hex,
 admissionRef:"ADMISSION_"+"A".repeat(64),capacityDigest:hex,sourceSqlSha256:sourceSha,bridgeSqlSha256:bridgeSha,planSha256:hex,protection:hex,expiresAt:new Date(now+300000).toISOString()});
test("exact source and prior native finance manifest required",()=>{
 const m=fixture();assert.deepEqual(validatePreopenManifest(m,now),m);
 for(const bad of [{...m,financeNativeRunId:"0"},{...m,bridgeSqlSha256:hex},{...m,admissionRef:"bad"},{...m,extra:1},{...m,expiresAt:new Date(now+7200000).toISOString()}])assert.throws(()=>validatePreopenManifest(bad,now),/NATIVE_PREOPEN_MANIFEST/);
});
test("actual exact original source plus bridge before temporary role revoke",()=>{
 const base=readFileSync(process.env.PREOPEN_BASE_SQL,"utf8"),bridge=readFileSync(process.env.PREOPEN_BRIDGE_SQL,"utf8"),m=fixture();
 const result=renderPreopenInstall(base,bridge,m);
 const first=result.indexOf("NATIVE_PREOPEN_ACTUAL_BASELINE_REQUIRED"),role=result.indexOf("create role world_v2_preopen_bootstrap");
 assert.ok(first>=0&&first<role);
 const bridgeAt=result.indexOf(bridge),revoke=result.indexOf("reset role;\nrevoke create on schema world_v2 from world_v2_preopen_owner;");
 assert.ok(bridgeAt>=0&&bridgeAt<revoke&&result.indexOf("NATIVE_PREOPEN_UNEXPECTED_AUTHORITY")<revoke);
 assert.equal(result.split(bridge).length,2);
 assert.equal([...result.matchAll(/^commit;$/gmu)].length,1);
 assert.equal([...result.matchAll(/^begin;$/gmu)].length,1);
 assert.throws(()=>renderPreopenInstall(base+"\n-- changed",bridge,m),/NATIVE_PREOPEN_SOURCE_BYTES/);
 assert.throws(()=>renderPreopenInstall(base,bridge+"\n-- changed",m),/NATIVE_PREOPEN_SOURCE_BYTES/);
});
