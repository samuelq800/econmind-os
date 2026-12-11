import { verifySeason1H0ObserverReview } from "./run-world-v2-season1-h0-managed-enrollment.mjs";
import { describeObserverRecoveryArchive, resumeObserverFromPrivateArchive } from "./season1-h0-observer-private-recovery-archive.mjs";
/** Offline fixture test: accepts a read-only checkout of the pinned World
 * sources. Synthetic GitHub/connection evidence, no passwords or DB service.
 */
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { mock } from "node:test";
import { observerOwnerFixture } from "./fixtures/world-v2-season1-h0-scoped-owner.mjs";
import {
  describeIndependentObserverReader,
} from "./season1-h0-observer-independent-reconcile.mjs";
import { verifyObserverApproval } from "./season1-h0-observer-approval.mjs";
import {
  deriveObserverInstallBinding,
  describeObserverInstall,
  observerInstallSigningBytes,
} from "./season1-h0-observer.mjs";

const [worldRoot, ...extra] = process.argv.slice(2);
assert(worldRoot && extra.length === 0);
const hash = (v) => createHash("sha256").update(v).digest("hex");
const template = readFileSync(
  path.join(worldRoot, "database/proposals/season1-h0-observer/install.sql"),
);
const ca = readFileSync(
  new URL("./fixtures/supabase-release-root-ca.pem", import.meta.url),
  "utf8",
);
const owner = observerOwnerFixture(worldRoot);
const installer = generateKeyPairSync("ed25519");
const ticketId = "12345678-1234-4321-8123-123456789012";
const scope = {
  registrarOid: 9001,
  targetSha256: "d".repeat(64),
  installTicketId: ticketId,
  approvedInstallerRunSha256: owner.approvedInstallerRunSha256,
  reviewedWorldMerge: owner.reviewedWorldMerge,
  sourceScopeSha256: owner.sourceScopeSha256,
  issuerPublicKeyPem: installer.publicKey.export({
    type: "spki",
    format: "pem",
  }),
};
scope.observerBindingSha256 = deriveObserverInstallBinding(scope);
const consumedAt = new Date().toISOString();
const expiresAt = new Date(Date.parse(consumedAt) + 120000).toISOString();
const manifest = describeObserverInstall(template, scope, expiresAt);
const signed = {
  manifest,
  signature: sign(
    null,
    observerInstallSigningBytes(manifest),
    installer.privateKey,
  ).toString("base64url"),
};
const opts = owner.options(scope, signed, () => assert.fail("write attempted"));
const original = {
  registration: opts.registration,
  os: opts.os,
  template,
  signed,
};
const proof = verifyObserverApproval(
  original.registration,
  original.os,
  template,
  signed,
  Date.parse(consumedAt),
);
const claim = {
  installTicketId: ticketId,
  runSha256: scope.approvedInstallerRunSha256,
  manifestSha256: proof.manifestSha256,
  nativeApprovalSha256: proof.nativeApprovalSha256,
  consumedAt,
};
const definitions = [
  "fixture target definition",
  "fixture observer definition",
];
const reader = {
  observer: {
    name: "world_v2_season1_h0_observer",
    oid: 9002,
    routineDefinitionsSha256: hash(JSON.stringify(definitions)),
    prerequisiteManifestSha256: proof.manifestSha256,
    transport: structuredClone(opts.registration.transport),
    supabaseRootCaPem: ca,
  },
  enrollment: {
    targetSha256: scope.targetSha256,
    registrar: { oid: 9001 },
    writer: { oid: 9003 },
    reader: { oid: 9004 },
  },
  observerBindingSha256: scope.observerBindingSha256,
  beforeCatalogSha256: "b".repeat(64),
};
const calls = [];
function open(actualOid = reader.observer.oid) {
  return async (options) => {
    calls.push("open");
    assert.equal(options.user, reader.observer.name);
    assert.equal(options.transport.mode, opts.registration.transport.mode);
    assert.equal(options.rootCa, ca);
    return {
      close: async () => calls.push("close"),
      verifySession: async () => {
        assert.equal(calls.at(-1), "read-only");
        calls.push("session");
      },
      database: {
        async transaction(work) {
          return work({
            async query(sql) {
              if (
                sql ===
                "set transaction isolation level repeatable read read only"
              ) {
                calls.push("read-only");
                return { rows: [] };
              }
              assert.match(sql, /^select /u);
              if (sql.includes("pg_catalog.pg_roles"))
                return { rows: [{ oid: String(actualOid) }] };
              if (sql.includes("pg_get_functiondef"))
                return {
                  rows: definitions.map((definition) => ({ definition })),
                };
              assert.equal(
                sql,
                "select world_v2.observe_season1_h0_enrollment() as observation",
              );
              calls.push("read-observer");
              return {
                rows: [
                  {
                    observation: {
                      bindingSha256: reader.observerBindingSha256,
                      catalogSha256: reader.beforeCatalogSha256,
                      eventSequence: null,
                      exactRuntimeAcl: false,
                      readOnly: true,
                      readerOid: 9004,
                      rolesScoped: true,
                      simulationRows: 0,
                      state: "ABSENT",
                      targetSha256: scope.targetSha256,
                      ticketRows: null,
                      ticketState: "ABSENT",
                      worldInitialized: false,
                      worldVersion: null,
                      writerOid: 9003,
                    },
                  },
                ],
              };
            },
          });
        },
      },
    };
  };
}
const input = {
  original,
  expectedTicketId: ticketId,
  expectedReaderSha256: describeIndependentObserverReader(reader),
  readerRegistration: reader,
  readConsumed: async (id) => {
    calls.push("read-claim");
    assert.equal(id, ticketId);
    return claim;
  },
  getWorldEvidence: opts.get,
  openReadOnlyObserver: open(),
};
const objects=new Map();
const responses={};
await verifySeason1H0ObserverReview(async (route)=>{
  const value=await opts.get(route);
  responses[route]=structuredClone(value);
  return value;
},original.registration);
function object(id,kind,value) {
 const bytes=Buffer.from(JSON.stringify(value));
 objects.set(id,{bytes,kind});
 return {objectId:id,sha256:hash(bytes)};
}
const originalRef=object("1".repeat(64),"authorized-original",{
 registration:original.registration,os:original.os,signed:original.signed,templateBase64:template.toString("base64"),
});
const worldRef=object("2".repeat(64),"reviewed-world-evidence",{responses});
const index={
 schema:"season1-h0-observer-private-recovery-index-v1",ticketId,runSha256:claim.runSha256,
 manifestSha256:claim.manifestSha256,nativeApprovalSha256:claim.nativeApprovalSha256,
 readerDescriptorSha256:input.expectedReaderSha256,worldMerge:scope.reviewedWorldMerge,
 worldScopeSha256:scope.sourceScopeSha256,targetSha256:scope.targetSha256,originalRef,worldRef,
};
const sealed=describeObserverRecoveryArchive(index);
const captures=[];
const args={
 index,expectedIndexSha256:sealed.sha256,expectedTicketId:ticketId,
 expectedReaderSha256:input.expectedReaderSha256,readerRegistration:reader,readConsumed:input.readConsumed,
 openReadOnlyObserver:input.openReadOnlyObserver,
 async readPrivateArchiveObject(request){
   captures.push(request.kind);
   const entry=objects.get(request.objectId);
   assert.equal(entry?.kind,request.kind);
   assert.equal(hash(entry?.bytes),request.sha256);
   return entry.bytes;
 },
};
const unknown={installation:"UNKNOWN"};
for(const tweak of [
 {expectedIndexSha256:"a".repeat(64)},
 {expectedTicketId:"22345678-1234-4321-8123-123456789012"},
 {readerRegistration:{...reader,beforeCatalogSha256:"a".repeat(64)}},
 {index:{...index,password:"blocked"}},
 {index:{...index,originalRef:{...originalRef,objectId:"https://example.invalid/archive"}}},
]) {
 assert.deepEqual(await resumeObserverFromPrivateArchive({...args,...tweak}),unknown);
 assert.deepEqual(captures,[]);
 assert.deepEqual(calls,[]);
}
assert.deepEqual(await resumeObserverFromPrivateArchive({...args,async readPrivateArchiveObject(){return Buffer.from("{}");}}),unknown);
assert.deepEqual(calls,[]);
const wrongWorldRef=object("3".repeat(64),"reviewed-world-evidence",{responses:{
 ...responses,"https://example.invalid/review":{},
}});
const wrongWorldIndex={...index,worldRef:wrongWorldRef};
assert.deepEqual(await resumeObserverFromPrivateArchive({...args,index:wrongWorldIndex,
  expectedIndexSha256:describeObserverRecoveryArchive(wrongWorldIndex).sha256}),unknown);
