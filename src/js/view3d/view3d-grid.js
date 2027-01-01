/* ================= Coordinate grid in 3D: lines on the ground and the water, height axis, labels ================= */
// The shader of the ground paints the lines, so they lie on the relief exactly, follow every change
// of it and cannot fight with it for depth. Positions are counted from a major crossing near the
// view: a coordinate of a map 5000 km wide has too few digits in the numbers of a graphics card.
const GRID_LABELS_ASIDE = 5; // to each side of the crossing in the middle of the view
const GRID_LABEL_PX = 14; // height of the letters
const GRID_LABEL_SCALE = 3; // pixels of the picture of a label per pixel of the screen
const GRID_HEIGHT_PX = 70; // the labels of the height axis are at least so far apart
const GRID_HEIGHT_LABELS = 8;
const GRID_POLE_PARTS = 48;

/** Shared by the ground and the overlay of the water. Lengths are world units unless noted. */
const gridUniforms = {
  uGridShown: {value: [0, 0]}, // lines, axes
  uGridEye: {value: [0, 0, 0]}, // camera from the crossing that positions are counted from
  uGridCells: {value: [1, 0]}, // major cells per unit; minor parts of a cell, 0 without them
  uGridKind: {value: 0}, // 0 two families of lines, 1 three of them, 2 hexagons, 3 rings and rays
  uGridRows: {value: [1, 0, 0, 1]}, // what gives the two numbers of a place in the lattice
  uGridRays: {value: 12},
  uGridAxes: {value: [0, 0]}, // the origin from the same crossing
  uGridDots: {value: [1, 0, 0]}, // dots of the negative halves per unit, their phases at the crossing
  uGridNorth: {value: -1}, // direction in which y grows along z
  uGridRatio: {value: 1}, // device pixels per CSS pixel
  uGridViewport: {value: null}, // of the picture that is being drawn, device pixels
  uGridSea: {value: 0}, // 1 while the sea is shown: its surface has the lines, not the bed
};

const GRID_VERTEX = 'varying vec3 vGrid;\nuniform vec3 uGridEye;\n';
// from the position in the view, which is worked out with all digits
const GRID_PLACE = 'vGrid = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz + uGridEye;';

