import { expect, it, vi } from "vitest";
import records from "../lib/em-pet-releases.json";
import { resolveTag } from "../scripts/check-em-pet-downloads.mjs";
const tag = "v1.2.0",
  source = "https://github.com/EconMind/EM-Pet/releases/download/";
function fixture() {
  return {
    tag_name: tag,
    draft: false,
    prerelease: false,
    assets: [
      "EM-Pet-Windows-x64.exe",
      "EM-Pet-Windows-x64.zip",
      "EM-Pet-macOS-Universal.zip",
    ].map((name) => ({
      name,
      browser_download_url: source + tag + "/" + name,
      size: 100,
      digest: "sha256:" + "a".repeat(64),
      state: "uploaded",
    })),
  };
}
it("recognizes only a published preview at the official tag and channel", async () => {
  const release = fixture();
  const preview = "v1.2.0-beta.2";
  release.tag_name = preview;
  release.prerelease = true;
  for (const file of release.assets) {
    file.browser_download_url = source + preview + "/" + file.name;
  }
  const read = async () => Response.json(release);
  expect(await resolveTag(preview, read)).toBe(preview);
  release.prerelease = false;
  expect(await resolveTag(preview, read)).toBe("");
  release.prerelease = true;
  release.assets[1].state = "starter";
  expect(await resolveTag(preview, read)).toBe("");
});

it("checks the attested preview, including the checksum file, against the published digests", async () => {
  const version = records.preview;
  const files = records.releases["v1.2.0-beta.1"];
  expect(version).toBe("v1.2.0-beta.1");
  expect(Object.keys(files)).toHaveLength(4);
  expect(files.SHA256SUMS).toMatch(/^[a-f0-9]{64}$/);
  const release = {
    tag_name: version,
    draft: false,
    prerelease: true,
    assets: Object.entries(files).map(([name, digest]) => ({
      name,
      digest: "sha256:" + digest,
      state: "uploaded",
      size: 123,
      browser_download_url: source + version + "/" + name,
    })),
  };
  const read = async () => Response.json(release);
  expect(await resolveTag(version, read)).toBe(version);
  const first = release.assets[0].digest;
  release.assets[0].digest = "sha256:" + "0".repeat(64);
  expect(await resolveTag(version, read)).toBe("");
  release.assets[0].digest = first;
  release.assets = release.assets.filter((a) => a.name !== "SHA256SUMS");
  expect(await resolveTag(version, read)).toBe("");
});

it("uses only complete, published official desktop packages", async () => {
  const release = fixture(),
    get = vi.fn(async (url: string) => {
      expect(url).toContain(
        "https://api.github.com/repos/EconMind/EM-Pet/releases/tags/",
      );
      return Response.json(release);
    });
  expect(await resolveTag("", get)).toBe("");
  expect(await resolveTag("../../latest", get)).toBe("");
  expect(get).not.toHaveBeenCalled();
  expect(await resolveTag(tag, get)).toBe(tag);
  expect(get.mock.calls[0][0]).toBe(
    "https://api.github.com/repos/EconMind/EM-Pet/releases/tags/" + tag,
  );
  release.draft = true;
  expect(await resolveTag(tag, get)).toBe("");
  release.draft = false;
  release.prerelease = true;
  expect(await resolveTag(tag, get)).toBe("");
  release.prerelease = false;
  release.assets[1].browser_download_url = "https://example.invalid/wrong.zip";
  expect(await resolveTag(tag, get)).toBe("");
  release.assets.splice(1, 1);
  expect(await resolveTag(tag, get)).toBe("");
});
it("retries a transient failure once but never promotes an invalid release", async () => {
  const slow = vi
    .fn()
    .mockRejectedValueOnce(new Error("Timeout"))
    .mockResolvedValueOnce(Response.json(fixture()));
  expect(await resolveTag(tag, slow)).toBe(tag);
  expect(slow).toHaveBeenCalledTimes(2);
  const error = vi.fn(async () => new Response(null, { status: 503 }));
  expect(await resolveTag(tag, error)).toBe("");
  expect(error).toHaveBeenCalledTimes(2);
  const missing = vi.fn(async () => new Response(null, { status: 404 }));
  expect(await resolveTag(tag, missing)).toBe("");
  expect(missing).toHaveBeenCalledTimes(1);
  const invalid = vi.fn(async () =>
    Response.json({ ...fixture(), draft: true }),
  );
  expect(await resolveTag(tag, invalid)).toBe("");
  expect(invalid).toHaveBeenCalledTimes(1);
});

it("keeps the fallback during outages, missing digests and a mismatched preview", async () => {
  const release = fixture();
  expect(
    await resolveTag(tag, async () => {
      throw new Error("Offline");
    }),
  ).toBe("");
  expect(
    await resolveTag(tag, async () => new Response(null, { status: 404 })),
  ).toBe("");
  expect(
    await resolveTag(tag + "-beta.2", async () => Response.json(release)),
  ).toBe("");
  release.assets[0].digest = "";
  expect(await resolveTag(tag, async () => Response.json(release))).toBe("");
});
