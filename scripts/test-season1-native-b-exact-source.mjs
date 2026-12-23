/** Public pinned source and actual official data; fixture IDs only. No DB or
 * network calls in this test, and no live workflow inputs are emitted. */
import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import path from "node:path";
import {renderInputs} from "./prepare-season1-native-b-inputs.mjs";
import {action,publishAction} from "./season1-native-admission-release.mjs";
import {install,publish} from "./season1-native-finance-release.mjs";
const sha=b=>createHash("sha256").update(b).digest("hex");
const root=process.env.NATIVE_B_REVIEWED_SOURCE;
const archive=process.env.NATIVE_B_OFFICIAL_ARCHIVE;
const pin={
 "finance-budget-capacity-source.sql":"edebb6e5d4ab5868e639fdac312609716515f0f040ba0ebc747586ad05b90e00",
 "season1-native-dual-admission/protected-role-plan.mjs":"2b9dfa68efc0b96bb73f3866950dab82d46f72270a7c08742d72f15a653b9e50",
 "season1-native-dual-admission/capacity-plan.mjs":"f3155cc48dbe1a622ae1146e6d6ffd98353445c1bc4eac77e0d27b3b0bfb4b16",
 "season1-native-dual-admission/install.sql":"c36a8d2438d0272058d342c5270a42679bd6622622da5774bb79d91c65dca0bf",
 "season1-native-dual-admission/capacity-review.sql":"5a56bcc9f7ed656da2a08159584f5a74e06372ae0b6f623f744fe366922fff67",
 "season1-native-dual-admission/capacity-capsule.sql":"b238240f9e5620e019830f1bbcd2f0d5bd3bd11bb12c6e3e71ec754cd835f0cb",
 "season1-native-dual-admission/build-capacity-capsules.py":"84cb50e17b75c9aaef56d1bd298158149117960b7d10f68023a158cf2df3975b",
};
test("exact World #260 original source and all four real-data plans render",async()=>{
 assert.ok(root&&archive,"EXACT_REVIEWED_SOURCE_AND_ARCHIVE_REQUIRED");
 for(const [name,digest] of Object.entries(pin))
  assert.equal(sha(await readFile(path.join(root,"database/proposals",name))),digest,name);
 assert.equal(sha(await readFile(archive)),"2101f72431484957742d087070dd434b8c78c09ff994e723ca7e61e6ec52ad72");
 const base={osCommit:"a".repeat(40),worldCommit:"b".repeat(40),worldPrHead:"3179a849335dcfdfb87f32ac6f7a249433b719ae",sourceNativeRunId:"51081383307",sourceAuthorizationSha256:"4577973b3cfcaf9b1337a0ff935418d4aaaffbc07707fab71356d40a235c7a0f",protection:"c".repeat(64)};
 const previous={installNativeRunId:"123",installManifestSha256:"d".repeat(64),admissionNativeRunId:"456",admissionManifestSha256:"e".repeat(64),admissionRef:"ADMISSION_"+"A".repeat(64),financeInstallNativeRunId:"789",financeInstallManifestSha256:"f".repeat(64)};
 for(const purpose of [action,publishAction,install,publish]){
  const result=await renderInputs(purpose,path.resolve(root),base,previous,path.resolve(archive));
  assert.equal(result.inputs.confirmation,purpose);
  assert.match(result.sqlHash,/^[a-f0-9]{64}$/u);
  assert.match(result.inputs.season1_manifest_sha256,/^[a-f0-9]{64}$/u);
 }
});
