import * as THREE from "three";
import { buildGround } from "./highway-ground";
import { buildProps } from "./highway-props";
import { buildScrub } from "./highway-scrub";
import { tubeWidth, tubeHeight } from "@/lib/christmas-highway";
import {
  groundHeight,
  budgets,
  cabinet,
  cabinetYaw,
  drivePose,
} from "@/lib/highway-walk";

function panorama(scene, image) {
  const map = new THREE.Texture(image);
  map.minFilter = THREE.LinearFilter;
  map.generateMipmaps = false;
  map.needsUpdate = true;
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(780, 48, 24),
    new THREE.ShaderMaterial({
      depthWrite: false,
      side: THREE.BackSide,
      uniforms: { panorama: { value: map } },
      vertexShader: `
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.0);
      }`,
      fragmentShader: `
      varying vec3 ray;
      uniform sampler2D panorama;
      void main(){
        vec3 d=normalize(ray);
        float a=atan(d.x,-d.z)/6.2831853;
        float h=asin(clamp(d.y,-1.,1.));
        float v=0.176+h*1.25;
        // Overlap a narrow stretch of rock in the south to hide the join.
        float u=fract(a+0.412);
        float s=u*.93+.07;
        // Match the local horizontal and vertical angles at the lunar disc.
        float offset=s-.36695;
        float r2=offset*offset+(v-.576)*(v-.576)*.13;
        s+=offset*1.75*exp(-r2*1450.);
        vec3 col=texture2D(panorama,vec2(s,v)).rgb;
        if (u>0.925) col=mix(col,texture2D(panorama,vec2(s-.93,v)).rgb,smoothstep(.925,1.,u));
        col=mix(col,vec3(.043,.079,.15),smoothstep(.72,1.,v));
        col=mix(vec3(.208,.278,.412),col,smoothstep(-.006,.055,h));
        gl_FragColor=vec4(col,1.);
      }`,
    }),
  );
  sky.renderOrder = -2;
  sky.frustumCulled = false;
  scene.add(sky);
}

