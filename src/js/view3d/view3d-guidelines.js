/* ================= Guidelines in 3D: lines that lie on the ground, and the planes of the levels ================= */
// A line is a ribbon that keeps its width on the screen. Its points are put on the ground that is shown, which becomes
// finer after the camera has stopped: then the points are laid again. What a hill covers is drawn pale.
const GUIDE_SAMPLES = 400; // points of one line at most
const GUIDE_SAMPLES_ALL = 20000;
const GUIDE_RELAY_MS = 200;
const GUIDE_WIDTH_PX = 2.2;
const GUIDE_CROSS_PX = 9; // half of the mark of a point
const GUIDE_COVERED = 0.28; // opacity behind a hill

/**
 * @type {?{group: object, lines: object[], planes: object[], key: Array, places: number[], inks: number[],
 *   timer: number}}
 */
let guides3D = null;

const GUIDE_VERTEX = `
attribute vec3 before, after, ink;
attribute float side;
uniform float uHalfWidth;
varying vec3 vInk;
void main() {
  vec4 place = viewMatrix * vec4(position, 1.0);
  vec3 way = (viewMatrix * vec4(after - before, 0.0)).xyz;
  bool isParallel = projectionMatrix[3][3] > 0.5;
  vec3 seen = isParallel ? vec3(0.0, 0.0, -1.0) : place.xyz;
  vec3 aside = cross(way, seen);
  place.xyz += aside / max(length(aside), 1e-9) * side * uHalfWidth * (isParallel ? 1.0 : abs(place.z));
  // a little nearer to the camera: between two points the ground may rise over a straight stretch
  if (isParallel) place.z += 2.0;
  else place.xyz *= 0.992;
  vInk = ink;
  gl_Position = projectionMatrix * place;
}`;

function guideLineMaterial3D(THREE, isCovered) {
  return new THREE.ShaderMaterial({
    uniforms: {uHalfWidth: {value: 0}, uOpacity: {value: isCovered ? GUIDE_COVERED : 1}},
    vertexShader: GUIDE_VERTEX,
    fragmentShader:
      'varying vec3 vInk;\nuniform float uOpacity;\nvoid main() {\n  gl_FragColor = vec4(vInk, uOpacity);\n}',
    ...{side: THREE.DoubleSide, transparent: true, depthWrite: false, depthTest: !isCovered},
  });
}
function openGuides3D() {
  const {THREE, scene} = T3;
  const group = new THREE.Group();
  const geometry = new THREE.BufferGeometry();
  const lines = [true, false].map((isCovered) => {
    const mesh = new THREE.Mesh(geometry, guideLineMaterial3D(THREE, isCovered));
    mesh.frustumCulled = false;
    mesh.renderOrder = 9;
    return mesh;
  });
  group.add(...lines);
  scene.add(group);
  guides3D = {group, lines, planes: [], key: [], places: [], inks: [], timer: 0};
}

/** World units over the ground of a place, on the water where there is some. */
const guidePlace3D = ([x, y]) => [
  (x / N - 0.5) * 1000,
  anchorHeight({x: clamp(x, 0, N), y: clamp(y, 0, N)}),
  (y / N - 0.5) * 1000,
];
const isGuideOnGround = ([x, y]) =>
  isWithinMap(x, y) && isInGridArea((x / N - 0.5) * 1000, (y / N - 0.5) * 1000);

/** A path with points close enough to follow the relief, in the parts that lie on the shown ground. */
function groundStretches(path, most) {
  const lengths = path.slice(1).map(([x, y], k) => Math.hypot(x - path[k][0], y - path[k][1]));
  const step = Math.max(N / GUIDE_SAMPLES, lengths.reduce((sum, v) => sum + v, 0) / most);
  const parts = [[]];
  const add = (place) => {
    if (isGuideOnGround(place)) parts.at(-1).push(place);
    else if (parts.at(-1).length) parts.push([]);
  };
  if (path.length) add(path[0]);
  lengths.forEach((length, k) => {
    const [from, to] = [path[k], path[k + 1]];
    const count = Math.max(1, Math.ceil(length / step));
    for (let j = 1; j <= count; j++)
      add([from[0] + ((to[0] - from[0]) * j) / count, from[1] + ((to[1] - from[1]) * j) / count]);
  });
  return parts.filter((part) => part.length > 1);
}
/** The mark of a point: two short lines over it, as long on the screen wherever it is. */
function crossStretches([x, y]) {
  const reach = (GUIDE_CROSS_PX * pixelAt3D(WALK.isOn ? 1 : orbit.r) * N) / 1000;
  const ends = (dx, dy) => [
    [x - dx, y - dy],
    [x, y],
    [x + dx, y + dy],
  ];
  return [ends(reach, 0), ends(0, reach)].filter((path) => path.every(isGuideOnGround));
}

/** @param {{path: number[][], ink: number[]}[]} stretches @returns {{[name: string]: number[]}} */
function ribbonParts(stretches) {
  const parts = {position: [], before: [], after: [], ink: [], side: [], index: []};
  for (const {path, ink} of stretches) {
    const first = parts.side.length;
    const places = path.map(guidePlace3D);
    places.forEach((place, k) => {
      for (const side of [-1, 1]) {
        parts.position.push(...place);
        parts.before.push(...places[Math.max(0, k - 1)]);
        parts.after.push(...places[Math.min(places.length - 1, k + 1)]);
        parts.ink.push(...ink);
        parts.side.push(side);
      }
      if (!k) return;
      const at = first + 2 * k;
      parts.index.push(at - 2, at - 1, at, at - 1, at + 1, at);
    });
  }
  return parts;
}

