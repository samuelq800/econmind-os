import * as THREE from "three";

// One atlas of small sprays. Several leaning sprays share each root so a
// shrub has depth even when seen from the side or directly overhead.
function winterAtlas(random) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext("2d");
  ctx.lineCap = "round";
  function stem(x, y, endX, endY, thickness, tint) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(endX, endY);
    ctx.lineWidth = thickness;
    ctx.strokeStyle = tint;
    ctx.stroke();
  }
  for (let tile = 0; tile < 4; tile++) {
    ctx.setTransform(1, 0, 0, 1, (tile % 2) * 256, tile >= 2 ? 256 : 0);
    ctx.save();
    ctx.beginPath();
    ctx.rect(5, 5, 246, 246);
    ctx.clip();
    const grass = tile === 3;
    for (let i = 0; i < (grass ? 72 : 19); i++) {
      const lean = random() * 2 - 1;
      const h = (96 + random() * 140) * (1 - 0.33 * lean * lean);
      const dx = 86 * lean + (grass ? 14 : 0);
      const root = 116 + 24 * random();
      const wood = random() < 0.5 ? "#655447" : "#897058";
      let x = root,
        y = 250;
      for (let j = 1; j <= 5; j++) {
        const t = j / 5;
        const u = root + dx * (grass ? t * t : t) + random() * 8;
        const v = 250 - h * t;
        stem(x, y, u, v, (grass ? 3 : 6) * (1.2 - t), grass ? "#ae9567" : wood);
        x = u;
        y = v;
        if (grass || j < 2) continue;
        const tipX = x + (random() - 0.5) * 58;
        const tipY = y - random() * 37;
        stem(x, y, tipX, tipY, 2.2, wood);
        for (let k = 0; k < 5; k++) {
          const a = tipX + (random() - 0.5) * 28;
          const b = tipY - 3 - random() * 15;
          stem(tipX, tipY, a, b, 1.6, wood);
          if (tile === 0) continue;
          const shade = random() > 0.6 ? "#938b6f" : "#625f4f";
          stem(a, b, a + 3, b - 7, tile === 1 ? 6 : 3, shade);
          if (j >= 3 && random() < 0.22)
            stem(a - 3, b - 7, a + 6, b - 8, 4, "#d5e0ed");
        }
      }
      if (grass && random() < 0.24)
        stem(x, y, x + dx * 0.1, y - 13, 3, "#c2a777");
    }
    ctx.restore();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

function sprays(grass, random) {
  const vertices = [],
    colors = [],
    uvs = [],
    indices = [];
  const count = grass ? 4 : 7;
  for (let i = 0; i < count; i++) {
    const a = i * 2.4;
    const x = Math.cos(a),
      z = Math.sin(a);
    const bend = 0.13 + 0.7 * (i / count);
    const tile = grass ? 3 : i % 3;
    const h = (1.12 - bend * 0.6) * (0.88 + 0.2 * random());
    for (const up of [0, 1]) {
      for (const side of [-1, 1]) {
        const reach = up ? bend : 0.045,
          w = side * (up ? 0.72 : 0.48);
        vertices.push(x * reach + z * w, up ? h : -0.09, z * reach - x * w);
        const light = up ? 1 : 0.19;
        colors.push(light, light, light);
        uvs.push(
          ((tile % 2) + (side + 1) / 2) / 2,
          (1 - Math.floor(tile / 2) + up) / 2,
        );
      }
    }
    const n = i * 4;
    indices.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(vertices, 3),
  );
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}

function stone() {
  const geometry = new THREE.IcosahedronGeometry(1, 1);
  const points = geometry.attributes.position;
  const colors = [];
  const color = new THREE.Color(),
    snow = new THREE.Color("#dce4f2");
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i),
      y = points.getY(i),
      z = points.getZ(i);
    const irregularity = Math.sin(x * 13 + y * 7 + z * 11);
    points.setXYZ(
      i,
      x * (1 + 0.14 * irregularity),
      y + 0.12 * irregularity,
      z * (0.78 + x * 0.21),
    );
    color.set("#645446").multiplyScalar(0.65 + irregularity * 0.22);
    color.lerp(
      snow,
      THREE.MathUtils.smoothstep(y + 0.12 * irregularity, 0.45, 0.8),
    );
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function buildScrub(scene, heightAt) {
  let seed = 251995;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const bushes = [],
    grass = [],
    rocks = [];
  const contact = [],
    shades = [],
    indices = [];
  // Conform the penumbra to the local snow surface instead of projecting
  // flat discs that cut through sloping drifts.
  function shadow(x, z, radius) {
    const start = contact.length / 3;
    contact.push(x, heightAt(x, z) + 0.018, z);
    shades.push(0.002, 0.004, 0.012, 0.76);
    for (let j = 0; j < 8; j++) {
      const angle = (Math.PI * j) / 4;
      const u = x + Math.cos(angle) * radius,
        v = z + Math.sin(angle) * radius;
      contact.push(u, heightAt(u, v) + 0.018, v);
      shades.push(0.002, 0.004, 0.012, 0);
      indices.push(start, start + 1 + ((j + 1) % 8), start + 1 + j);
    }
  }
  function patch(cx, cz, near) {
    const count = near ? 1 + Math.floor(4 * random()) : 1;
    for (let i = 0; i < count; i++) {
      const x = cx + (random() - 0.5) * i * 1.6;
      const z = cz + (random() - 0.5) * i * 1.6;
      if (
        Math.abs(x) < 5.75 ||
        Math.hypot(x - 6.3, z - 6) < 3 ||
        Math.hypot(x - 6, z + 8) < 3 ||
        Math.hypot(x + 6, z + 35) < 3 ||
        Math.hypot(x - 10, z + 64) < 6
      )
        continue;
      const type = random();
      const group = !near || type < 0.46 ? bushes : type < 0.8 ? grass : rocks;
      const r =
        group === rocks
          ? 0.08 + 0.35 * random()
          : group === grass
            ? 0.18 + 0.18 * random()
            : 0.36 + random() * (near ? 0.46 : 0.78);
      const aspect = group === rocks ? 0.42 : group === grass ? 1.45 : 0.94;
      group.push({ x, z, r, h: r * aspect * (0.66 + random() * 0.67) });
      if (near) shadow(x, z, r * 1.23);
    }
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 160; i++)
      patch(side * (5.9 + random() * 27), random() * 163 - 113, true);
    for (let i = 0; i < 460; i++) {
      const x = 6 + random() * 93,
        z = random() * 295 - 183;
      if (x > 33 || z < -113 || z > 50) patch(side * x, z, false);
    }
  }
  const leaf = new THREE.MeshLambertMaterial({
    map: winterAtlas(random),
    side: THREE.DoubleSide,
    vertexColors: true,
    alphaTest: 0.17,
  });
  const matrix = new THREE.Matrix4(),
    tint = new THREE.Color();
  function scatter(group, geometry, material) {
    const mesh = new THREE.InstancedMesh(geometry, material, group.length);
    group.forEach(({ x, z, r, h }, i) => {
      matrix.makeRotationY(random() * 2 * Math.PI);
      matrix.scale(new THREE.Vector3(r, h, r));
      matrix.setPosition(x, heightAt(x, z), z);
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, tint.setScalar(0.46 + 0.52 * random()));
    });
    scene.add(mesh);
  }
  scatter(bushes, sprays(false, random), leaf);
  scatter(grass, sprays(true, random), leaf);
  scatter(
    rocks,
    stone(),
    new THREE.MeshLambertMaterial({ vertexColors: true }),
  );
  const surface = new THREE.BufferGeometry();
  surface.setIndex(indices);
  surface.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(contact, 3),
  );
  surface.setAttribute("color", new THREE.Float32BufferAttribute(shades, 4));
  scene.add(
    new THREE.Mesh(
      surface,
      new THREE.MeshBasicMaterial({
        transparent: true,
        vertexColors: true,
        depthWrite: false,
      }),
    ),
  );
}
