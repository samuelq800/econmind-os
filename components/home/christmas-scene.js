// Scene adapted from the supplied gift page. Keep its shaders and geometry scoped to one hero.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

import {
  mobileScene,
  renderScale,
  framePressure,
} from "@/lib/christmas-performance";
import { createSoftwareView } from "./christmas-software";
export function createChristmasScene(
  container,
  onChoose,
  onLost,
  forceSoftware = false,
) {
  let width = Math.max(1, container.clientWidth),
    height = Math.max(1, container.clientHeight);
  let frame = 0,
    environment,
    software,
    lit = false,
    active = true,
    disposed = false;
  const canvas = document.createElement("canvas");
  const mobile = mobileScene();
  const pressure = framePressure();
  let backoff = false;
  const context =
    !forceSoftware &&
    canvas.getContext("webgl2", {
      antialias: !mobile,
      alpha: false,
      powerPreference: mobile ? "default" : "high-performance",
    });
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const controller = new AbortController();
  const ratio = () =>
    renderScale(width, height, window.devicePixelRatio, mobile, backoff);
  const CONFIG = {
    colors: {
      bg: 0x030605,
      champagneGold: 0xf4cf78,
      warmGold: 0xffdf8e,
      matteGreen: 0x0e331c,
      deepPine: 0x082112,
      rubyRed: 0xa60d19,
      crimsonGlow: 0x450308,
    },
    tree: {
      height: 20.6,
      baseRadius: 7.9,
      tiers: 7,
      foliageCount: 1450, // 哑光松绿主体块（构筑饱满底层与浓密松冠）
      emeraldGiftCount: 220, // 正式深绿丝绒礼盒 + 3D金色立体蝴蝶结飘带
      crimsonGiftCount: 130, // 正式圣诞红礼盒 + 3D金色立体蝴蝶结飘带
      goldGiftCount: 150, // 正式金属金礼盒 + 3D红丝绒蝴蝶结飘带
      goldSphereCount: 340, // 镜面香槟金圣诞球 + 金属挂扣帽
      redSphereCount: 240, // 釉面圣诞红球 + 金属金挂扣帽
      candyCaneCount: 105, // 经典红白金纹糖果棍
      sashRibbonCount: 165, // 缠绕树身的立体金色飘带丝绸段
      garlandLights: 380, // 螺旋缠绕暖金灯带粒子
      stardustCount: 1850, // 电影感流光星尘粒子
      nebulaMistCount: 145, // 柔焦流动星云云雾层
    },
    camera: {
      fovTree: 38,
      fovScatter: 40,
      fovFocus: 40,
      treeZ: 56,
      scatterZ: 50,
      focusZ: 48,
      minZ: 18,
      maxZ: 78,
    },
  };

  const STATE = {
    mode: "TREE", // 'TREE' | 'SCATTER' | 'FOCUS'
    focusTarget: null,
    lastFocusIdx: -1,
    hand: {
      detected: false,
      x: 0,
      y: 0,
      smoothX: 0,
      smoothY: 0,
      gesture: "NONE",
    },
    pointer: {
      dragging: false,
      lastX: 0,
      lastY: 0,
      velX: 0,
      velY: 0,
      downX: 0,
      downY: 0,
      ndcX: 0,
      ndcY: 0,
    },
    rotation: {
      x: 0.04,
      y: 0,
      targetX: 0.04,
      targetY: 0,
      burstSpinVel: 0, // Rotational vortex impulse during TREE <-> SCATTER burst
    },
    burstFlash: 0, // Brief warm cinematic radiance pulse on burst
    cameraZ: CONFIG.camera.treeZ,
    userZoomOffset: 0,
    currentFov: CONFIG.camera.fovTree,
  };
  let scene, camera, renderer, composer, bloomPass;
  let mainGroup, ornamentGroup, photoGroup;
  let starGroup, floorHalo, innerTreeLight;
  const clock = new THREE.Clock();

  const instancedSystems = []; // High-performance InstancedMesh particle batches
  const photoItems = []; // Individual photo frame cards
  let garlandSystem = null; // Shader-based spiral fairy lights
  let stardustSystem = null; // Shader-based golden bokeh stardust
  let nebulaMistSystem = null; // Soft volumetric floating nebula clouds
  let scatterAmbiance = null; // Haute-couture Scatter-only ambient sculpture (astrolabe rings, couture stars, gold filigree flakes)

  let caneTexture, giftRibbonTexture;

  const _dummy = new THREE.Object3D();
  const _vecA = new THREE.Vector3();

  const _matInv = new THREE.Matrix4();
  const _quatParent = new THREE.Quaternion();
  const _quatTarget = new THREE.Quaternion();
  const _raycaster = new THREE.Raycaster();
  const _pointerNDC = new THREE.Vector2();

  function initThree() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(CONFIG.colors.bg);
    scene.fog = new THREE.FogExp2(CONFIG.colors.bg, 0.0085);

    camera = new THREE.PerspectiveCamera(
      CONFIG.camera.fovTree,
      width / height,
      0.1,
      500,
    );
    camera.position.set(0, 0.8, CONFIG.camera.treeZ);

    if (context) {
      renderer = new THREE.WebGLRenderer({
        canvas,
        context,
        antialias: !mobile,
        alpha: false,
      });
      renderer.setDrawingBufferSize(width, height, ratio());
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
    } else software = createSoftwareView(canvas);
    container.appendChild(canvas);
    mainGroup = new THREE.Group();
    mainGroup.position.y = 0.75;
    ornamentGroup = new THREE.Group();
    photoGroup = new THREE.Group();
    mainGroup.add(ornamentGroup);
    mainGroup.add(photoGroup);
    scene.add(mainGroup);
  }

  /**
   * Custom Studio Light-Box PMREM Environment
   * Produces crisp champagne-gold reflections & warm metallic highlights
   * without washing out the deep matte forest greens.
   */
  function setupLuxuryEnvironment() {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x050907);

    const addPanel = (color, intensity, pos, scale, rot = [0, 0, 0]) => {
      const geo = new THREE.PlaneGeometry(1, 1);
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(color).multiplyScalar(intensity),
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(...pos);
      mesh.scale.set(...scale);
      mesh.rotation.set(...rot);
      envScene.add(mesh);
    };

    // Warm golden key softbox
    addPanel(0xffe4a8, 4.5, [14, 16, 12], [18, 12, 1], [-0.4, 0.6, 0]);
    // Overhead warm crown ring
    addPanel(0xfff1cc, 3.8, [0, 22, 0], [20, 20, 1], [Math.PI / 2, 0, 0]);
    // Subtle ruby-amber accent strip on right
    addPanel(0xffb870, 2.8, [18, 2, -6], [10, 20, 1], [0, -Math.PI / 2.2, 0]);
    // Cool moonlight rim strip on left for luxurious contrast
    addPanel(0x6e95cc, 1.8, [-18, 10, -10], [14, 18, 1], [0, Math.PI / 2.6, 0]);
    // Warm bounce from floor
    addPanel(0x7a561e, 1.4, [0, -16, 4], [24, 24, 1], [-Math.PI / 2, 0, 0]);

    environment = pmrem.fromScene(envScene, 0.04);
    scene.environment = environment.texture;
    envScene.traverse(release);
    pmrem.dispose();
  }

  function setupLights() {
    // Soft deep-forest ambient base
    const hemi = new THREE.HemisphereLight(0xffe9be, 0x071a0e, 0.72);
    scene.add(hemi);

    // Warm interior heart glow inside the Christmas tree
    innerTreeLight = new THREE.PointLight(0xffb648, 13, 30, 1.6);
    innerTreeLight.position.set(0, 1.0, 0);
    mainGroup.add(innerTreeLight);

    // Lower warm fill so the tree skirt is richly lit
    const lowerGlow = new THREE.PointLight(0xffaa3b, 9, 24, 1.7);
    lowerGlow.position.set(0, -8.0, 4);
    mainGroup.add(lowerGlow);

    // Main golden cinema key spotlight
    const keySpot = new THREE.SpotLight(
      0xffdfa0,
      900,
      140,
      Math.PI / 4.2,
      0.65,
      1.6,
    );
    keySpot.position.set(28, 36, 36);
    scene.add(keySpot);

    // Cool sapphire-silver rim backlight for edge separation
    const rimSpot = new THREE.SpotLight(
      0x7ea8ff,
      420,
      130,
      Math.PI / 3.5,
      0.75,
      1.6,
    );
    rimSpot.position.set(-32, 22, -30);
    scene.add(rimSpot);

    // Subtle front fill for photo clarity and red bauble sheen
    const frontFill = new THREE.DirectionalLight(0xfff0d4, 0.55);
    frontFill.position.set(0, 4, 40);
    scene.add(frontFill);
  }

  function setupPostProcessing() {
    const renderPass = new RenderPass(scene, camera);
    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.38, // strength — refined cinema halation without blowing out matte greens
      0.48, // radius — soft luxury spread
      0.82, // threshold — only true specular gold, star & fairy lights bloom
    );

    // Bloom only filters a full-screen quad. Its eleven scratch targets
    // never need depth buffers. Keep the actual 3D scene at full resolution.
    if (mobile) {
      for (const target of [
        bloomPass.renderTargetBright,
        ...bloomPass.renderTargetsHorizontal,
        ...bloomPass.renderTargetsVertical,
      ])
        target.depthBuffer = false;
      const sizeBloom = bloomPass.setSize.bind(bloomPass);
      bloomPass.setSize = (w, h) => sizeBloom(w * 0.72, h * 0.72);
    }
    const outputPass = new OutputPass();

    composer = new EffectComposer(renderer);
    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(outputPass);
  }

  // PROCEDURAL TEXTURES (Candy Cane & Luxury Gift Box Ribbon)
  function createProceduralTextures() {
    // 1. Classic Glossy Red & Ivory Candy Cane Stripes
    const c1 = document.createElement("canvas");
    c1.width = 256;
    c1.height = 256;
    const ctx1 = c1.getContext("2d");
    ctx1.fillStyle = "#fcf8ee";
    ctx1.fillRect(0, 0, 256, 256);

    // Primary crimson spiral stripes
    ctx1.fillStyle = "#a80c18";
    for (let i = -256; i < 512; i += 64) {
      ctx1.beginPath();
      ctx1.moveTo(i, 0);
      ctx1.lineTo(i + 28, 0);
      ctx1.lineTo(i + 28 + 256, 256);
      ctx1.lineTo(i + 256, 256);
      ctx1.closePath();
      ctx1.fill();

      // Thin champagne gold pinstripe beside red stripe
      ctx1.fillStyle = "#dfb55a";
      ctx1.beginPath();
      ctx1.moveTo(i + 32, 0);
      ctx1.lineTo(i + 37, 0);
      ctx1.lineTo(i + 37 + 256, 256);
      ctx1.lineTo(i + 32 + 256, 256);
      ctx1.closePath();
      ctx1.fill();
      ctx1.fillStyle = "#a80c18";
    }
    caneTexture = new THREE.CanvasTexture(c1);
    caneTexture.wrapS = THREE.RepeatWrapping;
    caneTexture.wrapT = THREE.RepeatWrapping;
    caneTexture.repeat.set(2.5, 4);
    caneTexture.colorSpace = THREE.SRGBColorSpace;

    // 2. Matte Emerald Gift Box with Subtle Satin Gold Ribbon Cross
    const c2 = document.createElement("canvas");
    c2.width = 256;
    c2.height = 256;
    const ctx2 = c2.getContext("2d");
    ctx2.fillStyle = "#1b5a34";
    ctx2.fillRect(0, 0, 256, 256);

    // Subtle woven velvet matte micro-texture
    ctx2.fillStyle = "rgba(255,255,255,0.035)";
    for (let y = 0; y < 256; y += 4) {
      ctx2.fillRect(0, y, 256, 1);
    }
    // Soft dark edge bevel for tactile luxury box definition
    ctx2.strokeStyle = "rgba(6, 24, 13, 0.55)";
    ctx2.lineWidth = 14;
    ctx2.strokeRect(7, 7, 242, 242);

    // Delicate satin gold cross ribbon
    const grad = ctx2.createLinearGradient(116, 0, 140, 0);
    grad.addColorStop(0, "#9c752a");
    grad.addColorStop(0.5, "#ecc874");
    grad.addColorStop(1, "#9c752a");
    ctx2.fillStyle = grad;
    ctx2.fillRect(119, 0, 18, 256);
    ctx2.fillRect(0, 119, 256, 18);

    giftRibbonTexture = new THREE.CanvasTexture(c2);
    giftRibbonTexture.colorSpace = THREE.SRGBColorSpace;
  }

  // MATHEMATICALLY BALANCED CONE DISTRIBUTION (Fixes Bottom-Sparse Bug!)
  /**
   * Samples a point on a lush, tiered evergreen cone.
   * Key mathematical fix:
   * Cone lateral circumference scales with (1 - t), so uniform area density
   * requires t = 1 - sqrt(u). We also layer soft pine-bough tiers so the
   * lower skirt is full, grounded, and unmistakably Christmas-tree shaped!
   */
  function sampleTreePosition(layerMode = "shell", index = 0, total = 1) {
    const H = CONFIG.tree.height;
    const R = CONFIG.tree.baseRadius;
    const halfH = H / 2;

    // Stratified + uniform-area cone height sampling (dense & full at bottom!)
    const u = Math.min(0.998, Math.max(0.002, (index + Math.random()) / total));
    // 1 - u^0.52 gives mathematically uniform surface density with a lush grounded base
    let t = 1.0 - Math.pow(u, 0.52);

    const y = t * H - halfH;

    // Classic evergreen bough silhouette: gentle layered flare per tier
    const baseConeRadius = R * Math.pow(1.0 - t, 0.94);
    const tierPhase = (t * CONFIG.tree.tiers) % 1.0;
    // Sawtooth-like organic branch droop: wider at bottom of each tier, tucked at top
    const boughWave = 1.0 + 0.16 * (1.0 - tierPhase) * (1.0 - t * 0.45);
    const maxR = Math.max(0.28, baseConeRadius * boughWave);

    // Golden-angle spiral distribution eliminates vertical banding/gaps
    const goldenAngle = 2.399963229728653;
    const angle = index * goldenAngle + (Math.random() - 0.5) * 0.45;

    if (layerMode === "sash") {
      // Continuous sweeping golden silk ribbon spiraling cleanly around the tree exterior
      const frac = index / Math.max(1, total);
      const st = 0.04 + frac * 0.9;
      const sy = st * H - halfH;
      const sBaseR = R * Math.pow(1.0 - st, 0.94);
      const sTier = (st * CONFIG.tree.tiers) % 1.0;
      const sWave = 1.0 + 0.14 * (1.0 - sTier) * (1.0 - st * 0.45);
      const sr = Math.max(0.55, sBaseR * sWave) + 0.42;
      const turns = 5.5;
      const sa = st * turns * Math.PI * 2;
      return new THREE.Vector3(Math.cos(sa) * sr, sy, Math.sin(sa) * sr);
    }

    let r;
    if (layerMode === "foliage") {
      // Fills both inner volume and outer bough tips for lush, unmistakable matte emerald body
      r = maxR * (0.48 + 0.56 * Math.sqrt(Math.random()));
    } else if (layerMode === "ornament") {
      // Sits proudly near the outer surface of the boughs
      r = maxR * (0.86 + 0.18 * Math.random());
    } else {
      // Photos float gracefully in a slightly outer curated ring
      r = maxR * (1.02 + 0.14 * Math.random());
    }

    return new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r);
  }

  function sampleScatterPosition(minR = 8, maxR = 38) {
    // Wide 360° immersive volumetric cloud enveloping the camera (at z≈18)
    // with rich foreground, mid-ground, and deep cosmic background layers
    const u = Math.random();
    const r = minR + Math.pow(u, 0.58) * (maxR - minR);
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    return new THREE.Vector3(
      r * Math.sin(phi) * Math.cos(theta) * 1.15,
      r * Math.cos(phi) * 0.72,
      r * Math.sin(phi) * Math.sin(theta) * 1.15,
    );
  }

  // HIGH-PERFORMANCE INSTANCED ORNAMENT BATCHES
  class InstancedOrnamentBatch {
    constructor(geometry, material, count, options) {
      this.count = count;
      this.options = options;
      this.mesh = new THREE.InstancedMesh(geometry, material, count);
      this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

      // Optional synced secondary mesh (e.g. 3D gold ribbon & bow on gift box, or crown cap on bauble)
      this.accentMesh = null;
      if (options.accentGeometry && options.accentMaterial) {
        this.accentMesh = new THREE.InstancedMesh(
          options.accentGeometry,
          options.accentMaterial,
          count,
        );
        this.accentMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      }

      this.posTree = new Array(count);
      this.posScatter = new Array(count);
      this.posCurr = new Array(count);
      this.rotTree = new Array(count);
      this.rotCurr = new Array(count);
      this.spinVel = new Array(count);
      this.baseScale = new Float32Array(count);
      this.currScale = new Float32Array(count);
      this.phase = new Float32Array(count);

      const colorTmp = new THREE.Color();
      const palette = options.colorVariations || null;

      for (let i = 0; i < count; i++) {
        const pTree = sampleTreePosition(options.layerMode, i, count);
        const pScatter = sampleScatterPosition(
          options.scatterMin,
          options.scatterMax,
        );

        this.posTree[i] = pTree;
        this.posScatter[i] = pScatter;
        this.posCurr[i] = pTree.clone();

        // Orient outward, tangent (for spiral silk sash), or organically tilted on the tree
        const outwardYaw = Math.atan2(pTree.x, pTree.z);
        if (options.layerMode === "sash") {
          this.rotTree[i] = new THREE.Euler(0.18, outwardYaw, -0.22);
        } else if (options.uprightOnTree) {
          this.rotTree[i] = new THREE.Euler(
            (Math.random() - 0.5) * options.treeTilt,
            outwardYaw + (Math.random() - 0.5) * 0.9,
            (Math.random() - 0.5) * options.treeTilt,
          );
        } else {
          this.rotTree[i] = new THREE.Euler(
            (Math.random() - 0.5) * options.treeTilt,
            outwardYaw + (Math.random() - 0.5) * 1.4,
            (Math.random() - 0.5) * options.treeTilt,
          );
        }
        this.rotCurr[i] = this.rotTree[i].clone();

        const spin = options.spinSpeed || 1.2;
        this.spinVel[i] = new THREE.Vector3(
          (Math.random() - 0.5) * spin,
          (Math.random() - 0.5) * spin,
          (Math.random() - 0.5) * spin,
        );

        // Scale slightly larger near bottom of tree, delicately smaller toward top
        const heightFactor =
          1.0 - ((pTree.y + CONFIG.tree.height / 2) / CONFIG.tree.height) * 0.3;
        const s =
          (options.minScale +
            Math.random() * (options.maxScale - options.minScale)) *
          heightFactor;
        this.baseScale[i] = s;
        this.currScale[i] = s;
        this.phase[i] = Math.random() * Math.PI * 2;

        if (palette) {
          const hex = palette[Math.floor(Math.random() * palette.length)];
          colorTmp.setHex(hex);
          this.mesh.setColorAt(i, colorTmp);
        }

        _dummy.position.copy(pTree);
        _dummy.rotation.copy(this.rotTree[i]);
        _dummy.scale.setScalar(s);
        _dummy.updateMatrix();
        this.mesh.setMatrixAt(i, _dummy.matrix);
        if (this.accentMesh) this.accentMesh.setMatrixAt(i, _dummy.matrix);
      }

      if (palette && this.mesh.instanceColor) {
        this.mesh.instanceColor.needsUpdate = true;
      }
      this.mesh.instanceMatrix.needsUpdate = true;
      ornamentGroup.add(this.mesh);
      if (this.accentMesh) {
        this.accentMesh.instanceMatrix.needsUpdate = true;
        ornamentGroup.add(this.accentMesh);
      }
    }

    update(dt, elapsed, mode, morph) {
      const isTree = mode === "TREE";
      const isFocus = mode === "FOCUS";
      const lerpScale = Math.min(1, dt * 4.0);

      // Smooth ease-out burst curve + helical spiral swirl envelope (peaks mid-explosion!)
      const smoothM = morph * morph * (3.0 - 2.0 * morph);
      const swirlEnv = Math.sin(Math.min(1, Math.max(0, morph)) * Math.PI);
      // Centrifugal outward burst overshoot right in the middle of the explosion
      const burstExpand = 1.0 + 0.24 * swirlEnv;

      for (let i = 0; i < this.count; i++) {
        const pT = this.posTree[i];
        const pS = this.posScatter[i];
        const ph = this.phase[i];

        // Subtle organic weightless floating drift once scattered
        const driftAmt = smoothM;
        const sx = pS.x + Math.sin(elapsed * 0.52 + ph) * 0.72 * driftAmt;
        const sy = pS.y + Math.cos(elapsed * 0.45 + ph * 1.3) * 0.78 * driftAmt;
        const sz = pS.z + Math.sin(elapsed * 0.42 + ph * 0.7) * 0.72 * driftAmt;

        const focusSpread = isFocus ? 1.22 : 1.0;
        const bx = THREE.MathUtils.lerp(pT.x, sx * focusSpread, smoothM);
        const by = THREE.MathUtils.lerp(pT.y, sy * focusSpread, smoothM);
        const bz = THREE.MathUtils.lerp(pT.z, sz * focusSpread, smoothM);

        // Helical Rotational Burst: particles whip in a golden spiral vortex as they explode outward!
        const swirlAngle = swirlEnv * (1.75 + (ph / (Math.PI * 2)) * 1.35);
        const cosA = Math.cos(swirlAngle);
        const sinA = Math.sin(swirlAngle);
        const rx = (bx * cosA - bz * sinA) * burstExpand;
        const rz = (bx * sinA + bz * cosA) * burstExpand;
        const ry = by + swirlEnv * Math.sin(ph * 2.0) * 1.1;

        this.posCurr[i].set(rx, ry, rz);

        const rot = this.rotCurr[i];
        if (isTree && morph < 0.08) {
          const rt = this.rotTree[i];
          rot.x = THREE.MathUtils.lerp(rot.x, rt.x, dt * 3.5);
          rot.y = THREE.MathUtils.lerp(rot.y, rt.y, dt * 3.5);
          rot.z = THREE.MathUtils.lerp(rot.z, rt.z, dt * 3.5);
        } else {
          // Faster kinetic tumble during the burst, settling into weightless calm rotation
          const burstSpinMult = 1.0 + swirlEnv * 3.4;
          const sv = this.spinVel[i];
          rot.x += sv.x * burstSpinMult * dt;
          rot.y += sv.y * burstSpinMult * dt;
          rot.z += sv.z * burstSpinMult * dt;
        }

        const targetScale = isFocus
          ? this.baseScale[i] * 0.72
          : this.baseScale[i];
        this.currScale[i] = THREE.MathUtils.lerp(
          this.currScale[i],
          targetScale,
          lerpScale,
        );

        _dummy.position.copy(this.posCurr[i]);
        _dummy.rotation.copy(rot);
        _dummy.scale.setScalar(this.currScale[i]);
        _dummy.updateMatrix();
        this.mesh.setMatrixAt(i, _dummy.matrix);
        if (this.accentMesh) this.accentMesh.setMatrixAt(i, _dummy.matrix);
      }

      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.accentMesh) this.accentMesh.instanceMatrix.needsUpdate = true;
    }
  }

  // Helper: safely convert & merge geometries with identical attributes
  function mergeParts(geometries) {
    // Keep shared vertices indexed when merging bows and bauble caps.
    for (const part of geometries) {
      if (!part.attributes.normal) part.computeVertexNormals();
      if (!part.index)
        part.setIndex(
          Array.from({ length: part.attributes.position.count }, (_, i) => i),
        );
      // Keep only position + normal so mismatched UV layouts never fail merge
      for (const key of Object.keys(part.attributes)) {
        if (key !== "position" && key !== "normal") {
          part.deleteAttribute(key);
        }
      }
    }
    const merged = mergeGeometries(geometries, false);
    geometries.forEach((g) => g.dispose());
    return merged;
  }

  /**
   * Builds Formal Luxury Gift Box geometries:
   *  - bodyGeo: stepped-lid gift box (base + slightly wider lid)
   *  - trimGeo: raised 3D cross-ribbons + central knot + 4 sculpted bow loops + 2 S-curved fluttering ribbon tails
   */
  function buildFormalGiftGeometries() {
    const base = new THREE.BoxGeometry(0.82, 0.68, 0.82);
    base.translate(0, -0.05, 0);

    const lid = new THREE.BoxGeometry(0.89, 0.17, 0.89);
    lid.translate(0, 0.34, 0);

    const bodyGeo = mergeParts([base, lid]);

    // Raised 3D metallic ribbon cross-bands hugging the box & lid
    const trimParts = [];
    const bandX = new THREE.BoxGeometry(0.925, 0.88, 0.115);
    bandX.translate(0, 0.015, 0);
    trimParts.push(bandX);

    const bandZ = new THREE.BoxGeometry(0.115, 0.88, 0.925);
    bandZ.translate(0, 0.015, 0);
    trimParts.push(bandZ);

    // Bow center knot
    const knot = new THREE.OctahedronGeometry(0.09, 0);
    knot.scale(1.15, 0.85, 1.15);
    knot.translate(0, 0.48, 0);
    trimParts.push(knot);

    // 4 sculpted 3D ribbon bow loops (lean segment counts for silky 60 FPS)
    for (let i = 0; i < 4; i++) {
      const angle = (i * Math.PI) / 2 + Math.PI / 4;
      const loop = new THREE.TorusGeometry(
        0.148,
        0.036,
        mobile ? 3 : 5,
        mobile ? 6 : 10,
      );
      loop.scale(1.25, 0.72, 0.62);
      loop.rotateZ(0.45);
      loop.translate(0.14, 0.54, 0);
      loop.rotateY(angle);
      trimParts.push(loop);
    }

    // 2 gracefully fluttering S-curved ribbon tails draping off the lid
    const tailCurve1 = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.03, 0.47, 0.02),
      new THREE.Vector3(0.24, 0.48, 0.16),
      new THREE.Vector3(0.46, 0.42, 0.28),
      new THREE.Vector3(0.55, 0.18, 0.34),
      new THREE.Vector3(0.62, -0.1, 0.25),
    ]);
    const tail1 = new THREE.TubeGeometry(
      tailCurve1,
      mobile ? 4 : 8,
      0.029,
      mobile ? 3 : 4,
      false,
    );
    trimParts.push(tail1);

    const tailCurve2 = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.03, 0.47, -0.02),
      new THREE.Vector3(-0.22, 0.49, 0.18),
      new THREE.Vector3(-0.44, 0.41, 0.32),
      new THREE.Vector3(-0.54, 0.14, 0.26),
      new THREE.Vector3(-0.48, -0.14, 0.36),
    ]);
    const tail2 = new THREE.TubeGeometry(
      tailCurve2,
      mobile ? 4 : 8,
      0.027,
      mobile ? 3 : 4,
      false,
    );
    trimParts.push(tail2);

    const trimGeo = mergeParts(trimParts);
    return { bodyGeo, trimGeo };
  }

  /**
   * Builds Boutique Bauble Crown Cap + Hanging Ring geometry
   */
  function buildBaubleCapGeometry() {
    const collar = new THREE.CylinderGeometry(0.1, 0.135, 0.13, 8);
    collar.translate(0, 0.46, 0);

    const ring = new THREE.TorusGeometry(
      0.068,
      0.017,
      mobile ? 3 : 5,
      mobile ? 6 : 10,
    );
    ring.translate(0, 0.56, 0);

    return mergeParts([collar, ring]);
  }

  /**
   * Builds Curved Satin Silk Ribbon Sash Segment (飘带丝绸片)
   */
  function buildSilkSashGeometry() {
    const geo = new THREE.PlaneGeometry(1.32, 0.28, 6, 1);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      // Gentle flowing S-curve wave + subtle curl along the ribbon width
      const z = Math.sin(x * 3.0) * 0.14 + Math.cos(y * 6.0) * 0.03;
      const yWave = y + Math.cos(x * 2.4) * 0.06;
      pos.setXYZ(i, x, yWave, z);
    }
    geo.computeVertexNormals();
    return geo;
  }

  function createTreeOrnaments() {
    const { bodyGeo: giftBodyGeo, trimGeo: giftTrimGeo } =
      buildFormalGiftGeometries();
    const baubleCapGeo = buildBaubleCapGeometry();
    const silkSashGeo = buildSilkSashGeometry();

    // Shared gleaming brushed champagne-gold ribbon/cap material
    const goldTrimMat = new THREE.MeshStandardMaterial({
      color: 0xf9dc8a,
      metalness: 0.96,
      roughness: 0.16,
      envMapIntensity: 1.75,
      emissive: 0x452d05,
      emissiveIntensity: 0.22,
    });

    // Shared crimson velvet ribbon material (for golden gift boxes)
    const crimsonTrimMat = new THREE.MeshPhysicalMaterial({
      color: 0xb50e1c,
      metalness: 0.22,
      roughness: 0.34,
      clearcoat: 0.65,
      clearcoatRoughness: 0.2,
      emissive: 0x3b0408,
      emissiveIntensity: 0.35,
    });

    // 1. Matte Deep Forest Green Foliage Cubes (哑光松绿主体，构筑饱满沉稳树身)
    const matteCubeGeo = new THREE.BoxGeometry(0.84, 0.84, 0.84);
    const matteGreenMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: giftRibbonTexture,
      metalness: 0.06,
      roughness: 0.88,
      envMapIntensity: 0.42,
      emissive: 0x072413,
      emissiveIntensity: 0.42,
    });
    instancedSystems.push(
      new InstancedOrnamentBatch(
        matteCubeGeo,
        matteGreenMat,
        CONFIG.tree.foliageCount,
        {
          layerMode: "foliage",
          minScale: 0.56,
          maxScale: 1.08,
          treeTilt: 0.85,
          spinSpeed: 0.95,
          scatterMin: 7,
          scatterMax: 38,
          colorVariations: [0xffffff, 0xe2f2e7, 0xcbe3d3, 0xf2faf5, 0xb8d6c2],
        },
      ),
    );

    // 2. Formal Emerald Velvet Luxury Gifts with 3D Gold Ribbons, Bows & Streamers
    const emeraldGiftMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.1,
      roughness: 0.78,
      envMapIntensity: 0.65,
      emissive: 0x062111,
      emissiveIntensity: 0.35,
    });
    instancedSystems.push(
      new InstancedOrnamentBatch(
        giftBodyGeo,
        emeraldGiftMat,
        CONFIG.tree.emeraldGiftCount,
        {
          layerMode: "ornament",
          accentGeometry: giftTrimGeo,
          accentMaterial: goldTrimMat,
          uprightOnTree: true,
          minScale: 0.62,
          maxScale: 1.05,
          treeTilt: 0.28,
          spinSpeed: 1.05,
          scatterMin: 8,
          scatterMax: 36,
          colorVariations: [0x144f2c, 0x1a5e36, 0x0f3d21, 0x1e693c],
        },
      ),
    );

    // 3. Formal Crimson Velvet Luxury Gifts with 3D Gold Ribbons, Bows & Streamers
    const crimsonGiftMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0.16,
      roughness: 0.42,
      clearcoat: 0.55,
      clearcoatRoughness: 0.18,
      envMapIntensity: 1.1,
      emissive: 0x380408,
      emissiveIntensity: 0.35,
    });
    instancedSystems.push(
      new InstancedOrnamentBatch(
        giftBodyGeo,
        crimsonGiftMat,
        CONFIG.tree.crimsonGiftCount,
        {
          layerMode: "ornament",
          accentGeometry: giftTrimGeo,
          accentMaterial: goldTrimMat,
          uprightOnTree: true,
          minScale: 0.6,
          maxScale: 1.02,
          treeTilt: 0.26,
          spinSpeed: 1.1,
          scatterMin: 8,
          scatterMax: 35,
          colorVariations: [0x9e0c18, 0xb51220, 0x870913],
        },
      ),
    );

    // 4. Formal Brushed Champagne Gold Gifts with 3D Crimson Satin Bows & Streamers
    const goldGiftMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.94,
      roughness: 0.22,
      envMapIntensity: 1.45,
      emissive: 0x332204,
      emissiveIntensity: 0.16,
    });
    instancedSystems.push(
      new InstancedOrnamentBatch(
        giftBodyGeo,
        goldGiftMat,
        CONFIG.tree.goldGiftCount,
        {
          layerMode: "ornament",
          accentGeometry: giftTrimGeo,
          accentMaterial: crimsonTrimMat,
          uprightOnTree: true,
          minScale: 0.56,
          maxScale: 0.94,
          treeTilt: 0.28,
          spinSpeed: 1.15,
          scatterMin: 8,
          scatterMax: 36,
          colorVariations: [0xf7d682, 0xe7bc5b, 0xffdf94, 0xd8a848],
        },
      ),
    );

    // 5. Mirror-Polished Champagne Gold Baubles with Crown Caps (金属金圣诞球)
    const sphereGeo = new THREE.SphereGeometry(
      0.45,
      mobile ? 9 : 16,
      mobile ? 7 : 14,
    );
    const goldSphereMat = new THREE.MeshPhysicalMaterial({
      color: CONFIG.colors.warmGold,
      metalness: 0.98,
      roughness: 0.12,
      clearcoat: 0.5,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1.55,
      emissive: 0x3b2705,
      emissiveIntensity: 0.15,
    });
    instancedSystems.push(
      new InstancedOrnamentBatch(
        sphereGeo,
        goldSphereMat,
        CONFIG.tree.goldSphereCount,
        {
          layerMode: "ornament",
          accentGeometry: baubleCapGeo,
          accentMaterial: goldTrimMat,
          uprightOnTree: true,
          minScale: 0.44,
          maxScale: 0.94,
          treeTilt: 0.22,
          spinSpeed: 1.1,
          scatterMin: 7,
          scatterMax: 38,
          colorVariations: [0xffe08a, 0xf2c866, 0xfff0be, 0xdcb04c],
        },
      ),
    );

    // 6. Lacquered Ruby Christmas Red Baubles with Metallic Gold Crown Caps (圣诞红釉面球)
    const redSphereMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0.28,
      roughness: 0.15,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.55,
      emissive: CONFIG.colors.crimsonGlow,
      emissiveIntensity: 0.45,
    });
    instancedSystems.push(
      new InstancedOrnamentBatch(
        sphereGeo,
        redSphereMat,
        CONFIG.tree.redSphereCount,
        {
          layerMode: "ornament",
          accentGeometry: baubleCapGeo,
          accentMaterial: goldTrimMat,
          uprightOnTree: true,
          minScale: 0.52,
          maxScale: 1.02,
          treeTilt: 0.22,
          spinSpeed: 1.1,
          scatterMin: 8,
          scatterMax: 35,
          colorVariations: [0xb80e1c, 0x990a15, 0xc91a24, 0x8a0812],
        },
      ),
    );

    // 7. Sculpted Red & Ivory Candy Canes (圣诞糖果棍)
    const caneCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.78, 0),
      new THREE.Vector3(0, 0.28, 0),
      new THREE.Vector3(0.06, 0.56, 0),
      new THREE.Vector3(0.28, 0.66, 0),
      new THREE.Vector3(0.46, 0.5, 0),
      new THREE.Vector3(0.44, 0.3, 0),
    ]);
    const caneGeo = new THREE.TubeGeometry(
      caneCurve,
      mobile ? 16 : 26,
      0.095,
      mobile ? 6 : 10,
      false,
    );
    const caneMat = new THREE.MeshPhysicalMaterial({
      map: caneTexture,
      roughness: 0.25,
      metalness: 0.06,
      clearcoat: 0.85,
      clearcoatRoughness: 0.15,
    });
    instancedSystems.push(
      new InstancedOrnamentBatch(caneGeo, caneMat, CONFIG.tree.candyCaneCount, {
        layerMode: "ornament",
        minScale: 0.68,
        maxScale: 1.12,
        treeTilt: 0.55,
        spinSpeed: 1.35,
        scatterMin: 9,
        scatterMax: 34,
      }),
    );

    // 8. Flowing Champagne-Gold Silk Ribbon Sash Wrapping the Tree (环绕树身的流动金色飘带)
    const silkSashMat = new THREE.MeshPhysicalMaterial({
      color: 0xf7d889,
      metalness: 0.88,
      roughness: 0.24,
      clearcoat: 0.4,
      side: THREE.DoubleSide,
      envMapIntensity: 1.6,
      emissive: 0x4f3508,
      emissiveIntensity: 0.26,
    });
    instancedSystems.push(
      new InstancedOrnamentBatch(
        silkSashGeo,
        silkSashMat,
        CONFIG.tree.sashRibbonCount,
        {
          layerMode: "sash",
          minScale: 0.78,
          maxScale: 1.18,
          treeTilt: 0.1,
          spinSpeed: 0.85,
          scatterMin: 8,
          scatterMax: 36,
          colorVariations: [0xffe094, 0xe8bc5b, 0xfff0c4, 0xdca944],
        },
      ),
    );
  }

  // SCULPTED BETHLEHEM STAR TOPPER (树顶八芒金星)
  function createStarTopper() {
    starGroup = new THREE.Group();
    starGroup.position.set(0, CONFIG.tree.height / 2 + 1.45, 0);

    // Extruded 5-point crisp star with beveled faces
    const shape = new THREE.Shape();
    const points = 5;
    const outerR = 1.45;
    const innerR = 0.58;
    for (let i = 0; i < points * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i * Math.PI) / points + Math.PI / 2;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();

    const starGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.26,
      bevelEnabled: true,
      bevelThickness: 0.18,
      bevelSize: 0.12,
      bevelSegments: 2,
    });
    starGeo.center();

    const starMat = new THREE.MeshStandardMaterial({
      color: 0xfff0b8,
      emissive: 0xffc14a,
      emissiveIntensity: 1.45,
      metalness: 0.95,
      roughness: 0.08,
    });

    const mainStar = new THREE.Mesh(starGeo, starMat);
    starGroup.add(mainStar);

    // Crossed smaller radiant octahedron spikes for 3D volumetric brilliance
    const spikeGeo = new THREE.OctahedronGeometry(0.85, 0);
    const spikeMat = new THREE.MeshBasicMaterial({
      color: 0xfff6d6,
      transparent: true,
      opacity: 0.85,
    });
    const coreSpike = new THREE.Mesh(spikeGeo, spikeMat);
    coreSpike.scale.set(0.35, 2.3, 0.35);
    starGroup.add(coreSpike);

    const hSpike = coreSpike.clone();
    hSpike.rotation.z = Math.PI / 2;
    hSpike.scale.set(0.28, 1.85, 0.28);
    starGroup.add(hSpike);

    // Delicate golden halo ring around the star
    const haloRingGeo = new THREE.TorusGeometry(1.75, 0.028, 12, 64);
    const haloRingMat = new THREE.MeshBasicMaterial({
      color: 0xffdf8d,
      transparent: true,
      opacity: 0.65,
    });
    const haloRing = new THREE.Mesh(haloRingGeo, haloRingMat);
    starGroup.add(haloRing);

    // Warm star point light illuminating the crown of the tree
    const starLight = new THREE.PointLight(0xffd470, 26, 22, 1.8);
    starGroup.add(starLight);

    mainGroup.add(starGroup);
  }

  // GROUND LUXURY LIGHT POOL (底部柔光倒影光晕)
  function createFloorHalo() {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext("2d");
    const grad = ctx.createRadialGradient(256, 256, 8, 256, 256, 250);
    grad.addColorStop(0.0, "rgba(255, 214, 122, 0.28)");
    grad.addColorStop(0.32, "rgba(186, 134, 48, 0.14)");
    grad.addColorStop(0.65, "rgba(14, 52, 28, 0.08)");
    grad.addColorStop(1.0, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    const tex = new THREE.CanvasTexture(canvas);
    const geo = new THREE.PlaneGeometry(28, 28);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    floorHalo = new THREE.Mesh(geo, mat);
    floorHalo.rotation.x = -Math.PI / 2;
    floorHalo.position.y = -CONFIG.tree.height / 2 - 0.6;
    mainGroup.add(floorHalo);
  }

  // GPU SHADER BOKEH & VOLUMETRIC FLOATING NEBULA PARTICLES
  function createBokehShaderMaterial(baseSize, opacityScale, options = {}) {
    const isMist = !!options.isMist;
    const maxPtSize = options.maxPointSize || 76.0;
    const scatterSizeMult = options.scatterSizeMult || 1.55;
    const scatterAlphaMult = options.scatterAlphaMult || 1.35;

    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uMorph: { value: 0 }, // 0 = TREE, 1 = SCATTER/FOCUS
        uFocusDim: { value: 1.0 },
        uPixelRatio: { value: ratio() },
        uBaseSize: { value: baseSize },
        uOpacityScale: { value: opacityScale },
        uIsMist: { value: isMist ? 1.0 : 0.0 },
        uMaxPtSize: { value: maxPtSize },
        uScatterSizeMult: { value: scatterSizeMult },
        uScatterAlphaMult: { value: scatterAlphaMult },
      },
      vertexShader: `
                    attribute vec3 aScatterPos;
                    attribute float aSize;
                    attribute float aPhase;
                    attribute vec3 aColor;

                    uniform float uTime;
                    uniform float uMorph;
                    uniform float uPixelRatio;
                    uniform float uBaseSize;
                    uniform float uMaxPtSize;
                    uniform float uScatterSizeMult;

                    varying vec3 vColor;
                    varying float vTwinkle;
                    varying float vMorph;

                    void main() {
                        vColor = aColor;

                        // Smooth ease-in-out morph between Tree & Scatter
                        float m = uMorph * uMorph * (3.0 - 2.0 * uMorph);
                        vMorph = m;

                        // Gentle orbital nebula drift in both Tree & Scatter
                        float driftAmp = mix(0.45, 1.45, m);
                        vec3 targetScatter = aScatterPos + vec3(
                            sin(uTime * 0.35 + aPhase) * driftAmp,
                            cos(uTime * 0.28 + aPhase * 1.3) * driftAmp * 1.1,
                            sin(uTime * 0.32 + aPhase * 0.7) * driftAmp
                        );

                        vec3 treeDrift = position + vec3(
                            sin(uTime * 0.4 + aPhase) * 0.28,
                            cos(uTime * 0.32 + aPhase * 1.1) * 0.35,
                            sin(uTime * 0.36 + aPhase * 0.8) * 0.28
                        );

                        vec3 pos = mix(treeDrift, targetScatter, m);

                        // Synchronized Helical Rotational Burst for fairy lights, stardust & nebula!
                        float swirlEnv = sin(clamp(uMorph, 0.0, 1.0) * 3.14159265);
                        float swirlAngle = swirlEnv * (1.85 + mod(aPhase, 1.4));
                        float cA = cos(swirlAngle);
                        float sA = sin(swirlAngle);
                        float expand = 1.0 + 0.25 * swirlEnv;
                        pos.xz = vec2(pos.x * cA - pos.z * sA, pos.x * sA + pos.z * cA) * expand;
                        pos.y += swirlEnv * sin(aPhase * 2.0) * 1.25;

                        // Gentle shimmering pulse
                        vTwinkle = 0.62 + 0.38 * sin(uTime * (1.8 + mod(aPhase, 2.0)) + aPhase * 5.0);

                        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
                        gl_Position = projectionMatrix * mvPosition;
                        float scatterBoost = mix(1.0, uScatterSizeMult, m);
                        float ptSize = (uBaseSize * scatterBoost * aSize * (0.85 + 0.3 * vTwinkle) * uPixelRatio) * (38.0 / max(5.0, -mvPosition.z));
                        gl_PointSize = min(ptSize, uMaxPtSize);
                    }
                `,
      fragmentShader: `
                    uniform float uOpacityScale;
                    uniform float uFocusDim;
                    uniform float uIsMist;
                    uniform float uScatterAlphaMult;

                    varying vec3 vColor;
                    varying float vTwinkle;
                    varying float vMorph;

                    void main() {
                        vec2 uv = gl_PointCoord - vec2(0.5);
                        float d = length(uv);
                        if (d > 0.49) discard;

                        // Strictly zero-at-boundary circular falloff (zero square edge artifacts)
                        float edge = smoothstep(0.49, 0.0, d);
                        float alpha;
                        vec3 col = vColor;

                        if (uIsMist > 0.5) {
                            // Ultra-soft volumetric nebula cloud puff
                            float cloud = pow(edge, 2.1);
                            alpha = cloud * (0.75 + 0.25 * vTwinkle) * uOpacityScale * mix(0.85, uScatterAlphaMult, vMorph) * uFocusDim;
                        } else {
                            // Crisp twinkling star core + dreamy bokeh halo
                            float halo = pow(edge, 2.6);
                            float core = pow(edge, 7.0);
                            col = mix(vColor, vec3(1.0, 0.98, 0.92), core * 0.55);
                            alpha = (halo * 0.72 + core * 0.95) * vTwinkle * uOpacityScale * mix(1.0, uScatterAlphaMult, vMorph) * uFocusDim;
                        }

                        // Output pure RGB + single-pass alpha (no double-dimming with AdditiveBlending!)
                        gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
                    }
                `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
  }

  function createFairyGarland() {
    const count = CONFIG.tree.garlandLights;
    const H = CONFIG.tree.height;
    const R = CONFIG.tree.baseRadius;
    const halfH = H / 2;

    const positions = new Float32Array(count * 3);
    const scatterPos = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const colors = new Float32Array(count * 3);

    const warmPalette = [
      new THREE.Color(0xfff1c4),
      new THREE.Color(0xffd271),
      new THREE.Color(0xffbe55),
      new THREE.Color(0xffefcf),
    ];

    // Double helical warm fairy-light ribbon winding up the tree
    for (let i = 0; i < count; i++) {
      const strand = i % 2;
      const u = i / count;
      // Slightly fuller spacing along bottom where circumference is wider
      const t = 1.0 - Math.pow(1.0 - u, 0.68);
      const y = t * H - halfH;
      const r =
        (R * Math.pow(1.0 - t, 0.94) + 0.45) *
        (0.98 + 0.08 * Math.sin(t * CONFIG.tree.tiers * Math.PI * 2));
      const turns = 7.5;
      const angle = t * turns * Math.PI * 2 + strand * Math.PI;

      positions[i * 3] = Math.cos(angle) * r;
      positions[i * 3 + 1] = y + (Math.random() - 0.5) * 0.25;
      positions[i * 3 + 2] = Math.sin(angle) * r;

      const sp = sampleScatterPosition(11, 27);
      scatterPos[i * 3] = sp.x;
      scatterPos[i * 3 + 1] = sp.y;
      scatterPos[i * 3 + 2] = sp.z;

      sizes[i] = 0.8 + Math.random() * 1.1;
      phases[i] = Math.random() * Math.PI * 2;

      const c = warmPalette[Math.floor(Math.random() * warmPalette.length)];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("aScatterPos", new THREE.BufferAttribute(scatterPos, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
    geo.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));

    const mat = createBokehShaderMaterial(14.5, 0.85, {
      scatterSizeMult: 1.45,
      scatterAlphaMult: 1.15,
      maxPointSize: 54.0,
    });
    garlandSystem = new THREE.Points(geo, mat);
    mainGroup.add(garlandSystem);
  }

  function createGoldenStardust() {
    const count = CONFIG.tree.stardustCount;
    const H = CONFIG.tree.height;
    const R = CONFIG.tree.baseRadius;

    const positions = new Float32Array(count * 3);
    const scatterPos = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const colors = new Float32Array(count * 3);

    const palette = [
      new THREE.Color(0xffe8a8),
      new THREE.Color(0xf4c76b),
      new THREE.Color(0xfff6dd),
      new THREE.Color(0xd99b38),
    ];

    for (let i = 0; i < count; i++) {
      // In TREE mode: dreamy outer golden aura drifting gently around the tree
      const t = Math.random();
      const y = (t - 0.5) * (H + 8);
      const auraR = R * (1.0 - t * 0.65) + 2.5 + Math.random() * 14.0;
      const a = Math.random() * Math.PI * 2;

      positions[i * 3] = Math.cos(a) * auraR;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = Math.sin(a) * auraR;

      // In SCATTER mode: wide 360° cosmic starfield enveloping the viewer
      const sp = sampleScatterPosition(6, 46);
      scatterPos[i * 3] = sp.x;
      scatterPos[i * 3 + 1] = sp.y;
      scatterPos[i * 3 + 2] = sp.z;

      sizes[i] = 0.35 + Math.random() * 0.95;
      phases[i] = Math.random() * Math.PI * 2;

      const c = palette[Math.floor(Math.random() * palette.length)];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("aScatterPos", new THREE.BufferAttribute(scatterPos, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
    geo.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));

    const mat = createBokehShaderMaterial(11.5, 0.72, {
      scatterSizeMult: 1.6,
      scatterAlphaMult: 1.4,
      maxPointSize: 44.0,
    });
    stardustSystem = new THREE.Points(geo, mat);
    mainGroup.add(stardustSystem);
  }

  /**
   * Volumetric Floating Nebula Cloud Layer (柔焦流动星云云雾层)
   * Creates luminous golden-amber, deep cosmic emerald, and warm rose-gold nebula bands
   * gently spiraling around the tree and wrapping 360° around the viewer in Scatter mode.
   */
  function createNebulaMist() {
    const count = CONFIG.tree.nebulaMistCount;
    const H = CONFIG.tree.height;
    const R = CONFIG.tree.baseRadius;

    const positions = new Float32Array(count * 3);
    const scatterPos = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const colors = new Float32Array(count * 3);

    const nebulaPalette = [
      new THREE.Color(0xd9a13b), // Warm champagne gold nebula
      new THREE.Color(0x9c651c), // Deep amber dust
      new THREE.Color(0x165e3b), // Cosmic emerald veil
      new THREE.Color(0x8f2431), // Subtle burgundy-rose glow
      new THREE.Color(0xf2c974), // Bright starlight mist
    ];

    for (let i = 0; i < count; i++) {
      // In TREE mode: sweeping spiral nebula ribbon enveloping the silhouette
      const arm = i % 2;
      const u = i / count;
      const y = (u - 0.5) * (H + 9);
      const spiralAngle =
        u * 3.2 * Math.PI * 2 + arm * Math.PI + (Math.random() - 0.5) * 1.1;
      const baseDist = R * (1.15 - u * 0.5) + 3.2 + Math.random() * 12.0;

      positions[i * 3] = Math.cos(spiralAngle) * baseDist;
      positions[i * 3 + 1] = y + (Math.random() - 0.5) * 3.0;
      positions[i * 3 + 2] = Math.sin(spiralAngle) * baseDist;

      // In SCATTER mode: sweeping 360° tilted Milky Way nebula clouds surrounding the camera
      const sArm = i % 3;
      const sU = Math.random();
      const sR = 9 + Math.pow(sU, 0.7) * 36;
      const sAngle =
        sU * 4.5 + sArm * ((Math.PI * 2) / 3) + (Math.random() - 0.5) * 1.3;
      const sTiltY = Math.sin(sAngle) * sR * 0.28 + (Math.random() - 0.5) * 12;

      scatterPos[i * 3] = Math.cos(sAngle) * sR;
      scatterPos[i * 3 + 1] = sTiltY;
      scatterPos[i * 3 + 2] = Math.sin(sAngle) * sR;

      sizes[i] = 0.8 + Math.random() * 1.35;
      phases[i] = Math.random() * Math.PI * 2;

      const c = nebulaPalette[Math.floor(Math.random() * nebulaPalette.length)];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("aScatterPos", new THREE.BufferAttribute(scatterPos, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
    geo.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));

    const mat = createBokehShaderMaterial(58.0, 0.18, {
      isMist: true,
      scatterSizeMult: 1.4,
      scatterAlphaMult: 1.55,
      maxPointSize: 118.0,
    });
    nebulaMistSystem = new THREE.Points(geo, mat);
    mainGroup.add(nebulaMistSystem);
  }

  // HAUTE-COUTURE SCATTER AMBIANCE (高定四角菱钻星芒)
  // Emerges gracefully when bursting into Scatter, collapses cleanly in Tree
  function buildCoutureStarGeometry() {
    // Sleek elongated Cartier/Dior haute-joaillerie 4-point faceted diamond star
    const vSpike = new THREE.OctahedronGeometry(0.55, 0);
    vSpike.scale(0.16, 1.55, 0.14);

    const hSpike = new THREE.OctahedronGeometry(0.55, 0);
    hSpike.scale(1.12, 0.15, 0.14);

    const core = new THREE.OctahedronGeometry(0.16, 0);
    core.scale(1.0, 1.0, 0.55);

    return mergeParts([vSpike, hSpike, core]);
  }

  function createScatterAmbiance() {
    const root = new THREE.Group();
    mainGroup.add(root);

    // 48 Elongated 4-Point Couture Starbursts (高定四角星芒)
    const starCount = 48;
    const starGeo = buildCoutureStarGeometry();
    const starMat = new THREE.MeshStandardMaterial({
      color: 0xfff0be,
      metalness: 0.96,
      roughness: 0.1,
      envMapIntensity: 1.9,
      emissive: 0xd9a13b,
      emissiveIntensity: 0.72,
      transparent: true,
      opacity: 0,
    });
    const starMesh = new THREE.InstancedMesh(starGeo, starMat, starCount);
    const starData = [];
    for (let i = 0; i < starCount; i++) {
      const r = 11 + Math.random() * 27;
      const theta = Math.random() * Math.PI * 2;
      const y = (Math.random() - 0.5) * 24;
      starData.push({
        basePos: new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r),
        rot: new THREE.Euler(
          Math.random() * 0.4,
          Math.random() * Math.PI,
          Math.random() * 0.4,
        ),
        scale: 0.48 + Math.random() * 0.75,
        phase: Math.random() * Math.PI * 2,
        speed: 0.35 + Math.random() * 0.6,
      });
    }
    root.add(starMesh);

    scatterAmbiance = {
      root,
      update(dt, elapsed, morph, isFocus) {
        const smoothM = morph * morph * (3.0 - 2.0 * morph);
        const vis = smoothM;
        root.visible = vis > 0.01;
        if (!root.visible) return;

        const focusFade = isFocus ? 0.45 : 1.0;
        const spreadScale = 0.25 + 0.75 * vis;

        // Couture 4-point starbursts twinkle softly in outer space
        starMat.opacity = vis * 0.92 * focusFade;
        for (let i = 0; i < starCount; i++) {
          const d = starData[i];
          const pulse = 0.78 + 0.32 * Math.sin(elapsed * 2.1 + d.phase);
          _dummy.position.set(
            d.basePos.x * spreadScale +
              Math.sin(elapsed * 0.35 + d.phase) * 0.9,
            d.basePos.y * spreadScale + Math.cos(elapsed * 0.3 + d.phase) * 1.1,
            d.basePos.z * spreadScale +
              Math.sin(elapsed * 0.32 + d.phase * 1.4) * 0.9,
          );
          d.rot.y += d.speed * dt;
          _dummy.rotation.copy(d.rot);
          _dummy.scale.setScalar(d.scale * pulse * vis);
          _dummy.updateMatrix();
          starMesh.setMatrixAt(i, _dummy.matrix);
        }
        starMesh.instanceMatrix.needsUpdate = true;
      },
    };
  }

  // PHOTO CLOUD & LUXURY GALLERY FRAMES (Aspect-Ratio Preserved + Base64 Ready)
  class PhotoCard {
    constructor(
      texture,
      title,
      aspect = 1.0,
      index = 0,
      total = 6,
      isPlaceholder = false,
    ) {
      this.title = title || "Holiday Memory";
      this.isPlaceholder = isPlaceholder;

      // Clamp aspect ratio gracefully so extreme panoramas still look curated
      const clampedAspect = THREE.MathUtils.clamp(aspect, 0.65, 1.55);
      const maxDim = 1.55;
      const photoW = clampedAspect >= 1 ? maxDim : maxDim * clampedAspect;
      const photoH = clampedAspect >= 1 ? maxDim / clampedAspect : maxDim;
      const border = 0.14;

      this.group = new THREE.Group();
      this.group.userData.photoCard = this;
      this.texture = texture;

      // 1. Beveled brushed champagne-gold frame
      const frameGeo = new THREE.BoxGeometry(
        photoW + border * 2,
        photoH + border * 2,
        0.08,
      );
      const frameMat = new THREE.MeshStandardMaterial({
        color: 0xe8c067,
        metalness: 0.94,
        roughness: 0.22,
        envMapIntensity: 1.5,
        emissive: 0x3b2605,
        emissiveIntensity: 0.22,
      });
      const frameMesh = new THREE.Mesh(frameGeo, frameMat);
      this.group.add(frameMesh);

      // 2. Subtle dark velvet inner mat
      const matGeo = new THREE.PlaneGeometry(photoW + 0.06, photoH + 0.06);
      const matBack = new THREE.MeshBasicMaterial({ color: 0x0b0a08 });
      const matMesh = new THREE.Mesh(matGeo, matBack);
      matMesh.position.z = 0.042;
      this.group.add(matMesh);

      // 3. The Photo Canvas (Tone-mapped cleanly with MeshBasicMaterial so colors stay true)
      const photoGeo = new THREE.PlaneGeometry(photoW, photoH);
      const photoMat = new THREE.MeshBasicMaterial({
        map: texture,
        toneMapped: false,
      });
      const photoMesh = new THREE.Mesh(photoGeo, photoMat);
      photoMesh.position.z = 0.046;
      photoMesh.userData.photoCard = this;
      this.photoMaterial = photoMat;
      this.group.add(photoMesh);

      // 4. Elegant engraved gold backplate (visible when tumbling in Scatter!)
      const backGeo = new THREE.PlaneGeometry(photoW, photoH);
      const backMat = new THREE.MeshStandardMaterial({
        color: 0x0d2617,
        metalness: 0.35,
        roughness: 0.65,
      });
      const backMesh = new THREE.Mesh(backGeo, backMat);
      backMesh.position.z = -0.042;
      backMesh.rotation.y = Math.PI;
      this.group.add(backMesh);

      this.baseScale = 0.85;
      this.group.scale.setScalar(this.baseScale);

      this.posTree = new THREE.Vector3();
      this.posScatter = new THREE.Vector3();
      this.spinSpeed = new THREE.Vector3(
        (Math.random() - 0.5) * 0.26,
        (Math.random() - 0.5) * 0.32,
        (Math.random() - 0.5) * 0.18,
      );
      this.phase = Math.random() * Math.PI * 2;

      this.assignLayout(index, total);
      this.group.position.copy(this.posTree);
      this.group.rotation.y = this.outwardYaw;
      photoGroup.add(this.group);
    }

    assignLayout(index, total) {
      const H = CONFIG.tree.height;
      const R = CONFIG.tree.baseRadius;
      const halfH = H / 2;

      // Evenly spiral photos from lower skirt (14%) up to upper crown (82%)
      const frac = (index + 0.5) / Math.max(1, total);
      const t = 0.12 + frac * 0.7;
      const y = t * H - halfH;
      const r = R * Math.pow(1.0 - t, 0.94) + 1.05;
      const angle = index * 2.399963 + 0.6;

      this.posTree.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
      this.outwardYaw = Math.atan2(this.posTree.x, this.posTree.z);

      // Curated 360° surround gallery ring in Scatter (feels immersive around the viewer)
      const scatterAngle = (index / Math.max(1, total)) * Math.PI * 2 + 0.25;
      const scatterR = 11.0 + (index % 3) * 4.5;
      const scatterY = Math.sin(index * 1.9) * 5.5;
      this.posScatter.set(
        Math.cos(scatterAngle) * scatterR,
        scatterY,
        Math.sin(scatterAngle) * scatterR,
      );
    }

    update(dt, elapsed, mode, focusTarget, morph = 0) {
      const isFocused = mode === "FOCUS" && focusTarget === this;

      if (!isFocused) this.worldFocus = null;
      if (this.group.renderOrder !== (isFocused ? 10 : 0)) {
        this.group.renderOrder = isFocused ? 10 : 0;
        this.group.children.forEach((mesh, index) => {
          mesh.renderOrder = isFocused ? index : 0;
          mesh.material.depthFunc = isFocused
            ? THREE.AlwaysDepth
            : THREE.LessEqualDepth;
        });
      }
      if (isFocused) {
        // Place cleanly dead-center directly in front of the camera lens (with breathing room above dock)
        // Interpolate in world space so a turning tree cannot drag the text sideways.
        const focusDist = 7;
        if (!this.worldFocus)
          this.worldFocus = this.group.getWorldPosition(new THREE.Vector3());
        _vecA.set(
          camera.position.x,
          camera.position.y + 0.12,
          camera.position.z - focusDist,
        );
        this.worldFocus.lerp(_vecA, Math.min(1, dt * 6));
        _matInv.copy(mainGroup.matrixWorld).invert();
        this.group.position.copy(this.worldFocus).applyMatrix4(_matInv);

        // EXACT front-facing upright orientation:
        // Target world quaternion = camera.quaternion (+Z faces straight at viewer, +Y straight up)
        mainGroup.getWorldQuaternion(_quatParent).invert();
        _quatTarget.copy(_quatParent).multiply(camera.quaternion);
        this.group.quaternion.slerp(_quatTarget, Math.min(1, dt * 7.5));

        const targetScale =
          (Math.min(2.22, camera.aspect * 3.83) * focusDist) / 11.2;
        const s = THREE.MathUtils.lerp(
          this.group.scale.x,
          targetScale,
          Math.min(1, dt * 5.2),
        );
        this.group.scale.setScalar(s);
      } else if (mode === "TREE") {
        // Swirl smoothly back into place along the golden vortex
        const swirlEnv = Math.sin(Math.min(1, Math.max(0, morph)) * Math.PI);
        const sa = swirlEnv * 1.6;
        const ca = Math.cos(sa),
          sA = Math.sin(sa);
        _vecA.set(
          this.posTree.x * ca - this.posTree.z * sA,
          this.posTree.y,
          this.posTree.x * sA + this.posTree.z * ca,
        );
        this.group.position.lerp(_vecA, Math.min(1, dt * 3.5));
        this.group.rotation.x = THREE.MathUtils.lerp(
          this.group.rotation.x,
          -0.14,
          Math.min(1, dt * 3.2),
        );
        this.group.rotation.y = THREE.MathUtils.lerp(
          this.group.rotation.y,
          this.outwardYaw,
          Math.min(1, dt * 3.2),
        );
        this.group.rotation.z = THREE.MathUtils.lerp(
          this.group.rotation.z,
          0,
          Math.min(1, dt * 3.2),
        );

        const s = THREE.MathUtils.lerp(
          this.group.scale.x,
          this.baseScale,
          Math.min(1, dt * 3.8),
        );
        this.group.scale.setScalar(s);
      } else {
        // SCATTER or background during FOCUS — whirl outward in sync with the spiral burst!
        const smoothM = morph * morph * (3.0 - 2.0 * morph);
        const swirlEnv = Math.sin(Math.min(1, Math.max(0, morph)) * Math.PI);
        const expand = 1.0 + 0.2 * swirlEnv;
        const sa = swirlEnv * (1.7 + (this.phase / (Math.PI * 2)) * 1.1);
        const ca = Math.cos(sa),
          sA = Math.sin(sa);

        const sx =
          this.posScatter.x + Math.sin(elapsed * 0.5 + this.phase) * 0.8;
        const sy =
          this.posScatter.y + Math.cos(elapsed * 0.45 + this.phase) * 0.9;
        const sz =
          this.posScatter.z + Math.sin(elapsed * 0.4 + this.phase * 1.2) * 0.8;
        const spread = mode === "FOCUS" ? 1.3 : 1.0;

        const bx = THREE.MathUtils.lerp(this.posTree.x, sx * spread, smoothM);
        const by = THREE.MathUtils.lerp(this.posTree.y, sy * spread, smoothM);
        const bz = THREE.MathUtils.lerp(this.posTree.z, sz * spread, smoothM);

        _vecA.set(
          (bx * ca - bz * sA) * expand,
          by,
          (bx * sA + bz * ca) * expand,
        );
        this.group.position.lerp(_vecA, Math.min(1, dt * 5.0));

        const spinBoost = 1.0 + swirlEnv * 2.5;
        this.group.rotation.x += this.spinSpeed.x * spinBoost * dt;
        this.group.rotation.y += this.spinSpeed.y * spinBoost * dt;
        this.group.rotation.z += this.spinSpeed.z * spinBoost * dt;

        const targetScale =
          mode === "FOCUS" ? this.baseScale * 0.85 : this.baseScale * 1.75;
        const s = THREE.MathUtils.lerp(
          this.group.scale.x,
          targetScale,
          Math.min(1, dt * 3.5),
        );
        this.group.scale.setScalar(s);
      }
    }

    dispose() {
      photoGroup.remove(this.group);
      this.group.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (obj.material.map) obj.material.map.dispose();
          obj.material.dispose();
        }
      });
    }
  }

  function createLuxuryHolidayCardTexture(cardConfig) {
    const canvas = document.createElement("canvas");
    const w = cardConfig.aspect >= 1 ? 640 : 520;
    const h = Math.round(w / cardConfig.aspect);
    const scale = cardConfig.thumbnail ? 0.25 : 1;
    canvas.width = w * scale;
    canvas.height = h * scale;
    const ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);

    // Rich velvety gradient backdrop
    const bg = ctx.createRadialGradient(
      w * 0.5,
      h * 0.35,
      20,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.75,
    );
    bg.addColorStop(0, cardConfig.bgLight);
    bg.addColorStop(1, cardConfig.bgDark);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Delicate double champagne gold border
    ctx.strokeStyle = "rgba(242, 208, 122, 0.72)";
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, w - 48, h - 48);
    ctx.strokeStyle = "rgba(242, 208, 122, 0.32)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(36, 36, w - 72, h - 72);

    // Subtle starry sparkles
    for (let i = 0; i < 32; i++) {
      const sx = 50 + Math.random() * (w - 100);
      const sy = 50 + Math.random() * (h - 100);
      const sr = 1 + Math.random() * 2.2;
      ctx.fillStyle = `rgba(255, 232, 168, ${0.2 + Math.random() * 0.55})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ornamental 4-point gold star emblem at top
    const cx = w / 2;
    const cy = h * 0.16;
    ctx.fillStyle = "#f4d382";
    ctx.beginPath();
    ctx.moveTo(cx, cy - 26);
    ctx.quadraticCurveTo(cx + 3, cy - 3, cx + 22, cy);
    ctx.quadraticCurveTo(cx + 3, cy + 3, cx, cy + 26);
    ctx.quadraticCurveTo(cx - 3, cy + 3, cx - 22, cy);
    ctx.quadraticCurveTo(cx - 3, cy - 3, cx, cy - 26);
    ctx.fill();

    // Wrap complete wishes including CJK and emoji on the rendered card.
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#ffe9ac";
    let lines = [];
    for (let fontSize = 52; fontSize >= 20; fontSize -= 2) {
      ctx.font = "500 " + fontSize + "px Georgia, KaiTi, serif";
      lines = [""];
      const words =
        cardConfig.content
          .trim()
          .replace(/\s+/gu, " ")
          .match(/[a-zA-Z0-9’'-]+|./gu) ?? [];
      for (const word of words) {
        const pieces =
          ctx.measureText(word).width > w - 116 ? Array.from(word) : [word];
        for (const letter of pieces) {
          if (ctx.measureText(lines.at(-1) + letter).width > w - 116)
            lines.push("");
          if (letter !== " " || lines.at(-1)) lines[lines.length - 1] += letter;
        }
      }
      if (lines.length * fontSize * 1.27 <= h * 0.46 || fontSize === 20) {
        lines.forEach((line, i) =>
          ctx.fillText(
            line,
            cx,
            h * 0.49 +
              (i - (lines.length - 1) / 2) *
                Math.min(fontSize * 1.27, (h * 0.46) / lines.length),
          ),
        );
        break;
      }
    }
    // Fine horizontal rule
    ctx.strokeStyle = "rgba(242, 208, 122, 0.45)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - 75, h * 0.74);
    ctx.lineTo(cx + 75, h * 0.74);
    ctx.stroke();

    ctx.fillStyle = "rgba(245, 224, 166, 0.72)";
    ctx.font = 'italic 22px "Cormorant Garamond", "Noto Serif SC", serif';
    ctx.fillText(cardConfig.note, cx, h * 0.83);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  function setMode(nextMode, specificCard = null) {
    const prevMode = STATE.mode;
    if (prevMode !== nextMode && !motion.matches) {
      STATE.userZoomOffset = 0;

      // Choreographed rotational vortex impulse + brief radiant flash on TREE <-> SCATTER
      if (
        prevMode === "TREE" &&
        (nextMode === "SCATTER" || nextMode === "FOCUS")
      ) {
        STATE.rotation.burstSpinVel = 2.65;
        STATE.burstFlash = 1.0;
      } else if (prevMode !== "TREE" && nextMode === "TREE") {
        STATE.rotation.burstSpinVel = -1.65;
        STATE.burstFlash = 0.55;
      }
    }

    STATE.mode = nextMode;
    STATE.focusTarget = specificCard;
  }
  let morphFactor = 0; // 0 = TREE, 1 = SCATTER / FOCUS

  function animate() {
    if (!active || disposed) return;
    frame = requestAnimationFrame(animate);
    // Finish gathering any scattered gifts before freezing the TV picture.
    const onRoad = document.body.dataset.snowRoad === "on";
    if (document.hidden || (onRoad && !stillNeeded && morphFactor < 0.025))
      return;
    const now = performance.now();
    const interval =
      onRoad || motion.matches
        ? 75
        : mobile
          ? software
            ? 40
            : 1000 / 30 - 1
          : 1000 / 50;
    if (now - last < interval) return;
    if (
      mobile &&
      !onRoad &&
      !motion.matches &&
      !backoff &&
      last &&
      pressure(now - last)
    ) {
      backoff = true;
      resize();
    }
    last = now;
    stillNeeded = false;
    const dt = Math.min(clock.getDelta(), 0.09);
    const elapsed = motion.matches ? 0 : clock.elapsedTime;
    // 1. Immersive Camera Dolly-In, FOV Widening & 3D Parallax Sway
    const baseZ =
      STATE.mode === "TREE"
        ? CONFIG.camera.treeZ
        : STATE.mode === "SCATTER"
          ? CONFIG.camera.scatterZ
          : CONFIG.camera.focusZ;
    const targetZ = THREE.MathUtils.clamp(
      baseZ * Math.max(1, 0.61 / camera.aspect) + STATE.userZoomOffset,
      CONFIG.camera.minZ,
      CONFIG.camera.maxZ,
    );
    STATE.cameraZ = THREE.MathUtils.lerp(
      STATE.cameraZ,
      targetZ,
      Math.min(1, dt * 2.8),
    );
    camera.position.z = STATE.cameraZ;

    const targetFov =
      STATE.mode === "TREE"
        ? CONFIG.camera.fovTree
        : STATE.mode === "SCATTER"
          ? CONFIG.camera.fovScatter
          : CONFIG.camera.fovFocus;
    if (Math.abs(STATE.currentFov - targetFov) > 0.02) {
      STATE.currentFov = THREE.MathUtils.lerp(
        STATE.currentFov,
        targetFov,
        Math.min(1, dt * 2.8),
      );
      camera.fov = STATE.currentFov;
      camera.updateProjectionMatrix();
    }

    // Subtle stereoscopic parallax head-tracking feel when immersed inside SCATTER
    let targetCamX = 0;
    let targetCamY = 0.8;
    if (STATE.mode === "SCATTER") {
      const px = STATE.hand.detected ? STATE.hand.x : STATE.pointer.ndcX;
      const py = STATE.hand.detected ? STATE.hand.y : STATE.pointer.ndcY;
      targetCamX = px * 2.6;
      targetCamY = 0.8 - py * 1.6;
    }
    camera.position.x = THREE.MathUtils.lerp(
      camera.position.x,
      targetCamX,
      Math.min(1, dt * 2.5),
    );
    camera.position.y = THREE.MathUtils.lerp(
      camera.position.y,
      targetCamY,
      Math.min(1, dt * 2.5),
    );

    // Keep mainGroup centered in SCATTER/FOCUS, slightly lowered in TREE for golden-ratio framing
    const targetGroupY = STATE.mode === "TREE" ? 0.75 : 0.4;
    mainGroup.position.y = THREE.MathUtils.lerp(
      mainGroup.position.y,
      targetGroupY,
      Math.min(1, dt * 2.5),
    );

    // 2. Scene Rotation Logic:
    //    Hand directly takes over in Scatter; otherwise gentle slow self-rotation
    if (Math.abs(STATE.rotation.burstSpinVel) > 0.005) {
      STATE.rotation.y += STATE.rotation.burstSpinVel * dt;
      STATE.rotation.burstSpinVel *= Math.exp(-2.35 * dt);
    }
    if (STATE.burstFlash > 0.005) {
      STATE.burstFlash *= Math.exp(-3.2 * dt);
    }

    if (STATE.mode === "SCATTER" && STATE.hand.detected) {
      const targetRotY = STATE.hand.x * Math.PI * 1.15;
      const targetRotX = STATE.hand.y * Math.PI * 0.28;
      STATE.rotation.y = THREE.MathUtils.lerp(
        STATE.rotation.y,
        targetRotY,
        Math.min(1, dt * 3.8),
      );
      STATE.rotation.x = THREE.MathUtils.lerp(
        STATE.rotation.x,
        targetRotX,
        Math.min(1, dt * 3.8),
      );
    } else if (!STATE.pointer.dragging) {
      STATE.rotation.y += STATE.pointer.velX;
      STATE.rotation.x = THREE.MathUtils.clamp(
        STATE.rotation.x + STATE.pointer.velY,
        -0.55,
        0.55,
      );
      STATE.pointer.velX *= 0.92;
      STATE.pointer.velY *= 0.92;

      if (STATE.mode === "TREE") {
        if (!motion.matches) STATE.rotation.y += 0.24 * dt;
        STATE.rotation.x = THREE.MathUtils.lerp(
          STATE.rotation.x,
          0.04,
          Math.min(1, dt * 2.0),
        );
      } else if (STATE.mode === "SCATTER") {
        // Calm, slow natural self-rotation when hand isn't taking over
        if (!motion.matches) STATE.rotation.y += 0.11 * dt;
        const idleTilt = Math.sin(elapsed * 0.25) * 0.05;
        STATE.rotation.x = THREE.MathUtils.lerp(
          STATE.rotation.x,
          idleTilt,
          Math.min(1, dt * 1.2),
        );
      } else if (STATE.mode === "FOCUS") {
        if (!motion.matches) STATE.rotation.y += 0.045 * dt;
      }
    }

    mainGroup.rotation.y = STATE.rotation.y;
    mainGroup.rotation.x = STATE.rotation.x;
    mainGroup.updateMatrixWorld();

    // 3. Morph factor (crisp rotational burst out, smooth vortex gather back)
    const wasMoving = morphFactor > 0.0001;
    const targetMorph = STATE.mode === "TREE" ? 0.0 : 1.0;
    const morphSpeed = STATE.mode === "TREE" ? 2.1 : 1.9;
    morphFactor = motion.matches
      ? targetMorph
      : THREE.MathUtils.lerp(
          morphFactor,
          targetMorph,
          Math.min(1, dt * morphSpeed),
        );

    // 4. Update Instanced Ornament Batches (with synchronized helical burst)
    // Once settled, the parent still rotates and all lights keep twinkling.
    // Leave the 2,800 local matrices resident until the next burst.
    if (STATE.mode !== "TREE" || wasMoving) {
      for (const batch of instancedSystems)
        batch.update(dt, elapsed, STATE.mode, morphFactor);
    }

    // 5. Update Photo Cards
    for (let i = 0; i < photoItems.length; i++) {
      photoItems[i].update(
        dt,
        elapsed,
        STATE.mode,
        STATE.focusTarget,
        morphFactor,
      );
    }

    // 6. Update Haute-Couture Scatter Ambiance (Astrolabe Rings, Couture Stars, Gold Filigree Flakes)
    if (scatterAmbiance) {
      scatterAmbiance.update(dt, elapsed, morphFactor, STATE.mode === "FOCUS");
    }

    // 7. Update Star Topper, Floor Halo & Burst Radiance Pulse
    if (starGroup) {
      starGroup.rotation.y =
        -mainGroup.rotation.y +
        0.38 * Math.sin(elapsed * 0.65) +
        STATE.rotation.burstSpinVel * 0.8;
      const starScale = THREE.MathUtils.lerp(
        1.0,
        0.001,
        Math.min(1, morphFactor * 1.4),
      );
      starGroup.scale.setScalar(
        starScale * (lit ? 1.3 : 1) * (1.0 + 0.05 * Math.sin(elapsed * 3.2)),
      );
    }
    if (floorHalo) {
      floorHalo.material.opacity = THREE.MathUtils.lerp(
        0.9,
        0.0,
        Math.min(1, morphFactor * 1.6),
      );
    }
    if (innerTreeLight) {
      innerTreeLight.intensity =
        THREE.MathUtils.lerp(13, 6, morphFactor) +
        Math.sin(elapsed * 2.4) * 1.8 +
        STATE.burstFlash * 24.0;
    }

    // 7. Update GPU Bokeh & Volumetric Nebula Shaders
    const focusDimTarget = STATE.mode === "FOCUS" ? 0.58 : 1.0;
    if (garlandSystem) {
      const u = garlandSystem.material.uniforms;
      u.uTime.value = elapsed;
      u.uMorph.value = morphFactor;
      u.uFocusDim.value = THREE.MathUtils.lerp(
        u.uFocusDim.value,
        focusDimTarget,
        Math.min(1, dt * 4),
      );
    }
    if (stardustSystem) {
      const u = stardustSystem.material.uniforms;
      u.uTime.value = elapsed;
      u.uMorph.value = morphFactor;
      u.uFocusDim.value = THREE.MathUtils.lerp(
        u.uFocusDim.value,
        focusDimTarget,
        Math.min(1, dt * 4),
      );
    }
    if (nebulaMistSystem) {
      const u = nebulaMistSystem.material.uniforms;
      u.uTime.value = elapsed;
      u.uMorph.value = morphFactor;
      u.uFocusDim.value = THREE.MathUtils.lerp(
        u.uFocusDim.value,
        focusDimTarget,
        Math.min(1, dt * 4),
      );
    }

    // 8. Subtle Bloom attenuation during Focus + brief warm shimmer during burst
    if (bloomPass) {
      const targetBloom =
        (STATE.mode === "FOCUS" ? 0.24 : 0.38) + STATE.burstFlash * 0.28;
      bloomPass.strength = THREE.MathUtils.lerp(
        bloomPass.strength,
        targetBloom,
        Math.min(1, dt * 5),
      );
    }

    if (software)
      software.draw({
        camera,
        mainGroup,
        instancedSystems,
        photoItems,
        starGroup,
        elapsed,
        morph: morphFactor,
        lit,
        garlandSystem,
        stardustSystem,
      });
    else composer.render();
  }

  let last = 0,
    stillNeeded = true;
  function release(node) {
    node.geometry?.dispose();
    node.material?.map?.dispose();
    node.material?.dispose();
    if (node.isInstancedMesh) node.dispose();
  }
  function resize() {
    stillNeeded = true;
    width = Math.max(1, container.clientWidth);
    height = Math.max(1, container.clientHeight);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (software) software.resize(width, height, ratio());
    else {
      renderer.setDrawingBufferSize(width, height, ratio());
      composer.setPixelRatio(ratio());
      composer.setSize(width, height);
    }
    for (const system of [garlandSystem, stardustSystem, nebulaMistSystem])
      system.material.uniforms.uPixelRatio.value = ratio();
  }
  const resizeObserver = new ResizeObserver(() => {
    if (container.clientWidth !== width || container.clientHeight !== height)
      resize();
  });
  const visibility = new IntersectionObserver(([entry]) => {
    if (active === entry.isIntersecting || disposed) return;
    active = entry.isIntersecting;
    if (active) animate();
    else cancelAnimationFrame(frame);
  });
  function dispose() {
    disposed = true;
    controller.abort();
    resizeObserver.disconnect();
    visibility.disconnect();
    cancelAnimationFrame(frame);
    scene?.traverse(release);
    environment?.dispose();
    bloomPass?.materialHighPassFilter.dispose();
    composer?.passes.forEach((pass) => pass.dispose?.());
    composer?.dispose();
    renderer?.dispose();
    if (mobile && renderer && !context.isContextLost())
      renderer.forceContextLoss();
    canvas.remove();
  }
  const palettes = [
    ["#183f28", "#06120a"],
    ["#4e1218", "#160406"],
    ["#2c2210", "#0b0804"],
  ];
  function update(entries, mode, focusId, complete) {
    lit = complete;
    const cards = entries.slice(0, 14);
    const target = entries.find((e) => e.id === focusId);
    if (target && !cards.includes(target)) cards.push(target);
    const previous = new Map(photoItems.map((card) => [card.id, card]));
    photoItems.length = 0;
    cards.forEach((entry, i) => {
      let card = previous.get(entry.id);
      const thumbnail = mobile && entry.id !== focusId;
      const [bgLight, bgDark] = palettes[i % 3];
      const makeTexture = () =>
        createLuxuryHolidayCardTexture({
          ...entry,
          bgLight,
          bgDark,
          aspect: 1,
          thumbnail,
        });
      if (!card || card.title !== entry.content || card.note !== entry.note) {
        card?.dispose();
        const texture = makeTexture();
        card = new PhotoCard(texture, entry.content, 1, i, cards.length);
        card.id = entry.id;
        card.note = entry.note;
      } else {
        // Swap only the texture; retain the card's current pose during zoom.
        if (card.thumbnail !== thumbnail) {
          card.texture.dispose();
          card.texture = card.photoMaterial.map = makeTexture();
        }
        card.assignLayout(i, cards.length);
      }
      card.thumbnail = thumbnail;
      previous.delete(entry.id);
      photoItems.push(card);
    });
    previous.forEach((card) => card.dispose());
    setMode(
      mode,
      photoItems.find((card) => card.id === focusId),
    );
  }
  function hand(x, y) {
    STATE.hand.detected = x !== null;
    STATE.hand.x = (x ?? 0.5) * 2 - 1;
    STATE.hand.y = (y ?? 0.5) * 2 - 1;
  }
  const pointer = STATE.pointer;
  function listen(type, fn) {
    canvas.addEventListener(type, fn, { signal: controller.signal });
  }
  if (context) listen("webglcontextlost", onLost);
  listen("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointer.dragging = true;
    pointer.downX = pointer.lastX = e.clientX;
    pointer.downY = pointer.lastY = e.clientY;
  });
  listen("pointermove", (e) => {
    const rect = canvas.getBoundingClientRect();
    pointer.ndcX = ((e.clientX - rect.left) / width) * 2 - 1;
    pointer.ndcY = ((e.clientY - rect.top) / height) * 2 - 1;
    if (!pointer.dragging || STATE.mode === "FOCUS") return;
    const dx = e.clientX - pointer.lastX,
      dy = e.clientY - pointer.lastY;
    pointer.lastX = e.clientX;
    pointer.lastY = e.clientY;
    STATE.rotation.y += dx * 0.0065;
    STATE.rotation.x = THREE.MathUtils.clamp(
      STATE.rotation.x + dy * 0.0045,
      -0.55,
      0.55,
    );
    pointer.velX = dx * 0.004;
    pointer.velY = dy * 0.0025;
  });
  listen("lostpointercapture", () => {
    pointer.dragging = false;
  });
  listen("pointerup", (e) => {
    if (
      !pointer.dragging ||
      Math.hypot(e.clientX - pointer.downX, e.clientY - pointer.downY) > 6
    )
      return;
    pointer.dragging = false;
    if (STATE.mode === "FOCUS") {
      onChoose(null);
      return;
    }
    const rect = canvas.getBoundingClientRect();
    _pointerNDC.set(
      ((e.clientX - rect.left) / width) * 2 - 1,
      1 - ((e.clientY - rect.top) / height) * 2,
    );
    _raycaster.setFromCamera(_pointerNDC, camera);
    const hits = _raycaster.intersectObjects(photoGroup.children, true);
    const card = hits[0]?.object.parent?.userData.photoCard;
    if (card) onChoose(card.id);
    else if (STATE.mode === "SCATTER") onChoose("gift");
  });
  try {
    initThree();
    if (context) {
      setupLuxuryEnvironment();
      setupLights();
    }
    createProceduralTextures();
    createTreeOrnaments();
    createStarTopper();
    createFloorHalo();
    createFairyGarland();
    createGoldenStardust();
    createNebulaMist();
    createScatterAmbiance();
    if (context) setupPostProcessing();
    else resize();
    resizeObserver.observe(container);
    visibility.observe(container);
    frame = requestAnimationFrame(animate);
  } catch (e) {
    dispose();
    throw e;
  }
  return { dispose, update, hand };
}
