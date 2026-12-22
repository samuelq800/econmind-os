import assert from "node:assert/strict";
import { season1H0ObserverWorldSource as prior } from "./season1-490-verified-world-source.mjs";
import { deriveObserverInstallBinding } from "./season1-h0-observer.mjs";
import { reviewExistingObserver, reviewFirstObserverRow } from "./review-existing-observer.mjs";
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
// The exact preflight is review-only, even at the maximum remaining lifetime.
const edge = await review({}, {expires:new Date(now+900000).toISOString()});
assert.equal(edge.body.purpose,"EXISTING_OBSERVER_REVIEW_ONLY");
assert.deepEqual(Object.keys(edge).sort(),["body","reviewSha256"]);
for(const args of [
  [{},{expires:new Date(now+900001).toISOString()}],
  [{},{},{observedAt:seen.observedAt.replace(".000Z","Z")}],
  [{},{},{blocked:policy.blocked}]
]) await assert.rejects(review(...args),/EXISTING_OBSERVER_REVIEW_INPUT/);
console.log("PASS: deterministic #248 compilation, blocked profile sensitivity, 12 original + 3 envelope refusals",result.body.programSha256);

// Offline only. Synthetic catalog variants stand for distinct provider
// digests. This does not reproduce PostgreSQL catalog serialization.
const {createHash} = await import("node:crypto");
const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const layout = {columnAcl: [], forceRls: true};
const before = digest(layout);
const reviewed = await review({}, {before}, {before});
for (const changed of [{...layout, columnAcl: ["different"]}, {...layout, forceRls: false}]) {
  await assert.rejects(review({}, {before}, {before:digest(changed)}), /EXISTING_OBSERVER_REVIEW_INPUT/);
}
const pins = {beforeCatalogSha256:digest("observer catalog"), writerOid:43, readerOid:44};
const first = {
  state:"ABSENT", ticketState:"ABSENT", ticketRows:null,
  targetSha256:owner.targetSha256, bindingSha256:owner.observerBindingSha256,
  catalogSha256:pins.beforeCatalogSha256, readOnly:true, rolesScoped:true,
  exactRuntimeAcl:false, writerOid:43, readerOid:44, worldInitialized:false,
  worldVersion:null, eventSequence:null, simulationRows:0
};
const compare = (row, expected=pins) => reviewFirstObserverRow(reviewed, expected, row);
const kept = compare(first);
assert.deepEqual(kept.observation, first);
assert.equal(kept.purpose, "EXISTING_OBSERVER_REVIEW_ONLY");
assert.equal(kept.reviewSha256, reviewed.reviewSha256);
assert.ok(Object.isFrozen(kept.observation));
const {ticketRows, ...missing} = first;
for (const row of [missing, {...first, ticketRows:0}, {...first, catalogSha256:before},
  {...first, state:"INSTALLED", ticketState:"EMPTY", ticketRows:0, exactRuntimeAcl:true},
  {...first, readerOid:43, writerOid:44}, {...first, rolesScoped:false},
  {...first, targetSha256:before}, {...first, bindingSha256:before}, {...first, extra:true}]) {
  assert.throws(() => compare(row), /EXISTING_OBSERVER_REVIEW_INPUT/);
}
assert.throws(() => compare({...first, readerOid:43}, {...pins, readerOid:43}), /EXISTING_OBSERVER_REVIEW_INPUT/);
assert.throws(() => reviewFirstObserverRow({...reviewed}, pins, first), /EXISTING_OBSERVER_REVIEW_INPUT/);
for (const catalog of [reviewed.body.before, reviewed.body.blocked]) {
  assert.throws(() => compare({...first, catalogSha256:catalog}, {...pins, beforeCatalogSha256:catalog}),
    /EXISTING_OBSERVER_REVIEW_INPUT/);
}
first.ticketRows = 0;
assert.equal(kept.observation.ticketRows, null);
console.log("PASS: first raw row retained, 2 synthetic profile changes and 13 readback mismatches refused");
