import test from "node:test";
import assert from "node:assert/strict";
import { action, publishAction, validateAdmissionManifest, bindSourceGuard } from "./season1-native-admission-release.mjs";
const now=Date.now();
const fixture=()=>({
 schemaVersion:"season1-native-admission-release-v1",
 purpose:action,osCommit:"a".repeat(40),worldCommit:"b".repeat(40),worldPrHead:"c".repeat(40),
 sourceNativeRunId:"12345",sourceAuthorizationSha256:"d".repeat(64),
 renderedSqlSha256:"e".repeat(64),protection:"f".repeat(64),
 expiresAt:new Date(now+300000).toISOString()
});
test("only exact typed, bounded manifest permits renderer",()=>{
 const m=fixture();assert.deepEqual(validateAdmissionManifest(m,now),m);
 for(const x of [{...m,sourceNativeRunId:"1;drop table x"},{...m,sourceAuthorizationSha256:"bad"},{...m,purpose:"START"},{...m,extra:true},{...m,expiresAt:new Date(now-1).toISOString()},{...m,expiresAt:new Date(now+7200000).toISOString()}])
  assert.throws(()=>validateAdmissionManifest(x,now),/NATIVE_ADMISSION_MANIFEST/);
});
test("source provenance guard is inside transaction before schema write",()=>{
 const m=fixture(),sql=bindSourceGuard("BEGIN;\nSELECT 1;\nCOMMIT;",m);
 assert.ok(sql.startsWith("BEGIN;\nLOCK TABLE world_v2.world_head"));
 assert.ok(sql.indexOf("NATIVE_ADMISSION_SOURCE_OR_BASELINE_REQUIRED")<sql.indexOf("SELECT 1;\nCOMMIT;"));
 assert.ok(sql.includes("a.native_run_id=12345"));
 assert.ok(sql.endsWith("COMMIT;"));
 assert.throws(()=>bindSourceGuard("SELECT 1;",m),/NATIVE_ADMISSION_REVIEWED_TRANSACTION/);
});

test("native admission publication demands exact earlier install and two review rows",()=>{
 const m={...fixture(),purpose:publishAction,installNativeRunId:"23456",installManifestSha256:"9".repeat(64)};
 assert.deepEqual(validateAdmissionManifest(m,now),m);
 assert.throws(()=>validateAdmissionManifest({...m,installNativeRunId:"not-a-run"},now),/NATIVE_ADMISSION_MANIFEST/);
 const sql=bindSourceGuard("BEGIN;\nSELECT world_v2.publish_season1_native_dual_admission();\nCOMMIT;",m);
 assert.ok(sql.includes("count(*) FROM world_v2.season1_admission_operator_review)<>2"));
 assert.ok(sql.includes("count(DISTINCT evidence_sha256)"));
 assert.ok(sql.indexOf("NATIVE_ADMISSION_SOURCE_OR_BASELINE_REQUIRED")<sql.indexOf("publish_season1_native_dual_admission()"));
});
