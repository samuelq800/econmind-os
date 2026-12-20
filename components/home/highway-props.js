import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const weathered = [512, 896, 512, 128];
const timber = [64, 0, 288, 512];

function texture(width, height, paint) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext("2d"));
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

function radial(c, stops) {
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [p, color] of stops) g.addColorStop(p, color);
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
}

// Paint the individual enamel panels, cedar and frosted glass once. Atlas
// coordinates below are also used by the face meshes and the timber siding.
function surfaces() {
  let seed = 25;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return texture(1024, 1024, (c) => {
    function rect(x, y, w, h, color) {
      c.fillStyle = color;
      c.fillRect(x, y, w, h);
    }
    function label(str, x, y, size, color, width) {
      c.font = "bold " + size + "px Arial, sans-serif";
      c.fillStyle = color;
      c.textAlign = "center";
      c.fillText(str, x, y, width);
    }
    function bolts(x, y) {
      for (const dx of [-1, 1]) {
        rect(x + dx * 103, y, 6, 7, "#382814");
        rect(x + dx * 103, y, 5, 3, "#b0ad95");
      }
    }
    rect(0, 0, 512, 512, "#9b7957");
    for (let i = 0; i < 3500; i++) {
      rect(
        rand() * 510,
        rand() * 512,
        rand() * 3,
        rand() * 190,
        i % 3 ? "#2f151116" : "#ffe2ba21",
      );
    }
    for (let i = 0; i < 28; i++) {
      const x = 12 + rand() * 488,
        y = rand() * 510;
      for (let j = 1; j < 5; j++) {
        c.beginPath();
        c.ellipse(x, y, j * 1.9, j * 4, 0, 0, 2 * Math.PI);
        c.strokeStyle = "#341f1c64";
        c.stroke();
      }
    }
    rect(512, 0, 256, 512, "#075840");
    c.strokeStyle = "#f2f5e9";
    c.lineWidth = 7;
    c.beginPath();
    c.roundRect(524, 12, 232, 488, 16);
    c.stroke();
    label("MILE", 640, 130, 70, "#eff5eb", 196);
    label("25", 640, 398, 267, "#eff5eb", 207);
    bolts(637, 36);
    bolts(637, 470);
    c.save();
    c.translate(641, 446);
    c.rotate(-0.075);
    rect(-82, -43, 164, 86, "#2b261e");
    rect(-84, -45, 164, 86, "#f8e5b5");
    rect(-33, -54, 60, 18, "#c4aa708c");
    c.fillStyle = "#273047";
    c.font = "italic 17px Georgia, serif";
    c.fillText("Too cold to wait here.", 0, -18, 147);
    c.fillText("Call me on the radio", 0, 0, 147);
    c.fillText("outside the cabin", 0, 17, 147);
    c.fillText("across the road.", 0, 34, 147);
    c.restore();

    rect(768, 0, 256, 512, "#949694");
    rect(775, 8, 242, 496, "#383635");
    rect(786, 26, 220, 100, "#d9cfac");
    label("EMERGENCY", 896, 57, 26, "#211e19", 198);
    label("DIAL   9 1 1", 896, 103, 41, "#892920", 203);
    for (let k = 0; k < 12; k++) {
      const x = 817 + (k % 3) * 55,
        y = 158 + Math.floor(k / 3) * 49;
      rect(x, y, 49, 42, "#171516");
      rect(x + 3, y, 43, 36, "#aeaba3");
      label("123456789*0#"[k], x + 24, y + 28, 26, "#0c131b", 40);
    }
    rect(824, 388, 145, 67, "#15181e");
    rect(826, 414, 141, 39, "#696b70");
    label("COIN RETURN", 896, 439, 16, "#fffee3", 127);
    bolts(894, 480);
    rect(0, 512, 512, 128, "#ffbe47");
    rect(10, 520, 492, 112, "#ffe59e");
    label("C A L L", 256, 611, 104, "#211f1b", 374);
    rect(0, 640, 512, 192, "#482a22");
    rect(14, 656, 484, 68, "#221815");
    for (let i = 0; i < 95; i++) {
      rect(28 + 4.8 * i, 668, 2, i % 10 ? 12 : 25, "#edc286");
    }
    label(
      "54      60      70      90      110      130      160",
      256,
      713,
      20,
      "#f3ddae",
      462,
    );
    rect(318, 659, 4, 60, "#ed6541");
    for (let i = 0; i < 9; i++) rect(128, 742 + i * 9, 256, 5, "#161211");
    rect(512, 512, 512, 384, "#5d371a");
    const glass = c.createRadialGradient(777, 741, 4, 794, 712, 305);
    glass.addColorStop(0, "#ffd887");
    glass.addColorStop(0.5, "#af6328");
    glass.addColorStop(1, "#271917");
    rect(514, 514, 508, 380, glass);
    for (let i = 0; i < 190; i++) {
      const x = 514 + rand() * 505;
      rect(x, 514, rand() * 3, rand() * 240, "#ffe5ba25");
      rect(x, 892, rand() * 4, -rand() * 74, "#dfdcea2a");
    }
    rect(0, 832, 512, 192, "#431b12");
    rect(7, 839, 498, 178, "#cdba8e");
    label("RADIO   RELAY", 256, 933, 79, "#282320", 462);
    label("UTAH     •     STATION   25", 256, 994, 42, "#532414", 439);
    // Rain tracks from the upper seam and salt damage along the base.
    const wash = c.createLinearGradient(0, 896, 0, 1024);
    wash.addColorStop(0, "#594d47");
    wash.addColorStop(0.09, "#d6d4d0");
    wash.addColorStop(0.61, "#acabb1");
    wash.addColorStop(1, "#6e6867");
    rect(...weathered, wash);
    for (let i = 0; i < 410; i++) {
      const x = 512 + rand() * 508;
      rect(x, 897, rand() * 2, rand() ** 3 * 108, "#4b311b33");
      rect(x, 1023, rand() * 4, -(rand() ** 2) * 23, "#dfb47842");
    }
    for (let i = 0; i < 3600; i++) {
      rect(
        512 + rand() * 509,
        896 + rand() * 126,
        rand() * 3,
        rand() * 2,
        i % 3 ? "#34282045" : "#fbefe48c",
      );
    }
    // Pitting, worn edges and staining along the lower rim of the signs.
    for (let i = 0; i < 11000; i++) {
      const x = rand() * 1022,
        y = rand() * 1022;
      rect(x, y, rand() * 3, rand() * 4, i % 2 ? "#16121247" : "#faf6e32b");
    }
    for (let i = 0; i < 340; i++) {
      rect(
        514 + rand() * 250,
        511,
        rand() * 6,
        -(rand() ** 2) * 43,
        "#6734155a",
      );
    }
  });
}

