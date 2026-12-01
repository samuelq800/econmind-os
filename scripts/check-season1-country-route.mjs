import { isDeepStrictEqual } from "node:util";
import { pathToFileURL } from "node:url";

export async function checkSeason1CountryRoute(request = fetch) {
  const response = await request(
    "https://econmind.group/v1/season1/my-country",
    {
      method: "GET",
      redirect: "error",
      credentials: "omit",
      cache: "no-store",
      headers: { Accept: "application/json", Origin: "https://econmind.group" },
      signal: AbortSignal.timeout(10_000),
    },
  );
  const directives = (response.headers.get("cache-control") ?? "")
    .toLowerCase()
    .split(",")
    .map((directive) => directive.trim());
  const contentType = response.headers
    .get("content-type")
    ?.split(";")[0]
    .trim()
    .toLowerCase();
  if (
    response.status !== 401 ||
    contentType !== "application/json" ||
    !directives.includes("no-store") ||
    !isDeepStrictEqual(await response.json().catch(() => null), {
      ok: false,
      error: { code: "UNAUTHENTICATED" },
      worldAuthorityGranted: false,
    })
  )
    throw new Error(
      "Season 1 country route did not return its private unauthenticated response.",
    );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (process.env.NEXT_PUBLIC_WORLD_COUNTRY_NAVIGATION_ENABLED === "true") {
    await checkSeason1CountryRoute();
    console.log(
      "Verified the anonymous country route response on the Pages origin.",
    );
  }
}
