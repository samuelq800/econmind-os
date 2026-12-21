import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Projector } from "three/examples/jsm/renderers/Projector.js";
import { withBasePath } from "@/lib/base-path";

const tau = Math.PI * 2;
const clamp = (v) => Math.max(0, Math.min(1, v));
const ease = (v) => clamp(v) ** 2 * (3 - 2 * clamp(v));
const mix = T.MathUtils.lerp;

function group(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  parent.add(g);
  g.position.set(x, y, z);
  return g;
}
function mesh(parent, geometry, color, x, y, z) {
  const material = color.isMaterial
    ? color
    : new T.MeshPhongMaterial({ color, shininess: 25 });
  const obj = new T.Mesh(geometry, material);
  parent.add(obj);
  obj.position.set(x, y, z);
  return obj;
}
function box(g, c, x, y, z, w, h, d) {
  return mesh(g, new T.BoxGeometry(w, h, d), c, x, y, z);
}
function round(g, c, x, y, z, w, h = w, d = w) {
  const o = mesh(
    g,
    new T.SphereGeometry(1, w < 0.065 ? 6 : 12, w < 0.065 ? 4 : 8),
    c,
    x,
    y,
    z,
  );
  o.scale.set(w, h, d);
  return o;
}
function drum(g, c, x, y, z, r, h, top = r, n = 20) {
  return mesh(g, new T.CylinderGeometry(top, r, h, n), c, x, y, z);
}
function glow(color) {
  return new T.MeshBasicMaterial({ color });
}
// Batch fixed parts with identical materials, keeping moving joints separate.
function batch(g) {
  const byColor = new Map();
  for (const o of g.children) {
    if (!o.isMesh || o.material.map || o.material.transparent) continue;
    const k =
      o.material.type + o.material.color.getHex() + Boolean(o.geometry.index);
    if (!byColor.has(k)) byColor.set(k, []);
    byColor.get(k).push(o);
  }
  for (const list of byColor.values()) {
    if (list.length < 2) continue;
    const geometries = list.map((o) => {
      o.updateMatrix();
      return o.geometry.applyMatrix4(o.matrix);
    });
    const merged = mergeGeometries(geometries);
    if (!merged) continue;
    mesh(g, merged, list[0].material, 0, 0, 0);
    for (const o of list) {
      g.remove(o);
      o.geometry.dispose();
      if (o.material !== list[0].material) o.material.dispose();
    }
  }
}
function surface(c, frequency, repeat) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  let state = 68;
  for (let i = 0; i < 16384; i++) {
    state = (state * 16807) % 2147483647;
    const v = 255 - Math.floor((frequency * state) / 2147483647);
    ctx.fillStyle = "rgb(" + v + "," + v + "," + v + ")";
    ctx.fillRect(i % 128, Math.floor(i / 128), 1, 1);
  }
  const map = new T.CanvasTexture(canvas);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.repeat.set(repeat, repeat);
  return new T.MeshPhongMaterial({ map, color: c, shininess: 14 });
}
function driver(scene) {
  const root = group(scene, -5, 0, 2),
    torso = group(root, 0, 1.06, 0);
  const coat = 0x214738,
    scarf = 0xa5291c,
    boot = 0x181924,
    knit = 0x343749,
    glove = 0xbd7435;
  const arms = [],
    legs = [];
  for (const sign of [-1, 1]) {
    const arm = group(torso, sign * 0.274, 0.28, 0);
    arms.push(arm);
    round(arm, coat, 0, -0.15, 0, 0.122, 0.24, 0.123);
    round(arm, coat, 0, -0.41, 0.055, 0.1, 0.21, 0.11).rotation.x = -0.29;
    round(arm, glove, 0, -0.588, 0.12, 0.086, 0.122, 0.092);
    round(arm, glove, -sign * 0.068, -0.56, 0.16, 0.04, 0.064, 0.04);
    drum(arm, knit, 0, -0.51, 0.09, 0.102, 0.06);
    const leg = group(root, sign * 0.128, 0.84, 0);
    legs.push(leg);
    round(leg, knit, 0, -0.19, 0, 0.133, 0.31, 0.15);
    drum(leg, knit, 0, -0.52, 0, 0.119, 0.4, 0.13);
    round(leg, boot, 0, -0.72, 0.047, 0.125, 0.128, 0.196);
    box(leg, boot, 0, -0.814, 0.05, 0.235, 0.047, 0.33);
    box(
      torso,
      coat,
      sign * 0.145,
      -0.086,
      0.207,
      0.18,
      0.141,
      0.038,
    ).rotation.z = sign * 0.09;
    box(torso, 0x7a9880, sign * 0.145, -0.025, 0.23, 0.172, 0.02, 0.014);
  }
  round(torso, coat, 0, 0.036, 0, 0.339, 0.474, 0.235);
  drum(torso, coat, 0, 0.027, 0, 0.335, 0.65, 0.3).scale.z = 0.7;
  box(torso, 0xc2a569, 0, 0.015, 0.237, 0.018, 0.612, 0.018);
  round(torso, coat, 0, 0.424, -0.07, 0.3, 0.265, 0.25);
  const head = group(torso, 0, 0.55, 0.04);
  round(head, boot, 0, 0, 0, 0.202, 0.245, 0.201);
  round(head, 0x212a3a, 0, 0.026, 0.155, 0.187, 0.074, 0.08);
  for (const s of [-1, 1])
    round(head, 0x9db7c8, 0.078 * s, 0.038, 0.224, 0.056, 0.026, 0.011);
  round(head, knit, 0, 0.173, 0, 0.221, 0.157, 0.218);
  drum(head, knit, 0, 0.135, 0, 0.233, 0.094);
  for (let i = 0; i < 3; i++)
    round(
      head,
      scarf,
      0,
      -0.056 - 0.064 * i,
      0.019,
      0.224 + i * 0.018,
      0.076,
      0.216,
    );
  box(torso, scarf, 0.135, 0.211, 0.244, 0.126, 0.38, 0.049).rotation.z = 0.16;
  for (let i = 0; i < 3; i++)
    box(torso, 0xe59a51, 0.16, 0.05 + i * 0.03, 0.271, 0.115, 0.012, 0.01);
  return (t, walk) => {
    root.position.set(
      -5 + walk * 9.9,
      0.64 * (1 - ease(t / 1.6)) + 0.035 * Math.abs(Math.sin(walk * 31)),
      1.32 + ease(t / 1.6) * 0.91,
    );
    root.rotation.y = 0.12 + 1.36 * ease(walk * 6) + 0.56 * ease(walk * 6 - 5);
    torso.rotation.x = 0.06 * Math.sin(2 * t);
    head.rotation.y = 0.14 * Math.sin(1.8 * t);
    const stride =
      Math.sin(walk * 31) * 0.6 + Math.sin(6 * t) * 0.48 * (1 - ease(t / 1.6));
    legs[0].rotation.x = stride;
    legs[1].rotation.x = -stride;
    arms[0].rotation.x = -stride + 0.16;
    arms[1].rotation.x =
      walk > 0
        ? stride
        : 0.25 + 2.2 * ease((t - 1.3) * 2) * (1 - ease(t - 3.6));
    arms[1].rotation.z = walk > 0 ? 0.08 : 0.32 + Math.sin(t * 5) * 0.18;
  };
}
function truck(scene, low) {
  const g = group(scene),
    paint = 0x9d1518,
    chrome = 0xb1b7bb,
    black = 0x12141a,
    amber = glow(0xffbf61);
  box(g, surface(0x9eb6dc, 130, 25), 0, -0.08, 0, 110, 0.15, 110);
  box(g, surface(0x242c40, 180, 19), 0, 0.001, 0, 100, 0.014, 5.5);
  for (const z of [-2.6, 2.6]) box(g, 0xced3d1, 0, 0.014, z, 95, 0.004, 0.06);
  round(g, 0x101421, -1, 0.03, 0, 8, 0.01, 1.66);
  box(g, black, -1, 0.77, 0, 12, 0.36, 2.1);
  for (const x of [-6.67, -3.7, -2.62, 3.1, 4.22])
    for (const side of [1, -1]) {
      for (const [r, d, c] of [
        [0.52, 1.13, black],
        [0.323, 1.32, chrome],
        [0.23, 1.353, 0x40444b],
        [0.115, 1.39, chrome],
      ]) {
        drum(g, c, x, 0.52, side * d, r, d === 1.13 ? 0.44 : 0.086).rotation.x =
          Math.PI / 2;
      }
    }
  box(g, paint, -5.15, 1.92, 0, 1.88, 2.1, 2.45);
  box(g, paint, -6.83, 1.35, 0, 1.67, 0.91, 2.1);
  box(g, black, -5.56, 2.44, 0, 0.966, 0.76, 2.48);
  box(g, paint, -5.19, 2.99, 0, 2.13, 0.17, 2.55);
  box(g, 0xe3eaf2, -5.19, 3.09, 0, 2.05, 0.055, 2.49);
  box(g, chrome, -7.7, 0.73, 0, 0.15, 0.37, 2.53);
  for (let i = 0; i < 13; i++)
    box(g, chrome, -7.7, 1.36, (i - 6) * 0.087, 0.084, 0.81, 0.041);
  for (const s of [-1, 1]) {
    box(g, glow(0xffedbb), -7.68, 1.28, 0.86 * s, 0.08, 0.33, 0.36);
    drum(g, chrome, -4.06, 2, 1.26 * s, 0.083, 3.45);
    box(g, chrome, -5, 0.67, 1.29 * s, 1.45, 0.077, 0.45);
    box(g, chrome, -5, 0.43, 1.37 * s, 1.45, 0.08, 0.39);
    box(g, chrome, -6.08, 2.36, 1.48 * s, 0.19, 0.435, 0.096);
    box(g, paint, 0.65, 2.33, 1.28 * s, 8.7, 2.55, 0.085);
    for (let i = 0; i < 32; i++)
      box(g, 0xb72923, -3.57 + i * 0.27, 2.33, 1.33 * s, 0.023, 2.52, 0.024);
    for (const y of [1.09, 3.56]) {
      box(g, chrome, 0.65, y, 1.36 * s, 8.75, 0.067, 0.044);
      for (let i = 0; i < 19; i++)
        box(g, amber, -3.6 + i * 0.47, y, 1.39 * s, 0.109, 0.042, 0.033);
    }
    box(g, paint, 4.99, 2.32, 1.24 * s, 0.16, 2.54, 0.15);
    box(g, paint, 4.06, 2.3, 1.51 * s, 2.1, 2.43, 0.123).rotation.y = 0.17 * s;
    for (const y of [0.73, 0.97])
      drum(g, glow(0xff561f), 5.1, y, 1.11 * s, 0.098, 0.073).rotation.z =
        Math.PI / 2;
  }
  for (let i = 0; i < 7; i++) round(g, amber, -6.19, 3, (i - 3) * 0.33, 0.041);
  box(g, chrome, 5, 0.59, 0, 0.26, 0.15, 2.74);
  box(g, paint, 0.65, 3.62, 0, 8.78, 0.17, 2.71);
  box(g, 0xddeeff, 0.65, 3.73, 0, 8.8, 0.09, 2.7);
  for (let i = 0; i < 14; i++)
    box(
      g,
      i % 2 ? 0x69422c : 0x81573b,
      0.64,
      1.09,
      (i - 6.5) * 0.184,
      8.75,
      0.156,
      0.183,
    );
  for (let i = 0; i < 17; i++) {
    let z = (i - 8) * 0.144;
    round(g, amber, 5.087, 3.34 + 0.116 * Math.cos(i * 0.79), z, 0.043);
    if (!low)
      round(
        g,
        0x18402a,
        5,
        3.46 + 0.09 * Math.cos(i * 0.79),
        z,
        0.13,
        0.1,
        0.15,
      );
  }
  for (let x = 0; x < 4; x++)
    for (const s of [-1, 1])
      for (let i = 0; i < 2 + (x % 2); i++) {
        box(g, 0x936d45, x, 1.46 + 0.61 * i, s * 0.88, 0.9, 0.589, 0.62);
        box(
          g,
          0xdac098,
          x + 0.46,
          1.46 + 0.61 * i,
          s * 0.88,
          0.019,
          0.59,
          0.07,
        );
      }
  for (let i = 0; i < 13; i++) {
    round(
      g,
      0x2a4f33,
      5.15,
      3.35 + 0.101 * Math.cos(i),
      i * 0.19 - 1.14,
      0.09,
      0.115,
      0.149,
    );
    round(g, amber, 5.24, 3.29 + 0.101 * Math.cos(i), i * 0.19 - 1.14, 0.042);
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 10; i++) {
      round(g, amber, 5.09, 1.31 + i * 0.208, side * 1.24, 0.032);
    }
  }
  const door = group(scene, -6.02, 1.49, 1.27);
  box(door, paint, 0.584, 0, 0, 1.18, 1.11, 0.1);
  box(door, 0x253647, 0.584, 0.939, 0, 1.18, 0.78, 0.09);
  for (const x of [0, 1.16]) box(door, paint, x, 0.9, 0, 0.066, 0.94, 0.12);
  box(door, chrome, 0.93, 0.31, 0.074, 0.246, 0.057, 0.024);
  const cab = new T.PointLight(0xffc576, 7, 4);
  cab.position.set(-5, 2.91, 1.68);
  scene.add(cab);
  const lamp = new T.PointLight(0xffae48, 14, 6);
  lamp.position.set(5.52, 3.04, 0.18);
  scene.add(lamp);
  batch(g);
  return door;
}
function parcel(scene) {
  const g = group(scene),
    lid = group(g, 0, 0.428),
    band = group(g),
    green = 0x175344,
    red = 0xc22118;
  box(g, surface(green, 110, 2), 0, 0, 0, 1.14, 0.84, 1.14);
  box(lid, 0x266954, 0, 0, 0, 1.225, 0.163, 1.225);
  box(lid, 0xffc76b, 0, -0.056, 0, 1.232, 0.018, 1.232);
  for (const s of [-1, 1]) {
    box(band, red, s * 0.578, -0.013, 0, 0.022, 0.86, 0.153);
    box(band, red, 0, -0.013, s * 0.578, 0.153, 0.86, 0.022);
    const bow = mesh(
      band,
      new T.TorusGeometry(0.154, 0.044, 6, 20),
      red,
      0,
      0.603,
      s * 0.16,
    );
    bow.rotation.set(0.33 * s, Math.PI / 2, 0);
    bow.scale.y = 0.49;
  }
  box(band, red, 0, 0.52, 0, 0.16, 0.032, 1.235);
  box(band, red, 0, 0.52, 0, 1.235, 0.032, 0.16);
  round(band, 0xf4ad38, 0, 0.62, 0, 0.071);
  for (let i = -4; i <= 4; i++)
    for (let j = -2; j <= 2; j++)
      if (i) round(g, 0xd3af61, 0.572, j * 0.138, i * 0.115, 0.012);
  const tagCanvas = document.createElement("canvas");
  tagCanvas.width = 256;
  tagCanvas.height = 136;
  const pen = tagCanvas.getContext("2d");
  pen.fillStyle = "#ffe6b8";
  pen.fillRect(0, 0, 256, 136);
  pen.fillStyle = "#762318";
  pen.textAlign = "center";
  pen.font = "italic 54px Georgia";
  pen.fillText("For you", 128, 66);
  pen.font = "21px Georgia";
  pen.fillText("E C O N M I N D", 128, 110);
  const tagMap = new T.CanvasTexture(tagCanvas);
  tagMap.colorSpace = T.SRGBColorSpace;
  const tag = mesh(
    band,
    new T.PlaneGeometry(0.405, 0.222),
    new T.MeshBasicMaterial({ map: tagMap }),
    0.64,
    0.163,
    -0.178,
  );
  tag.rotation.order = "YXZ";
  tag.rotation.y = Math.PI / 2;
  tag.rotation.z = -0.25;
  batch(g);
  batch(band);
  return { g, lid, band };
}
function globe(scene, low) {
  const g = group(scene),
    brass = 0xd59a36,
    wood = 0x5c2017;
  drum(g, surface(wood, 90, 4), 0, -0.818, 0, 1.01, 0.38, 0.84, 40);
  for (const [y, r] of [
    [-1.04, 1.02],
    [-0.973, 0.998],
    [-0.64, 0.88],
    [-0.58, 0.815],
  ]) {
    drum(g, brass, 0, y, 0, r, 0.05, r, 40);
  }
  drum(g, wood, 0, -1.091, 0, 1, 0.07, 0.95, 40);
  round(g, 0xfff4e0, 0, -0.535, 0, 0.81, 0.099, 0.81);
  const map = new T.TextureLoader().load(
    withBasePath("/brand/econmind-badge-192.png"),
  );
  map.colorSpace = T.SRGBColorSpace;
  mesh(
    g,
    new T.CircleGeometry(0.2, 36),
    new T.MeshBasicMaterial({ map, transparent: true }),
    0,
    -0.811,
    0.989,
  ).rotation.x = -0.28;
  for (const s of [-1, 1]) {
    for (let i = 1; i <= 5; i++)
      round(
        g,
        brass,
        s * (0.19 + i * 0.1),
        -0.773 + 0.04 * Math.sin(i * 2),
        Math.sqrt(0.89 - (0.19 + i * 0.1) ** 2),
        0.047,
        0.019,
        0.03,
      ).rotation.z = 0.45 * s;
  }
  drum(g, brass, 1, -0.8, 0, 0.034, 0.28).rotation.z = 1.57;
  for (const y of [-0.74, -0.87])
    mesh(g, new T.TorusGeometry(0.067, 0.021, 6, 16), brass, 1.16, y, 0);
  for (let j = 0; j < 7; j++) {
    const r = 0.625 - j * 0.078;
    drum(
      g,
      j % 2 ? 0x104832 : 0x196245,
      0,
      -0.175 + j * 0.148,
      0,
      r,
      0.482,
      0,
      16,
    );
    for (let i = 0; i < 14; i++) {
      const a = (i * tau) / 14 + j;
      const tip = round(
        g,
        0x236a45,
        r * 0.82 * Math.sin(a),
        -0.33 + j * 0.148,
        r * 0.82 * Math.cos(a),
        0.09,
        0.06,
        r * 0.23,
      );
      tip.rotation.order = "YXZ";
      tip.rotation.y = a;
      tip.rotation.x = 0.48;
    }
  }
  const bulbs = glow(0xffce52);
  for (let i = 0; i < 82; i++) {
    const f = i / 82,
      a = f * 26,
      r = 0.705 - f * 0.532;
    round(
      g,
      i % 4 ? bulbs : 0xd1210c,
      Math.sin(a) * r,
      -0.34 + f * 1.06,
      Math.cos(a) * r,
      i % 4 ? 0.027 : 0.045,
    );
  }
  const shape = new T.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (tau * i) / 10,
      r = i % 2 ? 0.068 : 0.15;
    shape[i ? "lineTo" : "moveTo"](Math.sin(a) * r, Math.cos(a) * r);
  }
  shape.closePath();
  mesh(
    g,
    new T.ExtrudeGeometry(shape, { depth: 0.041, bevelEnabled: false }),
    bulbs,
    0,
    0.876,
    -0.02,
  );
  const glass = new T.MeshPhongMaterial({
    color: 0x93c6ef,
    transparent: true,
    opacity: 0.113,
    shininess: 80,
    specular: 0xffffff,
    depthWrite: false,
  });
  mesh(g, new T.SphereGeometry(1, 40, 26), glass, 0, 0.105, 0);
  for (const [angle, len] of [
    [0.51, 0.49],
    [2.16, 0.73],
    [4.7, 0.48],
  ]) {
    const arc = mesh(
      g,
      new T.TorusGeometry(0.96, 0.009, 5, 26, len),
      glow(0xffe5a7),
      0,
      0.105,
      0.276,
    );
    arc.rotation.z = angle;
  }
  const light = new T.PointLight(0xffba50, 2, 3);
  light.position.set(0.31, 0.89, 0.71);
  g.add(light);
  const flakes = new T.BufferGeometry();
  const points = new Float32Array((low ? 55 : 105) * 3);
  for (let i = 0; i < points.length; i += 3) {
    const r = Math.sqrt(Math.random()) * 0.81,
      a = Math.random() * tau;
    points[i] = Math.cos(a) * r;
    points[i + 1] = Math.random();
    points[i + 2] = Math.sin(a) * r;
  }
  flakes.setAttribute("position", new T.BufferAttribute(points, 3));
  const snow = new T.Points(
    flakes,
    new T.PointsMaterial({ size: 0.022, color: 0xfff6d0 }),
  );
  g.add(snow);
  batch(g);
  return { g, bulbs, light, points, flakes };
}

