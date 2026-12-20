// WebGL-free renderer using the same 3D transforms, particles and card textures.
import { Matrix4, Vector3 } from "three";

function ornament(kind) {
  const sprite = document.createElement("canvas");
  sprite.width = sprite.height = 96;
  const c = sprite.getContext("2d");
  c.translate(48, 48);
  const gold = "#ffda81";
  const color = [
    "#195b35",
    "#11804e",
    "#cb1924",
    "#efb239",
    "#ffc74b",
    "#d41a2b",
  ][kind];
  if (kind <= 3) {
    const ribbon = kind === 3 ? "#b11621" : gold;
    c.fillStyle = color;
    c.fillRect(-28, -24, 57, 51);
    c.fillStyle = "#0005";
    c.beginPath();
    c.moveTo(10, -24);
    c.lineTo(29, -24);
    c.lineTo(29, 23);
    c.lineTo(10, 27);
    c.fill();
    c.fillStyle = color;
    c.fillRect(-31, -26, 62, 11);
    c.fillStyle = "#fffdc73d";
    c.fillRect(-31, -26, 60, 4);
    if (kind) {
      c.fillStyle = ribbon;
      c.fillRect(-9, -26, 8, 53);
      c.fillRect(-30, -9, 60, 7);
      c.lineWidth = 3;
      c.strokeStyle = ribbon;
      for (const side of [-1, 1]) {
        c.beginPath();
        c.ellipse(-5 + side * 9, -32, 10, 5, side * -0.5, 0, Math.PI * 2);
        c.stroke();
      }
    }
  } else if (kind <= 5) {
    c.fillStyle = gold;
    c.fillRect(-6, -35, 12, 10);
    const g = c.createRadialGradient(-11, -12, 0, 0, 0, 31);
    for (const [p, v] of [
      [0, "#fff"],
      [0.15, "#fff4b1"],
      [0.4, color],
      [0.83, kind === 4 ? "#783509" : "#59020a"],
      [1, gold],
    ])
      g.addColorStop(p, v);
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, 0, 30, 0, 7);
    c.fill();
  } else if (kind === 6) {
    c.lineWidth = 10;
    c.strokeStyle = "#fff7dd";
    c.beginPath();
    c.moveTo(-12, 44);
    c.lineTo(-12, -22);
    c.arc(2, -22, 14, Math.PI, Math.PI * 2);
    c.stroke();
    c.strokeStyle = "#d72130";
    c.setLineDash([8, 7]);
    c.stroke();
  } else if (kind === 7) {
    c.fillStyle = gold;
    c.fillRect(-47, -5, 94, 10);
  } else {
    const g = c.createRadialGradient(0, 0, 1, 0, 0, 48);
    g.addColorStop(0, "#fff");
    g.addColorStop(0.1, "#fff1b8");
    g.addColorStop(0.24, "#ffbb4650");
    g.addColorStop(1, "#ff9d1200");
    c.fillStyle = g;
    c.fillRect(-48, -48, 96, 96);
    if (kind === 9) {
      c.fillStyle = gold;
      c.beginPath();
      for (let i = 0; i < 10; i++) {
        const t = (i * Math.PI) / 5,
          r = i % 2 ? 13 : 32;
        c.lineTo(Math.sin(t) * r, -Math.cos(t) * r);
      }
      c.fill();
      c.strokeStyle = "#fffcc1";
      c.stroke();
    }
  }
  return sprite;
}
export function createSoftwareView(canvas) {
  const c = canvas.getContext("2d"),
    sprites = Array.from({ length: 10 }, (_, i) => ornament(i));
  const point = new Vector3(),
    view = new Matrix4(),
    v = new Vector3(),
    s = new Vector3(),
    pool = [],
    visible = [];
  function resize(w, h, dpr) {
    canvas.width = w * dpr;
    canvas.height = h * dpr;
  }
  function draw({
    camera,
    mainGroup,
    instancedSystems,
    photoItems,
    starGroup,
    elapsed,
    morph,
    lit,
    garlandSystem,
    stardustSystem,
  }) {
    const { width: w, height: h } = canvas;
    c.fillStyle = "#030605";
    c.fillRect(0, 0, w, h);
    camera.updateMatrixWorld();
    mainGroup.updateMatrixWorld(true);
    view.multiplyMatrices(camera.matrixWorldInverse, mainGroup.matrixWorld);
    let n = 0;
    const f = h / 2 / Math.tan((camera.fov * Math.PI) / 360);
    function place(pos, img, size, turn = 0, alpha = 1) {
      point.copy(pos).applyMatrix4(view);
      if (point.z >= -1) return;
      const k = -f / point.z;
      const x = w / 2 + point.x * k,
        y = h / 2 - point.y * k,
        d = size * k;
      if (x < -d || x > w + d || y < -d || y > h + d) return;
      const item = (pool[n] ??= {});
      item.x = x;
      item.y = y;
      item.d = d;
      item.z = point.z;
      item.img = img;
      item.turn = turn;
      item.alpha = alpha;
      visible[n++] = item;
    }
    instancedSystems.forEach((batch, b) => {
      for (let i = 0; i < batch.count; i++)
        place(
          batch.posCurr[i],
          sprites[b],
          batch.currScale[i] * 1.55,
          -batch.rotCurr[i].z,
          b ? 1 : 0.88,
        );
    });

    for (const system of [stardustSystem, garlandSystem]) {
      const a = system.geometry.attributes;
      for (let i = 0; i < a.position.count; i++) {
        v.fromBufferAttribute(a.position, i).lerp(
          s.fromBufferAttribute(a.aScatterPos, i),
          morph,
        );
        place(
          v,
          sprites[8],
          (system === garlandSystem ? 1.28 : 0.46) * a.aSize.getX(i),
          0,
          0.65 + 0.08 * Math.sin(elapsed * 0.85 + i),
        );
      }
    }
    place(
      starGroup.position,
      sprites[9],
      (lit ? 6.3 : 4.7) * starGroup.scale.x,
    );
    for (const card of photoItems)
      place(
        card.group.position,
        card.texture.image,
        card.group.scale.x * 1.55,
        card.worldFocus ? 0 : -card.group.rotation.z,
      );
    // Do not keep discarded card canvases alive in unused pool slots.
    for (let i = n; i < visible.length; i++) pool[i].img = null;
    visible.length = n;
    visible.sort((a, b) => a.z - b.z);
    for (const { x, y, d, img, turn, alpha } of visible) {
      c.globalAlpha = alpha;
      c.setTransform(1, 0, 0, 1, x, y);
      if (turn) c.rotate(turn);
      c.drawImage(img, -d / 2, -d / 2, d, d);
    }
    c.resetTransform();
    c.globalAlpha = 1;
  }
  return { resize, draw };
}
