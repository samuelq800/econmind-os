import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { test } from "node:test";
import { forward490Canonical as canonical } from "./season1-490-forward.mjs";
import { createSeason1H0CatalogWitnessService } from "./season1-h0-preinstall-witness-service.mjs";
const stamp = Date.parse("2026-12-10T15:55:00.000Z");
const expected = {state:"CATALOG_PREREQUISITES_ABSENT",ledger:"530cc4522fe42567d2308f7b514c62c40baf2c076b5171b68d0073cc0af9ed43",targetSha256:"1".repeat(64),witnessPolicySha256:"2".repeat(64),installTicketId:"00000000-0000-4000-8000-000000000001",runSha256:"3".repeat(64),manifestSha256:"4".repeat(64),nativeApprovalSha256:"5".repeat(64)};
function fixture({request={},encoding,authorization="fixture",caller={},approval={},catalog={},delay=0}={}) {
  const key=generateKeyPairSync("ed25519");
  const calls=[];
  let millis=stamp;
  const attest=createSeason1H0CatalogWitnessService({
    policy:{targetSha256:expected.targetSha256,witnessPolicySha256:expected.witnessPolicySha256,actionsAudience:"fixture-only",publicKeyPem:key.publicKey.export({format:"pem",type:"spki"})},
    async authenticateActions(auth,aud) {
      calls.push("auth"); assert.equal(auth,"fixture"); assert.equal(aud,"fixture-only");
      return {repo:"samuelq800/econmind-os",repositoryId:1308370230,workflowRef:"samuelq800/econmind-os/.github/workflows/release-world-v2-schema.yml@refs/heads/main",ref:"refs/heads/main",event:"workflow_dispatch",environment:"supabase-production",audience:"fixture-only",attempt:1,runId:"11",checkRunId:"22",sha:"6".repeat(40),dispatcherId:134145263,...caller};
    },
    async verifyNativeApproval(input) {
      calls.push("approval"); assert.deepEqual(input,{runId:"11",checkRunId:"22",sha:"6".repeat(40),dispatcherId:134145263});
      return {runId:"11",checkRunId:"22",mainSha:"6".repeat(40),dispatcherId:134145263,environmentId:29683682828,approvedBy:258837680,expected:{...expected},expiresAt:new Date(stamp+120000).toISOString(),...approval};
    },
    async readFixedCatalog(...args) {
      calls.push("read"); assert.deepEqual(args,[]);
      return {state:expected.state,ledger:expected.ledger,targetSha256:expected.targetSha256,observedAt:new Date(stamp).toISOString(),...catalog};
    },
    async sign(bytes) {
      calls.push("sign"); millis+=delay;
      assert(bytes.toString().startsWith("EconMindOS/season1-observer-preinstall-witness/v1\n"));
      return sign(null,bytes,key.privateKey).toString("base64url");
    },
    now:()=>millis,
  });
  const bodyBytes=Buffer.from(encoding??canonical({...expected,...request}));
  return {calls,run:()=>attest({bodyBytes,authorization})};
}
test("signs the independently approved fixed read, without sending guessed data to the probe",async()=>{
  const f=fixture();
  const p=await f.run();
  assert.deepEqual(p.body,{...expected,observedAt:new Date(stamp).toISOString()});
  assert.deepEqual(f.calls,["auth","approval","read","sign"]);
});
for(const [name,change,calls] of [
 ["SQL option denied",{request:{sql:"select 1"}},[]],
 ["target substitution denied",{request:{targetSha256:"7".repeat(64)}},[]],
 ["oversized payload denied",{encoding:" ".repeat(4097)},[]],
 ["oversized authorization denied",{authorization:"x".repeat(8193)},[]],
 ["duplicate key serialization denied",{encoding:canonical(expected).replace("{",'{"state":"duplicate",')},[]],
 ["fork denied",{caller:{repositoryId:111}},["auth"]],
 ["wrong OIDC audience denied",{caller:{audience:"other"}},["auth"]],
 ["attempt replay denied",{caller:{attempt:2}},["auth"]],
 ["missing native job denied",{caller:{checkRunId:undefined}},["auth"]],
 ["wrong native job denied",{approval:{checkRunId:"23"}},["auth","approval"]],
 ["unapproved native reviewer denied",{approval:{approvedBy:134145263}},["auth","approval"]],
 ["valid-looking but unbound run denied",{approval:{runId:"12"}},["auth","approval"]],
 ["different approved digest denied",{approval:{expected:{...expected,manifestSha256:"7".repeat(64)}}},["auth","approval"]],
 ["database target drift denied",{catalog:{targetSha256:"7".repeat(64)}},["auth","approval","read"]],
 ["stale catalog denied",{catalog:{observedAt:new Date(stamp-60000).toISOString()}},["auth","approval","read"]],
 ["signer delay denies a stale envelope",{delay:60000},["auth","approval","read","sign"]],
]) test(name,async()=>{
 const f=fixture(change);
 await assert.rejects(f.run,/SEASON1_H0_WITNESS_SERVICE_DENIED/u);
 assert.deepEqual(f.calls,calls);
});
