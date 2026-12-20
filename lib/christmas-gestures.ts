export type Point = { x: number; y: number };
export type Gesture = "open" | "fist" | "pinch";

function distance(a: Point, b: Point, aspect: number) {
  return Math.hypot((a.x - b.x) * aspect, a.y - b.y);
}

function pinchGap(points: Point[], aspect: number) {
  return (
    distance(points[4], points[8], aspect) /
    Math.max(0.04, distance(points[9], points[0], aspect))
  );
}

export function classifyHand(
  points: Point[],
  aspect: number,
  held: boolean,
): Gesture | null {
  if (points.length !== 21) return null;
  const reach = (t: number) => distance(points[t], points[0], aspect);
  const ratios = [8, 12, 16, 20].map(
    (t) => reach(t) / Math.max(0.001, reach(t - 2)),
  );
  const gap = pinchGap(points, aspect);
  if (ratios.filter((n) => n < 1.08).length >= 3) return "fist";
  if (gap < (held ? 0.58 : 0.48) && ratios.slice(1).some((n) => n > 1.08))
    return "pinch";
  if (ratios.filter((n) => n > 1.08).length >= 3 && gap > (held ? 0.62 : 0.5))
    return "open";
  return null;
}

// Emit one action per stable pose, even when the hand stays in view.
export function handTracker() {
  let held: Gesture | null = null,
    candidate: Gesture | null = null;
  let frames = 0,
    since = 0,
    released = 0,
    missing = 0,
    position = 0.5,
    vertical = 0.5;
  return (points: Point[], aspect: number, now = performance.now()) => {
    if (points.length !== 21) {
      if (++missing >= 5) held = null;
      released = 0;
      if (missing > 1) candidate = null;
      return null;
    }
    const x = Math.max(0, Math.min(1, 1 - points[9].x));
    position = missing ? x : position + 0.5 * (x - position);
    const y = Math.max(0, Math.min(1, points[9].y));
    vertical = missing ? y : vertical + 0.5 * (y - vertical);
    missing = 0;
    const pose = classifyHand(points, aspect, held === "pinch");
    // A clear release can re-arm a pinch without requiring a fully open hand.
    released =
      held === "pinch" && pinchGap(points, aspect) > 0.62 ? released + 1 : 0;
    if (released >= 2) held = null;

    // Confirm on the second camera sample at normal rates. Keep a three-frame
    // guard for bursts, and never join observations across a long stall.
    if (pose !== candidate || now - since > 320) {
      candidate = pose;
      since = now;
      frames = 0;
    }
    frames++;
    const stable = frames >= 3 || (frames >= 2 && now - since >= 70);
    const action = stable && pose !== held ? pose : null;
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
  const dist = (p: Point, q: Point) => distance(p, q, aspect);
  // In profile one fingertip may be hidden by the other hand. Use the
  // median of index, middle and ring fingers for both scale and separation.
  const medianTip = (measure: (t: number) => number) =>
    [8, 12, 16].map(measure).sort((x, y) => x - y)[1];
  const lengths = hands.map((h) => medianTip((t) => dist(h[0], h[t])));
  const size = (lengths[0] + lengths[1]) / 2;
  if (size < 0.075 || Math.min(...lengths) < size * 0.68) return false;
  const upright = hands.every(
    (h, i) =>
      [8, 12, 16, 20].filter(
        (t) =>
          h[0].y - h[t].y > lengths[i] * 0.55 &&
          h[t - 2].y - h[t].y > lengths[i] * 0.08,
      ).length >= 3,
  );
  if (
    !upright ||
    dist(a[0], b[0]) > size * 1.05 ||
    dist(a[9], b[9]) > size * 0.65
  )
    return false;
  const gap = medianTip((t) => dist(a[t], b[t]));
  return gap < size * 0.44 && gap < dist(a[0], b[0]) + size * 0.18;
}

export function prayerTracker() {
  let start = -1,
    last = -1,
    frames = 0;
  return (hands: Point[][], aspect: number, now: number) => {
    if (now - last > 360) {
      start = -1;
      frames = 0;
    }
    if (!palmsTogether(hands, aspect)) return start >= 0 ? "holding" : "idle";
    if (start < 0) start = now;
    last = now;
    frames++;
    return frames >= 4 && now - start >= 550 ? "reveal" : "holding";
  };
}