const GRID_GLSL = `
uniform vec2 uGridShown, uGridCells, uGridAxes;
uniform vec3 uGridDots;
uniform vec4 uGridRows;
uniform float uGridNorth, uGridRatio, uGridSea, uGridKind, uGridRays;
// how much of a pixel lines of a width cover; places and sizes of a pixel in CSS pixels
vec2 gridCover(vec2 away, float width) {
  return clamp((0.5 * width - away) * uGridRatio + 0.5, 0.0, 1.0);
}
vec2 gridLines(vec2 at, vec2 pixel, float width) {
  return gridCover(abs(fract(at - 0.5) - 0.5) / pixel, width);
}
// the negative half of an axis; far away the dots melt into a paler line
float gridDots(float along, float pixel) {
  float wave = abs(fract(along) - 0.5) / pixel;
  float dot = clamp((0.2 / pixel - wave) * uGridRatio + 0.5, 0.0, 1.0);
  return mix(dot, 0.4, smoothstep(0.15, 0.4, pixel));
}
vec4 gridOver(vec4 under, vec3 colour, float cover) {
  float whole = cover + under.a * (1.0 - cover);
  return vec4(mix(under.rgb, colour, cover / max(whole, 1e-4)), whole);
}
// how much of a pixel the lines at whole numbers cover, and how large it is in those numbers
float gridFamily(float at, float width, out float size) {
  size = max(length(vec2(dFdx(at), dFdy(at))) * uGridRatio, 1e-9);
  return gridLines(vec2(at), vec2(size), width).x;
}
float gridLattice(vec2 at) {
  vec3 whole, size;
  vec3 sides = vec3(at, at.x + at.y);
  whole.x = gridFamily(sides.x, 1.2, size.x);
  whole.y = gridFamily(sides.y, 1.2, size.y);
  whole.z = gridFamily(sides.z, 1.2, size.z);
  if (uGridKind < 0.5) whole.z = 0.0;
  whole *= (1.0 - smoothstep(0.07, 0.2, size)) * 0.55;
  float ink = max(max(whole.x, whole.y), whole.z);
  if (uGridCells.y > 0.5) {
    vec3 fine;
    whole.x = gridFamily(sides.x * uGridCells.y, 1.0, fine.x);
    whole.y = gridFamily(sides.y * uGridCells.y, 1.0, fine.y);
    whole.z = gridFamily(sides.z * uGridCells.y, 1.0, fine.z);
    if (uGridKind < 0.5) whole.z = 0.0;
    whole *= (1.0 - smoothstep(0.06, 0.16, fine)) * 0.22;
    ink = max(ink, max(max(whole.x, whole.y), whole.z));
  }
  return ink;
}
// hexagons as wide as 1 with a middle at zero; the sides to the east and to the west are upright
float gridHexagons(vec2 at, float size) {
  vec2 rows = vec2(1.0, 1.7320508);
  vec2 one = mod(at + rows * 0.5, rows) - rows * 0.5;
  vec2 other = mod(at, rows) - rows * 0.5;
  vec2 own = abs(dot(one, one) < dot(other, other) ? one : other);
  float inside = 0.5 - max(own.x, dot(own, vec2(0.5, 0.8660254)));
  return gridCover(vec2(inside / size), 1.2).x * (1.0 - smoothstep(0.07, 0.2, size)) * 0.55;
}
float gridRings(vec2 at, float size) {
  float away = length(at);
  float ring = gridCover(vec2(abs(fract(away - 0.5) - 0.5) / size), 1.2).x;
  float turn = atan(at.y, at.x) / 6.2831853 * uGridRays;
  float aside = abs(fract(turn - 0.5) - 0.5) * 6.2831853 / uGridRays * away;
  float ray = gridCover(vec2(aside / size), 1.2).x;
  return max(ring * (1.0 - smoothstep(0.07, 0.2, size)), ray) * 0.55;
}
float gridPattern(vec2 place) {
  if (uGridKind < 1.5)
    return gridLattice(vec2(dot(place, uGridRows.xy), dot(place, uGridRows.zw)) * uGridCells.x);
  // from the origin, where a middle of a hexagon and of the rings is
  vec2 at = uGridKind < 2.5 ? place * uGridCells.x : (place - uGridAxes) * uGridCells.x;
  float size = max(max(length(dFdx(at)), length(dFdy(at))) * uGridRatio, 1e-9);
  return uGridKind < 2.5 ? gridHexagons(at, size) : gridRings(at, size);
}
// colour of the grid at a place and its opacity
vec4 gridInk(vec2 place) {
  vec2 dx = dFdx(place), dy = dFdy(place);
  vec2 pixel = max(vec2(length(vec2(dx.x, dy.x)), length(vec2(dx.y, dy.y))) * uGridRatio, 1e-9);
  vec4 ink = vec4(1.0, 1.0, 1.0, 0.0);
  if (uGridShown.x > 0.5) ink.a = gridPattern(place);
  if (uGridShown.y > 0.5) {
    vec2 away = place - uGridAxes;
    // the axis of x lies where z is that of the origin, and the other way round
    vec2 axes = gridCover(abs(away.yx) / pixel.yx, 2.4);
    vec2 dots = place * uGridDots.x + uGridDots.yz;
    if (away.x < 0.0) axes.x *= gridDots(dots.x, pixel.x * uGridDots.x);
    if (away.y * uGridNorth < 0.0) axes.y *= gridDots(dots.y, pixel.y * uGridDots.x);
    ink = gridOver(ink, vec3(0.898, 0.224, 0.169), axes.x);
    ink = gridOver(ink, vec3(0.184, 0.682, 0.247), axes.y);
  }
  return ink;
}
`;

/** Paints the grid on a material of the ground. @param {number} [curtainFrom] first vertex of the skirts */
function paintGrid3D(shader, curtainFrom = 1e9) {
  Object.assign(shader.uniforms, gridUniforms);
  shader.vertexShader =
    `${GRID_VERTEX}varying float vGridSkirt;\n` +
    shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
       ${GRID_PLACE}
       vGridSkirt = 0.0;
       #if __VERSION__ >= 300
         vGridSkirt = step(${curtainFrom}.0, float(gl_VertexID));
       #endif`,
    );
  // the natural ground knows the water over it, also that of lakes
  const isUnderWater = shader.fragmentShader.includes('paintGround(')
    ? 'waterDepth > 0.0'
    : 'uGridSea > 0.5 && vGrid.y < 0.0';
  shader.fragmentShader =
    `${GRID_GLSL}varying vec3 vGrid;\nvarying float vGridSkirt;\n` +
    shader.fragmentShader.replace(
      '#include <encodings_fragment>',
      `#include <encodings_fragment>
       if (uGridShown.x + uGridShown.y > 0.5) {
         vec4 ink = gridInk(vGrid.xz);
         if (vGridSkirt > 0.0 || (${isUnderWater})) ink.a = 0.0;
         gl_FragColor.rgb = mix(gl_FragColor.rgb, ink.rgb, ink.a);
       }`,
    );
}

