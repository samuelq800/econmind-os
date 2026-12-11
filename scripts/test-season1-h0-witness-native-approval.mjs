/** Native GitHub/World evidence fixture. No network or SQL. */
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { observerOwnerFixture } from "./fixtures/world-v2-season1-h0-scoped-owner.mjs";
import { deriveObserverInstallBinding, describeObserverInstall, observerInstallSigningBytes } from "./season1-h0-observer.mjs";
import { createSeason1WitnessNativeApproval } from "./season1-h0-witness-native-approval.mjs";

const [worldDir,...extra] = process.argv.slice(2);
assert(worldDir && extra.length === 0);
const world = path.resolve(worldDir);
const template = readFileSync(path.join(world,"database/proposals/season1-h0-observer/install.sql"));
const data=observerOwnerFixture(world);
const issuer=generateKeyPairSync("ed25519");
const hash=x=>createHash("sha256").update(x).digest("hex");
const scoped={
  targetSha256:hash("isolation-only target"),registrarOid:101,
  installTicketId:"263a0428-e8b0-49df-ae0d-c64f9ebea363",
  issuerPublicKeyPem:issuer.publicKey.export({format:"pem",type:"spki"}),
  reviewedWorldMerge:data.reviewedWorldMerge,sourceScopeSha256:data.sourceScopeSha256,
  approvedInstallerRunSha256:data.approvedInstallerRunSha256,
};
scoped.observerBindingSha256=deriveObserverInstallBinding(scoped);
const manifest=describeObserverInstall(template,scoped,new Date(Date.now()+120000).toISOString());
const signed={manifest,signature:sign(null,observerInstallSigningBytes(manifest),issuer.privateKey).toString("base64url")};
const options=data.options(scoped,signed,()=>assert.fail("witness has no submit permission"));
const osRepo="/repos/samuelq800/econmind-os";
const native=options.os;
const expectedCaller={runId:String(native.run.id),checkRunId:"200",sha:options.registration.osCommit,dispatcherId:options.registration.dispatcherId};
const runRoute=osRepo+"/actions/runs/"+expectedCaller.runId;
const jobsRoute=runRoute+"/attempts/1/jobs?per_page=100";
const env=osRepo+"/environments/supabase-production";
const maps=new Map([
  [runRoute,native.run],
  [runRoute+"/approvals",native.approvals],
  [osRepo+"/branches/main",{name:"main",commit:{sha:expectedCaller.sha}}],
  [env,native.environment],
  [env+"/deployment-branch-policies?per_page=100",native.branchPolicies],
  [jobsRoute,{total_count:1,jobs:[{name:"observer-protected",status:"in_progress",
    run_id:native.run.id,head_sha:expectedCaller.sha,
    check_run_url:"https://api.github.com"+osRepo+"/check-runs/200"}]}],
]);
function fixture(overrides={}, signedOverride=signed, assignmentOverride={}) {
  const calls=[];
  const read=createSeason1WitnessNativeApproval({
    githubGet:async(route)=>{
      assert(route.startsWith("/repos/samuelq800/"));
      calls.push(route);
      if(Object.hasOwn(overrides,route)) return overrides[route];
      return maps.has(route) ? maps.get(route) : options.get(route);
    },
    readEnrolledManifest:async(input)=>{
      assert.deepEqual(input,{runId:expectedCaller.runId,checkRunId:expectedCaller.checkRunId,sha:expectedCaller.sha});
      return {registration:options.registration,signed:signedOverride};
    },
    readAssignment:async(ticketId)=>{
      assert.equal(ticketId,scoped.installTicketId);
      return {installTicketId:ticketId,runSha256:scoped.approvedInstallerRunSha256,
        intentSha256:options.registration.authorizedManifestSha256,...assignmentOverride};
    },
    witnessPolicySha256:hash("fixture witness policy"),targetSha256:scoped.targetSha256,
  });
  return {read,calls};
}
const good=await fixture().read(expectedCaller);
assert.equal(good.approvedBy,258837680);
assert.equal(good.checkRunId,expectedCaller.checkRunId);
assert.equal(good.expected.manifestSha256,hash(observerInstallSigningBytes(manifest)));
assert.equal(good.expected.runSha256,scoped.approvedInstallerRunSha256);
assert.equal(good.expected.installTicketId,scoped.installTicketId);
assert.equal(Object.hasOwn(good,"program"),false);
const fail=/NATIVE_APPROVAL_DENIED/u;
await assert.rejects(fixture().read({...expectedCaller,runId:"1234/other"}),fail);
await assert.rejects(fixture().read({...expectedCaller,checkRunId:"201"}),fail);
for(const changed of [
 { [runRoute+"/approvals"]:[] },
 { [runRoute+"/approvals"]:[{...native.approvals[0],user:{...native.approvals[0].user,id:134145263}}] },
 { [runRoute+"/approvals"]:[{...native.approvals[0],comment:"Season1-H0-Observer-Manifest-SHA256: "+"0".repeat(64)}] },
 { [runRoute]:{...native.run,run_attempt:2} },
 { [jobsRoute]:{...maps.get(jobsRoute),total_count:2} },
 { [jobsRoute]:{total_count:1,jobs:[{...maps.get(jobsRoute).jobs[0],name:"observer-preflight"}]} },
 { [osRepo+"/branches/main"]:{name:"main",commit:{sha:"0".repeat(40)}} },
]) await assert.rejects(fixture(changed).read(expectedCaller),fail);
await assert.rejects(fixture({},null).read(expectedCaller),fail);
await assert.rejects(fixture({},signed,{runSha256:"0".repeat(64)}).read(expectedCaller),fail);
console.log("PASS: existing native verifier binds protected job, original run, Samuel review, exact signed manifest, approved World source and observed ticket");
