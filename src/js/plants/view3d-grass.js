/* ================= Plants in 3D: grass around the walker ================= */
// Tufts stand on endless grids that slide along with the walker: a tuft that is left behind on one
// side comes in again on the other, at the place that belongs to the grid there. The heights of the
// ground and what grows on it are looked up in a small map of the surroundings.
const LAWN_SIDE = 80; // texels of the map of the surroundings
const LAWN_STEP_M = 1.25; // metres between them
const LAWN_MOVE_M = 6; // the map is made again after this way
// Three grids: metres between tufts, tufts per side, width of a blade
const GRASS_RINGS = [
  {gap: 0.17, count: 76, width: 0.007},
  {gap: 0.42, count: 78, width: 0.014},
  {gap: 0.86, count: 88, width: 0.03},
];
const BLADES = 6; // in a tuft

const GRASS = {group: null, material: null, lawn: null, lawns: [], at: null, rings: []};

const GRASS_VERTEX = `
#include <common>
#include <shadowmap_pars_vertex>
attribute vec2 cell; // number of the tuft in its grid
attribute vec4 blade; // angle, way from the middle, height, lean
uniform highp sampler2D uLawn, uKind; // ground height; cover, dryness, length
uniform vec4 uLawnAt; // corner of the map (m from the camera), metres of a texel, height of the camera
uniform vec3 uRing; // gap, tufts per side, width
uniform vec2 uSlide; // place of the camera on the grid, in gaps
uniform float uMetres, uStretch, uInner;
varying vec3 vNormal, vPlace;
varying vec2 vLook; // way up the blade, tint
varying float vDry;
vec2 dice(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
float lawnAt(vec2 at) {
  vec2 base = floor(at), part = at - base;
  ivec2 i = ivec2(base);
  return mix(mix(texelFetch(uLawn, i, 0).r, texelFetch(uLawn, i + ivec2(1, 0), 0).r, part.x),
    mix(texelFetch(uLawn, i + ivec2(0, 1), 0).r, texelFetch(uLawn, i + ivec2(1, 1), 0).r, part.x), part.y);
}
void main() {
  float half_ = uRing.y * 0.5;
  vec2 home = floor(uSlide), number = mod(cell - home, uRing.y); // the number stays with the place
  vec2 grid = number - half_, whole = mod(grid + home, 4096.0);
  vec2 luck = dice(whole + 7.0), more = dice(whole.yx + 91.0);
  vec2 at = (grid + luck - (uSlide - home)) * uRing.x; // metres from the camera
  float away = length(at), reach = (half_ - 1.0) * uRing.x;
  vec2 texel = (at - uLawnAt.xy) / uLawnAt.z;
  vec4 kind = textureLod(uKind, (texel + 0.5) / ${LAWN_SIDE}.0, 0.0);
  float wanted = kind.r * (1.0 - smoothstep(0.62, 1.0, away / reach)) * smoothstep(uInner * 0.55, uInner, away + 0.001);
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  if (more.x >= wanted) return;
  float spin = blade.x + luck.x * 6.2832, tall = blade.z * kind.b * (0.65 + 0.7 * more.y);
  vec2 out_ = vec2(cos(spin), sin(spin)), side = vec2(-out_.y, out_.x);
  float up = position.y;
  vec2 root = at + out_ * blade.y * (0.5 + uRing.x);
  float ground = lawnAt((root - uLawnAt.xy) / uLawnAt.z) * uStretch;
  float bend = blade.w * up * up * tall;
  vec3 metres = vec3(root + out_ * bend + side * position.x * uRing.z * (1.0 - up * up), ground + tall * up * (1.0 - 0.35 * blade.w * up) - 0.02).xzy;
  // a normal between that of the blade and that of the ground: a lawn is lit as one
  vNormal = normalize(vec3(out_.x * -0.35 * up + side.x * position.x * 0.5, 1.0, out_.y * -0.35 * up + side.y * position.x * 0.5));
  vLook = vec2(up, fract(more.y * 7.0 + blade.x));
  vDry = kind.g;
  vec4 worldPosition = vec4(vec3(cameraPosition.x, 0.0, cameraPosition.z) + metres / uMetres, 1.0);
  worldPosition.y = cameraPosition.y + (metres.y - uLawnAt.w) / uMetres;
  vPlace = worldPosition.xyz;
  vec3 transformedNormal = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
  #include <shadowmap_vertex>
}`;