/* ---------- water ---------- */

/**
 * The sea is two triangles as wide as the map: a place interpolated over them has too few digits next
 * to the camera. The water is flat, so each pixel finds its place where its ray meets that level.
 */
function gridWaterMaterial(THREE) {
  const material = new THREE.ShaderMaterial({
    uniforms: {...gridUniforms, uStretch: AIR.uStretch},
    vertexShader: `
#include <common>
#include <clipping_planes_pars_vertex>
void main() {
  #include <begin_vertex>
  #include <project_vertex>
  #include <clipping_planes_vertex>
}`,
    fragmentShader: `
#include <common>
#include <clipping_planes_pars_fragment>
${GRID_GLSL}
uniform mat4 modelMatrix, projectionMatrix;
uniform vec3 uGridEye;
uniform vec4 uGridViewport;
void main() {
  #include <clipping_planes_fragment>
  vec2 at = (gl_FragCoord.xy - uGridViewport.xy) / uGridViewport.zw * 2.0 - 1.0;
  vec4 aside = vec4(at.x / projectionMatrix[0][0], at.y / projectionMatrix[1][1], 0.0, 0.0);
  vec4 ahead = vec4(0.0, 0.0, -1.0, 0.0);
  bool isParallel = projectionMatrix[3][3] > 0.5;
  // parallel rays start beside the camera, the others spread from it
  vec3 from = isParallel ? (aside * viewMatrix).xyz : vec3(0.0);
  vec3 ray = ((isParallel ? ahead : ahead + aside) * viewMatrix).xyz;
  float away = (modelMatrix[3].y - cameraPosition.y - from.y) / ray.y;
  gl_FragColor = gridInk(uGridEye.xz + from.xz + ray.xz * away);
  if (!isParallel && !(away > 0.0)) gl_FragColor.a = 0.0; // the edge of a triangle at the horizon
}`,
    transparent: true,
    depthWrite: false,
    clipping: true,
    extensions: {derivatives: true},
  });
  keepBoresDry(material);
  return material;
}

const readGridViewport = (renderer) =>
  renderer.getCurrentViewport(gridUniforms.uGridViewport.value);

/** Lays the grid on the sea and the lakes that have just been made; it shares their shapes. */
function addWaterGrid3D(THREE) {
  gridUniforms.uGridViewport.value ||= new THREE.Vector4();
  GRID3D.waters = [T3.water, ...T3.lakeMeshes].filter(Boolean).map((water) => {
    const mesh = new THREE.Mesh(water.geometry, gridWaterMaterial(THREE));
    mesh.renderOrder = 1; // over the water itself
    mesh.visible = isLayerShown('gridOn', 'scene');
    mesh.onBeforeRender = readGridViewport;
    water.add(mesh);
    return mesh;
  });
}

/* ---------- height axis and labels ---------- */

const GRID3D = {
  group: null, // of the height axis and the labels
  pole: null,
  waters: [], // overlays of the sea and the lakes
  labels: [], // {sprite, key, text, axis, value, east, south} in use; heights have no east
  spare: [], // sprites without a label
};

function openGrid3D(THREE) {
  if (GRID3D.group) return;
  GRID3D.group = new THREE.Group();
  T3.scene.add(GRID3D.group);
  // a ribbon that always faces the camera with the same width on the screen
  const geometry = new THREE.PlaneGeometry(2, 1, 1, GRID_POLE_PARTS);
  geometry.translate(0, 0.5, 0);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uFoot: {value: [0, 0, 0]},
      uHeight: {value: 1},
      uHalfWidth: {value: 0}, // at a distance of 1, or everywhere among parallel rays
    },
    vertexShader: `
uniform vec3 uFoot;
uniform float uHeight, uHalfWidth;
void main() {
  vec4 place = viewMatrix * vec4(uFoot + vec3(0.0, position.y * uHeight, 0.0), 1.0);
  vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
  bool isParallel = projectionMatrix[3][3] > 0.5;
  vec3 seen = isParallel ? vec3(0.0, 0.0, -1.0) : place.xyz;
  place.xyz += normalize(cross(up, seen)) * position.x * uHalfWidth * (isParallel ? 1.0 : abs(place.z));
  gl_Position = projectionMatrix * place;
}`,
    fragmentShader: 'void main() {\n  gl_FragColor = vec4(0.22, 0.45, 0.95, 1.0);\n}',
    side: THREE.DoubleSide,
  });
  GRID3D.pole = new THREE.Mesh(geometry, material);
  GRID3D.pole.frustumCulled = false;
  GRID3D.group.add(GRID3D.pole);
}

