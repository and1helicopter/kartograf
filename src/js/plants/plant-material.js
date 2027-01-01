/* ================= Plants in 3D: materials and the pictures of far trees ================= */
// A tree nearby is drawn with all its twigs. Farther away it is one quad with a picture of the same
// tree, taken once per page from twelve sides. Both are lit by the same few lines.
const PLANT_KIND_COUNT = PLANT_KINDS.length * PLANT_VARIANTS;
const PICTURE_SIDE = 192; // texels
const PICTURE_TURNS = 6;
const PICTURE_RISES = [0.14, 0.87]; // radians above the horizon that the pictures are taken from
const PICTURES_ACROSS = 16;
const PICTURES_DOWN = Math.ceil(
  (PLANT_KIND_COUNT * PICTURE_TURNS * PICTURE_RISES.length) / PICTURES_ACROSS,
);

const PLANT_NEAR_M = 40; // up to here with all twigs
const PLANT_THIN = [600, 1300]; // metres between which only some trees are left
const PLANT_FADE = [1200, 3000]; // and between which those go
const PLANT_FAR_SHARE = 0.3;

const plantSwitches = {
  uNear: {value: null}, // metres between which the picture takes over from the full tree
  uReach: {value: 1}, // share of the usual distances, less on a slow graphics card
};

const PLANT_GLSL = `
uniform sampler2D uShade;
uniform vec3 uLeaf[${PLANT_KINDS.length}];
uniform vec3 uPlantLook; // steps of light, outline, shape
float reliefSun(vec3 place) { return texture2D(uShade, place.xz * 0.001 + 0.5).r; }
// sun and sky on leaves: they let light through and hide each other
vec3 litPlant(vec3 colour, vec3 normal, float open, float isLeaf, float sunlit, vec3 place) {
  vec3 view = normalize(cameraPosition - place);
  float facing = dot(normal, uSun), against = pow(max(-dot(view, uSun), 0.0), 3.0);
  float sun = mix(max(facing, 0.0), max((facing + 0.3) / 1.3, 0.0) + 0.55 * against * open, isLeaf);
  sun = steppedLight(sun, uPlantLook.x);
  sunlit = mix(1.0 - uShadow, 1.0, sunlit);
  vec3 sky = mix(vec3(0.42, 0.40, 0.28) * uGroundLight, vec3(0.74, 0.81, 0.90) * uSkyLight, normal.y * 0.5 + 0.5) * 1.35;
  #ifndef NO_INK
  // ink around a crown
  colour *= 1.0 - 0.75 * min(1.0, uPlantLook.y) * isLeaf * (1.0 - smoothstep(0.08, 0.16 + 0.2 * uPlantLook.y, abs(dot(normal, view))));
  #endif
  // under a crown one sees the light that comes through the leaves
  float through = isLeaf * smoothstep(-0.25, 0.75, -view.y) * reliefSun(place) * (0.25 + 0.75 * open);
  return colour * (uSunLight * sun * sunlit * (0.35 + 0.65 * open) + sky * open + vec3(1.4, 1.95, 0.7) * uSunTint * through);
}
// a tree comes and goes leaf by leaf, the light ones first and last
float shownPart(float share, float tone) { return smoothstep(-0.03, 0.03, tone - 1.06 + 1.12 * share); }
vec3 plantColour(float kind, float tint, float tone, float isLeaf) {
  vec3 leaf = uLeaf[int(kind) / ${PLANT_VARIANTS}];
  leaf *= mix(vec3(0.80, 0.90, 1.0), vec3(1.28, 1.10, 0.95), tint) * (0.5 + 1.0 * tone);
  vec3 bark = mix(vec3(0.075, 0.056, 0.040), vec3(0.13, 0.115, 0.095), tint) * (0.45 + 0.9 * tone);
  return mix(bark, leaf, isLeaf);
}
vec4 finishedPlant(vec3 colour, vec3 place, float cover) {
  colour = throughAir(colour, place);
  #ifdef TONE_MAPPING
    colour = toneMapping(colour);
  #endif
  return vec4(linearToOutputTexel(vec4(colour, 1.0)).rgb, cover);
}
`;

