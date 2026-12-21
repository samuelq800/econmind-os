import assert from "node:assert/strict";
import { season1H0ObserverWorldSource as prior } from "./season1-490-verified-world-source.mjs";
import { deriveObserverInstallBinding } from "./season1-h0-observer.mjs";
import { reviewExistingObserver } from "./review-existing-observer.mjs";
const owner = {
  reviewedWorldMerge: prior.merge, sourceScopeSha256: prior.scopeSha256,
  registrarOid: 42, installTicketId: "12345678-1234-4123-8123-123456789123",
  approvedInstallerRunSha256: "a".repeat(64), targetSha256: "b".repeat(64)
};
owner.observerBindingSha256 = deriveObserverInstallBinding(owner);
const now = 1800000000000;
const policy = {before:"c".repeat(64), blocked:"d".repeat(64),
  expires:new Date(now+300000).toISOString(), witnessPolicySha256:"e".repeat(64)};
const seen = {state:"EXISTING_CATALOG_PREFLIGHT_ONLY", before:policy.before,
  observedAt:new Date(now).toISOString(), targetSha256:owner.targetSha256,
  ledger:"530cc4522fe42567d2308f7b514c62c40baf2c076b5171b68d0073cc0af9ed43"};
const review = (o={},p={},s={})=>reviewExistingObserver(process.argv[2],
  {...owner,...o},{...policy,...p},{...seen,...s},now);
const result = await review();
assert.deepEqual(result,await review());
assert.notEqual(result.body.programSha256,(await review({}, {blocked:"f".repeat(64)})).body.programSha256);
for(const args of [[{registrarOid:0}],[{observerBindingSha256:"f".repeat(64)}],
  [{approvedInstallerRunSha256:"1".repeat(64)}],[{reviewedWorldMerge:result.body.worldMerge}],
  [{},{blocked:policy.before}],[{},{expires:seen.observedAt}],
  [{},{},{state:"CATALOG_PREREQUISITES_ABSENT"}],[{},{},{before:policy.blocked}],
  [{},{},{ledger:"0".repeat(64)}],[{},{},{targetSha256:policy.before}],
  [{},{},{observedAt:new Date(now-60000).toISOString()}],
  [{},{},{observedAt:new Date(now+1).toISOString()}]]) await assert.rejects(review(...args));
console.log("PASS: deterministic #248 compilation, blocked profile sensitivity, 12 refusals",result.body.programSha256);
