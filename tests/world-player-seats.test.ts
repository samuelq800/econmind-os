import { afterEach, describe, expect, it, vi } from "vitest";
import {
  matchesPlayerSeatLocation,
  readPlayerSeats,
  selectPlayerSeat,
} from "@/lib/season1/player-seats";

const subject = "00000000-0000-4000-8000-000000000001";
function seat(officeId = "FINANCE") {
  return {
    source: "SERVER_VERIFIED_READ_BINDING",
    capability: "READ_AUTHORIZED_PROJECTION_AND_FINAL",
    seatState: "ACTIVE",
    identity: {
      authSubjectId: subject,
      classification: "OFFICE_PRIVATE",
      worldId: "WORLD_ONE",
      countryId: "COUNTRY_01",
      officeId,
    },
  };
}
function service(reply: (requestId: string) => object, status = 200) {
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    expect(url).toBe("/v1/current-seat");
    expect(init).toMatchObject({
      method: "POST",
      cache: "no-store",
      redirect: "error",
      credentials: "omit",
      headers: { Authorization: "Bearer local-test-value" },
    });
    const request = JSON.parse(String(init.body));
    expect(request.schemaVersion).toBe("world-current-seat-v1");
    expect(request.requestId).toMatch(/^[\da-f-]{36}$/);
    return Response.json(
      { ...request, ...reply(request.requestId) },
      { status },
    );
  });
  vi.stubGlobal("fetch", fetch);
}
const read = () =>
  readPlayerSeats(subject, "local-test-value", new AbortController().signal);
const response = (bindings: unknown[]) => ({
  ok: true,
  session: { authSubjectId: subject },
  world: { worldId: "WORLD_ONE" },
  bindings,
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
describe("authenticated World seat navigation", () => {
  it("uses the same-origin Pages player package when configured", async () => {
    vi.stubEnv("NEXT_PUBLIC_WORLD_PLAYER_BASE_PATH", "/world-player");
    service(() => response([seat()]));
    expect((await read()).seats[0].href).toBe(
      "/world-player/season1-immersive/index.html?country=01&role=finance",
    );
  });

  it.each(["https://external.example", "//elsewhere", "/unreviewed"])(
    "rejects other player asset paths (%s)",
    async (path) => {
      vi.stubEnv("NEXT_PUBLIC_WORLD_PLAYER_BASE_PATH", path);
      service(() => response([seat()]));
      await expect(read()).rejects.toThrow("asset path");
    },
  );

  it("opens only returned active offices on the local World route", async () => {
    service(() => response([seat(), seat("CENTRAL_BANK")]));
    const directory = await read();
    expect(directory.seats.map((s) => [s.label, s.href])).toEqual([
      [
        "C01 · Finance & Economy",
        "/season1-immersive/index.html?country=01&role=finance",
      ],
      [
        "C01 · Central Bank",
        "/season1-immersive/index.html?country=01&role=central_bank",
      ],
    ]);
    expect(JSON.stringify(directory)).not.toContain("local-test-value");
  });
  it("auto-enters only an unambiguous assigned office and honors explicit choices", async () => {
    service(() => response([seat(), seat("TRADE")]));
    const { seats } = await read();
    expect(selectPlayerSeat([], undefined, true)).toBeUndefined();
    expect(selectPlayerSeat(seats.slice(0, 1), undefined, true)).toBe(seats[0]);
    expect(selectPlayerSeat(seats.slice(0, 1), undefined, false)).toBeUndefined();
    expect(selectPlayerSeat(seats.slice(0, 1), null, true)).toBeUndefined();
    expect(selectPlayerSeat(seats, undefined, true)).toBeUndefined();
    expect(selectPlayerSeat(seats, seats[1].href, true)).toBe(seats[1]);
    expect(selectPlayerSeat(seats, "not an assigned office", true)).toBeUndefined();
  });
  it("accepts the explicit no-seat response", async () => {
    service(
      () => ({ ok: false, error: { code: "CURRENT_SEAT_REQUIRED" } }),
      403,
    );
    expect((await read()).seats).toEqual([]);
  });
  it("keeps service failure distinct from an unassigned user", async () => {
    service(
      () => ({ ok: false, error: { code: "READ_BINDING_UNAVAILABLE" } }),
      503,
    );
    await expect(read()).rejects.toThrow();
  });
  it.each([
    { ...seat(), identity: { ...seat().identity, authSubjectId: "other" } },
    { ...seat(), identity: { ...seat().identity, worldId: "another-world" } },
    { ...seat(), identity: { ...seat().identity, countryId: "COUNTRY_00" } },
    { ...seat(), seatState: "REVOKED" },
    seat("__proto__"),
  ])("rejects invalid or unauthorized bindings", async (binding) => {
    service(() => response([seat(), binding]));
    await expect(read()).rejects.toThrow();
  });
  it("rejects another request's receipt", async () => {
    service(() => ({ ...response([seat()]), requestId: "replayed" }));
    await expect(read()).rejects.toThrow();
  });
});

describe("assigned player frame navigation", () => {
  const expected = new URL(
    "https://play.example/season1-immersive/index.html?country=01&role=finance",
  );

  it("accepts the country game's own reordered URL and in-document route", () => {
    expect(
      matchesPlayerSeatLocation(
        new URL("?role=finance&country=01#office/finance", expected),
        expected,
      ),
    ).toBe(true);
  });

  it.each([
    "?role=finance&country=02",
    "?role=trade&country=01",
    "?role=finance&role=finance",
    "?country=01&role=finance&role=trade",
    "/another-page?country=01&role=finance",
    "https://other.example/season1-immersive/index.html?country=01&role=finance",
  ])("rejects an unexpected seat or document", (url) => {
    expect(matchesPlayerSeatLocation(new URL(url, expected), expected)).toBe(
      false,
    );
  });
});