// The same meshes can be projected into Canvas 2D when WebGL is unavailable.
function software(canvas) {
  const ctx = canvas.getContext("2d"),
    projector = new Projector(),
    color = new T.Color();
  return {
    setSize(w, h) {
      canvas.width = w;
      canvas.height = h;
    },
    render(scene, camera) {
      const w = canvas.width / 2,
        h = canvas.height / 2;
      ctx.clearRect(0, 0, w * 2, h * 2);
      for (const face of projector.projectScene(scene, camera, true, true)
        .elements) {
        if (!face.v3 || face.material.transparent) continue;
        const a = face.v1.positionScreen,
          b = face.v2.positionScreen,
          c = face.v3.positionScreen;
        if (a.w < 0.01 || b.w < 0.01 || c.w < 0.01) continue;
        color
          .copy(face.material.color)
          .multiplyScalar(
            face.material.isMeshBasicMaterial
              ? 1
              : 0.58 + 0.34 * face.normalModel.y + 0.14 * face.normalModel.z,
          );
        ctx.fillStyle = ctx.strokeStyle = color.getStyle();
        ctx.beginPath();
        ctx.moveTo((a.x + 1) * w, (1 - a.y) * h);
        ctx.lineTo((b.x + 1) * w, (1 - b.y) * h);
        ctx.lineTo((c.x + 1) * w, (1 - c.y) * h);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    },
    dispose() {},
  };
}

export function createDelivery(canvas, card) {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: false,
    powerPreference: "low-power",
  });
  const low =
    !gl || matchMedia("(any-pointer: coarse)").matches || innerWidth < 800;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const renderer = gl
    ? new T.WebGLRenderer({ canvas, context: gl, alpha: true })
    : software(canvas);
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(45, 1, 0.04, 120);
  if (!card) scene.fog = new T.FogExp2(0x19283f, 0.069);
  scene.add(new T.HemisphereLight(0xbcd9ff, 0x73617a, card ? 1.52 : 0.68));
  const key = new T.DirectionalLight(0xffdfb0, card ? 2.55 : 1.22);
  key.position.set(6, 8, 4);
  scene.add(key);
  const rim = new T.DirectionalLight(0x86b4ff, 1.85);
  rim.position.set(-2, 5, -4);
  scene.add(rim);
  const toy = card ? globe(scene, low) : null;
  const door = card ? null : truck(scene, low),
    person = card ? null : driver(scene),
    gift = card ? null : parcel(scene);
  let frame = 0,
    last = 0,
    t = 0,
    stage = 0,
    progress = 0,
    angle = 0,
    pitch = 0,
    turn = 0,
    playing = false,
    pressure = 0;
  let budget = low ? 325000 : 1150000;
  function resize() {
    const w = canvas.clientWidth || 1,
      h = canvas.clientHeight || 1;
    const scale = Math.min(devicePixelRatio, Math.sqrt(budget / (w * h)));
    renderer.setSize(
      Math.max(1, Math.floor(w * scale)),
      Math.max(1, Math.floor(h * scale)),
      false,
    );
    camera.aspect = w / h;
    camera.fov = card ? 42 : Math.min(77, Math.max(44, 39 / camera.aspect));
    camera.updateProjectionMatrix();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  function tick(now) {
    frame = requestAnimationFrame(tick);
    if (document.hidden) {
      last = 0;
      return;
    }
    const elapsed = now - last;
    if (last && elapsed < (gl ? (low ? 31 : 15) : 78)) return;
    if (last && elapsed > 58 && ++pressure === 14) {
      budget *= 0.65;
      resize();
    }
    const dt = last ? Math.min(0.09, elapsed / 1000) : 0;
    last = now;
    t += dt;
    if (toy) {
      turn += dt * (playing ? 1.75 : 0.105);
      toy.g.rotation.y =
        angle + (reduced ? 0 : (playing ? 0.61 : 0.26) * Math.sin(turn));
      toy.g.rotation.x = pitch;
      for (let i = 0; i < toy.points.length; i += 3) {
        const bound = Math.sqrt(
          0.9 - toy.points[i] ** 2 - toy.points[i + 2] ** 2,
        );
        const y = toy.points[i + 1] - dt * (playing ? 0.94 : 0.26);
        toy.points[i + 1] =
          y < Math.max(-0.51, 0.105 - bound) ? 0.105 + bound : y;
      }
      toy.flakes.attributes.position.needsUpdate = true;
      toy.bulbs.color.setRGB(1, 0.65 + 0.25 * Math.sin(t * 5), 0.19);
      toy.light.intensity = playing ? 3 + Math.sin(t * 6) : 1.1;
      camera.position.set(0, 0.19, 3.87);
      camera.lookAt(0, 0, 0);
    } else {
      progress = reduced
        ? stage
        : Math.min(stage, progress + dt * (progress < 1 ? 0.43 : 1.25));
      const walk = ease(progress),
        lift = ease(progress - 1),
        untie = ease(progress - 2),
        open = ease(progress - 3);
      person(reduced ? 2.8 : t, walk);
      door.rotation.y = -1.46 * ease(reduced ? 1 : t);
      gift.g.position.set(
        4.32 + lift * 2.2,
        1.61 - lift * 1.14 + Math.sin(lift * Math.PI) * 0.45,
        0,
      );
      gift.band.scale.setScalar(1 - untie);
      gift.band.visible = untie < 0.99;
      gift.lid.position.y = 0.428 + open * 1.29;
      gift.lid.rotation.z = -open * 0.9;
      const x = mix(-4.9, 4.59, walk) + 1.92 * lift;
      const y = mix(1.11, 1.64, walk) - 1.09 * lift;
      const yaw = (walk * Math.PI) / 2 + angle;
      const distance =
        mix(3.66, 4.13, walk) - 1.01 * lift + Math.sin(Math.PI * walk) * 2.65;
      camera.position.set(
        x + Math.sin(yaw) * distance,
        y + 0.49 + lift * 0.53 + pitch * 2,
        mix(2.19, 0, walk) +
          Math.cos(yaw) * distance +
          Math.sin(walk * Math.PI) * 2.3,
      );
      camera.lookAt(x, y - 0.13, mix(2.19, 0, walk));
    }
    renderer.render(scene, camera);
  }
  frame = requestAnimationFrame(tick);
  return {
    step(n) {
      stage = n;
      angle = 0;
      pitch = 0;
    },
    look(dx, dy) {
      angle = card
        ? angle + dx * 0.012
        : Math.max(-0.44, Math.min(0.44, angle - dx * 0.006));
      pitch = Math.max(-0.27, Math.min(0.27, pitch + dy * 0.004));
    },
    music(value) {
      playing = value;
      if (value) turn = 0;
    },
    dispose() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      scene.traverse((o) => {
        if (o.isMesh || o.isPoints) {
          o.geometry.dispose();
          o.material.map?.dispose();
          o.material.dispose();
        }
      });
      renderer.dispose();
      queueMicrotask(() => {
        if (!canvas.isConnected) renderer.forceContextLoss?.();
      });
    },
  };
}