// the place of a plant in the world and its form, for all plant shaders
const PLANT_VERTEX = `
attribute vec4 place; // metres: east, altitude, south, and the turn
attribute vec4 form; // size, kind, rank, tint
uniform float uMetres, uStretch, uBase;
// no two plants of a shape are alike: slimmer or wider, and not quite upright. The place counts from the foot
vec3 asGrown(vec3 at, float tint, float angle) {
  float width = 0.84 + 0.34 * fract(tint * 7.31), lean = 0.07 * fract(tint * 13.7);
  return vec3(at.x * width + at.y * lean * cos(angle * 3.0), at.y, at.z * width + at.y * lean * sin(angle * 3.0));
}
vec3 footOf() {
  return (modelMatrix * vec4(place.x / uMetres, (place.y - uBase) * uStretch / uMetres, place.z / uMetres, 1.0)).xyz;
}
vec3 turned(vec3 v, float angle) {
  float c = cos(angle), s = sin(angle);
  return vec3(v.x * c - v.z * s, v.y, v.x * s + v.z * c);
}
`;

const NEAR_PLANT_VERTEX = `
#include <common>
#ifndef CASTS
  #include <shadowmap_pars_vertex>
#endif
${PLANT_VERTEX}
attribute vec2 leaf;
varying vec2 vUv;
varying vec4 vLook; // is leaf, shade, kind, tint
varying vec3 vNormal, vPlace;
varying float vAway;
void main() {
  vec3 foot = footOf();
  vec3 at = asGrown(turned(position * form.x, place.w), form.w, place.w);
  #ifdef CASTS
    // a crown lets spots of light through: not every twig casts a shadow
    if (leaf.x > 0.5 && leaf.x < 1.5 && fract(dot(normal, vec3(37.1, 91.7, 53.3))) < 0.68) at = vec3(0.0);
  #endif
  vec4 worldPosition = vec4(foot + at / uMetres, 1.0);
  vec3 transformedNormal = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
  vUv = uv;
  vLook = vec4(leaf, form.y, form.w);
  vNormal = turned(normal, place.w);
  vPlace = worldPosition.xyz;
  vAway = distance(foot, cameraPosition) * uMetres;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
  #ifndef CASTS
    #include <shadowmap_vertex>
  #endif
}`;

const TWIG_GLSL = `
uniform sampler2D uTwigs;
// cover of a twig, kept up where the small pictures of the texture have lost it
float twigCover(vec2 at, out float tone) {
  vec4 texel = texture2D(uTwigs, at);
  vec2 texels = at * ${TWIG_SIDE * 2}.0, dx = dFdx(texels), dy = dFdy(texels);
  float level = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))));
  tone = texel.r;
  return texel.a * (1.0 + 0.3 * level);
}
`;

const NEAR_PLANT_FRAGMENT = `
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
${AIR_GLSL}
${PLANT_GLSL}
${TWIG_GLSL}
uniform sampler2D uNoise;
uniform vec2 uNear;
varying vec2 vUv;
varying vec4 vLook;
varying vec3 vNormal, vPlace;
varying float vAway;
void main() {
  float cover = 1.0, tone, isLeaf = min(1.0, vLook.x);
  if (vLook.x > 1.5) tone = vUv.x; // a solid crown, see plant-families.js
  else if (vLook.x > 0.5) {
    cover = twigCover(vUv, tone);
    // a twig seen from its edge would be a streak
    vec3 face = normalize(cross(dFdx(vPlace), dFdy(vPlace)));
    cover *= smoothstep(0.08, 0.32, abs(dot(face, normalize(cameraPosition - vPlace))));
    cover = clamp((cover - 0.45) / max(fwidth(cover), 0.001) + 0.5, 0.0, 1.0);
    if (cover < 0.05) discard;
  } else {
    vec4 bark = texture2D(uNoise, vUv * vec2(1.0, 0.35));
    tone = clamp(0.5 + 1.6 * (bark.b - 0.5) + 2.2 * (bark.r - 0.5), 0.0, 1.0);
  }
  // the picture has come up behind before the tree itself goes
  cover *= shownPart(1.0 - smoothstep(mix(uNear.x, uNear.y, 0.5), uNear.y, vAway), tone);
  if (cover < 0.05) discard;
  vec3 colour = plantColour(vLook.z, vLook.w, tone, isLeaf);
  float sunlit = reliefSun(vPlace) * getShadowMask();
  colour = litPlant(colour, normalize(vNormal), vLook.y, isLeaf, sunlit, vPlace);
  gl_FragColor = finishedPlant(colour, vPlace, cover);
}`;

