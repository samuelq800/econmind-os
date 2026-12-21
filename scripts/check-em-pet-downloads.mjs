// A preview must exist on the official release host. No API key
// is required. The pinned stable download remains available during API outages.
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import records from "../lib/em-pet-releases.json" with { type: "json" };

export function eligible(tag, release) {
  if (!/^v1\.(?:[2-9]|[1-9]\d+)\.\d+(?:-beta\.\d+)?$/.test(tag)) return false;
  if (
    release?.tag_name !== tag ||
    release.draft !== false ||
    release.prerelease !== tag.includes("-beta.") ||
    !Array.isArray(release.assets)
  )
    return false;
  const base =
    "https://github.com/EconMind/EM-Pet/releases/download/" + tag + "/";
  const pinned =
    tag === records.preview ? records.releases[records.preview] : null;
  const names = pinned
    ? Object.keys(pinned)
    : [
        "EM-Pet-Windows-x64.exe",
        "EM-Pet-Windows-x64.zip",
        "EM-Pet-macOS-Universal.zip",
      ];
  return names.every((name) =>
    release.assets.some(
      (a) =>
        a.name === name &&
        a.state === "uploaded" &&
        a.size > 0 &&
        a.browser_download_url === base + name &&
        (!pinned || a.digest === "sha256:" + pinned[name]) &&
        /^sha256:[0-9a-f]{64}$/.test(a.digest),
    ),
  );
}
export async function resolveTag(tag, read = fetch) {
  if (!tag || !/^v1\.(?:[2-9]|[1-9]\d+)\.\d+(?:-beta\.\d+)?$/.test(tag))
    return "";
  // One retry for a transient network failure or a GitHub server error.
  // Never promote a missing, unpublished or mismatched release.
  for (let attempt = 0; attempt < 2; attempt++) {
    let result;
    try {
      result = await read(
        "https://api.github.com/repos/EconMind/EM-Pet/releases/tags/" + tag,
        { signal: AbortSignal.timeout(12000), redirect: "error" },
      );
    } catch {
      continue;
    }
    if (result.status >= 500) continue;
    if (!result.ok) return "";
    try {
      return eligible(tag, await result.json()) ? tag : "";
    } catch {
      return "";
    }
  }
  return "";
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const requested =
    process.env.EM_PET_TAG === "off"
      ? ""
      : process.env.EM_PET_TAG || records.preview;
  const tag = await resolveTag(requested);
  if (tag) console.log("Verified EM-Pet release " + tag);
  if (requested && !tag)
    console.warn(
      "EM-Pet release not confirmed. Keeping the published 1.0.0 links.",
    );
  appendFileSync(process.env.GITHUB_OUTPUT, "tag=" + tag + "\n");
}
