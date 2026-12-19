// #202 at 12847a94, Christmas Wishes V2. The episode is a private release input.
// Never put the HTML, models, or script in public/ or the Pages export.
import { createHash } from "node:crypto";
import { lstatSync, readFileSync } from "node:fs";
import { isAbsolute } from "node:path";

export const episodeSha256 = "af75d6030c2a85b051539e8b1b83e9b37283bebc743f3eebde08c2f06a58835d";

export function inChristmasWindow(time) {
  return time >= Date.parse("2026-12-19T00:00:00+08:00") &&
    time < Date.parse("2026-12-27T00:00:00+08:00");
}

export function readChristmasEpisode(file) {
  if (!file || !isAbsolute(file)) return null;
  try {
    const stat = lstatSync(file);
    if (!stat.isFile() || stat.size !== 15505680) return null;
    const data = readFileSync(file);
    return createHash("sha256").update(data).digest("hex") === episodeSha256 ? data : null;
  } catch {
    return null;
  }
}
