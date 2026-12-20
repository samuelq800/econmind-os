import * as THREE from "three";

// Concentrate vertices along the snowbanks and near the walkable corridor.
// The last rows only carry the fog out past the distant mesas.
function groundGeometry(heightAt) {
  const half = [0, 1, 2, 3, 4, 4.4, 4.5, 4.6, 4.75, 5, 5.3, 5.7];
  const zs = [];
  for (let x = 5.85; x < 30; x += x < 7.7 ? 0.15 : 0.6) half.push(x);
  for (let z = -110; z <= 46; z += z > 3.5 && z < 8 ? 0.15 : 0.75) zs.push(z);
  for (let d = 1; d < 950; d *= 1.18) {
    half.push(30 + d);
    zs.unshift(-110 - d);
    zs.push(46 + d);
  }
  const xs = [
    ...half
      .slice(1)
      .reverse()
      .map((x) => -x),
    ...half,
  ];
  const surface = new THREE.PlaneGeometry(1, 1, xs.length - 1, zs.length - 1);
  const position = surface.attributes.position;
  let i = 0;
  for (const z of zs) {
    for (const x of xs) position.setXYZ(i++, x, heightAt(x, z), z);
  }
  surface.computeVertexNormals();
  return surface;
}

// A single repeatable, mip-filtered texture supplies independent channels
// for aggregate, water, snow and fractured paint, even at grazing angles.
function grainTexture() {
  const bytes = new Uint8Array(512 * 512 * 4);
  let seed = 25;
  for (let i = 0; i < bytes.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    bytes[i] = seed >>> 24;
  }
  const grain = new THREE.DataTexture(bytes, 512, 512);
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
  grain.magFilter = THREE.LinearFilter;
  grain.minFilter = THREE.LinearMipmapLinearFilter;
  grain.generateMipmaps = true;
  grain.anisotropy = 2;
  grain.needsUpdate = true;
  return grain;
}

// Bulb positions match the fixtures on the roadside. Interpolate the broad
// pools here and evaluate the narrow moving reflections per fragment.
const lights = /* glsl */ `
  const vec3 lampA = vec3(-4.2, 6.4, -12.);
  const vec3 lampB = vec3( 4.2, 6.4, -38.);
  const vec3 lampC = vec3(-4.2, 6.4, -70.);
  const vec3 phone = vec3(6., 1.8, -8.);
  const vec3 hut = vec3(10., 2., -61.);
  const vec3 moon = vec3(-0.465, 0.343, -0.816);
  varying vec3 world;
  varying vec3 slope;
  varying float amber;
`;

const vertexShader = /* glsl */ `
  ${lights}
  float pool(vec3 bulb, float power) {
    vec3 delta = bulb - world;
    float invR = inversesqrt(dot(delta, delta) + 0.1);
    return max(0., dot(delta, slope)) * power * invR * invR * invR;
  }
  void main() {
    world = position;
    slope = normal;
    amber = pool(lampA, 35.) + pool(lampB, 35.) + pool(lampC, 35.)
          + pool(phone, 2.8) + pool(hut, 5.);
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
  }
`;