const PLANT_SHADOW_FRAGMENT = `
#include <common>
#include <packing>
${TWIG_GLSL}
varying vec2 vUv;
varying vec4 vLook;
void main() {
  float tone;
  if (vLook.x > 0.5 && vLook.x < 1.5 && twigCover(vUv, tone) < 0.4) discard;
  gl_FragColor = packDepthToRGBA(gl_FragCoord.z);
}`;

const FAR_PLANT_VERTEX = `
${PLANT_VERTEX}
uniform vec2 uFrames[${PLANT_KIND_COUNT}]; // height of the middle and half the width of a picture
uniform vec2 uNear;
uniform float uReach;
varying vec2 vUv;
varying vec4 vLook; // turn of the picture, kind, tint, share shown
varying vec3 vPlace;
void main() {
  vec3 foot = footOf();
  int kind = int(form.y + 0.5);
  bool isShrub = kind >= ${SHRUB_KIND * PLANT_VARIANTS};
  float away = distance(foot, cameraPosition) * uMetres;
  // fewer trees the farther away, none where they would be specks: there the ground shows the wood
  float kept = isShrub ? 1.05 * (1.0 - smoothstep(110.0, 230.0, away / uReach))
    : mix(1.05, ${PLANT_FAR_SHARE}, smoothstep(${PLANT_THIN[0]}.0, ${PLANT_THIN[1]}.0, away / uReach))
      * (1.0 - smoothstep(${PLANT_FADE[0]}.0, ${PLANT_FADE[1]}.0, away / uReach));
  // those that are left grow into the room of the others
  float room = isShrub ? 1.0 : 1.0 + 0.22 * (1.0 - min(1.0, kept));
  float size = form.x * room * smoothstep(0.0, 0.05, kept - form.z), shown = smoothstep(uNear.x, mix(uNear.x, uNear.y, 0.5), away);
  if (size <= 0.0 || shown <= 0.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  vec2 frame = uFrames[kind] * size / uMetres;
  vec3 centre = foot + vec3(0.0, frame.x, 0.0), way = normalize(cameraPosition - centre);
  float azimuth = atan(way.z, way.x), part = ${((Math.PI * 2) / PICTURE_TURNS).toFixed(6)};
  float turn = floor((azimuth - place.w) / part + 0.5), rise = way.y > 0.52 ? 1.0 : 0.0;
  vec3 across = normalize(vec3(way.z, 0.0, -way.x)), above = cross(way, across);
  vPlace = foot + asGrown((centre - foot) + (across * position.x + above * position.y) * frame.y, form.w, place.w);
  float number = float(kind * ${PICTURE_TURNS * PICTURE_RISES.length}) + rise * ${PICTURE_TURNS}.0 + mod(turn, ${PICTURE_TURNS}.0);
  vec2 cell = vec2(mod(number, ${PICTURES_ACROSS}.0), floor(number / ${PICTURES_ACROSS}.0));
  vUv = (cell + position.xy * 0.495 + 0.5) / vec2(${PICTURES_ACROSS}.0, ${PICTURES_DOWN}.0);
  vLook = vec4(azimuth - turn * part, form.y, form.w, shown);
  gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
}`;

