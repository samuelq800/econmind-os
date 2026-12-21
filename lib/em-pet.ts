const releases = "https://github.com/EconMind/EM-Pet/releases";
const previewTag = "v1.1.0-beta.1";
const download = (tag: string, name: string) =>
  releases + "/download/" + tag + "/EM-Pet-" + name;

export function downloads(
  published = process.env.NEXT_PUBLIC_EM_PET_SYNC_TAG,
  win = process.env.NEXT_PUBLIC_EM_PET_WINDOWS_URL,
  mac = process.env.NEXT_PUBLIC_EM_PET_MACOS_URL,
) {
  // Only enable browser sign-in instructions for a published compatible build.
  const compatible =
    !!published &&
    /^v1\.(?:[2-9]|[1-9]\d+)\.\d+(?:-beta\.\d+)?$/.test(published);
  // A prerelease is always a separate opt-in, even if it supports sync.
  const ready = compatible && !published?.includes("-beta.");
  const release = ready ? published! : "v1.0.0";
  const syncPreview =
    compatible && !ready && published
      ? {
          tag: published,
          windows: download(published, "Windows-x64.exe"),
          zip: download(published, "Windows-x64.zip"),
          mac: download(published, "macOS-Universal.zip"),
          notes: releases + "/tag/" + published,
        }
      : null;
  const preview = {
    notes: releases + "/tag/" + previewTag,
    win: win?.startsWith("https://")
      ? win
      : download(previewTag, "Windows-x64.zip"),
    exe: download(previewTag, "Windows-x64.exe"),
    mac: mac?.startsWith("https://")
      ? mac
      : download(previewTag, "macOS-Universal.zip"),
  };
  return {
    ready,
    release,
    notes: releases + "/tag/" + release,
    windows: download(release, ready ? "Windows-x64.exe" : "Windows-x64.msi"),
    windowsZip: ready ? download(release, "Windows-x64.zip") : null,
    mac: download(release, "macOS-Universal.zip"),
    preview,
    syncPreview,
  };
}

export type PetLink = { challenge: string; until: number };
export function parsePetLink(hash: string, now = Date.now()): PetLink | null {
  const match = /^#connect=([0-9a-f]{64})\.(\d{10})$/.exec(hash);
  if (!match) return null;
  const remaining = Number(match[2]) * 1000 - now;
  if (remaining <= 0 || remaining > 660000) return null;
  return { challenge: match[1], until: Number(match[2]) };
}
export function pairLabel(hash: string) {
  return (hash.slice(0, 4) + " " + hash.slice(4, 8)).toUpperCase();
}

const returnKey = "econmind.pet.approval";
export function rememberPetApproval(link: PetLink | null) {
  try {
    if (!link) sessionStorage.removeItem(returnKey);
    else
      sessionStorage.setItem(
        returnKey,
        "#connect=" + link.challenge + "." + link.until,
      );
  } catch {
    /* Keep the current tab open if storage is blocked. */
  }
}
export function takePetReturn() {
  try {
    const fragment = sessionStorage.getItem(returnKey) ?? "";
    sessionStorage.removeItem(returnKey);
    return parsePetLink(fragment) ? "/em-pet/connect/" + fragment : null;
  } catch {
    return null;
  }
}
