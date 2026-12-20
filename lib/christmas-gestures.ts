export type Point = { x: number; y: number };
export type Gesture = "open" | "fist" | "pinch";
export function classifyHand(
  points: Point[],
  aspect: number,
  held: boolean,
): Gesture | null {
  if (points.length !== 21) return null;
  const distance = (a: number, b: number) =>
    Math.hypot((points[a].x - points[b].x) * aspect, points[a].y - points[b].y);
  const ratios = [8, 12, 16, 20].map(
    (t) => distance(t, 0) / Math.max(0.001, distance(t - 2, 0)),
  );
  const gap = distance(4, 8) / Math.max(0.04, distance(9, 0));
  if (ratios.filter((n) => n < 1.06).length >= 3) return "fist";
  if (gap < (held ? 0.52 : 0.4) && ratios.slice(1).some((n) => n > 1.04))
    return "pinch";
  if (ratios.every((n) => n > 1.1) && gap > (held ? 0.58 : 0.48)) return "open";
  return null;
}

// Emit one action per stable pose, even when the hand stays in view.
export function handTracker() {
  let held: Gesture | null = null,
    candidate: Gesture | null = null;
  let frames = 0,
    missing = 0,
    position = 0.5,
    vertical = 0.5;
  return (points: Point[], aspect: number) => {
    if (!points.length) {
      if (++missing >= 5) held = null;
      frames = 0;
      return null;
    }
    const x = Math.max(0, Math.min(1, 1 - points[9].x));
    position = missing ? x : position + 0.35 * (x - position);
    const y = Math.max(0, Math.min(1, points[9].y));
    vertical = missing ? y : vertical + 0.35 * (y - vertical);
    missing = 0;
    const pose = classifyHand(points, aspect, held === "pinch");
    frames = pose === candidate ? frames + 1 : 1;
    candidate = pose;
    const action = frames >= 3 && pose !== held ? pose : null;
    if (action) held = action;
    return { action, position, vertical, pose };
  };
}
export function nearestGift(x: number, opened: number[]) {
  return [0, 1, 2]
    .filter((i) => !opened.includes(i))
    .sort((a, b) => Math.abs(a - x * 2) - Math.abs(b - x * 2))[0];
}

// Palm edges often overlap in a frontal camera. Compare projected distances
// with hand length, never with a fixed number of pixels.
export function palmsTogether(hands: Point[][], aspect: number) {
  if (hands.length !== 2 || hands.some((h) => h.length !== 21)) return false;
  const [a, b] = hands;
  const dist = (p: Point, q: Point) =>
    Math.hypot((p.x - q.x) * aspect, p.y - q.y);
  const lengths = hands.map((h) => dist(h[0], h[12]));
  const size = (lengths[0] + lengths[1]) / 2;
  if (size < 0.085 || Math.min(...lengths) < size * 0.68) return false;
  const upright = hands.every(
    (h, i) =>
      [8, 12, 16, 20].filter(
        (t) =>
          h[0].y - h[t].y > lengths[i] * 0.6 &&
          h[t - 2].y - h[t].y > lengths[i] * 0.1,
      ).length >= 3,
  );
  if (
    !upright ||
    dist(a[0], b[0]) > size * 0.86 ||
    dist(a[9], b[9]) > size * 0.54
  )
    return false;
  const gap = [8, 12, 16].reduce((total, t) => total + dist(a[t], b[t]), 0) / 3;
  return gap < size * 0.39 && gap < dist(a[0], b[0]) + size * 0.12;
}

export function prayerTracker() {
  let start = -1,
    last = -1,
    frames = 0;
  return (hands: Point[][], aspect: number, now: number) => {
    if (now - last > 280) {
      start = -1;
      frames = 0;
    }
    if (!palmsTogether(hands, aspect)) return start >= 0 ? "holding" : "idle";
    if (start < 0) start = now;
    last = now;
    frames++;
    return frames >= 5 && now - start >= 550 ? "reveal" : "holding";
  };
}
