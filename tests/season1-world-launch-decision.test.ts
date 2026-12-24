import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { isCurrentLaunchReview, Season1WorldLaunchPanel } from "../components/season1/season1-world-launch-panel";
import { readSeason1LaunchStatus, recordSeason1LaunchDecision } from "../lib/supabase/season1-world-launch";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/client", () => ({
  requireSupabaseBrowserClient: () => ({ rpc }),
  throwIfSupabaseError: (error: unknown) => { if (error) throw error; },
}));
const pinned = {
  worldId: "WORLD_SEASON1",
  candidateSha256: "a".repeat(64),
  evidenceSha256: "b".repeat(64),
  checkedAt: "2026-12-04T05:00:00.000Z",
};
const checked = {
  ...pinned, databaseConnected: true, openingVerified: true, runtimeAuthorized: true,
};
describe("Season 1 launch decision", () => {
  it("initially renders no action and distinguishes the clock", () => {
    const html = renderToStaticMarkup(createElement(Season1WorldLaunchPanel, { refreshKey: 0 }));
    expect(html).toContain("does not start the clock");
    expect(html).not.toContain("Record decision for this candidate");
  });
  it("binds review to the exact ready snapshot and refresh generation", () => {
    const first = readSeason1LaunchStatus({ ...checked, state: "ready", decidedAt: null });
    const next = readSeason1LaunchStatus({ ...checked, candidateSha256: "c".repeat(64), state: "ready", decidedAt: null });
    const review = { refreshKey: 1, status: first };
    expect(isCurrentLaunchReview(review, 1, first)).toBe(true);
    expect(isCurrentLaunchReview(review, 2, first)).toBe(false);
    expect(isCurrentLaunchReview(review, 1, next)).toBe(false);
    expect(isCurrentLaunchReview(review, 2, next)).toBe(false);
    expect(isCurrentLaunchReview(review, 2, undefined)).toBe(false);
    expect(isCurrentLaunchReview(null, 2, next)).toBe(false);
    expect(isCurrentLaunchReview({ refreshKey: 2, status: next }, 2, next)).toBe(true);
  });
  it("rejects malformed or mismatched readiness", () => {
    expect(readSeason1LaunchStatus({ state: "missing" })).toEqual({ state: "missing" });
    expect(() => readSeason1LaunchStatus({ ...checked, state: "ready", decidedAt: null, runtimeAuthorized: false })).toThrow();
    expect(() => readSeason1LaunchStatus({ ...checked, state: "ready", decidedAt: null, evidenceSha256: "0".repeat(64) })).toThrow();
  });
  it("records only the exact displayed check and verifies the reply", async () => {
    const decision = { ...checked, state: "recorded", decidedAt: "2026-12-04T05:01:00.000Z" };
    rpc.mockReturnValueOnce({ abortSignal: async () => ({ data: decision, error: null }) });
    await expect(recordSeason1LaunchDecision(pinned)).resolves.toEqual(decision);
    expect(rpc).toHaveBeenLastCalledWith("record_season1_world_launch_decision", {
      p_world_id: pinned.worldId, p_candidate_sha256: pinned.candidateSha256,
      p_evidence_sha256: pinned.evidenceSha256, p_checked_at: pinned.checkedAt,
    });
    rpc.mockReturnValueOnce({ abortSignal: async () => ({
      data: { ...decision, checkedAt: "2026-12-04T05:02:00.000Z" }, error: null,
    }) });
    await expect(recordSeason1LaunchDecision(pinned)).rejects.toThrow("could not be confirmed");
  });
});