function layLines3D(shown, chosen) {
  const {THREE} = T3;
  const inkOf = (colour) => new THREE.Color(colour).toArray();
  const [plain, marked] = [inkOf(GUIDE_INK.line), inkOf(MAPCOL.sel)];
  const most = Math.min(GUIDE_SAMPLES, Math.ceil(GUIDE_SAMPLES_ALL / Math.max(1, shown.length)));
  const stretches = shown.flatMap((guide) => {
    const ink = guide === chosen ? marked : plain;
    const paths = groundStretches(guidePath(guide), most);
    const isMarked = ['point', 'level'].includes(guide.type) || guide === chosen;
    const marks = isMarked ? guideAnchors(guide).flatMap(crossStretches) : [];
    return [...paths, ...marks].map((path) => ({path, ink}));
  });
  const {index, ...attributes} = ribbonParts(stretches);
  const {position: places, ink: inks} = attributes;
  if (areAlike(places, guides3D.places) && areAlike(inks, guides3D.inks)) return false;
  Object.assign(guides3D, {places, inks});
  const geometry = new THREE.BufferGeometry();
  for (const [name, values] of Object.entries(attributes))
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, name === 'side' ? 1 : 3));
  geometry.setIndex(index);
  guides3D.lines[0].geometry.dispose();
  for (const mesh of guides3D.lines) Object.assign(mesh, {geometry, visible: index.length > 0});
  return true;
}

/** A level is a plane over the whole map; where it meets the ground is the line that a stroke snaps to. */
function layLevels3D(levels, chosen) {
  const {THREE} = T3;
  const {group, planes} = guides3D;
  while (planes.length < levels.length) {
    const material = new THREE.MeshBasicMaterial({
      ...{side: THREE.DoubleSide, transparent: true, depthWrite: false, fog: false},
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(1000, 1000), material);
    plane.rotation.x = -Math.PI / 2;
    plane.renderOrder = 8;
    planes.push(plane);
    group.add(plane);
  }
  planes.forEach((plane, k) => {
    const level = levels[k];
    plane.visible = !!level;
    if (!level) return;
    plane.position.y = (level.h - built.baseH) * built.upm * vExag();
    plane.material.color.set(level === chosen ? MAPCOL.sel : GUIDE_INK.line);
    plane.material.opacity = level === chosen ? 0.34 : 0.2;
  });
}

/** @returns {boolean} whether anything in the picture is another than before */
function layGuides3D() {
  const shown = shownGuides('scene');
  const chosen = guideInHand();
  layLevels3D(
    shown.filter(({type}) => type === 'level'),
    chosen,
  );
  return layLines3D(shown, chosen);
}

/** What the lines are made of besides the ground. A record is never changed in place: the same one has the same shape. */
const guidesKey3D = () => [
  ...[active.id, guideInHand(), vExag(), built.upm, built.baseH, MAPCOL.sel],
  ...shownGuides('scene'),
];
/** Whether two lists have the same values at the same places. */
const areAlike = (one, other) =>
  one.length === other.length && one.every((value, k) => value === other[k]);

/** Called before a picture is drawn: the lines keep their width, and soon after it they follow the finer ground. */
function layoutGuides3D() {
  if (!built || (!guides3D && !active.guides.length)) return;
  if (!guides3D) openGuides3D();
  const {group, lines} = guides3D;
  group.visible = space !== 'caves';
  if (!group.visible) return;
  for (const {material} of lines)
    material.uniforms.uHalfWidth.value = (GUIDE_WIDTH_PX / 2) * pixelAt3D(1);
  const key = guidesKey3D();
  if (!areAlike(key, guides3D.key)) {
    guides3D.key = key;
    layGuides3D();
  }
  guides3D.timer ||= setTimeout(relayGuides3D, GUIDE_RELAY_MS);
}
function relayGuides3D() {
  guides3D.timer = 0;
  if (!T3 || !built || !isSceneShown() || !$('load3d').hidden) return;
  if (layGuides3D()) need3D = true;
}
/** After a change of the guidelines, of the selected one or of what the view shows. */
function followGuides3D() {
  if (T3 && built && isSceneShown() && (guides3D || active.guides.length)) need3D = true;
}

/* ---------- snapping to a level ---------- */

const LEVEL_STEPS = 6;
const LEVEL_EXACT = 0.5; // m: so close to the plane a place counts as lying on it

/** The place near a point where the shown ground has the height of a level, found down or up the slope. */
function levelPlaceNear([fromX, fromY], h) {
  let [x, y] = [fromX, fromY];
  for (let k = 0; k < LEVEL_STEPS; k++) {
    const away = h - surfaceAt(x, y);
    if (Math.abs(away) <= LEVEL_EXACT) return [x, y];
    const step = surfaceStep(x, y);
    const east = (surfaceAt(x + step, y) - surfaceAt(x - step, y)) / (2 * step);
    const south = (surfaceAt(x, y + step) - surfaceAt(x, y - step)) / (2 * step);
    const slope = east * east + south * south;
    if (!(slope > 1e-9)) return null;
    x += (away * east) / slope;
    y += (away * south) / slope;
    if (!isWithinMap(x, y)) return null;
  }
  return null;
}
