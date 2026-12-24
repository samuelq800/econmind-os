import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {fixed} from "./preopen-ticket-native-review.mjs";
import {renderBoundTicket} from "./preopen-ticket-bound-sql.mjs";
const original=readFileSync(process.env.PREOPEN_ORIGINAL_OWNER_SQL,"utf8");
const now=Date.parse("2026-12-24T12:00:00.000Z"),at=n=>new Date(now+n).toISOString(),h="a".repeat(64);
const m={...fixed,registrationRef:"ISOLATED_TEST",holderId:"ISOLATED_HOST",capacityBindingSha256:h,instanceSha256:h,hostAttestationSha256:h,loginOid:13000,sessionPid:200,serverStart:at(-60000),backendStart:at(-30000),observedAt:at(-4000),validFrom:at(-2000),validUntil:at(120000),osCommit:"b".repeat(40),worldCommit:"c".repeat(40),priorLoginRunId:"123",priorLoginManifestSha256:h,approvalManifestSha256:h};
test("native plan guards H0 and original 490 before owner edges, restores ACL before one exact insert",()=>{
 const sql=renderBoundTicket(m,original,now);
 const marks=["lock table world_v2.world_head","lock table world_v2.preopen_ticket","do $native_ticket_guard$","PREOPEN_TICKET_REVIEW_TARGET_OR_WRITER","PREOPEN_NATIVE_ACTUAL_490_H0_REQUIRED","grant world_v2_admission_owner","do $owner_restored$","insert into world_v2.preopen_ticket","preopen_scope_current(","commit;"];let last=-1;for(const k of marks){const i=sql.indexOf(k,last+1);assert.ok(i>last,k);last=i}
 assert.equal((sql.match(/insert into world_v2.preopen_ticket/g)||[]).length,1);assert.doesNotMatch(sql,/grant create on schema|REVIEW_ONLY_UNBOUND_PREOPEN_TICKET|rollback;/i);
});
test("rejects original drift, invalid manifest and expired observation",()=>{
 assert.throws(()=>renderBoundTicket(m,original+" ",now),/SOURCE_DIGEST/);
 assert.throws(()=>renderBoundTicket({...m,worldId:"WRONG"},original,now));
 assert.throws(()=>renderBoundTicket({...m,validUntil:at(1)},original,now),/WINDOW/);
});