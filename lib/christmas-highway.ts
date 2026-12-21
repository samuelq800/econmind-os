// Brake smoothly over 2.4 seconds and hold the bumper short of the viewer.
export function deliveryDistance(t: number) {
  const brake = Math.max(0, Math.min(2.4, t - 7.4));
  return 8.4 + 9.5 * Math.max(0, 7.4 - t) + 11.4 * (1 - brake / 2.4) ** 2;
}

// The DOM picture and the cabinet share a 4:3 plane. Interpolate distance
// instead of scaling the horizontal and vertical axes independently.
export const tubeWidth = 960;
export const tubeHeight = (tubeWidth * 3) / 4;

export function tubeProjection(width: number, height: number, pull: number) {
  const start = Math.max(width / tubeWidth, height / tubeHeight);
  const end =
    Math.min(width * (width < height ? 0.33 : 0.295), height * 0.445) /
    tubeWidth;
  const scale = 1 / ((1 - pull) / start + pull / end);
  return { scale, perspective: tubeWidth * scale * 3.2 };
}

// A pinhole camera looking along the highway. All vehicle coordinates are
// in metres, with z measured back from the front bumper. Only the two
// visible faces of each panel are drawn. No second WebGL context is needed.
type Paint = string | CanvasGradient;
type Point3 = [number, number, number];
type Pen = CanvasRenderingContext2D;

// The truck has over a hundred small lamps. Reuse their falloff maps
// instead of allocating hundreds of gradients on every frame.
const halos = new Map<string, HTMLCanvasElement>();
function lamp(color: string) {
  let sheet = halos.get(color);
  if (!sheet) {
    sheet = document.createElement("canvas");
    sheet.width = sheet.height = 96;
    const ctx = sheet.getContext("2d")!;
    const g = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
    g.addColorStop(0, color);
    g.addColorStop(1, "transparent");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 96, 96);
    halos.set(color, sheet);
  }
  return sheet;
}
export function glow(
  c: Pen,
  x: number,
  y: number,
  rx: number,
  ry: number,
  color: string,
  strength = 1,
) {
  c.save();

  c.globalCompositeOperation = "lighter";
  c.globalAlpha *= strength;
  c.drawImage(lamp(color), x - rx, y - ry, 2 * rx, 2 * ry);
  c.restore();
}