const privateFieldRef=object("4".repeat(64),"authorized-original",{
 registration:{...original.registration,verifier:"never-archive-this-fixture-value"},
 os:original.os,signed:original.signed,templateBase64:template.toString("base64"),
});
const privateFieldIndex={...index,originalRef:privateFieldRef};
assert.deepEqual(await resumeObserverFromPrivateArchive({...args,index:privateFieldIndex,
 expectedIndexSha256:describeObserverRecoveryArchive(privateFieldIndex).sha256}),unknown);
assert.deepEqual(calls,[]);
const alternateIndex={...index,nativeApprovalSha256:"a".repeat(64)};
assert.deepEqual(await resumeObserverFromPrivateArchive({...args,index:alternateIndex,
  expectedIndexSha256:describeObserverRecoveryArchive(alternateIndex).sha256}),unknown);
assert(!calls.includes("open"));
calls.length=0;captures.length=0;
mock.timers.enable({apis:["Date"],now:Date.parse(expiresAt)+1_000});
try{
 assert.deepEqual(await resumeObserverFromPrivateArchive(args),{
   installation:"MATCHED",companion:"ABSENT",manifestSha256:proof.manifestSha256,
 });
}finally{mock.timers.reset();}
assert.deepEqual(captures,["authorized-original","reviewed-world-evidence"]);
assert.deepEqual(calls,["read-claim","open","read-only","session","read-observer","close"]);
console.log("PASS immutable recovery archive wrapper: 9 fail-closed cases; exact #183 historical read-only recovery after approval expiry.");