/** Size of a CSS pixel for sprites: at a distance of 1, or everywhere among parallel rays. */
const gridPixel3D = () => pixelAt3D(1);

/** Metres per CSS pixel at the place that the view is about. */
function gridScale3D() {
  if (!T3 || !built) return 1;
  if (!WALK.isOn) return pixelAt3D(orbit.r) * meta.km;
  const above = WALK.y + WALK.eye - toShown(groundAtM(WALK.x, WALK.z));
  return gridPixel3D() * Math.max(10, 1.5 * above);
}

/** The crossing near the middle of the view that the shader counts from. @returns {number[]} world x and z */
function gridBase3D(focus, origin, major) {
  const near = [focus.x, focus.z].map((v) => (v - origin) / major);
  const directions = gridDirections(); // of the middles of the hexagons: their corners are no beginning for the shader
  return latticeNodeNear(directions, near).map((v) => origin + v * major);
}

/** Follows the camera and the settings. Does nothing but hide the grid while it is off. */
function updateGrid3D() {
  const {show} = mapGrid;
  const on = isLayerShown('gridOn', 'scene');
  gridUniforms.uGridShown.value = [+(on && show !== 'axes'), +(on && show !== 'grid')];
  for (const water of GRID3D.waters) water.visible = on;
  if (GRID3D.group) GRID3D.group.visible = on;
  if (!on) return;
  openGrid3D(T3.THREE);
  const {camera, renderer} = T3,
    steps = mapGridSteps(gridScale3D()),
    unit = meta.km, // metres in a world unit
    origin = mapGridOrigin() / unit - 500,
    major = steps.major / unit;
  const focus = WALK.isOn ? camera.position : orbitTarget3D,
    crossing = gridBase3D(focus, origin, major);
  const {x, y, z} = camera.position,
    dots = (10 * unit) / steps.auto,
    phase = (v) => ((v - origin) * dots) % 1;
  gridUniforms.uGridEye.value = [x - crossing[0], y, z - crossing[1]];
  gridUniforms.uGridCells.value = [1 / major, steps.minor ? steps.parts : 0];
  const kind = {iso: 1, hex: 2, polar: 3}[mapGrid.kind] || 0;
  gridUniforms.uGridKind.value = kind;
  gridUniforms.uGridRows.value = latticeRows(gridDirections()).flat();
  gridUniforms.uGridRays.value = mapGrid.rays;
  gridUniforms.uGridAxes.value = crossing.map((v) => origin - v);
  gridUniforms.uGridDots.value = [dots, ...crossing.map(phase)];
  gridUniforms.uGridNorth.value = mapGridNorth();
  gridUniforms.uGridRatio.value = renderer.getPixelRatio();
  gridUniforms.uGridSea.value = +!!T3.water?.visible; // finer ground may dip below the zero of a dry map
  const pole = show === 'grid' ? null : standGridPole(origin);
  labelGrid3D({origin, major, focus, pole});
}

/** After a change of the state or of the canvas, when the camera stands still. */
function refreshGrid3D() {
  if (!isSceneShown() || !T3 || !built) return;
  updateGrid3D();
  need3D = true;
}

const isInGridArea = (x, z) =>
  x >= built.left - 1e-6 &&
  x <= built.right + 1e-6 &&
  z >= built.north - 1e-6 &&
  z <= built.south + 1e-6;

