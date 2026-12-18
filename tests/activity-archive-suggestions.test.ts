import { describe, expect, it } from "vitest";
import {
  localArchiveDate,
  suggestedTitle,
} from "@/lib/activity-archive/suggestions";
describe("personal archive suggestions", () => {
  it("uses the local calendar day around midnight", () => {
    expect(localArchiveDate(new Date(2027, 0, 1, 0, 1))).toBe("2027-01-01");
    expect(localArchiveDate(new Date(2026, 11, 31, 23, 59))).toBe("2026-12-31");
  });
  it("offers a title only after a file is chosen", () => {
    expect(suggestedTitle()).toBe("");
    expect(suggestedTitle("Field-lab.webm")).toBe("Field lab");
    expect(suggestedTitle("联合交流_开幕.2026.MOV")).toBe("联合交流 开幕.2026");
    expect(suggestedTitle(".mp4")).toBe("Activity");
  });
  it("keeps generated titles within the input length limit", () => {
    expect(suggestedTitle("x".repeat(149) + "🎬.mp4")).toBe("x".repeat(149));
    expect(suggestedTitle("x".repeat(174) + ".mp4")).toBe("x".repeat(150));
  });
});
