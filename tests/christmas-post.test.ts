import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { roadFrameSeconds } from "@/lib/christmas-highway";
import { isPublicPage } from "@/lib/platform/access-control";
import { isPost } from "@/lib/christmas-board";
import {
  readLetter,
  rememberChristmas,
  resumeChristmas,
} from "@/lib/christmas-parcel";
import {
  downloads,
  parsePetLink,
  pairLabel,
  rememberPetApproval,
  takePetReturn,
} from "@/lib/em-pet";
import { christmasEnd, christmasMorning } from "@/lib/christmas";
import { readFileSync } from "node:fs";

const clock = Date.parse("2026-12-25T10:00:00+08:00");
const before = christmasMorning - 1;
const receipt = {
  owner: "member",
  sealed: true,
  delivery: true,
  collected: false,
  message: null,
};

describe("Personal Christmas post", () => {
  it("reads only a sealed, same-account message in an opened delivery", () => {
    const opened = { ...receipt, message: "A little more time together" };
    expect(readLetter(receipt, "member")).toEqual(receipt);
    expect(readLetter(opened, "member", true)).toEqual(opened);
    expect(() => readLetter(opened, "member")).toThrow();
    expect(() => readLetter(opened, "other", true)).toThrow();
    for (const malformed of [
      { ...opened, delivery: false },
      { ...opened, sealed: false },
      { ...opened, message: 12 },
      { ...opened, message: "a".repeat(121) },
      { ...opened, collected: 1 },
      null,
    ]) {
      expect(() => readLetter(malformed, "member", true)).toThrow();
    }
  });
  it("does not mistake a letter or a built-in wish for a publish receipt", () => {
    expect(isPost({ ...receipt, message: "hidden" })).toBe(false);
    const entry = {
      id: "member-id",
      content: "Enjoy your winter break!",
      hearts: 3,
      liked: true,
    };
    expect(isPost(entry)).toBe(true);
    expect(isPost({ ...entry, id: "house-1" })).toBe(false);
    expect(isPost({ ...entry, hearts: -1 })).toBe(false);
    expect(isPost({ ...entry, content: "  " })).toBe(false);
  });
  it("keeps the optional holiday calendar free of personal details", () => {
    const ics = readFileSync("public/christmas-2026.ics", "utf8");
    expect(ics).toContain("DTSTART:20261225T010000Z");
    expect(ics).toContain("URL:https://econmind.group/");
    expect(ics).not.toMatch(/ATTENDEE|ORGANIZER|MAILTO|[?&]token=/i);
    expect(ics).toContain("ACTION:DISPLAY");
  });
});
describe("Same-tab sign-in returns", () => {
  let state: Map<string, string>;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(clock);
    state = new Map();
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => state.get(key) ?? null,
      setItem: (key: string, value: string) => state.set(key, value),
      removeItem: (key: string) => state.delete(key),
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it("remembers only an intent, consumes it once and expires it on time", () => {
    for (const action of ["wish", "board", "arrival", "card"] as const) {
      rememberChristmas(action);
      expect([...state.values()]).toEqual([
        JSON.stringify({ action, at: clock }),
      ]);
      expect(resumeChristmas(clock)).toBe(action);
      expect(resumeChristmas(clock)).toBeNull();
      rememberChristmas(action);
      expect(resumeChristmas(clock + 15 * 60_000 + 1)).toBeNull();
    }
  });
  it("never resumes a gift early or after the event", () => {
    vi.setSystemTime(before);
    rememberChristmas("card");
    expect(resumeChristmas(before)).toBeNull();
    vi.setSystemTime(christmasEnd - 1);
    rememberChristmas("arrival");
    expect(resumeChristmas(christmasEnd)).toBeNull();
  });
  it("continues safely with blocked storage", () => {
    vi.stubGlobal("sessionStorage", {
      setItem() {
        throw Error();
      },
      getItem() {
        throw Error();
      },
    });
    expect(() => rememberChristmas("wish")).not.toThrow();
    expect(resumeChristmas(clock)).toBeNull();
    expect(takePetReturn()).toBeNull();
  });
  it("shares the desktop and SQL test vector and accepts a single fixed return route", () => {
    const code =
      "7b8e7c57a90579f4ba817314da7caebc3146d7d4e3b6463f430d2a2f9326ce9a";
    const fragment = "#connect=" + code + ".1798164600";
    const link = parsePetLink(fragment);
    expect(link).toEqual({ challenge: code, until: 1798164600 });
    expect(pairLabel(code)).toBe("7B8E 7C57");
    expect(isPublicPage("/em-pet/connect/")).toBe(true);
    expect(isPublicPage("/econmind-os/em-pet/connect/")).toBe(true);
    expect(isPublicPage("/em-pet/connect/other")).toBe(false);
    for (const value of [
      "",
      fragment + "&target=somewhere",
      fragment + "0",
      "#connect=abc.1798164600",
      fragment.replace("1798164600", "1798166000"),
    ])
      expect(parsePetLink(value)).toBeNull();
    expect(parsePetLink(fragment, 1798164600000)).toBeNull();
    rememberPetApproval(link);
    expect(takePetReturn()).toBe("/em-pet/connect/" + fragment);
    expect(takePetReturn()).toBeNull();
    rememberPetApproval(link);
    vi.setSystemTime(clock + 610_000);
    expect(takePetReturn()).toBeNull();
  });
});
describe("EM-Pet release paths", () => {
  const base = "https://github.com/EconMind/EM-Pet/releases/download/";
  it("defaults to the actual stable MSI and universal ZIP with 1.1 kept separate", () => {
    const r = downloads("");
    expect(r.ready).toBe(false);
    expect(r.windows).toBe(base + "v1.0.0/EM-Pet-Windows-x64.msi");
    expect(r.mac).toBe(base + "v1.0.0/EM-Pet-macOS-Universal.zip");
    expect(r.windowsZip).toBeNull();
    expect(r.preview.win).toBe(base + "v1.1.0-beta.1/EM-Pet-Windows-x64.zip");
    expect(r.preview.exe).toBe(base + "v1.1.0-beta.1/EM-Pet-Windows-x64.exe");
    expect(r.preview.mac).toBe(
      base + "v1.1.0-beta.1/EM-Pet-macOS-Universal.zip",
    );
  });
  it("keeps prereleases out of the main download", () => {
    const r = downloads("v1.2.0-beta.1");
    expect(r.ready).toBe(false);
    expect(r.release).toBe("v1.0.0");
    expect(r.syncPreview?.windows).toBe(
      base + "v1.2.0-beta.1/EM-Pet-Windows-x64.exe",
    );
    expect(r.preview.win).toBe(base + "v1.1.0-beta.1/EM-Pet-Windows-x64.zip");
    expect(r.preview.mac).toMatch(/^https:\/\/github\.com/);
    for (const input of [
      "v1.1.0",
      "v1.1.0-beta.1",
      "latest",
      "main",
      "../nightly",
      "v1.2.0/extra",
      "1.2.0",
    ])
      expect(downloads(input).ready).toBe(false);
  });
  it("keeps every link on the official EM-Pet repository for either platform", () => {
    const a = downloads("");
    for (const url of [
      a.windows,
      a.mac,
      a.notes,
      ...Object.values(a.preview),
    ]) {
      expect(url).toMatch(
        /^https:\/\/github\.com\/EconMind\/EM-Pet\/releases\//,
      );
    }
    expect(downloads("https://example.invalid/fake.zip")).toEqual(a);
  });
  it("enables sync and exact new paths only with an explicit compatible stable tag", () => {
    const r = downloads("v1.2.0");
    expect(r.ready).toBe(true);
    expect(r.windows).toBe(base + "v1.2.0/EM-Pet-Windows-x64.exe");
    expect(r.windowsZip).toBe(base + "v1.2.0/EM-Pet-Windows-x64.zip");
    expect(r.mac).toBe(base + "v1.2.0/EM-Pet-macOS-Universal.zip");
  });
});

describe("Low frame rate delivery", () => {
  it("tracks foreground time at 2 and 30 fps without changing the original drive", () => {
    for (const fps of [2, 5, 12, 30]) {
      let seconds = 0;
      for (let i = 0; i < fps * 11; i++)
        seconds += roadFrameSeconds(1000 / fps, true);
      expect(seconds).toBeCloseTo(11, 5);
    }
    expect(roadFrameSeconds(500, false)).toBe(0.095);
    expect(roadFrameSeconds(200000, true)).toBe(1);
    expect(roadFrameSeconds(-1, true)).toBe(0);
  });
});