const GRASS_FRAGMENT = `
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
${AIR_GLSL}
${PLANT_GLSL}
uniform vec3 uFresh, uDried;
varying vec3 vNormal, vPlace;
varying vec2 vLook;
varying float vDry;
void main() {
  vec3 colour = mix(uFresh, uDried, clamp(vDry + 0.5 * (vLook.y - 0.5), 0.0, 1.0)) * (0.45 + 0.85 * vLook.x) * (0.8 + 0.4 * vLook.y);
  float sunlit = reliefSun(vPlace) * getShadowMask();
  colour = litPlant(colour, normalize(vNormal), 0.45 + 0.55 * vLook.x, 1.0, sunlit, vPlace);
  gl_FragColor = finishedPlant(colour, vPlace, 1.0);
}`;

/** One tuft: a few blades of two pieces each. */
function tuftGeometry(THREE) {
  const position = [],
    blade = [],
    index = [],
    random = seeded(5);
  for (let k = 0; k < BLADES; k++) {
    const own = [
      (k / BLADES) * Math.PI * 2 + random(),
      0.05 + 0.4 * random(),
      0.6 + 0.6 * random(),
      0.25 + 0.6 * random(),
    ];
    const first = position.length / 3;
    for (const [x, up] of [
      [-1, 0],
      [1, 0],
      [-1, 0.5],
      [1, 0.5],
      [0, 1],
    ]) {
      position.push(x, up, 0);
      blade.push(...own);
    }
    index.push(...[0, 1, 2, 2, 1, 3, 2, 3, 4].map((i) => first + i));
  }
  return {position, blade, index};
}

function grassRing(THREE, tuft, ring, inner) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(tuft.position, 3));
  geometry.setAttribute('blade', new THREE.Float32BufferAttribute(tuft.blade, 4));
  geometry.setIndex(tuft.index);
  const cells = new Float32Array(ring.count ** 2 * 2);
  for (let k = 0; k < cells.length / 2; k++) {
    cells[k * 2] = k % ring.count;
    cells[k * 2 + 1] = Math.floor(k / ring.count);
  }
  geometry.setAttribute('cell', new THREE.InstancedBufferAttribute(cells, 2));
  geometry.instanceCount = ring.count ** 2;
  const material = GRASS.material.clone();
  // clone() copies values: what all rings share has to stay one object
  Object.assign(material.uniforms, GRASS.shared, {
    uRing: {value: new THREE.Vector3(ring.gap, ring.count, ring.width)},
    uSlide: {value: new THREE.Vector2()},
    uInner: {value: inner},
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  GRASS.group.add(mesh);
  return {ring, mesh};
}

function lawnTexture(THREE, isHeight) {
  const count = LAWN_SIDE * LAWN_SIDE;
  const texture = isHeight
    ? new THREE.DataTexture(
        new Float32Array(count),
        LAWN_SIDE,
        LAWN_SIDE,
        THREE.RedFormat,
        THREE.FloatType,
      )
    : new THREE.DataTexture(new Uint8Array(count * 4), LAWN_SIDE, LAWN_SIDE, THREE.RGBAFormat);
  if (isHeight) texture.internalFormat = 'R32F';
  texture.magFilter = texture.minFilter = isHeight ? THREE.NearestFilter : THREE.LinearFilter;
  return texture;
}

function openGrass3D(THREE) {
  GRASS.group = new THREE.Group();
  // several, because a texture must not be written while the graphics card reads it
  GRASS.lawns = Array.from({length: 4}, () => ({
    heights: lawnTexture(THREE, true),
    kinds: lawnTexture(THREE, false),
  }));
  [GRASS.lawn] = GRASS.lawns;
  GRASS.at = null;
  GRASS.shared = {
    ...plantUniforms(THREE, {
      uLawn: {value: GRASS.lawn.heights},
      uKind: {value: GRASS.lawn.kinds},
      uLawnAt: {value: new THREE.Vector4()},
      uFresh: {value: new THREE.Vector3(0.062, 0.098, 0.022)},
      uDried: {value: new THREE.Vector3(0.2, 0.158, 0.066)},
    }),
  };
  GRASS.material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
    vertexShader: GRASS_VERTEX,
    fragmentShader: GRASS_FRAGMENT,
    side: THREE.DoubleSide,
    lights: true,
  });
  const tuft = tuftGeometry(THREE);
  let inner = 0;
  GRASS.rings = GRASS_RINGS.map((ring) => {
    const made = grassRing(THREE, tuft, ring, inner);
    inner = (ring.count / 2 - 1) * ring.gap;
    return made;
  });
  PLANTS.group.add(GRASS.group);
}

