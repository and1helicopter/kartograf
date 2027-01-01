/* ================= 3D water: sea, lakes and rivers of the natural look ================= */
// The ground under water is dimmed by the ground material itself (throughWater). The surface adds
// what lies on it: the reflected sky, the glint of the sun, waves and the foam at the shore.
const deepWater3D = (THREE) =>
  lin(THREE, STYLE.palette.deep)
    .multiplyScalar(0.62)
    .add(new THREE.Color(0.001, 0.013, 0.012));

const WATER_VERTEX = `
#include <common>
#include <clipping_planes_pars_vertex>
varying vec3 vPlace;
#ifdef RIVER
  attribute vec3 color;
  varying vec2 vFlow;
  varying float vFoam;
#endif
void main() {
  #include <begin_vertex>
  #include <project_vertex>
  #include <clipping_planes_vertex>
  vPlace = (modelMatrix * vec4(position, 1.0)).xyz;
  #ifdef RIVER
    vFlow = uv;
    vFoam = smoothstep(0.08, 0.6, color.r);
  #endif
}`;

const WATER_FRAGMENT = `
#include <common>
#include <clipping_planes_pars_fragment>
${AIR_GLSL}
uniform sampler2D uWaves, uShade;
uniform vec3 uDeep, uLight, uWaterLook, uShallow, uDeepTint, uFoamTint;
uniform float uFootprint, uSheet; // uSheet: 1 over the map, 0 the open sea around it
varying vec3 vPlace;
#ifdef RIVER
  uniform sampler2D uFlow;
  varying vec2 vFlow;
  varying float vFoam;
#endif
vec2 ripples(vec2 at, float size, vec2 wind, float foot) {
  float shown = 1.0 - smoothstep(0.004, 0.05, foot / size);
  if (shown < 0.01) return vec2(0.0);
  return (texture2D(uWaves, at / size + wind * uTime).xy - 0.5) * shown;
}
vec3 finished(vec3 colour) {
  #ifdef TONE_MAPPING
    colour = toneMapping(colour);
  #endif
  return linearToOutputTexel(vec4(colour, 1.0)).rgb;
}
void main() {
  #include <clipping_planes_fragment>
  #ifdef DEPTHS
    gl_FragColor = vec4(finished(throughAir(uDeep, waterEntry(vPlace, 0.0))), 1.0);
    return;
  #endif
  vec3 way = vPlace - cameraPosition, ray = normalize(way);
  float away = length(way) * uMetres, foot = away * uFootprint;
  vec2 at = vPlace.xz * uMetres;
  vec2 map = vPlace.xz / 1000.0 + 0.5;
  vec4 shade = mix(vec4(1.0), texture2D(uShade, map), uSheet);
  float depth = mix(40.0, 40.0 - shade.b * 80.0, uSheet);

  vec2 slope = ripples(at, 47.0, vec2(0.021, 0.013), foot) * 0.9
    + ripples(at.yx + 9.0, 13.0, vec2(-0.05, 0.034), foot) * 0.8
    + ripples(at + 31.0, 310.0, vec2(0.006, 0.009), foot) * 0.9
    + ripples(at.yx, 1900.0, vec2(0.0016, -0.001), foot) * 0.5;
  #ifdef RIVER
    vec4 current = texture2D(uFlow, vec2(vFlow.x, vFlow.y - uTime * 0.12));
    slope = slope * 0.35 + (current.rg - 0.7) * 0.25;
    float foam = max(vFoam, 0.08 * smoothstep(0.84, 0.98, current.g));
  #else
    slope *= 0.35 + 0.65 * smoothstep(0.0, 9.0, depth);
    // the last metre of water breaks at the shore
    float beat = texture2D(uWaves, at / 37.0 + 0.01 * uTime).b + 0.12 * sin(uTime * 0.8 + depth * 4.0);
    float foam = uSheet * (1.0 - smoothstep(0.15, 0.9, depth)) * smoothstep(0.45, 0.62, beat)
      * (1.0 - smoothstep(3.0, 14.0, foot)) * 0.75;
  #endif
  slope *= uWaterLook.z;
  // gusts and slicks keep a wide sea from looking like one sheet
  float gust = texture2D(uWaves, at / 5200.0 + uTime * 0.0006).b * 0.34
    + texture2D(uWaves, mat2(0.788, 0.616, -0.616, 0.788) * at / 7300.0).b * 0.33 // no rows of tiles
    + texture2D(uWaves, at.yx / 17000.0).b * 0.33;
  vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));
  float facing = max(dot(-ray, normal), 0.02);
  // far waves hide their backs: the sea never mirrors like glass at the horizon
  float shine = 0.02 + 0.98 * pow(1.0 - facing, 5.0);
  shine = min(shine, 0.62) * (0.82 + 0.5 * gust);
  vec3 mirrored = reflect(ray, normal);
  mirrored.y = abs(mirrored.y) + 0.06;
  vec3 sky = skyColour(normalize(mirrored)) * 0.86;
  // unseen small waves spread the glint
  float spread = smoothstep(0.02, 4.0, foot), aim = max(dot(normalize(mirrored), uSun), 0.0);
  float glint = mix(1.1 * pow(aim, 300.0), 0.26 * pow(aim, 36.0), spread) * shade.r * (0.6 + 0.8 * gust);
  vec3 light = sky * shine + vec3(1.0, 0.86, 0.66) * uSunTint * glint;
  // drawn water is a colour of its own with a hard edge of foam; real water is only as clear as the style says
  bool isDrawn = uWaterLook.x > 0.5;
  float veil = isDrawn ? uWaterLook.y * 0.92 : max(0.0, (uWaterLook.y - 0.78) / 0.22) * 0.6;
  float deepness = smoothstep(0.0, 30.0, depth);
  if (uWaterLook.x > 1.5) deepness = floor(deepness * 3.0 + 0.5) / 3.0;
  vec3 own = mix(uShallow, uDeepTint, deepness) * (0.35 + 0.65 * shade.r) * (0.9 + 0.2 * gust);
  if (isDrawn) {
    light = sky * min(shine, 0.22) + uSunTint * step(0.5, glint) * 0.5;
    shine = min(shine, 0.22);
    glint = step(0.5, glint) * 0.5;
  }

  #ifdef RIVER
    vec3 body = (uDeep * 0.35 + vec3(0.018, 0.040, 0.034)) * (0.85 + 0.4 * current.g);
    body = mix(body, own, isDrawn ? 1.0 : veil);
    vec3 colour = mix(body + light, vec3(0.62, 0.68, 0.70) * uFoamTint * (0.35 + 0.65 * shade.r) * (0.5 + 0.7 * current.g), foam);
    // the water does not end at a ruler: small bays and spits, 5 to 60 m long
    float bays = texture2D(uWaves, at / 210.0).b * 0.09 + texture2D(uWaves, at.yx / 37.0).b * 0.05 - 0.045;
    float edge = smoothstep(0.0, 0.05, min(vFlow.x, 1.0 - vFlow.x) - max(0.0, bays));
    gl_FragColor = vec4(finished(throughAir(colour, vPlace)), max(edge, vFoam) * 0.94);
  #else
    // the light of the surface over the ground that is already drawn
    float cover = clamp(shine + glint, 0.0, 0.95);
    vec3 surface = light / max(cover, 0.02);
    if (veil > 0.0) {
      surface = own * (1.0 - cover) + light;
      cover = mix(cover, 1.0, veil);
    }
    if (uWaterLook.x > 1.5) {
      // two lines of foam that breathe along the shore
      float line = depth + 0.35 * sin(uTime * 0.9 + at.x * 0.05) + 0.5 * (gust - 0.5);
      foam = uSheet * (1.0 - step(0.7, line) + step(1.5, line) * (1.0 - step(1.9, line))) * (1.0 - smoothstep(10.0, 40.0, foot));
    }
    cover *= smoothstep(-0.1, 0.5, depth);
    surface = mix(surface, vec3(0.80, 0.84, 0.86) * uFoamTint * (0.3 + 0.7 * shade.r), foam);
    cover = max(cover, foam);
    vec3 top = finished(throughAir(surface, vPlace));
    #ifdef OPEN_SEA
      vec3 under = throughAir(uDeep * uLight, vPlace);
      float end = smoothstep(4000.0, 11000.0, length(way));
      vec3 colour = mix(finished(under), top, cover);
      gl_FragColor = vec4(mix(colour, finished(hazeColour(ray)), end), 1.0);
    #else
      gl_FragColor = vec4(top, cover);
    #endif
  #endif
}`;

