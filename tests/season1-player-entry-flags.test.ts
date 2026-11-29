import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { WorldPlayerSeats } from "../components/season1/world-player-seats";

const effects = vi.hoisted(() => [] as (() => void | (() => void))[]);
vi.mock("react", async (load) => ({
  ...(await load<typeof import("react")>()),
  useEffect: (effect: () => void | (() => void)) => {
    effects.push(effect);
  },
}));
vi.mock("@/lib/supabase/client", () => ({
  requireSupabaseBrowserClient: () => ({
    auth: {
      onAuthStateChange: (
        accept: (event: string, session: unknown) => void,
      ) => {
        accept("INITIAL_SESSION", {
          user: { id: "test-player" },
          expires_at: 2_000_000_000,
          access_token: "test-only",
        });
        return { data: { subscription: { unsubscribe() {} } } };
      },
    },
  }),
}));
afterEach(() => {
  effects.length = 0;
  vi.unstubAllGlobals();
});

it.each([
  [false, false],
  [true, false],
  [false, true],
  [true, true],
])(
  "loads only configured player entries (office %s, country %s)",
  (seatsEnabled, countryEnabled) => {
    const request = vi.fn(async () => Response.json({}, { status: 503 }));
    vi.stubGlobal("fetch", request);
    const html = renderToStaticMarkup(
      createElement(WorldPlayerSeats, {
        subject: "test-player",
        seatsEnabled,
        countryEnabled,
      }),
    );
    expect(html.includes("Your World seat")).toBe(seatsEnabled);
    expect(html.includes("Your Season 1 country")).toBe(countryEnabled);
    const cleanups = effects.map((effect) => effect());
    expect(request.mock.calls.map((args: unknown[]) => args[0]).sort()).toEqual(
      [
        ...(seatsEnabled ? ["/v1/current-seat"] : []),
        ...(countryEnabled ? ["/v1/season1/my-country"] : []),
      ].sort(),
    );
    cleanups.forEach((dispose) => dispose?.());
  },
);
