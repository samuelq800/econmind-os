import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { verifyWorld234Blob, verifyWorld234ForwardSource, verifyWorld234Manifest, world234Source } from "./verify-world-234-forward-source.mjs";

const examplePath = "database/proposals/example.sql";
const exampleBytes = Buffer.from("select 1;\n");
const exampleBlob = () => ({
  path: examplePath, type: "file", encoding: "base64",
  content: exampleBytes.toString("base64"), size: exampleBytes.length,
});
const expectedHash = createHash("sha256").update(exampleBytes).digest("hex");
const manifest = () => ({
  "schemaVersion": "season1-490-forward-world-v1",
  "originalProposals": [
    {
      "path": "database/proposals/runtime-read-binding-storage.sql",
      "sha256": "8bb715881ebbe78336d11460306421b136f215f451c0253817b14d3916e7c0fe"
    },
    {
      "path": "database/proposals/runtime-admission-publication.sql",
      "sha256": "d4b927c8562175a625c9548cc519608a1038c4d08377d95debb95d1906cf0ced"
    },
    {
      "path": "database/proposals/season1-opening-simulation-source.sql",
      "sha256": "2b7b53b8438e07319f2318389aec76a6b9bbf72f09891aa48e956a3202477288"
    },
    {
      "path": "database/proposals/season1-opening-simulation-receipt.sql",
      "sha256": "9d324f142d3b0f7abc2583162c758af033ddee858950d3cc777699179862fc6e"
    }
  ],
  "program": "database/proposals/season1-490-forward/install.sql",
  "programSha256": "62cae5ba9c5506934737630755c9dc6bf5e378deb8f7d43a039c5f0a4a1521ff"
});

test("accepts exact file bytes and transport line breaks", () => {
  const blob = exampleBlob();
  blob.content = blob.content.replace(/.{4}/gu, "$&\n");
  assert.deepEqual(verifyWorld234Blob(blob, examplePath, expectedHash), exampleBytes);
});

test("rejects symlinks, wrong paths and wrong encoding", () => {
  for (const change of [{ type: "symlink" }, { path: "other.sql" }, { encoding: "utf-8" }]) {
    assert.throws(() => verifyWorld234Blob({ ...exampleBlob(), ...change }, examplePath, expectedHash),
      /WORLD_234_SOURCE_FILE_UNVERIFIED/u);
  }
});

test("rejects tampering, partial bytes and noncanonical base64", () => {
  for (const change of [
    { content: Buffer.from("select 2;\n").toString("base64") },
    { size: exampleBytes.length - 1 },
    { content: exampleBlob().content + "!" },
  ]) {
    assert.throws(() => verifyWorld234Blob({ ...exampleBlob(), ...change }, examplePath, expectedHash),
      /WORLD_234_SOURCE_DIGEST_MISMATCH/u);
  }
});

test("accepts the reviewed nested manifest", () => {
  assert.doesNotThrow(() => verifyWorld234Manifest(manifest()));
});

test("rejects a program redirect, digest change or reordered historical SQL", () => {
  for (const change of [
    (m) => { m.program = "../install.sql"; },
    (m) => { m.programSha256 = "a".repeat(64); },
    (m) => { m.originalProposals.reverse(); },
    (m) => { m.originalProposals.pop(); },
  ]) {
    const data = manifest();
    change(data);
    assert.throws(() => verifyWorld234Manifest(data), /WORLD_234_MANIFEST_UNVERIFIED/u);
  }
});

test("requests scope only at the pinned merged revision and stops on mismatch", async () => {
  const requests = [];
  await assert.rejects(verifyWorld234ForwardSource(async (url) => {
    requests.push(url);
    return { ...exampleBlob(), path: world234Source.scopePath };
  }), /WORLD_234_SOURCE_DIGEST_MISMATCH/u);
  assert.deepEqual(requests, [
    `/repos/samuelq800/econmind-os-world-simulation/contents/${world234Source.scopePath}?ref=${world234Source.mergeCommit}`,
  ]);
});
