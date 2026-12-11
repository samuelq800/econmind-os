import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { test } from "node:test";
import { actionsIssuer, createSeason1WitnessActionsAuth, fetchActionsJwks } from "./season1-h0-witness-actions-oidc.mjs";

const trusted=generateKeyPairSync("rsa",{modulusLength:2048});
const rogue=generateKeyPairSync("rsa",{modulusLength:2048});
const jwk={...trusted.publicKey.export({format:"jwk"}),kid:"fixture-key",use:"sig",alg:"RS256"};
const epoch=1796922000;
const pin={
  subject:"fixture-exact-reviewed-subject",environmentNodeId:"fixture-environment-node",
  audience:"e2e-witness",runId:"100",checkRunId:"200",sha:"a".repeat(40),dispatcherId:134145263,
};
const claims={
  iss:actionsIssuer,aud:pin.audience,sub:pin.subject,
  nbf:epoch-120,iat:epoch-10,exp:epoch+290,
  repository:"samuelq800/econmind-os",repository_id:"1308370230",repository_owner_id:"258837680",
  ref:"refs/heads/main",ref_type:"branch",
  workflow_ref:"samuelq800/econmind-os/.github/workflows/release-world-v2-schema.yml@refs/heads/main",
  workflow_sha:pin.sha,sha:pin.sha,event_name:"workflow_dispatch",runner_environment:"github-hosted",
  environment:"supabase-production",environment_node_id:pin.environmentNodeId,
  run_id:"100",run_attempt:"1",check_run_id:"200",actor_id:"134145263",
};
function token({claim={},head={},key=trusted.privateKey}={}){
  const encode=(obj)=>Buffer.from(JSON.stringify(obj)).toString("base64url");
  const value=encode({alg:"RS256",kid:"fixture-key",typ:"JWT",...head})+"."+encode({...claims,...claim});
  return "Bearer "+value+"."+sign("RSA-SHA256",Buffer.from(value),key).toString("base64url");
}
function auth(keys=[jwk]){
  return createSeason1WitnessActionsAuth({
    enrollment:pin,
    readJwks:async()=>({keys}),
    now:()=>epoch*1000,
  });
}
test("only enrolled protected job accepts an authentic RS256 token",async()=>{
  const r=await auth()(token(),pin.audience);
  assert.equal(r.runId,"100");
  assert.equal(r.checkRunId,"200");
  assert.equal(r.dispatcherId,134145263);
});
for(const [name,opts,keys,aud] of [
  ["wrong signature",{key:rogue.privateKey}],
  ["expired",{claim:{exp:epoch}}],
  ["not yet valid",{claim:{nbf:epoch+1}}],
  ["future issued",{claim:{iat:epoch+1}}],
  ["long token lifetime",{claim:{exp:epoch+601}}],
  ["wrong issuer",{claim:{iss:"https://not-github.invalid"}}],
  ["wrong audience",{claim:{aud:"other"}}],
  ["multi audience",{claim:{aud:[pin.audience,"other"]}}],
  ["wrong subject",{claim:{sub:"different"}}],
  ["different caller audience",{},undefined,"other"],
  ["fork repository ID",{claim:{repository_id:"888"}}],
  ["wrong owner ID",{claim:{repository_owner_id:"888"}}],
  ["not main",{claim:{ref:"refs/heads/test"}}],
  ["wrong workflow",{claim:{workflow_ref:"samuelq800/econmind-os/.github/workflows/ci.yml@refs/heads/main"}}],
  ["wrong workflow commit",{claim:{workflow_sha:"b".repeat(40)}}],
  ["wrong environment",{claim:{environment:"supabase-staging"}}],
  ["wrong immutable environment",{claim:{environment_node_id:"other"}}],
  ["replayed attempt",{claim:{run_attempt:"2"}}],
  ["wrong run",{claim:{run_id:"101"}}],
  ["wrong job",{claim:{check_run_id:"201"}}],
  ["wrong dispatcher",{claim:{actor_id:"258837680"}}],
  ["wrong event",{claim:{event_name:"pull_request"}}],
  ["arbitrary key URL",{head:{jku:"https://untrusted.invalid/jwks"}}],
  ["algorithm substitution",{head:{alg:"HS256"}}],
  ["unknown key",{head:{kid:"not-present"}}],
  ["ambiguous key",{},[jwk,jwk]],
]) test(name,async()=>{
  await assert.rejects(auth(keys)(token(opts),aud??pin.audience),/SEASON1_H0_WITNESS_ACTIONS_IDENTITY_DENIED/u);
});
test("JWKS caller uses only official URL, forbids redirects and enforces body cap",async()=>{
  const x=await fetchActionsJwks(async(url,init)=>{
    assert.equal(url,actionsIssuer+"/.well-known/jwks");
    assert.equal(init.redirect,"error");
    return new Response(JSON.stringify({keys:[jwk]}));
  });
  assert.deepEqual(x,{keys:[jwk]});
  await assert.rejects(fetchActionsJwks(async()=>new Response("x".repeat(65537))),/ACTIONS_IDENTITY_DENIED/u);
});
