export type Block = { x: number; z: number; rx: number; rz: number };
export const cabinet = { x: 6.3, z: 6, rx: 0.63, rz: 0.53 };
export const cabinetYaw = -0.66;

// The camera starts square to the glass and ends looking past its left edge.
// Leave enough clearance for a player who holds W without turning.
export function drivePose(
  width: number,
  height: number,
  focal: number,
  pull: number,
  glassWidth: number,
  center: { x: number; y: number; z: number },
) {
  const yaw = cabinetYaw + (-0.06 - cabinetYaw) * pull;
  const pitch = -0.085 * pull;
  const shift = Math.min(width * 0.2, height * 0.41);
  const start = (focal * glassWidth) / Math.max(width, (height * 4) / 3);
  const distance = start + ((focal * 0.79) / shift - start) * pull;
  const right = (shift * pull * distance) / focal;
  const up = (-height * 0.054 * pull * distance) / focal;
  const forward = distance * Math.cos(pitch) - up * Math.sin(pitch);
  return {
    x: center.x - right * Math.cos(yaw) + forward * Math.sin(yaw),
    y: center.y - up * Math.cos(pitch) - distance * Math.sin(pitch),
    z: center.z + right * Math.sin(yaw) + forward * Math.cos(yaw),
    yaw,
    pitch,
    focal,
  };
}
const call = [
  "Hello? Did you see that red truck go by?",
  "喂？刚才那辆红卡车，你也看见了吧？",
];
export const stops = [
  {
    x: 6,
    z: -8,
    name: ["Answer the phone", "接起路边的电话"],
    line: [
      call[0] + " I'm at mile marker 25. Can you come get me?",
      call[1] + "我在二十五英里的路牌这儿。能来接我吗？",
    ],
  },
  {
    x: -6,
    z: -35,
    name: ["Read the note at mile 25", "看 25 英里路牌上的纸条"],
    line: [
      "Too cold to wait here. Call me on the radio outside the cabin across the road.",
      "这儿太冷了，我先走了。去马路对面的小屋，用门口的电台叫我。",
    ],
  },
  {
    x: 10,
    z: -61.8,
    name: ["Use the cabin radio", "用小屋门口的电台呼叫"],
    line: [
      "Wait… you're at the cabin? Then who's standing by the phone? Go back and look at the TV.",
      "等一下……你说你在小屋？那电话旁边站着的是谁？回去看看那台电视。",
    ],
  },
  {
    x: 6.3,
    z: 6,
    name: ["Return to the television", "回到电视机旁"],
    line: call,
  },
];
export function groundHeight(x: number, z: number) {
  const d = Math.max(0, Math.abs(x) - 4.5);
  const bank = Math.min(1, d / 0.8);
  const drift = Math.min(1, d / 9);
  // Pack a level shelf of snow under the entire cabinet, including its corners.
  const radius = Math.hypot(x - cabinet.x, z - cabinet.z);
  if (radius < 0.7)
    return 0.448 + 0.008 * Math.sin(x * 7 + z * 3) + 0.006 * Math.sin(z * 11);
  const mound = radius < 2 ? 0.328 * Math.exp(-((radius - 0.7) ** 2) * 4) : 0;
  return (
    mound +
    0.12 * bank * bank * (3 - 2 * bank) +
    drift *
      (0.17 * Math.sin(x * 0.47 + z * 0.19) +
        0.1 * Math.cos(0.68 * z - 0.32 * x) +
        0.048 * Math.sin(x * 1.5 + z * 1.31)) +
    Math.min(1, Math.max(0, d - 9) / 19) *
      (0.64 +
        0.37 * Math.sin(x * 0.36 + z * 0.17) +
        0.27 * Math.sin(z * 0.31 - x * 0.21))
  );
}

// Resolve each axis separately so you slide past posts and along the cabin wall.
export function advance(
  x: number,
  z: number,
  yaw: number,
  forward: number,
  right: number,
  meters: number,
  blocks: Block[],
) {
  const step = meters / Math.max(1, Math.hypot(forward, right));
  const dx = step * (right * Math.cos(yaw) - forward * Math.sin(yaw));
  const dz = -step * (forward * Math.cos(yaw) + right * Math.sin(yaw));
  const blocked = (a: number, b: number) =>
    blocks.some(
      (o) => Math.abs(a - o.x) < o.rx + 0.27 && Math.abs(b - o.z) < o.rz + 0.27,
    );
  const nx = Math.min(23, Math.max(-23, x + dx));
  const nz = Math.min(28, Math.max(-92, z + dz));
  if (!blocked(nx, z)) x = nx;
  if (!blocked(x, nz)) z = nz;
  return { x, z };
}
export function targetAt(stage: number, x: number, z: number, yaw: number) {
  const target = stops[stage];
  if (!target) return null;
  const dx = target.x - x,
    dz = target.z - z;
  const bearing = Math.atan2(dx, -dz) + yaw;
  const angle = Math.atan2(Math.sin(bearing), Math.cos(bearing));
  const distance = Math.hypot(dx, dz);
  const near = distance < 2.65 && (Math.abs(angle) < 1.18 || distance < 1.25);
  return { angle, distance, near };
}

// Evaluate delivered frames on the real scene. Ignore isolated hitches, but
// reject a device that cannot keep up even at the lowest pixel budget.
export const budgets = [420000, 800000, 1300000, 1900000];
export function assessFrames(times: number[], level: number, probing: boolean) {
  const ordered = times.slice().sort((a, b) => a - b);
  const typical = ordered[Math.floor(ordered.length * 0.5)];
  const slow = ordered[Math.floor(ordered.length * 0.8)];
  if (typical > 36 || slow > 47) {
    if (level > 0) return level - 1;
    if (probing || typical > 55 || slow > 75) return -1;
  }
  if (typical < 19 && slow < 21 && level < budgets.length - 1) return level + 1;
  return level;
}
