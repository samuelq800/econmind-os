import { afterEach, describe, expect, it, vi } from "vitest";
import { readConfirmedCountry } from "../lib/season1/confirmed-country";

const bound = {
  ok: true,
  kind: "BOUND",
  countryCode: "02",
  href: "/?atlas=explorer&country=02",
  worldAuthorityGranted: false,
};
const signal = new AbortController().signal;

describe("My Team public country navigation", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reads the caller's current country without a team or subject selector", async () => {
    const request = vi.fn().mockResolvedValue(Response.json(bound));
    vi.stubGlobal("fetch", request);
    await expect(readConfirmedCountry("ordinary", signal)).resolves.toBe("02");
    expect(request).toHaveBeenCalledWith("/v1/season1/my-country", {
      method: "GET",
      mode: "same-origin",
      headers: { Authorization: "Bearer ordinary" },
      signal,
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
    });
  });

  it.each(["NO_ACTIVE_MEMBERSHIP", "NO_CONFIRMED_ALLOCATION"])(
    "renders %s as unassigned",
    async (reason) => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          Response.json({
            ok: true,
            kind: "UNBOUND",
            reason,
            worldAuthorityGranted: false,
          }),
        ),
      );
      await expect(
        readConfirmedCountry("ordinary", signal),
      ).resolves.toBeNull();
    },
  );

  it.each([
    { ...bound, worldAuthorityGranted: true },
    { ...bound, href: "/?atlas=explorer&country=03" },
    { ...bound, countryCode: "71" },
    { ...bound, office: "FINANCE" },
  ])("rejects a malformed navigation result", async (value) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(value)));
    await expect(readConfirmedCountry("ordinary", signal)).rejects.toThrow(
      "Invalid country assignment",
    );
  });

  it("keeps unavailable assignments distinct from unassigned members", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({}, { status: 503 })),
    );
    await expect(readConfirmedCountry("ordinary", signal)).rejects.toThrow(
      "unavailable",
    );
  });
});
