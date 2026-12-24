import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { createHandoffChallenge,sealWriterHandoff,openWriterHandoff,hostKeySha256 } from "./preopen-ticket-encrypted-handoff-review.mjs";
const now=Date.parse("2026-12-24T13:00:00.000Z"),at=n=>new Date(now+n).toISOString();
const host=generateKeyPairSync("ed25519"),other=generateKeyPairSync("ed25519");
const publicKey=k=>k.publicKey.export({type:"spki",format:"der"}).toString("base64");
const pub=publicKey(host);
const make=()=>createHandoffChallenge({runId:"1234567",intentSha256:"a".repeat(64),
  hostKeySha256:hostKeySha256(pub),expiresAt:at(120000)},now);
const journal=Buffer.from('{"event":"ISOLATED_TEST_ONLY","secretLike":"not-a-secret"}');
const seal=c=>sealWriterHandoff(c.challenge,journal,at(-1000),host.privateKey,now);
const open=(raw,c,seen=new Set(),clock=now,key=pub)=>openWriterHandoff(raw,c.challenge,c.recipientPrivateKey,key,seen,clock);
test("exact encrypted signed challenge roundtrip; no plaintext and no authority",()=>{
  const c=make(),raw=seal(c),result=open(raw,c);
  assert.ok(!raw.includes(journal));assert.ok(!raw.includes(Buffer.from(journal.toString("base64"))));
  assert.deepEqual(result.journal,journal);assert.equal(result.challengeSha256,c.challengeSha256);
  for(const key of ["nativeApprovalVerified","hostProvenanceVerified","canIssue","canRegister","canStart"])assert.equal(result[key],false);
});
test("reject wrong challenge, run, intent, recipient, host",()=>{
  const c=make(),raw=seal(c),otherChallenge=make();
  assert.throws(()=>open(raw,otherChallenge));assert.throws(()=>open(raw,c,new Set(),now,publicKey(other)),/HOST_KEY/);
  assert.throws(()=>sealWriterHandoff(c.challenge,journal,at(-1000),other.privateKey,now),/HOST_KEY/);
  for(const [key,value] of [["runId","9876"],["attempt",2],["intentSha256","b".repeat(64)]])
    assert.throws(()=>open(Buffer.from(JSON.stringify({...JSON.parse(raw),[key]:value})),c),/ENVELOPE_BINDING/);
});
test("reject authenticated ciphertext/tag/IV tampering, unknown fields and noncanonical JSON",()=>{
  const c=make(),raw=seal(c);
  for(const key of ["ciphertext","tag","iv"]){
    const x=JSON.parse(raw),b=Buffer.from(x[key],"base64");b[0]^=1;x[key]=b.toString("base64");
    assert.throws(()=>open(Buffer.from(JSON.stringify(x)),c),/AUTHENTICATION/);
  }
  assert.throws(()=>open(Buffer.from(JSON.stringify({...JSON.parse(raw),extra:true})),c),/FIELDS/);
  assert.throws(()=>open(Buffer.from(raw.toString()+"\n"),c),/CANONICAL/);
});
test("reject stale/expired/future observations, duplicates and oversized journal",()=>{
  const c=make(),raw=seal(c),seen=new Set();
  open(raw,c,seen);assert.throws(()=>open(raw,c,seen),/REPLAY/);
  assert.throws(()=>open(raw,c,new Set(),now+120000),/EXPIRY/);
  assert.throws(()=>open(raw,c,new Set(),now+90000),/PAYLOAD_BINDING/);
  for(const clock of [at(-91000),at(1)])
    assert.throws(()=>sealWriterHandoff(c.challenge,journal,clock,host.privateKey,now),/OBSERVATION/);
  assert.throws(()=>sealWriterHandoff(c.challenge,Buffer.alloc(8193),at(0),host.privateKey,now),/OBSERVATION/);
});