function snowfall(scene) {
  const g = new THREE.BufferGeometry();
  const seeds = new Float32Array(4800 * 3);
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
  g.setAttribute("position", new THREE.BufferAttribute(seeds, 3));
  const uniforms = {
    amount: { value: 1 },
    time: { value: 0 },
    pixels: { value: 0 },
  };
  const flakes = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
      uniform float time,pixels,amount;
      varying float opacity;
      void main(){
        vec3 box=vec3(26.,13.,26.);
        vec3 fall=vec3(time*.46+.36*sin(time*1.2+position.x*55.),-time*(.72+position.z*.91),time*.15);
        vec3 local=mod(position*box+fall-cameraPosition,box)-box*.5;
        vec4 eye=viewMatrix*vec4(local+cameraPosition,1.);
        float dist=length(local);
        opacity=amount*(.27+position.y*.51)*(1.-smoothstep(8.,13.,dist))*smoothstep(.3,1.8,dist);
        gl_PointSize=clamp(pixels*(.013+.018*position.x)/max(-eye.z,.4),1.6,15.);
        gl_Position=projectionMatrix*eye;
      }`,
      fragmentShader: `
      varying float opacity;
      void main(){
        vec2 p=gl_PointCoord-.5;
        p.x+=.32*p.y;
        gl_FragColor=vec4(.85,.91,1.,opacity*(1.-smoothstep(.04,.5,length(p*vec2(1.45,1.)))));
      }`,
    }),
  );
  flakes.frustumCulled = false;
  scene.add(flakes);
  return (seconds, height, amount) => {
    flakes.visible = amount > 0;
    uniforms.amount.value = amount;
    uniforms.time.value = seconds;
    uniforms.pixels.value = height;
  };
}

// The same snowy bezel as the pullback, now on a solid wooden cabinet.
function television(scene, image) {
  const set = new THREE.Group();
  set.position.set(cabinet.x, 0.008, cabinet.z);
  // Turn only about the vertical axis. lookAt can leave half-turns on X
  // and Z that mirror the live page when switching back to the drive.
  const returnYaw = Math.atan2(4.2 - cabinet.x, -2 - cabinet.z);
  function orient(stage) {
    set.rotation.set(0, stage >= 3 ? returnYaw : cabinetYaw, 0);
  }
  scene.add(set);
  const casing = new THREE.Mesh(
    new THREE.BoxGeometry(1.01, 0.63, 0.56),
    new THREE.MeshLambertMaterial({ color: 0x492a1d }),
  );
  casing.position.y = 0.745;
  set.add(casing);
  const face = new THREE.Texture(image);
  face.colorSpace = THREE.SRGBColorSpace;
  face.needsUpdate = true;
  const trim = new THREE.Mesh(
    new THREE.PlaneGeometry(1.06, 0.69),
    new THREE.MeshBasicMaterial({
      map: face,
      alphaTest: 0.38,
      color: 0xcddaff,
    }),
  );
  trim.position.set(0, 0.75, 0.284);
  set.add(trim);
  const lid = new THREE.Mesh(
    new THREE.BoxGeometry(1.024, 0.036, 0.56, 23, 2, 13),
    new THREE.MeshLambertMaterial({ color: 0x8698bf }),
  );
  const v = lid.geometry.attributes.position;
  for (let i = 0; i < v.count; i++) {
    const x = v.getX(i),
      z = v.getZ(i);
    v.setY(
      i,
      v.getY(i) +
        0.008 * Math.cos(z * 25 + x * 31) +
        0.004 * Math.sin(x * 61) +
        0.003 * Math.sin(z * 43),
    );
  }
  lid.geometry.computeVertexNormals();
  lid.position.y = 1.06;
  set.add(lid);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      tuned: { value: 0 },
      signalMap: { value: null },
    },
    vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `
      varying vec2 v; uniform float time,tuned;
      uniform sampler2D signalMap;
      void main(){
        vec2 p=floor(v*vec2(236.,160.));
        float n=fract(sin(dot(p,vec2(12.9898,78.233))+floor(time*18.))*43758.5453);
        if(pow(abs(v.x-.5)*2.,7.)+pow(abs(v.y-.5)*2.,7.)>1.)discard;
        float band=1.-smoothstep(.0,.11,abs(fract(time*.3+v.y)-.45));
        float power=(.25+n*.61+band*.14)*(.84+.16*cos(p.y*3.14))*(1.-dot(v-.5,v-.5));
        vec3 picture=texture2D(signalMap,v).rgb;
        float luma=dot(sqrt(max(picture,vec3(0.))),vec3(.3,.6,.1));
        vec3 live=vec3(1.1,.95,.72)*luma*(.82+.18*cos(p.y*3.14))+power*.105;
        gl_FragColor=vec4(mix(vec3(.3,.44,.58)*power,live,tuned),1.);
      }`,
  });
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.712, 0.534),
    material,
  );
  screen.position.set(-0.094, 0.74, 0.286);
  set.add(screen);
  const glow = new THREE.PointLight(0x93ceff, 0.42, 3);
  glow.position.set(0, 0.73, 0.66);
  set.add(glow);
  function update(t, stage, signal) {
    orient(stage);
    material.uniforms.signalMap.value = signal;
    material.uniforms.time.value = t;
    material.uniforms.tuned.value = stage >= 3 ? 1 : 0;
    glow.color.setHex(stage >= 3 ? 0xffba6b : 0x93ceff);
    glow.intensity =
      (stage >= 3 ? 1.8 : 0.38) * (0.97 + 0.03 * Math.sin(t * 75));
  }
  return { screen, orient, update };
}

// Project the live 960 x 720 DOM page onto the glass. CSS uses a downward Y
// axis and a centred transform origin. Preserve clip W for perspective.
function projectPage(page, camera, screen, width, height, opacity) {
  page.style.opacity = String(opacity);
  if (!opacity) return;
  const m = new THREE.Matrix4()
    .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    .multiply(screen.matrixWorld).elements;
  const sx = screen.geometry.parameters.width / tubeWidth;
  const sy = -screen.geometry.parameters.height / tubeHeight;
  const column = (i, k) => [
    (m[i] * width * k) / 2,
    (-m[i + 1] * height * k) / 2,
    0,
    m[i + 3] * k,
  ];
  const css = [
    ...column(0, sx),
    ...column(4, sy),
    0,
    0,
    1,
    0,
    ...column(12, 1),
  ];
  page.style.transform =
    "translate(-50%, -50%) matrix3d(" + css.join(",") + ")";
}

// A second view of the phone is exposed once on the return trip. Only the
// receiver shows the waiting figure, even when the player turns around.
function recordCall(scene, renderer, target) {
  const figure = new THREE.Group();
  const cloth = new THREE.MeshBasicMaterial({ color: 0x080b14 });
  const shape = new THREE.SphereGeometry(1, 12, 10);
  function part(x, y, z, w, h, d, angle = 0) {
    const mesh = new THREE.Mesh(shape, cloth);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    mesh.rotation.z = angle;
    figure.add(mesh);
  }
  part(0, 1.59, 0, 0.16, 0.21, 0.165);
  part(0.02, 1.13, 0, 0.28, 0.46, 0.205);
  part(0.03, 0.91, 0.02, 0.29, 0.35, 0.21);
  for (const side of [-1, 1]) {
    part(0.14 * side, 0.44, 0.02, 0.098, 0.46, 0.11, 0.04 * side);
    part(0.14 * side, 0.059, -0.03, 0.102, 0.074, 0.18);
  }
  part(-0.24, 1.16, 0, 0.09, 0.32, 0.12, -0.2);
  part(-0.32, 0.91, 0, 0.068, 0.23, 0.083);
  part(0.28, 1.25, -0.05, 0.09, 0.235, 0.09, 0.43);
  part(0.29, 1.34, -0.08, 0.078, 0.253, 0.084, -0.48);
  figure.position.set(5.68, groundHeight(5.68, -7.3), -7.3);
  scene.add(figure);
  const surveillance = new THREE.PerspectiveCamera(39, 4 / 3, 0.1, 1050);
  surveillance.position.set(4.6, 2.5, -4.1);
  surveillance.lookAt(5.85, 1.23, -7.6);
  renderer.setRenderTarget(target);
  renderer.render(scene, surveillance);
  renderer.setRenderTarget(null);
  scene.remove(figure);
  shape.dispose();
  cloth.dispose();
}

export function makeWorld(canvas, gl, sky, receiver) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    context: gl,
    alpha: false,
    antialias: false,
  });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(65, 1, 0.045, 1050);
  const direction = new THREE.Vector3();
  let width, height;
  let recording;
  let invalid = false;
  renderer.debug.onShaderError = () => {
    invalid = true;
  };
  function dispose() {
    recording?.dispose();
    const resources = new Set();
    scene.traverse((o) => {
      if (o.isInstancedMesh) resources.add(o);
      if (o.geometry) resources.add(o.geometry);
      if (!o.material) return;
      for (const m of [o.material].flat()) {
        resources.add(m);
        for (const t of Object.values(m)) if (t?.isTexture) resources.add(t);
        for (const u of Object.values(m.uniforms || {}))
          if (u.value?.isTexture && !u.value.isRenderTargetTexture)
            resources.add(u.value);
      }
    });
    resources.forEach((resource) => resource.dispose());
    renderer.dispose();
  }
  try {
    scene.fog = new THREE.FogExp2(0x354769, 0.01);
    scene.add(new THREE.HemisphereLight(0xb5cfff, 0x444d68, 1.15));
    const moon = new THREE.DirectionalLight(0xb4cdff, 1.6);
    moon.position.set(-0.57, 0.42, -1);
    const torch = new THREE.SpotLight(0xffebc6, 38, 24, 0.36, 0.72);
    scene.add(moon, torch, torch.target);
    panorama(scene, sky);
    const ground = buildGround(scene, groundHeight);
    const props = buildProps(scene, groundHeight);
    buildScrub(scene, groundHeight);
    const tv = television(scene, receiver);
    const snow = snowfall(scene);
    return {
      obstacles: [...props.obstacles, cabinet],
      resize(w, h, level) {
        width = w;
        height = h;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        const scale = Math.min(
          devicePixelRatio,
          1.4,
          Math.sqrt(budgets[level] / (w * h)),
        );
        renderer.setSize(
          Math.max(1, Math.floor(w * scale)),
          Math.max(1, Math.floor(h * scale)),
          false,
        );
      },
      // Back away from the centre of the screen in camera space. The last
      // pose becomes the player's exact position, including the low eye height.
      drive(t, pull, page) {
        const focal = (height * camera.projectionMatrix.elements[5]) / 2;
        const glass = tv.screen;
        tv.orient(0);
        const { x, y, z, yaw, pitch } = drivePose(
          width,
          height,
          focal,
          pull,
          glass.geometry.parameters.width,
          glass.getWorldPosition(new THREE.Vector3()),
        );
        page.style.borderRadius = 4 + pull * 8 + "% / " + (6 + pull * 8) + "%";
        this.render(t, x, z, yaw, pitch, 0, false, 0, {
          page,
          eye: y,
          progress: 0,
        });
        return { x, y, z, yaw, pitch, focal };
      },
      render(t, x, z, yaw, pitch, bob, light, stage, entry) {
        const standing = groundHeight(x, z) + 1.65 + bob;
        const progress = entry?.progress ?? 1;
        const eye = entry
          ? THREE.MathUtils.lerp(entry.eye, standing, progress)
          : standing;
        camera.position.set(x, eye, z);
        camera.rotation.set(pitch, yaw, 0, "YXZ");
        camera.getWorldDirection(direction);
        torch.position.copy(camera.position);
        torch.position.y -= 0.12;
        torch.target.position.copy(torch.position).add(direction);
        torch.intensity = light ? 38 : 0;
        ground(t, light, direction);
        props.update(t, (1 << Math.min(stage, 3)) - 1);
        snow(t, canvas.height, progress);
        if (stage === 3 && !recording) {
          recording = new THREE.WebGLRenderTarget(384, 288);
          torch.intensity = 0;
          ground(t, false, direction);
          recordCall(scene, renderer, recording);
          torch.intensity = light ? 38 : 0;
          ground(t, light, direction);
        }
        tv.update(t, progress < 1 ? 0 : stage, recording?.texture ?? null);
        if (stage === 4) {
          camera.position.set(5.98, 1.0, 4.8);
          camera.lookAt(6.3, 0.56, 6);
        }
        renderer.render(scene, camera);
        if (entry)
          projectPage(
            entry.page,
            camera,
            tv.screen,
            width,
            height,
            Math.max(0, 1 - 3 * progress),
          );
        if (invalid || gl.isContextLost())
          throw Error("Highway renderer unavailable");
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