/** The blue axis from 0 m to above the highest ground. @returns {{x: number, top: number}|null} */
function standGridPole(origin) {
  const {pole} = GRID3D,
    {uniforms} = pole.material;
  pole.visible = isInGridArea(origin, origin);
  if (!pole.visible) return null;
  const highest = Math.max(0, built.maxH) + AMP_RISE * mppNow(),
    top = highest + 30 * meta.km; // 3 % of the side of the map
  const foot = toShown(0) * built.upm;
  uniforms.uFoot.value = [origin, foot, origin];
  uniforms.uHeight.value = toShown(top) * built.upm - foot;
  uniforms.uHalfWidth.value = 1.2 * gridPixel3D();
  return {x: origin, top};
}

/** Labels that belong to the view: on two major lines, and on the height axis. */
function labelGrid3D({origin, major, focus, pole}) {
  const wanted = mapGrid.labels === 'none' ? [] : groundLabels3D({origin, major, focus});
  if (pole && mapGrid.labels !== 'none') wanted.push(...heightLabels3D(pole));
  const old = new Map(GRID3D.labels.map((label) => [label.key, label]));
  GRID3D.labels = wanted.map((label) => {
    label.key = `${label.axis} ${label.text}`;
    label.sprite = old.get(label.key)?.sprite;
    old.delete(label.key);
    return label;
  });
  for (const {sprite} of old.values()) {
    sprite.visible = false;
    GRID3D.spare.push(sprite);
  }
  const size = (GRID_LABEL_PX / 0.7) * gridPixel3D(); // the letters fill 0.7 of the picture
  for (const label of GRID3D.labels) {
    label.sprite ??= writeGridSprite(label);
    const {sprite} = label;
    sprite.visible = true;
    sprite.scale.set(size * sprite.userData.aspect, size, 1);
    sprite.material.depthTest = !isSeenFromAbove();
  }
  settleGridLabels3D();
}

/** Coordinates at the major lines around the crossing nearest to the middle of the view. */
function groundLabels3D({origin, major, focus}) {
  const {left, right, north, south} = built,
    metres = major * meta.km,
    isOnAxes = mapGrid.show === 'axes'; // there is no other line to stand on
  if (mapGrid.kind !== 'square') return distanceLabels3D({origin, major, focus});
  const rows = [
    [left, right, focus.x],
    [north, south, focus.z],
  ].map(([from, to, at]) => {
    // on foot a wide map has millions of lines: only the few around the view are listed
    const [first, last] = gridRange(from - origin, to - origin, major);
    if (last < first) return {line: null, marks: []};
    const nearest = clamp(Math.round((at - origin) / major), first, last),
      hasAxis = first <= 0 && last >= 0;
    const marks = [];
    for (let k = nearest - GRID_LABELS_ASIDE; k <= nearest + GRID_LABELS_ASIDE; k++)
      if (k >= first && k <= last) marks.push(k);
    return {line: isOnAxes ? (hasAxis ? 0 : null) : nearest, marks};
  });
  const [columns, lines] = rows;
  if (columns.line === null || lines.line === null) return [];
  const label = (axis, value, column, line) => ({
    axis,
    value,
    text: tr(gridLabel(value)),
    east: origin + column * major,
    south: origin + line * major,
  });
  const found = [
    ...columns.marks.filter(Boolean).map((k) => label('x', k * metres, k, lines.line)),
    ...lines.marks
      .filter(Boolean)
      .map((k) => label('y', k * metres * mapGridNorth(), columns.line, k)),
  ];
  // zero is written once, where the axes cross
  const isOriginNear = columns.marks.includes(0) && lines.marks.includes(0);
  if (isOriginNear) found.push(label('origin', 0, 0, 0));
  return found;
}

/** Distances from the origin along the directions of a grid that is not made of squares. */
function distanceLabels3D({origin, major, focus}) {
  const near = [focus.x, focus.z].map((v) => (v - origin) / major);
  const label = (axis, value, [east, south]) => ({
    ...{axis, value, text: tr(gridLabel(value))},
    east: origin + east * major,
    south: origin + south * major,
  });
  const wanted = gridDistances(near, GRID_LABELS_ASIDE).map(({axis, k, place}) =>
    label(axis, k * major * meta.km, place),
  );
  wanted.push(label('origin', 0, [0, 0]));
  return wanted.filter(({east, south}) => isInGridArea(east, south));
}