const fragmentShader = /* glsl */ `
  ${lights}
  uniform sampler2D grain;
  uniform vec3 beam;

  // Slope needed to reflect a particular source into the eye. At grazing
  // angles the same spread of facet angles makes a much longer streak.
  float glint(vec3 eye, vec3 light, vec2 bump, float rough) {
    vec3 h = light + eye;
    vec2 d = h.xz - bump * h.y;
    float spread = h.y * h.y * rough;
    float a = spread / (dot(d, d) + spread + 0.00001);
    return a * a;
  }
  float streak(vec3 eye, vec3 bulb, vec2 bump, float rough) {
    vec3 l = bulb - world;
    float invR = inversesqrt(dot(l, l));
    return glint(eye, l * invR, bump, rough) * min(1., invR * 16.);
  }

  // A short alternating trail in the powder beyond the mile marker.
  float prints(vec2 p, float graininess, float pixel) {
    vec2 d = p - vec2(-6., -35.);
    vec2 q = vec2(dot(d, vec2(-2., 1.)), dot(d, vec2(-1., -2.))) * 0.447214;
    if (abs(q.x) > .4 || q.y < .12 || q.y > 6.9 || pixel > .14) return 0.;
    float stepNo = floor(q.y / .64);
    float side = mod(stepNo, 2.) * 2. - 1.;
    q.y -= (stepNo + .5) * .64;
    q.x += side * (.102 + q.y * .13) + graininess * .022;
    vec2 sole = vec2(q.x, max(abs(q.y - .052) - .039, 0.));
    vec2 heel = vec2(q.x, (q.y + .097) * 1.18);
    float edge = min(length(sole) - .062, length(heel) - .054);
    float aa = .005 + pixel * .5;
    float inside = 1. - smoothstep(-aa, aa, edge);
    float rim = 1. - smoothstep(0., .025 + aa, abs(edge - .014));
    float tread = cos((q.y + abs(q.x) * .48) * 180.) * (1. - smoothstep(.006, .024, pixel));
    return (inside * (.49 + tread * .12) - rim * .18) * (1. - smoothstep(.04, .14, pixel));
  }

  void main() {
    vec3 delta = cameraPosition - world;
    float dist = length(delta);
    vec3 eye = delta / dist;
    const vec3 haze = vec3(.208, .278, .412);
    float fog = 1. - exp(-dist * dist * .0001);
    if (dist > 240.) {
      gl_FragColor = vec4(haze, 1.);
      return;
    }
    vec2 p = world.xz;
    float x = abs(p.x);
    vec2 width = fwidth(p);
    float pixel = max(width.x, width.y);
    vec4 drift = texture2D(grain, p / vec2(1670., 710.)) - .5;
    vec4 patchy = texture2D(grain, p / vec2(218., 435.)) - .5;
    vec4 grit = texture2D(grain, p / 40.) - .5;
    vec4 chip = texture2D(grain, p / 7.7) - .5;
    vec4 dust = texture2D(grain, p / 2.13) - .5;

    float bank = x - 4.4 + drift.z * .36 + patchy.r * .49 + grit.g * .41 + chip.r * .23;
    float snow = smoothstep(-.17, .21, bank);
    vec3 n = normalize(slope + vec3(drift.x, 0., patchy.g) * .21 + vec3(grit.x, 0., grit.y) * .12);
    float sun = max(dot(n, moon), 0.);
    float powder = .78 + sun * .63 + drift.y * .18 + patchy.z * .13 + grit.z * .1
                 + chip.z * .14 + dust.z * .24 - prints(p, chip.y, pixel);
    powder *= .7 + .3 * smoothstep(4.15, 5.25, x);
    powder *= .38 + .62*smoothstep(.2,.97,length((p-vec2(6.36,6.08))*vec2(.95,1.38)));
    vec3 albedo = vec3(.272, .347, .5) * powder;
    vec3 spec = vec3(0.);
    if (x < 5.45) {
      // Melt follows the wheels. Slush hangs on to the wheel-track edges
      // and the narrow strip between the carriageway and the white line.
      float track = abs(abs(x - 2.06) - .82) + patchy.y * .14 + grit.y * .034;
      float tyre = 1. - smoothstep(.09, .39, track);
      float wet = smoothstep(-.25, .25, patchy.x + drift.x * .53 + tyre * .39 + grit.x * .22);
      float stone = .95 + .26 * drift.z + .23 * patchy.g + .26 * grit.z + .51 * chip.g + .65 * dust.r;
      vec3 tar = vec3(.088, .105, .16) * stone * (1. - .26 * wet);
      float aa = .004 + .55 * width.x;
      float paintEdge = grit.y * .012 + chip.x * .016 + dust.w * .019;
      float yellow = 1. - smoothstep(.056 - aa, .056 + aa, abs(x - .114) + paintEdge);
      float white = 1. - smoothstep(.068 - aa, .068 + aa, abs(x - 4.08) + paintEdge);
      float worn = clamp(.75 + grit.z * .36 + chip.z * .82 + dust.z * .91, .03, 1.);
      vec3 pigment = yellow * vec3(.42,.274,.077) + white * vec3(.42,.47,.54);
      tar += pigment * worn * (1. - smoothstep(.09, .42, width.x));
      float fracture = abs(fract(p.y * .124 + drift.y * .068 + patchy.y * .026 + grit.g * .006 + .5) - .5);
      float seal = (1. - smoothstep(.001, .003 + pixel * .05, fracture))
                 * (1. - smoothstep(.02, .09, pixel)) * smoothstep(-.28, .12, drift.x);
      tar *= 1. - .79 * seal;
      float ice = smoothstep(.53, .9, grit.r + chip.g * .51 + patchy.r * .53 + (1. - tyre) * .18);
      tar += vec3(.20,.24,.32) * ice;
      albedo = mix(tar, albedo, snow);
      vec2 bump = .042 * patchy.xy + .078 * grit.xy + .1 * chip.xy + .18 * dust.zw;
      float rough = mix(.038, .006, wet);
      float shine = (.32 + .68 * wet) * (1. - snow) * (1. - seal) *
                    max(.09, 1. + chip.w + grit.z * .61 + dust.r);
      float reflection = streak(eye, lampA, bump, rough) + streak(eye, lampB, bump, rough)
                       + streak(eye, lampC, bump, rough) + .49 * streak(eye, phone, bump, rough);
      spec = shine * (vec3(1., .68, .354) * reflection
                      + vec3(.57, .66, .86) * glint(eye, moon, bump, rough * 1.6));
      // Cool sky reflected between the brighter streaks.
      spec += vec3(.063,.092,.15) * shine * pow(max(0., 1. - eye.y), 4.);
    }

    float cone = dot(-eye, beam) + chip.x * .0016;
    float torch = smoothstep(.936, .995, cone) * max(.05, dot(eye, n))
                * 38. / (dist * dist + .35) * (1. - smoothstep(15.,24.,dist));
    vec3 diffuse = albedo * vec3(2.2, 1.48, .87);
    vec3 lit = albedo * albedo + diffuse * diffuse *
              (vec3(1., .62, .21) * amber + vec3(1., 1.1, 1.14) * torch);
    gl_FragColor = vec4(mix(sqrt(lit) + spec, haze, fog), 1.);
  }
`;

export function buildGround(scene, heightAt) {
  const beam = new THREE.Vector3();
  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: { grain: { value: grainTexture() }, beam: { value: beam } },
    toneMapped: false,
  });
  const terrain = new THREE.Mesh(groundGeometry(heightAt), material);
  scene.add(terrain);
  return function update(_timeSeconds, flashlightOn, cameraDirection) {
    if (flashlightOn) beam.copy(cameraDirection);
    else beam.setScalar(0);
  };
}
