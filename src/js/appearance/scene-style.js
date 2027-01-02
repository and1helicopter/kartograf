/* ================= Appearance: the style of the world as the 3D view needs it ================= */
// The natural 3D look was made by eye, with colours of its own. They stay the picture of the style «Реализм». Any other
// style moves each of them as far as its value is from the value of «Реализм», in linear light: so nothing has to be
// matched twice, and a style that changes one value changes one thing.
// Places, sizes, heights and collisions never depend on a style.

const REALISM = STYLE_PRESETS.realism;
const SUN_REACH = 1070; // world units to the sun
const SUN_TURN = 165.4; // degrees between «Азимут солнца» of a style and the sun of this view
const SUN_LOW = 29.1; // degrees: height of this view's sun for the height of «Реализм»

/** Ways of drawing by kind, as the shaders know them. Something that is not here is drawn as natural. */
const GROUND_LOOKS = {natural: 0, painted: 1, flat: 2, pixel: 3, cel: 4};
const WATER_LOOKS = {realistic: 0, flat: 1, toon: 2};
const SKIN_LOOKS = {natural: 0, painted: 1, flat: 2, pixel: 3, toon: 4};
const PLANT_SHAPES = {natural: 0, rounded: 1, faceted: 2, blocky: 3};
const SHAPE_OF_TREES = {
  natural: 'natural',
  painted: 'rounded',
  toon: 'rounded',
  lowpoly: 'faceted',
};

// which biome of the palette gives a species its green
const LEAF_BIOMES = {
  conifer: 'taiga',
  broadleaf: 'broadleaf',
  palm: 'jungle',
  acacia: 'savanna',
  shrub: 'medit',
};

/* ---------- colours ---------- */

