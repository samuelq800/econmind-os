import {
  palmsTogether,
  prayerTracker,
  handTracker,
  nearestGift,
} from "@/lib/christmas-gestures";
import { describe, expect, it, vi } from "vitest";
import {
  drawWish,
  houseWishes,
  treeWishes,
  wishLabel,
  localWishes,
  storeLocalWishes,
  christmasEnd,
  deliveryOpen,
  christmasSeason,
  localWishKey,
  readWish,
} from "@/lib/christmas";
import { renderScale, framePressure } from "@/lib/christmas-performance";
import {
  deliveryDistance,
  tubeProjection,
  tubeWidth,
  tubeHeight,
} from "@/lib/christmas-highway";

describe("Christmas delivery", () => {
  it("brakes to a stop in front of the player without driving past", () => {
    let speed = 9.5;
    for (let i = 74; i < 128; i++) {
      const next =
        (deliveryDistance(i / 10) - deliveryDistance((i + 1) / 10)) * 10;
      expect(next).toBeGreaterThanOrEqual(0);
      expect(next).toBeLessThanOrEqual(speed + 1e-8);
      speed = next;
    }
    expect(speed).toBe(0);
    expect(deliveryDistance(12.8)).toBeCloseTo(8.4);
  });
});

describe("Christmas TV projection", () => {
  it.each([
    [420, 830],
    [390, 844],
    [844, 390],
    [768, 1024],
    [1280, 720],
    [1920, 1080],
    [3440, 1440],
  ])("keeps a single 4:3 picture at %i x %i", (width, height) => {
    const start = tubeProjection(width, height, 0).scale;
    expect(start * tubeWidth).toBeGreaterThanOrEqual(width - 0.001);
    expect(start * tubeHeight).toBeGreaterThanOrEqual(height - 0.001);
    let previous = start;
    for (const t of [0.25, 0.5, 0.75, 1]) {
      const { scale, perspective } = tubeProjection(width, height, t);
      expect(scale).toBeLessThan(previous);
      expect((scale * tubeWidth) / (scale * tubeHeight)).toBeCloseTo(4 / 3);
      expect(perspective / (scale * tubeWidth)).toBeCloseTo(3.2);
      previous = scale;
    }
    expect(previous * tubeWidth).toBeCloseTo(
      Math.min(width * (width < height ? 0.33 : 0.295), height * 0.445),
    );
  });
});
describe("Christmas mobile renderer", () => {
  it("caps phone and tablet buffers in either orientation without upscaling", () => {
    for (const [w, h] of [
      [390, 844],
      [844, 390],
      [1024, 1366],
      [360, 640],
    ]) {
      for (const backoff of [false, true]) {
        const ratio = renderScale(w, h, 3, true, backoff);
        expect(
          Math.floor(w * ratio) * Math.floor(h * ratio),
        ).toBeLessThanOrEqual(backoff ? 340000 : 580000);
        expect(renderScale(w, h, 1, true, backoff)).toBeLessThanOrEqual(1);
      }
    }
    expect(renderScale(960, 540, 2, false)).toBe(1.75);
    expect(renderScale(1280, 720, 2, false) ** 2 * 1280 * 720).toBeCloseTo(
      2100000,
    );
  });
  it("responds to sustained pressure and ignores startup and background pauses", () => {
    const sample = framePressure();
    for (let i = 0; i < 24; i++) expect(sample(i === 2 ? 180 : 33)).toBe(false);
    expect(sample(9000)).toBe(false);
    for (let i = 0; i < 23; i++) expect(sample(58)).toBe(false);
    expect(sample(62)).toBe(true);
  });
});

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
  it("keeps drawing after the available wishes are exhausted", () => {
    const opened = new Set<string>();
    for (let i = 0; i < houseWishes.length * 3; i++) {
      const wish = drawWish([], opened, 0);
      expect(wish).toBeDefined();
      expect(opened.has(wish.id)).toBe(false);
      opened.add(wish.id);
    }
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
  it("opens on the 19th in Beijing and continues through New Year’s Day", () => {
    expect(christmasSeason(Date.parse("2026-12-18T15:59:59Z"))).toBe(false);
    expect(christmasSeason(Date.parse("2026-12-18T16:00:00Z"))).toBe(true);
    expect(christmasSeason(Date.parse("2026-12-26T15:59:59Z"))).toBe(true);
    expect(christmasSeason(Date.parse("2026-12-26T16:00:00Z"))).toBe(true);
    expect(christmasSeason(Date.parse("2027-01-01T15:59:59Z"))).toBe(true);
    expect(christmasSeason(Date.parse("2027-01-01T16:00:00Z"))).toBe(false);
  });
  it("switches entrances at Beijing midnight on Christmas and ends after January 1", () => {
    expect(deliveryOpen(Date.parse("2026-12-24T15:59:59Z"))).toBe(false);
    expect(deliveryOpen(Date.parse("2026-12-24T16:00:00Z"))).toBe(true);
    expect(deliveryOpen(Date.parse("2027-01-01T15:59:59Z"))).toBe(true);
    expect(deliveryOpen(Date.parse("2027-01-01T16:00:00Z"))).toBe(false);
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
  it("responds on two camera samples and tolerates a bent pinky and relaxed fist", () => {
    const track = handTracker();
    const hand = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
    hand[0].y = 0.9;
    for (const tip of [8, 12, 16]) hand[tip].y = 0.12;
    expect(track(hand, 1, 0)?.action).toBeNull();
    expect(track(hand, 1, 100)?.action).toBe("open");
    for (const tip of [8, 12, 16, 20]) hand[tip].y = 0.473;
    expect(track(hand, 1, 200)?.action).toBeNull();
    expect(track(hand, 1, 300)?.action).toBe("fist");
  });
  it("accepts a near pinch across a dropped sample, then requires a real release", () => {
    const track = handTracker();
    const h = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
    h[0].y = 0.9;
    h[8].y = h[12].y = 0.12;
    h[4].y = 0.3;
    expect(track(h, 1, 0)?.action).toBeNull();
    track([], 1, 100);
    expect(track(h, 1, 200)?.action).toBe("pinch");
    h[4].y = 0.34;
    expect(track(h, 1, 300)?.action).toBeNull();
    h[4].y = 0.5;
    for (const t of [400, 500]) expect(track(h, 1, t)?.action).toBeNull();
    h[4].y = 0.3;
    expect(track(h, 1, 600)?.action).toBeNull();
    expect(track(h, 1, 700)?.action).toBe("pinch");
    expect(track(h, 1, 800)?.action).toBeNull();
    const stalled = handTracker();
    stalled(h, 1, 0);
    expect(stalled(h, 1, 600)?.action).toBeNull();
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
  it("allows offset wrists, an occluded middle finger and brief loss on slower cameras", () => {
    const left = hand(0.37, 0.25);
    const right = hand(0.63, -0.25).map((p) => ({ ...p, y: p.y + 0.055 }));
    right[12] = right[9];
    const detect = prayerTracker();
    for (const t of [0, 155, 310, 465]) {
      expect(detect(t === 310 ? [left] : [left, right], 4 / 3, t)).toBe(
        "holding",
      );
    }
    expect(detect([right, left], 4 / 3, 620)).toBe("reveal");
  });
  it("rejects spread hands and never completes with only one visible hand", () => {
    expect(palmsTogether([hand(0.45, -0.18), hand(0.55, 0.18)], 1)).toBe(false);
    const detect = prayerTracker();
    for (const t of [0, 100, 200, 300, 400])
      expect(detect(pair, 1, t)).toBe("holding");
    for (const t of [500, 600, 700, 800])
      expect(detect([pair[0]], 1, t)).not.toBe("reveal");
    expect(detect(pair, 1, 900)).toBe("holding");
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
