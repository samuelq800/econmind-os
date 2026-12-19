import {
  palmsTogether,
  prayerTracker,
  handTracker,
  nearestGift,
} from "@/lib/christmas-gestures";
import { describe, expect, it, vi } from "vitest";
import {
  drawWish,
  treeWishes,
  wishLabel,
  localWishes,
  storeLocalWishes,
  christmasEnd,
  christmasSeason,
  localWishKey,
  readWish,
} from "@/lib/christmas";

describe("Christmas TV", () => {
  it("draws a submitted wish first and fills the remaining gifts without repeats", () => {
    const entries = [
      { id: "local", content: "Merry Christmas", hearts: 0, liked: false },
    ];
    const opened = new Set<string>();
    for (let i = 0; i < 3; i++) {
      const wish = drawWish(entries, opened, 0.98);
      if (i === 0) expect(wish.id).toBe("local");
      opened.add(wish.id);
    }
    expect(opened.size).toBe(3);
  });
  it("shows my pending wish once, replaces it on approval and drops it on rejection", () => {
    const own = {
      id: "w1",
      content: "平安",
      hearts: 0,
      liked: false,
      approved: null,
    };
    const local = { ...own, id: "local-1", approved: undefined };
    const published = { ...own, approved: undefined, hearts: 1 };
    expect(wishLabel(own)).toMatch(/Pending/);
    expect(treeWishes([local], [], own)).toEqual([own, local]);
    expect(treeWishes([own, local], [published], own)).toEqual([
      published,
      local,
    ]);
    expect(treeWishes([own, local], [], { ...own, approved: false })).toEqual([
      local,
    ]);
    expect(treeWishes([own], [], null)).toEqual([]);
  });
  it("opens on the 19th in Beijing and closes at midnight after Boxing Day", () => {
    expect(christmasSeason(Date.parse("2026-12-18T15:59:59Z"))).toBe(false);
    expect(christmasSeason(Date.parse("2026-12-18T16:00:00Z"))).toBe(true);
    expect(christmasSeason(Date.parse("2026-12-26T15:59:59Z"))).toBe(true);
    expect(christmasSeason(Date.parse("2026-12-26T16:00:00Z"))).toBe(false);
  });
  it("only reads bounded local text during the event and removes the event key after expiry", () => {
    const storage = {
      getItem: vi.fn(() => "<b>祝福</b>".repeat(30)),
      removeItem: vi.fn(),
    } as unknown as Storage;
    expect(readWish(storage, christmasEnd - 1)).toHaveLength(120);
    expect(storage.removeItem).not.toHaveBeenCalled();
    expect(readWish(storage, christmasEnd)).toBeNull();
    expect(storage.removeItem).toHaveBeenCalledWith(localWishKey);
    expect(storage.getItem).toHaveBeenCalledTimes(1);
  });
});
describe("Christmas gesture and wish controls", () => {
  it("requires a stable hand, mirrors motion, and debounces a held pinch", () => {
    const track = handTracker();
    const hand = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
    hand[0].y = 0.9;
    hand[9].x = 0.2;
    for (const tip of [8, 12, 16, 20]) hand[tip].y = 0.12;
    const frame = () => track(hand, 4 / 3);
    expect(frame()?.action).toBeNull();
    expect(frame()?.action).toBeNull();
    expect(frame()).toMatchObject({ action: "open" });
    expect(frame()!.position).toBeGreaterThan(0.7);
    hand[4].y = 0.12;
    frame();
    frame();
    expect(frame()?.action).toBe("pinch");
    expect(frame()?.action).toBeNull();
    for (const tip of [8, 12, 16, 20]) hand[tip].y = 0.75;
    frame();
    frame();
    expect(frame()?.action).toBe("fist");
    expect(track([], 4 / 3)).toBeNull();
    expect(nearestGift(0.01, [0])).toBe(1);
    expect(nearestGift(0.95, [])).toBe(2);
    expect(nearestGift(0.5, [0, 1, 2])).toBeUndefined();
  });
  it("reads older notes and stores only local wishes, preserving plain text", () => {
    let raw: string | null = "旧留言";
    const store = {
      getItem: () => raw,
      setItem: (_: string, value: string) => {
        raw = value;
      },
      removeItem: () => {
        raw = null;
      },
    } as unknown as Storage;
    const old = localWishes(store, christmasEnd - 1);
    const own = { ...old[0], id: "local-1", content: "<b>平安</b>" };
    storeLocalWishes(store, [own, ...old, { ...own, id: "community" }]);
    expect(localWishes(store, christmasEnd - 1)).toEqual([own, ...old]);
    storeLocalWishes(store, old);
    expect(readWish(store, christmasEnd - 1)).toBe("旧留言");
    storeLocalWishes(store, []);
    expect(raw).toBeNull();
  });
});

describe("Snow road gesture", () => {
  const hand = (x: number, lean: number) =>
    Array.from({ length: 21 }, (_, i) => {
      const height = i === 0 ? 0 : 0.14 + ((i - 1) % 4) * 0.084;
      return { x: x + lean * height, y: 0.73 - height };
    });
  const pair = [hand(0.42, 0.15), hand(0.58, -0.15)];
  it("needs two upright hands close together regardless of detection order", () => {
    expect(palmsTogether(pair, 4 / 3)).toBe(true);
    expect(palmsTogether([pair[1], pair[0]], 16 / 9)).toBe(true);
    expect(palmsTogether([pair[1]], 4 / 3)).toBe(false);
    expect(palmsTogether([hand(0.18, 0), hand(0.82, 0)], 1)).toBe(false);
    expect(
      palmsTogether(
        pair.map((h) => h.map((p) => ({ ...p, y: 1 - p.y }))),
        4 / 3,
      ),
    ).toBe(false);
    expect(palmsTogether([pair[0], []], 4 / 3)).toBe(false);
  });
  it("tolerates a missed frame but never triggers from a brief crossing", () => {
    const detect = prayerTracker();
    expect(detect(pair, 1, 0)).toBe("holding");
    expect(detect([], 1, 400)).toBe("idle");
    for (const t of [500, 600, 700, 800, 900, 1000])
      expect(detect(t === 700 ? [] : pair, 1, t)).toBe("holding");
    expect(detect(pair, 1, 1100)).toBe("reveal");
  });
});
