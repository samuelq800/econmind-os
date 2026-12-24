import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fixed } from "./preopen-ticket-native-review.mjs";
import { renderIssuerTransactionReview, SOURCE_SHA } from "./preopen-ticket-issuer-transaction-review.mjs";
const original = readFileSync(process.env.PREOPEN_ORIGINAL_OWNER_SQL, "utf8");
const now = Date.parse("2026-12-24T12:00:00.000Z");
const at = n => new Date(now+n).toISOString(), h="a".repeat(64);
const manifest = {...fixed,registrationRef:"ISOLATED_TEST",holderId:"ISOLATED_HOST",capacityBindingSha256:h,
  instanceSha256:h,hostAttestationSha256:h,loginOid:13000,sessionPid:200,
  serverStart:at(-60000),backendStart:at(-30000),observedAt:at(-4000),validFrom:at(-2000),
  validUntil:at(120000),osCommit:"b".repeat(40),worldCommit:"c".repeat(40),
  priorLoginRunId:"123",priorLoginManifestSha256:h,approvalManifestSha256:h};
test("exact original owner locks and membership restoration precede immutable insert",()=>{
  const a=renderIssuerTransactionReview(manifest, original, now),sql=a.sql;
  const marks=["REVIEW_ONLY_UNBOUND_PREOPEN_TICKET","lock table world_v2.preopen_ticket","lock table world_v2.world_head",
    "do $owner_baseline$","grant world_v2_admission_owner","set local role world_v2_admission_owner",
    "preopen_admission_scope(","set local role world_v2_finance_budget_source_owner","preopen_capacity_scope(",
    "revoke world_v2_admission_owner","do $owner_restored$","insert into world_v2.preopen_ticket","preopen_scope_current(","rollback;"];
  let last=-1;for(const mark of marks){const i=sql.indexOf(mark,last+1);assert.ok(i>last,mark);last=i}
  assert.equal(a.originalSha256,SOURCE_SHA);
  for(const k of ["canIssue","canRegister","canStart"]) assert.equal(a[k],false);
  assert.doesNotMatch(sql,/grant create on schema|\bcommit\s*;/i);
  assert.doesNotMatch(sql,/REVIEW_ONLY_OWNER_REVOCATION_LOCKS_UNBOUND/);
});
test("reject source drift and expired or forged ticket manifest",()=>{
  assert.throws(()=>renderIssuerTransactionReview(manifest,original+"\n",now),/SOURCE_DIGEST/);
  assert.throws(()=>renderIssuerTransactionReview({...manifest,validUntil:at(1)},original,now),/WINDOW/);
  assert.throws(()=>renderIssuerTransactionReview({...manifest,worldId:"WRONG"},original,now));
});
