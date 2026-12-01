import { describe, expect, it, vi } from "vitest";
// @ts-expect-error Standalone release script has no TypeScript declaration.
import { checkSeason1PlayerRoute } from "../scripts/check-season1-player-route.mjs";

function anonymousSeatResponse(status = 401, cache = "private, no-store") {
  return Response.json(
    {
      schemaVersion: "world-current-seat-v1",
      requestId: "00000000-0000-4000-8000-000000000000",
      ok: false,
      error: { code: "AUTHENTICATION_INVALID", retryable: false },
    },
    { status, headers: { "cache-control": cache } },
  );
}

describe("the published player switch", () => {
  it("requires the anonymous rejection from the fixed read-only seat route", async () => {
    const request = vi.fn(async () => anonymousSeatResponse());
    await checkSeason1PlayerRoute("REGISTERED_RELEASE_1", request);
    expect(request).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledWith(
      "https://econmind.group/v1/current-seat",
      expect.objectContaining({
        method: "POST",
        credentials: "omit",
        redirect: "error",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://econmind.group",
        },
      }),
    );
  });
  it.each([
    new Response("Pages 404", { status: 404 }),
    anonymousSeatResponse(503),
    anonymousSeatResponse(401, "public"),
    Response.json({ ok: false }, { status: 401 }),
  ])("blocks unavailable, cached and unrelated routes", async (response) => {
    await expect(
      checkSeason1PlayerRoute("REGISTERED_RELEASE_1", async () => response),
    ).rejects.toThrow("unavailable");
  });
  it("requires a configured deployment before probing", async () => {
    const request = vi.fn();
    await expect(checkSeason1PlayerRoute("", request)).rejects.toThrow(
      "deployment reference",
    );
    expect(request).not.toHaveBeenCalled();
  });
});
