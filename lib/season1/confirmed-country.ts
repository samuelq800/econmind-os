import { SITE_ORIGIN } from "../seo/routes";
import { WORLD_URL } from "./countries";

// Country registration opens public geography, not a World office.
export type CountryAssignment =
  | { kind: "BOUND"; countryCode: string }
  | { kind: "UNBOUND"; reason: "NO_ACTIVE_MEMBERSHIP" | "NO_CONFIRMED_ALLOCATION" };

export async function readConfirmedCountry(
  accessToken: string,
  signal: AbortSignal,
): Promise<CountryAssignment> {
  const response = await fetch("/v1/season1/my-country", {
    method: "GET",
    mode: "same-origin",
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
    signal,
  });
  if (!response.ok) throw new Error("Country assignment unavailable.");
  const value: unknown = await response.json();
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid country assignment.");
  const row = value as Record<string, unknown>;
  if (row.ok === true && row.worldAuthorityGranted === false) {
    const keys = Object.keys(row).sort().join(",");
    if (
      row.kind === "UNBOUND" &&
      keys === "kind,ok,reason,worldAuthorityGranted" &&
      (row.reason === "NO_ACTIVE_MEMBERSHIP" ||
        row.reason === "NO_CONFIRMED_ALLOCATION")
    )
      return { kind: "UNBOUND", reason: row.reason };
    if (
      row.kind === "BOUND" &&
      keys === "countryCode,href,kind,ok,worldAuthorityGranted" &&
      typeof row.countryCode === "string" &&
      /^(0[1-9]|[1-6][0-9]|70)$/.test(row.countryCode) &&
      row.href === `/?atlas=explorer&country=${row.countryCode}`
    )
      return { kind: "BOUND", countryCode: row.countryCode };
  }
  throw new Error("Invalid country assignment.");
}

// The private trial serves the map and My Team on the same origin.
export function openConfirmedCountryMap(countryCode: string) {
  const origin = window.location.origin;
  const map = new URL(
    "/index.html",
    origin === SITE_ORIGIN ? WORLD_URL : origin,
  );
  map.searchParams.set("atlas", "explorer");
  map.searchParams.set("country", countryCode);
  const link = document.createElement("a");
  link.href = map.href;
  link.referrerPolicy = "no-referrer";
  link.click();
}
