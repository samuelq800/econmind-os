/** Verify immutable source bytes for World #234 without executing SQL. */
import { createHash } from "node:crypto";

const repository = "/repos/samuelq800/econmind-os-world-simulation";
const base = "database/proposals/season1-490-forward";
export const world234Source = Object.freeze({
  pullRequest: 234,
  reviewedHead: "dadee379d0f38bd159ad1acf5d07eebbfb58bec5",
  mergeCommit: "48a805c4826b84a3820b9a5d29c7ab52a5d93a48",
  scopePath: "docs/governance/forward-corrections/234.json",
  scopeSha256: "162a9b4c3751c44ceb721c7acfceb0ac029450b51f820c54e32a05a4347912e2",
  manifestPath: `${base}/manifest.json`,
  manifestSha256: "62b00f240eeff65d0be793f6a6e23d241eb22345fb90b6b9b7408861c328c36e",
  programPath: `${base}/install.sql`,
  programSha256: "62cae5ba9c5506934737630755c9dc6bf5e378deb8f7d43a039c5f0a4a1521ff",
});
const preserved = Object.freeze([
  Object.freeze({ path: "database/proposals/runtime-read-binding-storage.sql",
    sha256: "8bb715881ebbe78336d11460306421b136f215f451c0253817b14d3916e7c0fe" }),
  Object.freeze({ path: "database/proposals/runtime-admission-publication.sql",
    sha256: "d4b927c8562175a625c9548cc519608a1038c4d08377d95debb95d1906cf0ced" }),
  Object.freeze({ path: "database/proposals/season1-opening-simulation-source.sql",
    sha256: "2b7b53b8438e07319f2318389aec76a6b9bbf72f09891aa48e956a3202477288" }),
  Object.freeze({ path: "database/proposals/season1-opening-simulation-receipt.sql",
    sha256: "9d324f142d3b0f7abc2583162c758af033ddee858950d3cc777699179862fc6e" }),
]);
const refs = [
  [world234Source.manifestPath, world234Source.manifestSha256],
  [world234Source.programPath, world234Source.programSha256],
  ["database/migrations/manifest.json",
    "e675bd8bd18ba6c51aeffa674320dba3ac79299b7e12eeef834fe28547f9025e"],
  ["database/proposals/season1-fixed-h0-initialization.sql",
    "e92e1e00215d0470260fa53b7b460a655ee7503d2f7f72822ce421ebf2dda4e7"],
  ...preserved.map(({ path, sha256 }) => [path, sha256]),
];
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

function invalid(code, path) {
  throw Error(`${code}: ${path}`);
}

export function verifyWorld234Blob(blob, path, expectedSha256) {
  if (blob?.path !== path || blob.type !== "file" ||
      blob.encoding !== "base64" || typeof blob.content !== "string") {
    invalid("WORLD_234_SOURCE_FILE_UNVERIFIED", path);
  }
  const base64 = blob.content.replace(/[\r\n]/gu, "");
  const bytes = Buffer.from(base64, "base64");
  if (bytes.toString("base64") !== base64 || bytes.length !== blob.size ||
      digest(bytes) !== expectedSha256) {
    invalid("WORLD_234_SOURCE_DIGEST_MISMATCH", path);
  }
  return bytes;
}

export function verifyWorld234Manifest(manifest) {
  if (manifest?.schemaVersion !== "season1-490-forward-world-v1" ||
      manifest.program !== world234Source.programPath ||
      manifest.programSha256 !== world234Source.programSha256 ||
      !Array.isArray(manifest.originalProposals) ||
      manifest.originalProposals.length !== preserved.length ||
      !preserved.every(({ path, sha256 }, index) =>
        manifest.originalProposals[index]?.path === path &&
        manifest.originalProposals[index]?.sha256 === sha256)) {
    invalid("WORLD_234_MANIFEST_UNVERIFIED", world234Source.manifestPath);
  }
}

/**
 * Read known World #234 blobs from its immutable merged ref via a GitHub API
 * GET adapter. This supplements (never replaces) the native review verifier.
 */
export async function verifyWorld234ForwardSource(get) {
  const read = (path, sha256) =>
    get(`${repository}/contents/${path}?ref=${world234Source.mergeCommit}`)
      .then((blob) => verifyWorld234Blob(blob, path, sha256));
  const scope = JSON.parse(await read(world234Source.scopePath, world234Source.scopeSha256));
  if (scope.schema_version !== "P0_FORWARD_CORRECTION-1" ||
      !Array.isArray(scope.sql) ||
      !refs.every(([path, sha256]) => scope.sql.includes(`${path} sha256:${sha256}`))) {
    invalid("WORLD_234_SCOPE_UNVERIFIED", world234Source.scopePath);
  }
  const [manifest] = await Promise.all(refs.map(([path, sha256]) => read(path, sha256)));
  verifyWorld234Manifest(JSON.parse(manifest));
  return Object.freeze({ ...world234Source, verifiedArtifacts: refs.length + 1 });
}