function closeGrass3D() {
  for (const {mesh} of GRASS.rings) {
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
  for (const {heights, kinds} of GRASS.lawns) {
    heights.dispose();
    kinds.dispose();
  }
  Object.assign(GRASS, {group: null, lawn: null, lawns: [], rings: [], at: null});
}

const DRY_BIOMES = {steppe: 0.75, savanna: 0.9, medit: 0.6, tundra: 0.55, alpine: 0.3, desert: 1};
const GRASS_LENGTH = {steppe: 0.55, savanna: 0.7, swamp: 0.7, meadow: 0.36, tundra: 0.16};

/** Cover, dryness and length of the grass at a place, 0..1; length 1 is a metre. */
function grassAt(x, z, height, obstacles) {
  const mx = toMapPx(x),
    my = toMapPx(z);
  if (isUnderWater(mx, my, height)) return [0, 0, 0];
  const veg = vegetationAt(x, z),
    biome = BIOMES[resolvedBiome(Math.floor(my) * N + Math.floor(mx))]?.id;
  let cover = veg.grass * (0.55 + 0.9 * patchiness(x, z, 5.5, 21));
  if (veg.perHa > 100) cover *= smooth((patchiness(x, z, 11, 22) - 0.25) / 0.4); // light spots only
  cover *= 1 - smooth((groundTilt(x, z, height) - 27) / 11);
  for (const obstacle of obstacles) {
    const away = obstacleDistance(obstacle, x, z);
    if (away < 1.2) cover *= smooth(away / 1.2);
    if (!cover) break;
  }
  const dry = (DRY_BIOMES[biome] ?? 0.12) + 0.4 * (patchiness(x, z, 23, 24) - 0.5),
    length = GRASS_LENGTH[biome] ?? 0.24;
  return [cover, dry, length * (0.75 + 0.5 * patchiness(x, z, 8, 25))];
}

/** Makes the map of the surroundings of the camera. */
function drawLawn({x, z}) {
  GRASS.lawn = GRASS.lawns[(GRASS.lawns.indexOf(GRASS.lawn) + 1) % GRASS.lawns.length];
  GRASS.shared.uLawn.value = GRASS.lawn.heights;
  GRASS.shared.uKind.value = GRASS.lawn.kinds;
  const {heights, kinds} = GRASS.lawn,
    half = (LAWN_SIDE / 2) * LAWN_STEP_M,
    x0 = Math.round(x / LAWN_STEP_M) * LAWN_STEP_M - half,
    z0 = Math.round(z / LAWN_STEP_M) * LAWN_STEP_M - half,
    base = groundAtM(x, z);
  const near = new Set();
  for (const dx of [0, 2 * half])
    for (const dz of [0, 2 * half]) {
      const key = plotKey(Math.floor((x0 + dx) / PLOT_M), Math.floor((z0 + dz) / PLOT_M));
      for (const obstacle of BUILT_UP.plots.get(key) || []) near.add(obstacle);
    }
  // only what lies close enough to matter
  const reach = half * 1.5,
    obstacles = [...near].filter((obstacle) => obstacleDistance(obstacle, x, z) < reach);
  const bores = nearBores(x, z, reach);
  for (let j = 0; j < LAWN_SIDE; j++)
    for (let i = 0; i < LAWN_SIDE; i++) {
      const at = j * LAWN_SIDE + i,
        px = x0 + i * LAWN_STEP_M,
        pz = z0 + j * LAWN_STEP_M,
        height = groundAtM(px, pz);
      const [cover, dry, length] = grassAt(px, pz, height, obstacles),
        isOpen = !bores.length || !isAtPortal(bores, px, height, pz);
      heights.image.data[at] = height - base;
      kinds.image.data[at * 4] = isOpen ? clamp(cover, 0, 1) * 255 : 0;
      kinds.image.data[at * 4 + 1] = clamp(dry, 0, 1) * 255;
      kinds.image.data[at * 4 + 2] = clamp(length, 0, 1) * 255;
    }
  heights.needsUpdate = kinds.needsUpdate = true;
  GRASS.at = {x, z, x0, z0, base, serial: CHUNKS.serial, plants: PLANTS.vegetation};
}

/** Keeps the grass around the camera of a walker. */
function stepGrass3D() {
  const {group, rings} = GRASS;
  const {x, y, z} = cameraInMetres();
  group.visible = WALK.isOn && y - toShown(groundAtM(x, z)) < 40;
  if (!group.visible) return;
  const {at} = GRASS;
  const isStale =
    !at ||
    at.plants !== PLANTS.vegetation ||
    Math.hypot(at.x - x, at.z - z) > LAWN_MOVE_M ||
    (at.serial !== CHUNKS.serial && isRefined3D());
  if (isStale) {
    drawLawn({x, z});
    need3D = true;
  }
  const {x0, z0, base} = GRASS.at;
  GRASS.shared.uLawnAt.value.set(x0 - x, z0 - z, LAWN_STEP_M, y - toShown(base));
  for (const {ring, mesh} of rings)
    mesh.material.uniforms.uSlide.value.set(x / ring.gap, z / ring.gap);
}