/** Altitudes at round heights of the blue axis. */
function heightLabels3D({x, top}) {
  const {position} = T3.camera,
    height = toShown(top) * built.upm,
    away = position.distanceTo({x, y: clamp(position.y, 0, height), z: x});
  const metres = (pixelAt3D(away) * meta.km) / vExag(); // of altitude per pixel
  const wanted = gridLengthAbove(Math.max(GRID_HEIGHT_PX * metres, top / GRID_HEIGHT_LABELS)),
    step = Math.min(wanted, roundLength(top)); // one label at least
  return gridMarks(step, top, step).map((k) => ({
    axis: 'z',
    value: k * step,
    text: tr(gridLabel(k * step)),
    east: null,
    south: null,
  }));
}

/** Puts the labels on the ground, or the water over it, as it is now. */
function settleGridLabels3D() {
  if (!isLayerShown('gridOn', 'scene') || !built) return;
  const origin = mapGridOrigin() / meta.km - 500;
  for (const {sprite, axis, value, east, south} of GRID3D.labels) {
    if (axis === 'z') {
      sprite.position.set(origin, toShown(value) * built.upm, origin);
      continue;
    }
    const x = east * meta.km,
      z = south * meta.km,
      ground = groundAtM(x, z);
    sprite.position.set(east, toShown(Math.max(ground, waterAtM(x, z, ground))) * built.upm, south);
  }
  thinOutGridLabels3D();
}

/** Of labels that would cover each other only the nearest is shown: from a low angle they pile up. */
function thinOutGridLabels3D() {
  const {camera} = T3,
    height = GRID_LABEL_PX / 0.7,
    shown = [];
  camera.updateMatrixWorld();
  const away = ({sprite}) => sprite.position.distanceTo(camera.position);
  for (const {sprite} of [...GRID3D.labels].sort((a, b) => away(a) - away(b))) {
    const box = spriteBox3D(sprite, height * sprite.userData.aspect, height);
    sprite.visible = !!box;
    if (!box) continue;
    const {left, low, width} = box;
    sprite.visible = !shown.some(
      (other) =>
        left < other.left + other.width &&
        left + width > other.left &&
        Math.abs(low - other.low) < GRID_LABEL_PX,
    );
    if (sprite.visible) shown.push(box);
  }
}

/** Where a label is relative to its place: beside the line that it names. */
const GRID_LABEL_CENTRES = {
  x: [-0.06, -0.3],
  y: [1.06, -0.3],
  z: [-0.1, 0.5],
  origin: [1.3, -0.3],
};
const GRID_LABEL_COLOURS = {
  x: GRID_INK.xText,
  y: GRID_INK.yText,
  z: GRID_INK.zText,
  origin: '#ffffff',
};

/** Paints a text into a sprite that is not in use, or into a new one. */
function writeGridSprite({text, axis}) {
  const {THREE} = T3,
    sprite = GRID3D.spare.pop() || newGridSprite(THREE);
  const {map} = sprite.material,
    canvas = map.image,
    g = canvas.getContext('2d'),
    height = Math.round((GRID_LABEL_PX / 0.7) * GRID_LABEL_SCALE);
  const font = `600 ${GRID_LABEL_PX * GRID_LABEL_SCALE}px "Barlow Condensed", "Arial Narrow", sans-serif`;
  g.font = font;
  canvas.width = Math.ceil(g.measureText(text).width) + 4 * GRID_LABEL_SCALE;
  canvas.height = height;
  g.font = font; // a canvas forgets it with its size
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = 3.5 * GRID_LABEL_SCALE;
  g.strokeStyle = 'rgba(12,24,32,.8)';
  g.strokeText(text, 2 * GRID_LABEL_SCALE, height / 2);
  g.fillStyle = GRID_LABEL_COLOURS[axis];
  g.fillText(text, 2 * GRID_LABEL_SCALE, height / 2);
  map.needsUpdate = true;
  sprite.userData.aspect = canvas.width / height;
  sprite.center.set(...GRID_LABEL_CENTRES[axis]);
  return sprite;
}

function newGridSprite(THREE) {
  const map = new THREE.CanvasTexture(document.createElement('canvas'));
  map.encoding = THREE.sRGBEncoding;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map,
      depthWrite: false,
      transparent: true,
      toneMapped: false,
      sizeAttenuation: false,
    }),
  );
  sprite.renderOrder = 9; // under the names of places
  GRID3D.group.add(sprite);
  return sprite;
}

/** The labels as they stand, for scripts and tests. */
const gridLabels3D = () =>
  isLayerShown('gridOn', 'scene')
    ? GRID3D.labels.map(({axis, value, text, sprite}) => ({
        axis,
        value,
        text,
        place: sprite.position.toArray(),
      }))
    : [];