export function buildProps(scene, heightAt) {
  const obstacles = [];
  const atlas = surfaces();
  const solid = new THREE.MeshLambertMaterial({ vertexColors: true });
  const signs = new THREE.MeshLambertMaterial({
    map: atlas,
    vertexColors: true,
  });
  const lit = new THREE.MeshBasicMaterial({ vertexColors: true });
  const backlit = new THREE.MeshBasicMaterial({
    map: atlas,
    vertexColors: true,
  });
  const shadows = new THREE.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    vertexColors: true,
    map: texture(128, 128, (c) =>
      radial(c, [
        [0, "#000e"],
        [0.55, "#0009"],
        [1, "#0000"],
      ]),
    ),
  });
  const halo = texture(128, 128, (c) =>
    radial(c, [
      [0, "#fff"],
      [0.055, "#ffffffb0"],
      [0.24, "#ffffff45"],
      [0.56, "#ffffff16"],
      [1, "#ffffff00"],
    ]),
  );
  const batches = new Map();
  const origin = new THREE.Vector3();
  function place(x, z, rx, rz) {
    origin.set(x, heightAt(x, z), z);
    obstacles.push({ x, z, rx, rz });
    // Stretch the far side of the contact patch away from the road lamps.
    const g = new THREE.PlaneGeometry(rx * 3.9 + 0.75, rz * 3.9 + 0.75, 10, 10);
    g.rotateX(-Math.PI / 2);
    const v = g.attributes.position;
    for (let i = 0; i < v.count; i++) {
      const reach = Math.max(0, v.getX(i) * Math.sign(x)) * 0.48;
      v.setX(i, v.getX(i) + reach * Math.sign(x));
      v.setZ(i, v.getZ(i) + reach * 0.52);
      v.setY(i, heightAt(x + v.getX(i), z + v.getZ(i)) - origin.y + 0.025);
    }
    add(g, 0, 0, 0, 0xffffff, shadows);
  }
  function add(g, x, y, z, color, material = solid, region) {
    g.translate(origin.x + x, origin.y + y, origin.z + z);
    const uv = g.attributes.uv;
    if (region) {
      const [u, v, w, h] = region;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(
          i,
          (u + 2 + uv.getX(i) * (w - 4)) / 1024,
          1 - (v + h - 2 - uv.getY(i) * (h - 4)) / 1024,
        );
      }
    }
    const colors = new Float32Array(uv.count * 3),
      tint = new THREE.Color(color);
    for (let i = 0; i < uv.count; i++) tint.toArray(colors, i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    if (!batches.has(material)) batches.set(material, []);
    batches.get(material).push(g);
  }
  function box(x, y, z, w, h, d, color, material, angle = 0, region) {
    add(
      new THREE.BoxGeometry(w, h, d).rotateZ(angle),
      x,
      y,
      z,
      color,
      material,
      region,
    );
  }
  function face(x, y, z, w, h, region, material = signs, color = 0xffffff) {
    add(new THREE.PlaneGeometry(w, h), x, y, z, color, material, region);
  }
  function pole(x, y, z, top, bottom, height, color, material) {
    add(
      new THREE.CylinderGeometry(top, bottom, height, 10),
      x,
      y,
      z,
      color,
      material,
    );
  }
  function light(x, y, z, w, h, color) {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: halo,
        color,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    sprite.position.set(x, y, z).add(origin);
    sprite.scale.set(w, h, 1);
    scene.add(sprite);
    return sprite.material;
  }
  const snow = 0xd2dfeb,
    steel = 0x59616a,
    rust = 0x603b30,
    black = 0x191c20;

  // A wind-built lip along each exposed edge. All touching faces get the
  // same displacement, including the underside visible from below.
  function drift(x, y, z, w, h, d, tilt = 0) {
    const g = new THREE.BoxGeometry(
      w,
      h,
      d,
      Math.ceil(w * 11),
      1,
      Math.ceil(d * 3),
    );
    const v = g.attributes.position;
    for (let i = 0; i < v.count; i++) {
      const a = v.getX(i),
        b = v.getZ(i);
      const wind =
        Math.sin(13 * a + 4 * b) +
        0.66 * Math.sin(31 * a - 8 * b) +
        0.36 * Math.sin(40 * b + 3 * a);
      v.setY(i, v.getY(i) + h * wind * (v.getY(i) > 0 ? 0.16 : 0.09));
      v.setZ(i, b + Math.min(h, d) * wind * 0.13);
    }
    g.computeVertexNormals();
    add(g.rotateZ(tilt), x, y, z, snow);
  }
  function bolt(x, y, z) {
    add(
      new THREE.CylinderGeometry(0.014, 0.017, 0.013, 6).rotateX(Math.PI / 2),
      x,
      y,
      z,
      0xa5a69f,
    );
  }

  // The phone is built around a recessed stainless steel dial plate.
  place(6, -8, 0.41, 0.31);
  box(0, 0.03, 0, 0.8, 0.41, 0.62, 0xaaa8ab, signs, 0, weathered);
  drift(0, 0.244, 0, 0.804, 0.037, 0.63);
  box(0, 0.267, 0, 0.41, 0.044, 0.32, 0x403735);
  box(0, 0.65, 0, 0.26, 1.2, 0.21, 0x878e94, signs, 0, [512, 896, 87, 128]);
  box(0, 0.53, 0.109, 0.196, 0.347, 0.014, black);
  face(0, 0.53, 0.118, 0.186, 0.336, [712, 896, 96, 128], signs, 0x929497);
  for (const x of [-0.072, 0.072])
    for (const y of [0.386, 0.677]) bolt(x, y, 0.12);
  for (let i = 0; i < 5; i++)
    box(0, 0.632 - 0.024 * i, 0.12, 0.117, 0.01, 0.008, black);
  box(0, 1.45, -0.13, 0.78, 1.32, 0.16, 0x405464, signs, 0, weathered);
  for (const side of [-1, 1]) {
    for (const z of [-0.127, 0.127])
      pole(side * 0.166, 0.302, z, 0.014, 0.021, 0.044, steel);
    box(
      side * 0.365,
      1.49,
      0.06,
      0.066,
      1.25,
      0.46,
      0xf8a343,
      signs,
      0,
      weathered,
    );
    box(
      side * 0.365,
      1.49,
      0.296,
      0.067,
      1.25,
      0.018,
      0xc48b57,
      signs,
      0,
      [614, 896, 57, 128],
    );
    for (const y of [0.956, 1.914]) bolt(side * 0.365, y, 0.307);
  }
  box(0, 0.86, 0.04, 0.73, 0.07, 0.5, steel);
  drift(0, 0.91, 0.235, 0.69, 0.04, 0.11);
  box(0, 1.44, 0, 0.54, 0.95, 0.28, 0x2c2d2b);
  face(0.075, 1.44, 0.142, 0.37, 0.81, [768, 0, 256, 512]);
  box(-0.188, 1.49, 0.22, 0.055, 0.33, 0.061, black);
  for (const y of [1.32, 1.66]) {
    add(
      new THREE.CylinderGeometry(0.066, 0.05, 0.109, 12).rotateX(-Math.PI / 2),
      -0.188,
      y,
      0.198,
      black,
    );
  }
  const cord = new THREE.CatmullRomCurve3(
    [
      [-0.19, 1.31, 0.216],
      [-0.27, 1, 0.225],
      [-0.17, 0.966, 0.21],
      [-0.12, 1.13, 0.126],
    ].map((p) => new THREE.Vector3(...p)),
  );
  add(new THREE.TubeGeometry(cord, 18, 0.009, 6, false), 0, 0, 0, steel);
  box(0, 2.1, 0.048, 0.9, 0.26, 0.59, 0x484c52, signs, 0, weathered);
  face(0, 2.1, 0.346, 0.83, 0.209, [0, 512, 512, 128], backlit);
  drift(0, 2.257, 0.04, 0.948, 0.071, 0.62);
  const phone = light(0, 2.09, 0.39, 2.4, 1.35, 0xff9f35);

  place(-6, -35, 0.31, 0.09);
  box(0, 1.01, -0.04, 0.09, 2.52, 0.089, steel);
  box(0, 1.68, 0.025, 0.59, 1.18, 0.05, 0x6a7174);
  face(0, 1.68, 0.053, 0.584, 1.174, [512, 0, 256, 512]);
  drift(0, 2.29, 0.018, 0.622, 0.049, 0.104);
  box(0, 0.87, 0.02, 0.122, 0.17, 0.05, black);
  box(0, 0.87, 0.05, 0.098, 0.14, 0.012, 0xe73c19, lit);
  const reflector = light(0, 0.87, 0.075, 1.2, 1.2, 0xff2908);

  // Weather station. Keep the radio outdoors, sheltered under the eaves.
  place(10, -64, 2.25, 2);
  box(0, 0, 0, 4.56, 1.06, 4.1, 0x8a8782, signs, 0, weathered);
  box(0, 1.39, 0, 4.4, 2.44, 3.9, 0x2c211d);
  const cedar = [0xcebcae, 0xb6aa9e, 0xc7b5a7, 0xdfd1b6, 0x9d9288];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 20; i++) {
      const shade = cedar[(i * i + 3 * i + 2) % cedar.length];
      const wood = [i * 19, 0, 90, 512];
      const x = (i - 9.5) * 0.225;
      const height = 2.28 + (2.25 - Math.abs(x)) * 0.412;
      box(
        x,
        0.31 + height / 2,
        side * 1.968,
        0.219,
        height,
        0.06,
        shade,
        signs,
        0,
        wood,
      );
      box(
        side * 2.215,
        1.46,
        (i - 9.5) * 0.196,
        0.08,
        2.31,
        0.19,
        shade,
        signs,
        0,
        wood,
      );
    }
    box(0, 0.34, side * 2.01, 4.5, 0.096, 0.07, rust);
    box(0, 2.52, side * 2.008, 4.51, 0.158, 0.075, 0x594433);
    const slope = -side * Math.atan(0.412);
    box(
      side * 1.23,
      3.02,
      0,
      2.75,
      0.155,
      4.72,
      0x846454,
      signs,
      slope,
      weathered,
    );
    drift(side * 1.23, 3.149, 0, 2.79, 0.142, 4.79, slope);
    for (let i = 0; i < 14; i++) {
      const x = 0.13 + 0.171 * i + 0.034 * Math.sin(i);
      const length = 0.06 + 0.19 * Math.sin(i * 8.9 + side) ** 4;
      pole(
        side * x,
        3.57 - 0.412 * x - length / 2,
        2.377,
        0.023,
        0.001,
        length,
        0x9eb1bd,
      );
    }
    for (const z of [-2, -1.25, -0.55, 0, 0.55, 1.25, 2]) {
      box(side * 2.32, 2.424, z, 0.38, 0.17, 0.1, 0x47342b, solid, slope);
    }
  }
  for (const x of [-2.2, 2.2]) {
    for (const z of [-1.96, 1.96])
      box(x, 1.43, z, 0.152, 2.42, 0.146, 0x4b3424);
  }
  box(-1.38, 1.312, 2.032, 1.06, 2.045, 0.079, 0x302823);
  box(-1.38, 1.303, 2.087, 0.91, 1.936, 0.046, 0x928779, signs, 0, timber);
  for (const y of [0.679, 1.762])
    box(
      -1.38,
      y,
      2.114,
      0.74,
      0.53,
      0.027,
      0x796957,
      signs,
      0,
      [150, 108, 339, 303],
    );
  for (const y of [0.554, 1.22, 2.077]) {
    box(-1.795, y, 2.139, 0.146, 0.058, 0.016, 0x353438);
    pole(-1.845, y, 2.144, 0.018, 0.018, 0.081, steel);
    bolt(-1.753, y, 2.148);
  }
  box(-1.05, 1.22, 2.135, 0.056, 0.16, 0.044, steel);
  box(-1.119, 1.228, 2.173, 0.177, 0.037, 0.04, 0x977451);
  box(-1.38, 0.108, 2.21, 1.205, 0.368, 0.45, 0x846f61, signs, 0, weathered);
  drift(-1.38, 0.316, 2.225, 1.239, 0.058, 0.454);
  box(1.32, 1.62, 2.024, 1.33, 1.04, 0.1, 0x372721);
  face(1.32, 1.62, 2.077, 1.171, 0.88, [512, 512, 512, 384], backlit, 0xe3be97);
  box(1.32, 1.62, 2.1, 0.05, 0.91, 0.039, 0x493528);
  box(1.32, 1.62, 2.1, 1.21, 0.05, 0.043, 0x493528);
  drift(1.32, 1.105, 2.113, 1.395, 0.072, 0.21);
  light(1.32, 1.62, 2.184, 3.35, 2.25, 0xff963d).opacity = 0.39;
  box(0, 1.982, 2.044, 1.035, 0.4, 0.072, 0x4f3326);
  face(0, 1.982, 2.081, 1.01, 0.381, [0, 832, 512, 192]);
  box(0, 1.143, 2.162, 0.937, 0.072, 0.383, 0x563f33);
  box(0, 1.349, 2.184, 0.738, 0.34, 0.26, 0x873a2a);
  face(0, 1.347, 2.316, 0.691, 0.27, [0, 640, 512, 192], backlit, 0xd4ac96);
  for (const x of [-0.268, 0.268]) {
    add(
      new THREE.CylinderGeometry(0.053, 0.053, 0.053, 14).rotateX(Math.PI / 2),
      x,
      1.297,
      2.343,
      black,
    );
    box(x, 1.321, 2.371, 0.011, 0.041, 0.002, 0xceac6f);
  }
  box(0, 1.529, 2.183, 0.46, 0.024, 0.037, black);
  box(-0.295, 1.461, 2.32, 0.041, 0.024, 0.019, 0xff2507, lit);
  const radio = light(-0.295, 1.461, 2.349, 0.53, 0.53, 0xff2b0c);
  pole(1.569, 4.13, -0.55, 0.022, 0.058, 3.89, steel);
  for (const y of [5.28, 5.6, 5.92])
    box(1.569, y, -0.55, 1.62, 0.024, 0.03, steel);
  pole(1.569, 6.077, -0.55, 0.051, 0.06, 0.113, 0xff4021, lit);
  const beacon = light(1.569, 6.09, -0.55, 2.36, 2.36, 0xf82f0b);

  // Sagging pairs of wires, each run indexed as a single tube.
  const span = 26;
  for (let z = -140; z <= 94; z += span) {
    place(-9, z, 0.14, 0.14);
    pole(0, 3.3, 0, 0.096, 0.162, 8.2, 0x413329);
    box(0, 6.64, 0, 2.5, 0.141, 0.14, 0x4a3b34);
    box(0, 6.727, 0, 2.528, 0.042, 0.156, snow);
    for (const s of [-1, 1]) {
      box(s * 0.41, 6.271, 0, 1.088, 0.049, 0.044, steel, solid, s * 0.673);
      pole(s, 6.839, 0, 0.058, 0.058, 0.24, 0x293638);
      if (z === 94) continue;
      const dy = heightAt(-9, z + span) - origin.y;
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(s, 6.95, 0),
        new THREE.Vector3(s, 4.31 + dy / 2, span / 2),
        new THREE.Vector3(s, 6.95 + dy, span),
      );
      add(new THREE.TubeGeometry(curve, 12, 0.018, 4, false), 0, 0, 0, black);
    }
  }
  for (const [x, z] of [
    [-5.9, -12],
    [5.9, -38],
    [-5.9, -70],
  ]) {
    place(x, z, 0.21, 0.21);
    const s = -Math.sign(x);
    pole(0, 0.08, 0, 0.227, 0.245, 0.84, 0x727272);
    pole(0, 3.29, 0, 0.058, 0.116, 5.88, steel);
    const arm = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(0, 6.16, 0),
      new THREE.Vector3(s * 0.165, 6.665, 0),
      new THREE.Vector3(s * 1.66, 6.526, 0),
    );
    add(new THREE.TubeGeometry(arm, 6, 0.052, 7, false), 0, 0, 0, steel);
    box(s * 1.7, 6.525, 0, 0.79, 0.16, 0.39, 0x44454b);
    box(s * 1.7, 6.635, 0, 0.791, 0.068, 0.42, snow);
    box(s * 1.7, 6.412, 0, 0.661, 0.087, 0.327, 0xffecd0, lit);
    light(s * 1.7, 6.32, 0, 5.7, 5.7, 0xff9f41);
    light(s * 1.7, 6.389, 0, 1.84, 1.37, 0xffdf9a);
  }
  for (const [material, parts] of batches) {
    scene.add(new THREE.Mesh(mergeGeometries(parts), material));
    for (const part of parts) part.dispose();
  }
  batches.clear();
  function update(time, foundMask) {
    phone.opacity = foundMask & 1 ? 0.13 : 0.68 + 0.15 * Math.sin(4 * time);
    reflector.opacity = foundMask & 2 ? 0.12 : 0.65 + 0.12 * Math.cos(2 * time);
    radio.opacity = foundMask & 4 ? 0.21 : 0.94 + 0.06 * Math.cos(time * 23);
    beacon.opacity =
      foundMask & 4 ? 0.11 : 0.32 + 0.64 * Math.max(0, Math.cos(time * 3.4));
  }
  update(0, 0);
  return { obstacles, update };
}
