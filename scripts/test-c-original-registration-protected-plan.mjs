import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import {renderProtectedCOriginal} from "./c-original-registration-protected-plan.mjs";
const dir=process.argv[2]; assert.ok(dir);
const f=n=>readFileSync(path.join(dir,n));
const input={industryBytes:f("registrar.json"),rentBytes:f("rent-bundle.json"),industryPlanBytes:f("industry-route.json"),rentPlanBytes:f("rent-route.json"),readbackBytes:f("readback.sql")};
const pins={industry:"0f3d90eac24427b0ddf446c089105bbc5f1bb4222ad795e51e5978641c138a87",rent:"bc63a01293704a139efbf1bd541c39f1f97799d46a631581df680111353fd823"};
for(const scope of ["industry","rent"]){
 const p=renderProtectedCOriginal(scope,input);
 assert.equal(p.sha256,pins[scope]);
 assert.ok(p.sql.startsWith("BEGIN ISOLATION LEVEL SERIALIZABLE;")&&p.sql.endsWith("COMMIT;\n"));
 assert.equal((p.sql.match(/GRANT world_v2_/g)||[]).length,3);
 assert.equal((p.sql.match(/REVOKE world_v2_/g)||[]).length,3);
 assert.ok(p.sql.includes("C_ORIGINAL_ROLE_GRAPH_DRIFT")&&p.sql.includes("C_ORIGINAL_LOCKED_H0_REQUIRED"));
 assert.equal(p.canStart,false);
 console.log(scope,p.sha256,p.proofSha256);
}
assert.throws(()=>renderProtectedCOriginal("trade",input));
for(const k of Object.keys(input)) assert.throws(()=>renderProtectedCOriginal("industry",{...input,[k]:Buffer.concat([input[k],Buffer.from(" ")])}));
console.log("C_ORIGINAL_PINNED_PLAN_SCOPE_TAMPER_TEST_PASS");
