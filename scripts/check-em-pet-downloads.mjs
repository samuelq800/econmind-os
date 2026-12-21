// An optional future tag must exist on the official release host. No API key
// is required. The pinned stable download remains available during API outages.
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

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
  return [
    "EM-Pet-Windows-x64.exe",
    "EM-Pet-Windows-x64.zip",
    "EM-Pet-macOS-Universal.zip",
  ].every((name) =>
    release.assets.some(
      (a) =>
        a.name === name &&
        a.state === "uploaded" &&
        a.size > 0 &&
        a.browser_download_url === base + name &&
        /^sha256:[0-9a-f]{64}$/.test(a.digest),
    ),
  );
}
export async function resolveTag(tag, read = fetch) {
  if (!tag || !/^v1\.(?:[2-9]|[1-9]\d+)\.\d+(?:-beta\.\d+)?$/.test(tag))
    return "";
  try {
    const result = await read(
      "https://api.github.com/repos/EconMind/EM-Pet/releases/tags/" + tag,
      {
        signal: AbortSignal.timeout(7000),
        redirect: "error",
      },
    );
    if (result.ok && eligible(tag, await result.json())) return tag;
  } catch {
    /* fall through to the default release */
  }
  return "";
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const requested = process.env.EM_PET_TAG;
  const tag = await resolveTag(requested);
  if (requested && !tag)
    console.warn(
      "EM-Pet release not confirmed. Keeping the published 1.0.0 links.",
    );
  appendFileSync(process.env.GITHUB_OUTPUT, "tag=" + tag + "\n");
}