/**
 * @param {{isRiver?: boolean, isOpenSea?: boolean, isDepths?: boolean, map?: THREE.Texture}} kind
 *   map: flow of a river
 */
function waterMaterial3D(
  THREE,
  {isRiver = false, isOpenSea = false, isDepths = false, map = null} = {},
) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      ...AIR,
      uShade: reliefUniforms.uShade,
      uFootprint: groundSwitches.uFootprint,
      uWaves: {value: groundTextures3D(THREE).wave},
      uDeep: {value: deepWater3D(THREE)},
      uLight: {value: new THREE.Vector3(1, 1, 1)},
      uSheet: {value: isOpenSea || built.window ? 0 : 1},
      uFlow: {value: map},
    },
    vertexShader: WATER_VERTEX,
    fragmentShader: WATER_FRAGMENT,
    defines: {
      ...(isRiver && {RIVER: 1}),
      ...(isOpenSea && {OPEN_SEA: 1}),
      ...(isDepths && {DEPTHS: 1}),
    },
    transparent: !isOpenSea && !isDepths,
    depthWrite: isOpenSea || isDepths || isRiver,
    side: isRiver || isDepths ? THREE.DoubleSide : THREE.FrontSide,
    clipping: true,
  });
  if (!isRiver && !isOpenSea && !isDepths) keepBoresDry(material);
  material.map = map; // disposed with the material, see disposeMaterial3D
  return material;
}

