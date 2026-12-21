import { cabinet, stops } from "@/lib/highway-walk";
import { withBasePath } from "@/lib/base-path";

// The regular Three.js scene is always preferred. This renderer only takes
// over on devices on which the original performance probe hid the walk.
export function makeLightWorld(canvas: HTMLCanvasElement, reduced: boolean) {
  const c = canvas.getContext("2d", { alpha: false });
  if (!c) throw new Error("Canvas unavailable");
  const ctx = c;
  const asset = (file: string) => {
    const im = new Image();
    im.src = withBasePath("/images/christmas/" + file + ".webp");
    return im;
  };
  const sky = asset("mesa"),
    tv = asset("receiver");
  const obstacles = [
    cabinet,
    { x: 6, z: -8, rx: 0.41, rz: 0.31 },
    { x: -6, z: -35, rx: 0.31, rz: 0.09 },
    { x: 10, z: -64, rx: 2.25, rz: 2 },
  ];
  let w = 0,
    h = 0;
  function resize(width: number, height: number) {
    const scale = Math.min(1, Math.sqrt(410000 / Math.max(1, width * height)));
    canvas.width = w = Math.max(1, Math.round(width * scale));
    canvas.height = h = Math.max(1, Math.round(height * scale));
  }
  const smallTrees = Array.from({ length: 144 }, (_, i) => ({
    x: (i % 2 ? -1 : 1) * (14 + 11 * (1 + Math.sin(543 * i))),
    z: i * 1.27 - 120,
    size: 2.8 + 1.6 * Math.sin(177 * i),
  }));
  const snow = Array.from({ length: 115 }, (_, i) => ({
    x: Math.sin(i * 17) * 0.5 + 0.5,
    y: (i * 0.618) % 1,
    rate: 0.3 + (0.7 * ((i * 127) % 137)) / 137,
  }));
  function render(
    t: number,
    x: number,
    z: number,
    yaw: number,
    pitch: number,
    bob: number,
    light: boolean,
    stage: number,
  ) {
    // A perspective camera shares the original walk's world coordinates.
    const co = Math.cos(yaw),
      si = Math.sin(yaw),
      f = Math.min(h * 0.785, w * 1.04);
    const horizon =
      h / 2 + f * Math.tan(Math.max(-0.49, Math.min(0.48, pitch)));
    const eye = 1.61 + bob;
    const far = 114;
    const gradient = ctx.createLinearGradient(0, 0, 0, Math.max(1, horizon));
    gradient.addColorStop(0, "#070e1e");
    gradient.addColorStop(1, "#334864");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
    if (sky.complete && sky.naturalWidth) {
      const tile = Math.max(w, Math.PI * f * 1.9);
      const hh = (tile * sky.naturalHeight) / sky.naturalWidth;
      const left = (w / 2 - (0.412 - yaw / (2 * Math.PI)) * tile) % tile;
      for (let u = left - tile; u < w; u += tile)
        ctx.drawImage(sky, u, horizon - 0.826 * hh, tile + 1, hh);
    }
    const ground = ctx.createLinearGradient(
      0,
      horizon,
      0,
      horizon + Math.max(1, h * 0.65),
    );
    ground.addColorStop(0, "#1d3049");
    ground.addColorStop(0.32, "#384c65");
    ground.addColorStop(1, "#647790");
    ctx.fillStyle = ground;
    ctx.fillRect(0, horizon, w, h + Math.abs(horizon));
    function strip(
      a: number,
      b: number,
      color: string,
      start = -160,
      end = 95,
    ) {
      // Clip each road marking at the near plane before projection.
      const p = [
        [a, start],
        [b, start],
        [b, end],
        [a, end],
      ].map(([u, v]) => [
        (u - x) * co - (v - z) * si,
        -(u - x) * si - (v - z) * co,
      ]);
      const result: number[][] = [];
      p.forEach(([u, d], i) => {
        const [q, m] = p[(i + 3) % 4];
        if (d > 0.14 !== m > 0.14)
          result.push([q + ((u - q) * (0.14 - m)) / (d - m), 0.14]);
        if (d > 0.14) result.push([u, d]);
      });
      if (result.length < 3) return;
      ctx.beginPath();
      for (const [u, d] of result)
        ctx.lineTo(w / 2 + (f * u) / d, horizon + (eye * f) / d);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    }
    strip(-4.57, 4.57, "#182439");
    for (const side of [-1, 1]) {
      strip(4.24 * side, 4.37 * side, "#a0b1beaa");
      strip(0.07 * side, 0.16 * side, "#d0a560be");
      strip(1.28 * side, 1.74 * side, "#121c2c66");
      strip(2.75 * side, 3.14 * side, "#121c2c6b");
    }
    for (let k = -25; k < 16; k++)
      strip(-5.65, 5.72, "#c5d6ea0d", k * 6, k * 6 + 0.4 + Math.sin(k) * 0.25);
    const mist = ctx.createLinearGradient(0, horizon, 0, horizon + h * 0.21);
    mist.addColorStop(0, "#293d59");
    mist.addColorStop(1, "#293d5900");
    ctx.fillStyle = mist;
    ctx.fillRect(0, horizon, w, h * 0.21);
    type Kind = "tree" | "edge" | "pole" | "phone" | "sign" | "radio" | "tv";
    const visible: {
      kind: Kind;
      u: number;
      v: number;
      unit: number;
      d: number;
      i: number;
    }[] = [];
    function show(kind: Kind, a: number, b: number, i = 0, size = 1) {
      const d = -(a - x) * si - (b - z) * co;
      if (d < 0.14 || d > far) return;
      const u = w / 2 + (f * ((a - x) * co - (b - z) * si)) / d,
        unit = f / d;
      if (u < -3.1 * unit || u > w + 3.1 * unit) return;
      visible.push({
        kind,
        u,
        v: horizon + eye * unit,
        unit: unit * size,
        d,
        i,
      });
    }
    for (const tree of smallTrees) show("tree", tree.x, tree.z, -1, tree.size);
    for (let m = -118; m < 62; m += 9)
      for (const side of [-1, 1]) show("edge", 4.81 * side, m);
    for (let m = -97; m < 45; m += 20) show("pole", -9, m);
    const types: Kind[] = ["phone", "sign", "radio", "tv"];
    for (const [i, item] of stops.entries()) show(types[i], item.x, item.z, i);
    visible.sort((a, b) => b.d - a.d);
    function rect(
      x: number,
      y: number,
      width: number,
      height: number,
      color: string,
    ) {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, width, height);
    }
    function glow(cx: number, cy: number, r: number, color: string) {
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, color);
      g.addColorStop(1, color.slice(0, 7) + "00");
      ctx.fillStyle = g;
      ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    }
    for (const { kind, u, v, unit, d, i } of visible) {
      ctx.save();
      ctx.translate(u, v);
      ctx.scale(unit, unit);
      ctx.globalAlpha = Math.min(1, (far - d) / 65 + 0.26);
      if (kind === "tree") {
        ctx.fillStyle = "#0f2131";
        for (let n = 0; n < 3; n++) {
          const sy = -1 + n * 0.23,
            sw = 0.14 + n * 0.055;
          ctx.beginPath();
          ctx.moveTo(0, sy);
          ctx.lineTo(-sw, sy + 0.47);
          ctx.lineTo(sw, sy + 0.47);
          ctx.fill();
          ctx.fillStyle = "#162a38";
        }
      } else if (kind === "edge") {
        rect(-0.045, -0.95, 0.09, 0.95, "#a3b5be");
        rect(-0.05, -0.88, 0.1, 0.16, "#ffd691");
      } else if (kind === "pole") {
        rect(-0.1, -7, 0.2, 7, "#161f2b");
        rect(-1, -6.6, 2, 0.1, "#151e2c");
      } else {
        ctx.fillStyle = "#030b1780";
        ctx.beginPath();
        ctx.ellipse(
          0,
          0,
          kind === "radio" ? 2.65 : 0.89,
          0.13,
          0,
          0,
          Math.PI * 2,
        );
        ctx.fill();
        if (kind === "phone") {
          rect(-0.11, -1.42, 0.22, 1.42, "#374154");
          rect(-0.4, -2.14, 0.8, 1.45, "#881e1e");
          rect(-0.32, -2, 0.64, 1.21, "#351c22");
          rect(-0.29, -1.99, 0.58, 0.21, "#ffeeb4");
          rect(-0.19, -1.68, 0.43, 0.75, "#7c91a4");
          rect(-0.25, -1.61, 0.089, 0.54, "#141926");
          for (let n = 0; n < 12; n++)
            rect(
              -0.04 + (n % 3) * 0.078,
              -1.38 + Math.floor(n / 3) * 0.082,
              0.045,
              0.044,
              "#273748",
            );
          rect(-0.44, -2.2, 0.88, 0.07, "#cad4e2");
          glow(0, -1.88, 0.95, "#ffae4955");
        } else if (kind === "sign") {
          rect(-0.041, -1.8, 0.082, 1.8, "#8796a0");
          rect(-0.43, -2.38, 0.86, 1.11, "#e3e7db");
          rect(-0.39, -2.34, 0.78, 1.03, "#134634");
          ctx.fillStyle = "#fcfbe9";
          ctx.textAlign = "center";
          ctx.font = "bold 40px sans-serif";
          ctx.save();
          ctx.scale(0.005, 0.005);
          ctx.fillText("MILE", 0, -415);
          ctx.font = "bold 81px sans-serif";
          ctx.fillText("25", 0, -322);
          ctx.restore();
          ctx.rotate(-0.095);
          rect(0.04, -1.42, 0.38, 0.35, "#fff0c6");
          rect(0.1, -1.39, 0.22, 0.035, "#be4329");
        } else if (kind === "radio") {
          rect(-2.25, -2.88, 4.5, 2.88, "#492f29");
          for (let j = 1; j <= 10; j++)
            rect(-2.25, -j * 0.261, 4.5, 0.03, "#241e26");
          ctx.fillStyle = "#1d2432";
          ctx.beginPath();
          ctx.moveTo(-2.62, -2.7);
          ctx.lineTo(0, -4.1);
          ctx.lineTo(2.62, -2.7);
          ctx.fill();
          ctx.strokeStyle = "#ccdaea";
          ctx.lineWidth = 0.105;
          ctx.stroke();
          for (const sx of [-1.56, 1.56]) {
            rect(sx - 0.38, -2.1, 0.76, 0.87, "#ffcc74");
            rect(sx - 0.035, -2.1, 0.07, 0.87, "#54352e");
            rect(sx - 0.38, -1.69, 0.76, 0.067, "#54352e");
            glow(sx, -1.69, 1.22, "#ffab493c");
          }
          rect(-0.59, -2.18, 1.18, 2.18, "#252533");
          rect(-0.48, -1.14, 0.96, 1.14, "#45342d");
          rect(-0.35, -1.54, 0.7, 0.43, "#43536a");
          rect(-0.29, -1.48, 0.21, 0.14, "#aacf9f");
          glow(0.2, -1.44, 0.22, "#ff582be0");
        } else {
          if (tv.complete && tv.naturalWidth)
            ctx.drawImage(tv, -0.74, -1.29, 1.48, 0.97);
          else {
            rect(-0.68, -1.25, 1.36, 0.92, "#663c1e");
            rect(-0.6, -1.19, 1.02, 0.78, "#18283b");
          }
          rect(-0.51, -1.09, 0.78, 0.56, "#596c7e");
          for (let s = 0; s < 19; s++)
            rect(
              -0.51,
              -1.09 + 0.029 * s,
              0.78,
              0.016,
              s % 3 ? "#93aab4" : "#314766",
            );
          glow(-0.16, -0.75, 0.99, "#afdcfd40");
        }
        if (stage === i)
          glow(
            0,
            kind === "radio" ? -1.49 : kind === "tv" ? -0.9 : -1.86,
            0.71,
            "#ffc35362",
          );
      }
      ctx.restore();
    }
    if (light) glow(w / 2, h / 2, Math.min(w, h) * 0.45, "#ffefbf55");
    const vin = ctx.createRadialGradient(
      w / 2,
      h / 2,
      Math.min(w, h) * 0.22,
      w / 2,
      h / 2,
      Math.hypot(w, h) * 0.54,
    );
    vin.addColorStop(0, "#05112100");
    vin.addColorStop(1, "#03081691");
    ctx.fillStyle = vin;
    ctx.fillRect(0, 0, w, h);
    const time = reduced ? 0 : t;
    for (const flake of snow) {
      const a =
          (flake.x * w + Math.sin(time * 0.85 + flake.y * 10) * 14 + w) % w,
        b = (flake.y * h + time * flake.rate * 69) % h;
      rect(a, b, 0.6 + flake.rate, 0.9 + flake.rate * 1.5, "#e2eeff9a");
    }
  }
  return {
    obstacles,
    resize,
    render,
    dispose() {
      sky.removeAttribute("src");
      tv.removeAttribute("src");
    },
  };
}