const toLinear = (value) => {
  const v = value / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const linearOf = (colour) => hex(colour).map(toLinear);

/** How far a colour of the style is from the one of «Реализм», channel by channel. */
function colourShift(path) {
  const now = linearOf(getPath(STYLE, path)),
    was = linearOf(getPath(REALISM, path));
  return now.map((v, k) => clamp((v + 0.01) / (was[k] + 0.01), 0.1, 8));
}
const numberShift = (path) => getPath(STYLE, path) / getPath(REALISM, path);
const times = (colour, ...shifts) =>
  colour.map((v, k) => shifts.reduce((product, shift) => product * (shift[k] ?? shift), v));
function saturated(colour, amount) {
  const grey = colour[0] * 0.3 + colour[1] * 0.6 + colour[2] * 0.1;
  return colour.map((v) => Math.max(0, grey + (v - grey) * amount));
}

/* ---------- kinds ---------- */

/** The family of tree shapes that a style asks for. */
const treeShapeOf = ({trees: {kind, shape = 'auto'}}) => {
  const id = shape === 'auto' ? SHAPE_OF_TREES[kind] : shape;
  return id in PLANT_SHAPES ? id : 'natural';
};
const plantShapeId = () => treeShapeOf(STYLE);
const skinLookId = () => {
  const {kind, skin} = STYLE.buildings;
  const id = skin === 'auto' ? kind : skin;
  return id in SKIN_LOOKS ? id : 'natural';
};
const groundLookId = () => (STYLE.ground.kind in GROUND_LOOKS ? STYLE.ground.kind : 'natural');
const waterLookId = () => (STYLE.water.kind in WATER_LOOKS ? STYLE.water.kind : 'realistic');

/** Kinds that a style asks for and this page does not have. @returns {{path: string, kind: string}[]} */
function missingKinds(style = STYLE) {
  const known = [
    ['ground.kind', GROUND_LOOKS],
    ['water.kind', WATER_LOOKS],
    ['trees.kind', SHAPE_OF_TREES],
    ['trees.shape', {auto: 0, ...PLANT_SHAPES}],
    ['buildings.kind', SKIN_LOOKS],
    ['buildings.skin', {auto: 0, ...SKIN_LOOKS}],
  ];
  return known
    .map(([path, kinds]) => ({path, kind: getPath(style, path), kinds}))
    .filter(({kind, kinds}) => !(kind in kinds));
}

/* ---------- light ---------- */

/** @returns {number[]} from the ground towards the sun of the natural look, in world units */
function sunOf(style = STYLE) {
  const {sunElev, sunAz} = style.sky,
    usual = REALISM.sky.sunElev;
  const high =
    sunElev <= usual
      ? (SUN_LOW * sunElev) / usual
      : lerp(SUN_LOW, 85, (sunElev - usual) / (90 - usual));
  const rise = (Math.max(3, high) * Math.PI) / 180,
    azimuth = ((sunAz + SUN_TURN) * Math.PI) / 180;
  const flat = Math.cos(rise) * SUN_REACH;
  return [Math.sin(azimuth) * flat, Math.sin(rise) * SUN_REACH, -Math.cos(azimuth) * flat];
}

const TONE_CURVES = {
  aces: ['ACESFilmicToneMapping', 1.05],
  neutral: ['ReinhardToneMapping', 1.35],
  none: ['LinearToneMapping', 0.55],
};
const toneCurve = () => TONE_CURVES[STYLE.post.tonemap] || TONE_CURVES.aces;

/** Steps of light: 0 is smooth. Drawn kinds have a few flat tones instead. */
const lightSteps = () => clamp(Math.round(STYLE.map.steps) || 3, 2, 6);

/** Colours and numbers of the scene for the style that is shown. */
function sceneStyle() {
  const {sky, post, trees, ground, water, palette} = STYLE;
  const sun = colourShift('sky.sun'),
    low = colourShift('sky.horizon'),
    high = colourShift('sky.zenith');
  const day = low.map((v, k) => (v + high[k]) / 2),
    steps = lightSteps();
  const leaves = PLANT_KINDS.map(({id, leaf}) =>
    saturated(times(leaf, colourShift(`palette.${LEAF_BIOMES[id]}`)), trees.sat),
  );
  const shape = PLANT_SHAPES[plantShapeId()],
    isDrawn = trees.kind === 'toon' || trees.shape === 'blocky';
  const ground_ = GROUND_LOOKS[groundLookId()],
    skin = SKIN_LOOKS[skinLookId()],
    deep = linearOf(palette.deep),
    shallow = linearOf(palette.shallow);
  return {
    uSkyHigh: times([0.065, 0.19, 0.5], high),
    uSkyLow: times([0.5, 0.66, 0.86], low),
    uSunTint: sun,
    uHazeTint: colourShift('sky.fogColor').map((v, k) => clamp(v / low[k], 0.3, 2)),
    uHaze: numberShift('sky.fog'),
    uGrade: [1 + post.saturation / 100, 1 + post.contrast / 130],
    uSunLight: times([3.1, 2.79, 2.38], sun, numberShift('sky.sunIntensity')),
    uSkyLight: times([1, 1, 1], day, sky.ambient),
    uGroundLight: times([1, 1, 1], colourShift('sky.ground'), sky.ambient),
    uShadow: clamp(sky.shadows, 0, 1),
    uLeaf: leaves,
    uPlantLook: [isDrawn ? steps : 0, trees.outline, shape],
    uFresh: saturated(times([0.062, 0.098, 0.022], colourShift('palette.meadow')), trees.sat),
    uDried: saturated(times([0.2, 0.158, 0.066], colourShift('palette.steppe')), trees.sat),
    uGroundLook: [ground_, clamp(ground.tile, 0.25, 6), ground.bump, ground_ > 2 ? steps : 0],
    uSnow: times([0.8, 0.84, 0.9], colourShift('palette.snow')),
    uWaterLook: [
      WATER_LOOKS[waterLookId()],
      water.alpha,
      clamp(1 + 2.2 * (REALISM.water.smooth - water.smooth), 0.5, 3),
    ],
    uShallow: shallow.map((v) => v * 0.75),
    uDeepTint: deep.map((v) => v * 0.85),
    uFoamTint: colourShift('map.foamColor'),
    uSkinLook: [skin, skin > 2 ? steps : 0, STYLE.buildings.outline],
  };
}

/** What three.js calls each uniform by. */
function uniformValue(THREE, value, old) {
  if (typeof value === 'number') return value;
  if (Array.isArray(value[0])) return value.map((v, k) => uniformValue(THREE, v, old?.[k]));
  const vector = old || new THREE[`Vector${value.length}`]();
  return vector.set(...value);
}
/** Hands the style to the materials that stand: no program is made again. */
function syncSceneStyle(THREE) {
  for (const [name, value] of Object.entries(sceneStyle()))
    AIR[name].value = uniformValue(THREE, value, AIR[name].value);
  AIR.uSun.value ||= new THREE.Vector3();
  AIR.uSun.value.set(...sunOf()).normalize();
}

/** Sun, sky light and tone of the natural look. */
function lightNaturalLook3D(THREE) {
  const {dir, hemi, renderer, scene} = T3;
  const [curve, exposure] = toneCurve();
  setToneCurve3D(THREE[curve]);
  renderer.toneMappingExposure = exposure * 2 ** STYLE.post.exposure;
  dir.position.set(...sunOf());
  const light = AIR.uSunLight.value;
  dir.intensity = Math.max(light.x, light.y, light.z, 0.001);
  dir.color.setRGB(light.x, light.y, light.z).multiplyScalar(1 / dir.intensity);
  hemi.intensity = 1.35;
  hemi.color.set(0xbccfe6).multiply(new THREE.Color(...AIR.uSkyLight.value.toArray()));
  hemi.groundColor.set(0x6a5a48).multiply(new THREE.Color(...AIR.uGroundLight.value.toArray()));
  // the simple look has no sky of its own
  const isUsualSky = STYLE.sky.horizon === REALISM.sky.horizon;
  if (!hasRichLook3D() && !isUsualSky) scene.background = new THREE.Color(STYLE.sky.horizon);
}

/** The tone curve is part of every program: the materials have to be made again when it changes. */
function setToneCurve3D(curve) {
  const {renderer, scene} = T3;
  if (renderer.toneMapping === curve) return;
  renderer.toneMapping = curve;
  scene.traverse(({material, customDepthMaterial}) => {
    for (const one of [material, customDepthMaterial].flat()) if (one) one.needsUpdate = true;
  });
}

/* ---------- after a change of the style ---------- */

// Values that are in the shapes of the scene or in its pictures. The others reach it through uniforms.
const BUILT_IN_SECTIONS = ['palette', 'buildings'];
const SIGN_SECTIONS = ['labels', 'signs'];

const differsIn = (before, sections) =>
  sections.some((section) => !sameValue(before[section], STYLE[section]));

/** Brings the open 3D view in line with the style; the camera, the selection and the walk stay. */
function restyleScene3D(before) {
  need3D = true;
  if (!T3 || !built || !isSceneShown()) return; // an opened view is built anew
  if (differsIn(before, BUILT_IN_SECTIONS)) build3D(true);
  else applyLook3D();
  if (differsIn(before, SIGN_SECTIONS)) placePois3D();
  GRASS.at = null;
  for (const mesh of [T3.water, ...T3.lakeMeshes])
    if (mesh && !mesh.material.uniforms) mesh.material.opacity = simpleWaterOpacity(mesh);
  refreshShade();
}
const simpleWaterOpacity = (mesh) => (mesh === T3.water ? 0.34 : STYLE.water.alpha);