const OPEN_SEA_REACH = 14000; // world units from the middle of the map

/** Most of the border of the map lies under the sea: then the sea goes on outside. */
function isIslandMap() {
  const sea = seaLevel();
  let wet = 0;
  for (let k = 0; k < N; k++)
    for (const i of [k, (N - 1) * N + k, k * N, k * N + N - 1]) if (elev[i] < sea) wet++;
  return wet > 0.5 * 4 * N;
}

function openSeaGeometry(THREE) {
  const far = OPEN_SEA_REACH,
    position = [];
  // four strips around the block of the map, each split so that no triangle gets extremely long
  for (const [x0, z0, x1, z1] of [
    [-far, -far, far, -500],
    [-far, 500, far, far],
    [-far, -500, -500, 500],
    [500, -500, far, 500],
  ])
    position.push(x0, 0, z0, x0, 0, z1, x1, 0, z0, x1, 0, z0, x0, 0, z1, x1, 0, z1);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  return geometry;
}

function seaDepthsGeometry(THREE) {
  const {bottom} = CHUNKS,
    corners = [-500, -500, 500, -500, 500, 500, -500, 500, -500, -500],
    position = [];
  for (let k = 0; k < 8; k += 2) {
    const [x0, z0, x1, z1] = corners.slice(k, k + 4);
    position.push(x0, 0, z0, x0, bottom, z0, x1, 0, z1, x1, 0, z1, x0, bottom, z0, x1, bottom, z1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  return geometry;
}

function addNaturalWater3D(THREE) {
  const {minH, low, baseH, upm, left, right, north, south} = built;
  groundSwitches.uHasWater.value = +v3.water;
  T3.lakeMeshes = [];
  T3.ocean = null;
  if ((built.window ? low : minH) < seaLevel()) {
    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(right - left, south - north),
      waterMaterial3D(THREE),
    );
    water.rotation.x = -Math.PI / 2;
    water.position.set((left + right) / 2, 0, (north + south) / 2);
    water.visible = v3.water;
    T3.group.add(water);
    T3.water = water;
    if (!built.window && isIslandMap()) {
      T3.ocean = new THREE.Mesh(openSeaGeometry(THREE), waterMaterial3D(THREE, {isOpenSea: true}));
      T3.ocean.visible = v3.water;
      // seen from inside, the water goes on beyond the edge of the block
      T3.ocean.add(
        new THREE.Mesh(seaDepthsGeometry(THREE), waterMaterial3D(THREE, {isDepths: true})),
      );
      T3.group.add(T3.ocean);
    }
  }
  for (const lake of recordsLeftIn('lakes', 'scene')) {
    if (built.window && lake.level < low) continue;
    const outline = new THREE.Shape(
      lake.pts.map(([x, y]) => new THREE.Vector2((x / N - 0.5) * 1000, -(y / N - 0.5) * 1000)),
    );
    const material = waterMaterial3D(THREE);
    material.uniforms.uSheet.value = 0;
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(outline), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = (lake.level - baseH) * upm;
    mesh.visible = v3.water;
    T3.group.add(mesh);
    T3.lakeMeshes.push(mesh);
  }
}

/** Keeps what depends on the camera and on the time up to date. */
function lookFromHere3D() {
  AIR.uStretch.value = vExag();
  if (built) {
    placeOctaves();
    updateGrid3D();
  }
  // the shaders multiply it by the distance; among parallel rays it is true at the centre of the view
  const pixel = isParallel3D() ? pixelAt3D(1) / orbit.r : pixelAt3D(1);
  groundSwitches.uFootprint.value = pixel / T3.renderer.getPixelRatio();
}

const MOVING_WATER_KM = 12; // from the camera; farther waves cannot be seen
const MOVING_RIVER_KM = 1.5;

/** Whether there is water in the picture that is near enough for its waves to be seen. */
function seesWater3D({frustum, eye}) {
  const reach = (km) => km / meta.km / 0.001,
    seaReach = reach(MOVING_WATER_KM);
  if (T3.water)
    for (const {mesh, lo} of CHUNKS.shown) {
      if (lo > seaLevel() || !frustum.intersectsObject(mesh)) continue;
      const {center, radius} = mesh.geometry.boundingSphere,
        middle = mesh.localToWorld(center.clone());
      if (middle.distanceTo(eye) - radius < seaReach) return true;
    }
  if (T3.lakeMeshes?.some((mesh) => frustum.intersectsObject(mesh))) return true;
  const point = eye.clone(),
    riverReach = reach(MOVING_RIVER_KM);
  return rivers.some(({course, pts}) =>
    (course || pts).some(([x, y]) => {
      point.set((x / N - 0.5) * 1000, 0, (y / N - 0.5) * 1000);
      if (Math.hypot(point.x - eye.x, point.z - eye.z) > riverReach) return false;
      point.y = toShown(surfaceAt(x, y)) * built.upm;
      return point.distanceTo(eye) < riverReach && frustum.containsPoint(point);
    }),
  );
}

/** Whether the picture has to go on because of the waves. */
function hasMovingWater3D() {
  AIR.uTime.value = (performance.now() / 1000) % 3600;
  if (BUDGET.isSoftware || !v3.water || !hasRichLook3D() || !built || document.hidden) return false;
  const isWet = CHUNKS.root ? CHUNKS.seesWater : T3.water || T3.lakeMeshes?.length;
  if (!isWet) return false;
  // while tiles are loading they need the time more
  return isRefined3D() || performance.now() - BUDGET.last > 120;
}
