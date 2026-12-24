import test from "node:test";
import assert from "node:assert/strict";
import { reviewIssuerIntent, bindWriterObservation } from "./preopen-ticket-issuer-intent-review.mjs";
import { fixed } from "./preopen-ticket-native-review.mjs";
const now = Date.parse("2026-12-24T12:00:00.000Z");
const at = ms => new Date(now + ms).toISOString();
const intent = { purpose:"ISSUE_ONE_PREOPEN_TICKET_NO_START", worldId:fixed.worldId,
  registrationRef:"REGISTERED_REVIEW_TEST", holderId:"SEOUL_REVIEW_TEST", osCommit:"a".repeat(40),
  worldCommit:"b".repeat(40), imageSha256:"c".repeat(64), nodeConfigSha256:"d".repeat(64),
  hostAttestationSha256:"e".repeat(64), capacityBindingSha256:"f".repeat(64),
  instanceSha256:"1".repeat(64), priorLoginRunId:"1234", priorLoginManifestSha256:"2".repeat(64), expiresAt:at(300000) };
const event = { event:"PREOPEN_SESSION_AWAITING_REGISTRATION", worldId:fixed.worldId,
  holder:intent.holderId, registrationRef:intent.registrationRef, writerSession:{
    login:fixed.login,effective_login:fixed.login,auth:"scram-sha-256:"+fixed.login,login_oid:"1234",
    session_pid:4567,server_start:at(-600000),backend_start:at(-20000),read_only:"off"
  },clockStarted:false };
const eventBuf = (e=event) => Buffer.from(JSON.stringify(e));
test("intent digest canonical and immutable deployment parameters bind",()=>{
  const a=reviewIssuerIntent(intent,now),b=reviewIssuerIntent(Object.fromEntries(Object.entries(intent).reverse()),now);
  assert.equal(a.intentSha256,b.intentSha256);assert.equal(a.canIssue,false);
  for(const key of ["imageSha256","nodeConfigSha256","hostAttestationSha256","capacityBindingSha256","instanceSha256"])
    assert.notEqual(reviewIssuerIntent({...intent,[key]:"3".repeat(64)},now).intentSha256,a.intentSha256);
});
test("fresh actual-format observation binds exact intent without granting authority",()=>{
  const a=bindWriterObservation(intent,eventBuf(),at(-1000),now);
  assert.equal(a.manifest.approvalManifestSha256,a.intentSha256);assert.equal(a.manifest.sessionPid,4567);
  assert.equal(a.manifest.registrationRef,intent.registrationRef);assert.equal(a.nativeApprovalVerified,false);
  for(const k of ["canIssue","canRegister","canStart","hostProvenanceVerified"]) assert.equal(a[k],false);
});
test("reject wrong identity, stale/future journal, expired approval and clock start",()=>{
  for(const input of [{...intent,evil:true},{...intent,expiresAt:at(5000)},{...intent,imageSha256:"0".repeat(64)}])
    assert.throws(()=>reviewIssuerIntent(input,now));
  for(const bad of [at(-90001),at(1)]) assert.throws(()=>bindWriterObservation(intent,eventBuf(),bad,now));
  for(const bad of [{...event,clockStarted:true},{...event,holder:"WRONG"},{...event,registrationRef:"WRONG"}])
    assert.throws(()=>bindWriterObservation(intent,eventBuf(bad),at(-1000),now));
});
