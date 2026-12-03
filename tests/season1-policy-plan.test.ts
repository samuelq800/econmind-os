import { describe, expect, it } from "vitest";
import {
  canInvest,
  pointsLeft,
  policies,
  restorePlan,
} from "@/lib/season1/policy-plan";

describe("Season 1 policy planning", () => {
  it("requires both branches for a shared investment", () => {
    const coldchain = policies.find((p) => p.id === "coldchain")!;
    expect(canInvest(["grid"], coldchain)).toBe(false);
    expect(canInvest(["clinics"], coldchain)).toBe(false);
    expect(canInvest(["grid", "clinics"], coldchain)).toBe(true);
  });

  it("replays saved choices in order without overspending or charging twice", () => {
    const saved = [
      "mobile",
      "grid",
      "grid",
      "unknown",
      "clinics",
      "coldchain",
      "depots",
      "dispatch",
      "mobile",
      "microgrid",
    ];
    const plan = restorePlan(saved);
    expect(plan).toEqual([
      "grid",
      "clinics",
      "coldchain",
      "depots",
      "dispatch",
      "mobile",
    ]);
    expect(pointsLeft(plan)).toBe(0);
    expect(pointsLeft(plan.slice(0, -1))).toBe(3);
    expect(restorePlan(null)).toEqual([]);
  });
});
