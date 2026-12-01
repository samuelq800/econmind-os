import { expect, it, vi } from "vitest";
// @ts-expect-error Standalone release script has no TypeScript declaration.
import { checkSeason1CountryRoute } from "../scripts/check-season1-country-route.mjs";

const denied = {
  ok: false,
  error: { code: "UNAUTHENTICATED" },
  worldAuthorityGranted: false,
};

it("probes the Pages origin once without a session or redirects", async () => {
  const request = vi.fn().mockResolvedValue(
    Response.json(denied, {
      status: 401,
      headers: { "Cache-Control": "private, no-store" },
    }),
  );
  await checkSeason1CountryRoute(request);
  expect(request).toHaveBeenCalledExactlyOnceWith(
    "https://econmind.group/v1/season1/my-country",
    {
      method: "GET",
      headers: { Accept: "application/json", Origin: "https://econmind.group" },
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      signal: expect.any(AbortSignal),
    },
  );
});

it.each([
  [404, "no-store", denied],
  [302, "no-store", denied],
  [401, "private, x-no-store", denied],
  [401, "no-store", { ...denied, error: { code: "AUTHENTICATION_INVALID" } }],
  [401, "no-store", { ...denied, worldAuthorityGranted: true }],
])("rejects a mismatched route (%s, %s)", async (status, control, body) => {
  const request = vi.fn().mockResolvedValue(
    Response.json(body, {
      status: Number(status),
      headers: { "Cache-Control": String(control) },
    }),
  );
  await expect(checkSeason1CountryRoute(request)).rejects.toThrow(
    "Season 1 country route",
  );
});

it("rejects a generic unauthorized HTML document", async () => {
  const request = vi.fn().mockResolvedValue(
    new Response("<html></html>", {
      status: 401,
      headers: { "Content-Type": "text/html", "Cache-Control": "no-store" },
    }),
  );
  await expect(checkSeason1CountryRoute(request)).rejects.toThrow(
    "Season 1 country route",
  );
});