const FAR_PLANT_FRAGMENT = `
#include <common>
${AIR_GLSL}
${PLANT_GLSL}
uniform sampler2D uLooks, uFaces;
varying vec2 vUv;
varying vec4 vLook;
varying vec3 vPlace;
void main() {
  vec2 texels = vUv * vec2(textureSize(uLooks, 0)), dx = dFdx(texels), dy = dFdy(texels);
  float level = min(4.0, max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))) - 0.4));
  vec4 look = textureLod(uLooks, vUv, level);
  if (look.a < 0.08) discard;
  look.rgb /= look.a;
  float cover = clamp((look.a * (1.0 + 0.25 * level) - 0.42) / max(fwidth(look.a), 0.001) + 0.5, 0.0, 1.0) * shownPart(vLook.w, look.r);
  if (cover < 0.05) discard;
  vec3 face = textureLod(uFaces, vUv, level).xyz / look.a * 2.0 - 1.0;
  float c = cos(vLook.x), s = sin(vLook.x);
  vec3 normal = normalize(vec3(face.x * c - face.z * s, face.y, face.x * s + face.z * c));
  vec3 colour = plantColour(vLook.y, vLook.z, look.r, look.b);
  // twigs that the picture cannot shade: the side away from the sun lies in the shadow of the crown
  float hidden = mix(0.35, 1.0, smoothstep(-0.25, 0.45, dot(normal, uSun)));
  colour = litPlant(colour, normal, look.g, look.b, reliefSun(vPlace) * hidden, vPlace);
  gl_FragColor = finishedPlant(colour, vPlace, cover);
}`;

let plantModels = null; // shapes, textures and materials of one family of shapes, see plant-families.js

function plantUniforms(THREE, more) {
  return {
    ...AIR,
    ...plantSwitches,
    uShade: reliefUniforms.uShade,
    uBase: {value: 0},
    ...more,
  };
}

/** Everything that plants of any map share. */
function plantModels3D(THREE) {
  const family = plantShapeId();
  if (plantModels?.family === family) return plantModels;
  dropPlantModels();
  plantSwitches.uNear.value ||= new THREE.Vector2(PLANT_NEAR_M * 0.8, PLANT_NEAR_M);
  const shapes = [];
  for (let kind = 0; kind < PLANT_KINDS.length; kind++)
    for (let variant = 0; variant < PLANT_VARIANTS; variant++)
      shapes.push(plantShape(THREE, kind, variant, family));
  const twigs = twigTexture(THREE),
    frames = shapes.map(({reach, height}) => {
      return new THREE.Vector2(height / 2, Math.max(reach, height / 2) * 1.04);
    });
  const pictures = photographPlants(THREE, shapes, twigs, frames);
  const near = new THREE.ShaderMaterial({
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
      ...plantUniforms(THREE, {
        uTwigs: {value: twigs},
        uNoise: {value: groundTextures3D(THREE).wave},
      }),
    },
    vertexShader: NEAR_PLANT_VERTEX,
    fragmentShader: NEAR_PLANT_FRAGMENT,
    side: THREE.DoubleSide,
    lights: true,
  });
  const shadow = new THREE.ShaderMaterial({
    uniforms: near.uniforms,
    defines: {CASTS: 1},
    vertexShader: NEAR_PLANT_VERTEX,
    fragmentShader: PLANT_SHADOW_FRAGMENT,
    side: THREE.DoubleSide,
  });
  const far = new THREE.ShaderMaterial({
    uniforms: plantUniforms(THREE, {
      uFrames: {value: frames},
      uLooks: {value: pictures.looks},
      uFaces: {value: pictures.faces},
    }),
    vertexShader: FAR_PLANT_VERTEX,
    fragmentShader: FAR_PLANT_FRAGMENT,
  });
  near.alphaToCoverage = far.alphaToCoverage = true;
  far.uniforms.uBase = near.uniforms.uBase;
  const textures = [twigs, ...pictures.targets];
  plantModels = {family, shapes, near, shadow, far, quad: plantQuad(THREE), textures};
  return plantModels;
}

/** Frees the shapes of a family that is no longer shown; no plant may stand any more. */
function dropPlantModels() {
  if (!plantModels) return;
  const {shapes, near, shadow, far, quad, textures} = plantModels;
  plantModels = null;
  disposeSoon3D(() => {
    for (const thing of [near, shadow, far, quad, ...textures, ...shapes.map((s) => s.geometry)])
      thing.dispose();
  });
}

function plantQuad(THREE) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3),
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  return geometry;
}