export function passingTruck(
  c: Pen,
  vanishX: number,
  vanishY: number,
  focal: number,
  distance: number,
  rig: HTMLImageElement,
  lane = -4.85,
  eye = 1.34,
) {
  const depth = (z: number) => Math.max(0.5, distance + z);
  const px = (x: number, z: number) =>
    vanishX + (focal * (x + lane)) / depth(z);
  const py = (y: number, z: number) => vanishY + (focal * (eye - y)) / depth(z);
  const unit = focal / depth(0);
  if (distance >= 88 || distance < -17 || px(1.8, 17) < -20) return;
  function panel(color: Paint, ...pts: Point3[]) {
    c.beginPath();
    for (const [x, y, z] of pts) c.lineTo(px(x, z), py(y, z));
    c.closePath();
    c.fillStyle = color;
    c.fill();
  }
  function face(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    color: Paint,
  ) {
    if (distance + z <= 1) return;
    c.fillStyle = color;
    c.fillRect(
      px(x, z),
      py(y + h, z),
      (w * focal) / depth(z),
      (h * focal) / depth(z),
    );
  }
  function side(
    x: number,
    y: number,
    z: number,
    l: number,
    h: number,
    color: Paint,
  ) {
    panel(color, [x, y, z], [x, y, z + l], [x, y + h, z + l], [x, y + h, z]);
  }
  function light(x: number, y: number, z: number, r: number, col: string) {
    if (distance + z < 1.8) return;
    const u = px(x, z),
      v = py(y, z),
      s = Math.max(0.75, (r * focal) / depth(z));
    if (u + s * 5 < 0) return;
    glow(c, u, v, s * 5, s * 4, col, 0.48);
    glow(c, u, v, s * 1.7, s * 1.7, col);
    c.fillStyle = "#fff7cd";
    c.beginPath();
    c.arc(u, v, s * 0.53, 0, Math.PI * 2);
    c.fill();
  }
  function wheel(z: number) {
    if (distance + z < 1.6) return;
    const u = px(1.23, z),
      v = py(0.5, z),
      r = (0.5 * focal) / depth(z);
    const width = Math.min(0.96, 3.65 / depth(z));
    c.save();
    c.translate(u, v);
    c.transform(width, -0.85 / depth(z), 0, 1, 0, 0);
    const disc = (size: number, color: Paint) => {
      c.fillStyle = color;
      c.beginPath();
      c.arc(0, 0, r * size, 0, Math.PI * 2);
      c.fill();
    };
    disc(1.01, "#040811");
    disc(0.91, "#151928");
    disc(0.8, "#080a0e");
    const rim = c.createLinearGradient(0, -r * 0.6, 0, r * 0.6);
    ["#d5d8d5", "#49526b", "#101321", "#858d99"].forEach((v, i) =>
      rim.addColorStop(i / 3, v),
    );
    disc(0.6, rim);
    disc(0.45, "#171b24");
    disc(0.3, rim);
    c.rotate(distance / 0.5);
    for (let i = 0; i < 8; i++) {
      c.rotate(Math.PI / 4);
      c.fillStyle = "#939aa3";
      c.fillRect(-r * 0.035, r * 0.34, r * 0.07, r * 0.075);
    }
    c.restore();
  }
  const black = "#060b15",
    amber = "#ff9327";
  c.save();
  c.globalAlpha = Math.min(1, Math.max(0, (88 - distance) / 20));
  // Soft pool and broken amber specular streaks on the wet asphalt.
  if (distance > 2) {
    for (const x of [-0.93, 0.93]) {
      const u = px(x, 0),
        v = py(0, 0);
      glow(c, u, v + unit * 0.27, unit * 1.25, unit * 0.53, "#ffa04b", 0.28);
      for (let i = 0; i < 48; i++) {
        const d = i / 48,
          dx = (Math.sin(i * 412) + Math.cos(i * 77)) * 0.075;
        glow(
          c,
          u + unit * (dx - d * 0.16),
          v + unit * d * 2.5,
          unit * (0.075 + 0.22 * d),
          unit * 0.023,
          "#ffc779",
          (1 - d) * 0.72,
        );
      }
    }
  }
  panel(
    "#020615b8",
    [-1.55, 0, -0.1],
    [1.25, 0, -0.1],
    [1.46, 0, 16.5],
    [-1.55, 0, 16.5],
  );
  // Unlettered enamel trailer with ribbed rivet seams and amber perimeter bulbs.
  side(1.16, 0.61, 4.85, 11.25, 0.43, black);
  const enamel = c.createLinearGradient(px(1.23, 4.9), 0, px(1.23, 16.2), 0);
  ["#480917", "#a51a1c", "#780f1b", "#520b1b", "#250e1b"].forEach((v, i) =>
    enamel.addColorStop(i / 4, v),
  );
  side(1.24, 1.04, 4.9, 11.34, 2.95, enamel);
  const nose = c.createLinearGradient(0, py(4, 4.9), 0, py(1.04, 4.9));
  nose.addColorStop(0, "#b85948");
  nose.addColorStop(0.04, "#861c24");
  nose.addColorStop(0.35, "#490b18");
  nose.addColorStop(1, "#1c0c19");
  face(-1.24, 1.04, 4.9, 2.48, 2.95, nose);
  face(-1.24, 3.94, 4.9, 2.48, 0.05, "#8c8b95");
  for (let i = 0; i < 15; i++)
    face(-1.18 + i * 0.165, 1.04, 4.9, 0.018, 2.9, "#20091b40");
  for (let i = 0; i < 10; i++)
    light(-1.15 + i * 0.244, 3.915, 4.9, 0.026, amber);
  for (let i = 0; i < 20; i++)
    side(1.245, 1.07, 4.94 + i * 0.58, 0.014, 2.87, "#31071888");
  for (const y of [1.05, 3.91]) {
    side(1.25, y, 4.9, 11.35, 0.07, "#987973");
    for (let j = 0; j <= 44; j++)
      light(1.26, y + 0.04, 4.93 + j * 0.256, 0.028, amber);
  }
  for (let j = 0; j < 12; j++)
    light(1.26, 1.18 + j * 0.237, 4.91, 0.023, amber);
  for (const z of [15.35, 14.18]) wheel(z);

  // The two orthographic cab materials share a 216 px/m scale in the
  // original 2154px atlas. Project each part at its own depth.
  const f = rig.naturalWidth / 2154;
  function frontUV(x0: number, y0: number, x1: number, y1: number, z: number) {
    if (depth(z) < 1.6 || px(1.4, z) < 0) return;
    const k = focal / depth(z) / 216;
    c.drawImage(
      rig,
      x0 * f,
      y0 * f,
      (x1 - x0) * f,
      (y1 - y0) * f,
      px((x0 - 301) / 216, z),
      py((710 - y0) / 216, z),
      (x1 - x0) * k,
      (y1 - y0) * k,
    );
  }
  function sideUV(x0: number, y0: number, x1: number, y1: number, x: number) {
    const zOf = (u: number) => (u - 640) / 216;
    const end = px(x, zOf(x1));
    if (end < 0) return;
    const start = Math.max(0, px(x, zOf(x0)));
    const steps = Math.max(1, Math.min(110, Math.ceil((end - start) / 3)));
    // Invert the projection for equal-width screen strips along the cab.
    const source = (screen: number) =>
      640 + 216 * ((focal * (x + lane)) / (screen - vanishX) - distance);
    const w = (end - start) / steps;
    for (let i = 0; i < steps; i++) {
      const u = start + i * w;
      const a = source(u),
        b = source(u + w),
        z = zOf((a + b) / 2);
      c.drawImage(
        rig,
        a * f,
        y0 * f,
        (b - a) * f,
        (y1 - y0) * f,
        u,
        py((710 - y0) / 216, z),
        w + 0.55,
        ((y1 - y0) * focal) / depth(z) / 216,
      );
    }
  }
  side(1.08, 0.62, 1.8, 3.12, 0.64, black);
  sideUV(1035, 0, 2153, 710, 1.08);
  frontUV(0, 0, 600, 415, 1.9);
  side(0.665, 1.03, 0.02, 2, 0.73, "#490612");
  sideUV(665, 296, 1052, 478, 0.665);
  sideUV(640, 408, 1050, 710, 1.23);
  frontUV(18, 410, 177, 558, 0.12);
  frontUV(430, 410, 586, 558, 0.12);
  frontUV(157, 290, 443, 558, 0);
  frontUV(20, 553, 580, 710, -0.02);
  for (const x of [-0.58, -0.14, 0, 0.14, 0.58])
    light(x, 2.55, 1.9, 0.034, amber);
  for (const x of [-0.91, 0.91]) {
    light(x, 1.08, 0.12, 0.18, "#ffe4ab");
    light(x * 1.31, 1.06, 0.12, 0.043, amber);
    if (distance > 2)
      glow(
        c,
        px(x, 0.12),
        py(1.08, 0.12),
        unit * 1.65,
        unit * 0.083,
        "#ffcb83",
        0.38,
      );
  }
  if (distance > 6)
    glow(
      c,
      px(0, 0),
      py(1.45, 0),
      unit * 2.7,
      unit * 2.6,
      "#7b9acf",
      Math.min(0.38, (distance - 6) / 120),
    );
  c.restore();
}

// Keep the existing 10.6-second arrival curve on slow software renderers.
// Ignore suspension and long stalls. The original Mile 25 simulation retains
// its shorter step limit to keep interactive movement unchanged.
export function roadFrameSeconds(deltaMs: number, gift: boolean) {
  return Math.min(Math.max(0, deltaMs) / 1000, gift ? 1 : 0.095);
}