/** Takes the pictures of all plants: tone, shade and leaf or bark in one texture, faces in another. */
function photographPlants(THREE, shapes, twigs, frames) {
  const {renderer} = T3,
    size = [PICTURES_ACROSS * PICTURE_SIDE, PICTURES_DOWN * PICTURE_SIDE],
    camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200),
    scene = new THREE.Scene();
  const material = new THREE.ShaderMaterial({
    uniforms: {uTwigs: {value: twigs}, uWantsFaces: {value: 0}},
    vertexShader: `
attribute vec2 leaf;
varying vec2 vUv, vLeaf;
varying vec3 vNormal;
void main() {
  vUv = uv; vLeaf = leaf; vNormal = normal;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: `
uniform sampler2D uTwigs;
uniform float uWantsFaces;
varying vec2 vUv, vLeaf;
varying vec3 vNormal;
void main() {
  vec4 twig = texture2D(uTwigs, vUv);
  bool isTwig = vLeaf.x > 0.5 && vLeaf.x < 1.5;
  if (isTwig && twig.a < 0.35) discard;
  vec3 look = vec3(isTwig ? twig.r : vLeaf.x > 1.5 ? vUv.x : 0.5, vLeaf.y, min(1.0, vLeaf.x));
  gl_FragColor = vec4(uWantsFaces > 0.5 ? normalize(vNormal) * 0.5 + 0.5 : look, 1.0);
}`,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(shapes[0].geometry, material);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const before = {
    clear: renderer.getClearAlpha(),
    auto: renderer.autoClear,
    shadow: renderer.shadowMap.autoUpdate,
    mapping: renderer.toneMapping,
    planes: renderer.clippingPlanes,
  };
  renderer.clippingPlanes = []; // the caves may cut the scene
  renderer.setClearAlpha(0);
  renderer.autoClear = renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.NoToneMapping;
  const targets = [0, 1].map((wantsFaces) => {
    const target = new THREE.WebGLRenderTarget(...size, {
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      stencilBuffer: false,
    });
    material.uniforms.uWantsFaces.value = wantsFaces;
    renderer.setRenderTarget(target);
    renderer.clear();
    target.scissorTest = true;
    shapes.forEach(({geometry}, kind) => {
      mesh.geometry = geometry;
      const {x: middle, y: half} = frames[kind];
      Object.assign(camera, {left: -half, right: half, top: half, bottom: -half});
      camera.updateProjectionMatrix();
      PICTURE_RISES.forEach((rise, level) => {
        for (let turn = 0; turn < PICTURE_TURNS; turn++) {
          const number = (kind * PICTURE_RISES.length + level) * PICTURE_TURNS + turn,
            angle = (turn * Math.PI * 2) / PICTURE_TURNS,
            away = turnedBy(angle, 100 * Math.cos(rise));
          camera.position.set(away[0], middle + 100 * Math.sin(rise), away[2]);
          camera.lookAt(0, middle, 0);
          const cell = [
            (number % PICTURES_ACROSS) * PICTURE_SIDE,
            Math.floor(number / PICTURES_ACROSS) * PICTURE_SIDE,
            PICTURE_SIDE,
            PICTURE_SIDE,
          ];
          target.viewport.set(...cell);
          target.scissor.set(...cell);
          renderer.setRenderTarget(target);
          renderer.render(scene, camera);
        }
      });
    });
    makeMipmaps3D(target);
    dropDepth3D(target);
    return target;
  });
  renderer.setRenderTarget(null);
  renderer.setClearAlpha(before.clear);
  renderer.autoClear = before.auto;
  renderer.shadowMap.autoUpdate = before.shadow;
  renderer.toneMapping = before.mapping;
  renderer.clippingPlanes = before.planes;
  material.dispose();
  return {looks: targets[0].texture, faces: targets[1].texture, targets};
}

/** Frees the depth buffer of a picture that is finished: it is as large as the picture. */
function dropDepth3D(target) {
  const {renderer} = T3,
    gl = renderer.getContext(),
    kept = renderer.properties.get(target);
  renderer.setRenderTarget(target);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, null);
  gl.deleteRenderbuffer(kept.__webglDepthbuffer);
  kept.__webglDepthbuffer = undefined;
}

function makeMipmaps3D(target) {
  const {renderer} = T3,
    gl = renderer.getContext();
  renderer.state.bindTexture(gl.TEXTURE_2D, renderer.properties.get(target.texture).__webglTexture);
  gl.generateMipmap(gl.TEXTURE_2D);
  renderer.state.unbindTexture();
}
