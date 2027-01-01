/* ================= 3D terrain picking ================= */
// Walk only the cells crossed by the horizontal projection of a ray. Intersect
// their actual triangles so a thin crest cannot be skipped by a fixed ray step.
function rayAxis3D(origin, direction, start, end) {
  if (direction === 0) {
    return origin < start || origin > end ? null : {enter: -Infinity, exit: Infinity};
  }
  const a = (start - origin) / direction;
  const b = (end - origin) / direction;
  return {enter: Math.min(a, b), exit: Math.max(a, b)};
}

function cellTraversal3D(origin, direction, enter, {start, delta, count}) {
  const index = clamp(Math.floor((origin + direction * enter - start) / delta), 0, count - 2);
  const sign = Math.sign(direction);
  const boundary = start + (index + (sign > 0 ? 1 : 0)) * delta;
  const next = sign ? (boundary - origin) / direction : Infinity;
  return {index, sign, next, interval: delta / Math.abs(direction)};
}

// The raw mesh of an inspection window and a chunk are both a patch: a grid of heights with its
// place in the world.
function rawPatch3D() {
  const {left, right, north, south, cols, rows, step} = built,
    position = T3.terrainGeo.attributes.position;
  return {
    left,
    right,
    north,
    south,
    cols,
    rows,
    stepX: step,
    stepZ: step,
    yAt: (i, j) => position.getY(j * cols + i),
  };
}

function chunkPatch3D(chunk) {
  const {x, y, step, grid} = chunk;
  const unit = 1000 / (SURF.G - 1),
    {baseH, upm} = built;
  const left = x * unit - 500,
    north = y * unit - 500;
  return {
    left,
    north,
    right: chunkRight(chunk) * unit - 500,
    south: chunkBottom(chunk) * unit - 500,
    cols: CHUNK_SIDE,
    rows: CHUNK_SIDE,
    stepX: step * unit,
    stepZ: step * unit,
    yAt: (i, j) => (grid[(j + 1) * CHUNK_GRID + i + 1] - baseH) * upm,
  };
}

// where a ray passes over a patch: distances along it, null when it misses
function crossPatch3D({origin, direction}, {left, right, north, south}) {
  const horizontal = rayAxis3D(origin.x, direction.x, left, right);
  const vertical = rayAxis3D(origin.z, direction.z, north, south);
  if (!horizontal || !vertical) return null;
  const enter = Math.max(0, horizontal.enter, vertical.enter);
  const exit = Math.min(horizontal.exit, vertical.exit);
  return enter > exit ? null : {enter, exit};
}

/** @param {THREE.Ray} ray In terrain coordinates before vertical exaggeration. */
function intersectPatch3D(ray, patch, {enter, exit}) {
  const {left, north, cols, rows, stepX, stepZ, yAt} = patch;
  const {origin, direction} = ray;
  const x = cellTraversal3D(origin.x, direction.x, enter, {
    start: left,
    delta: stepX,
    count: cols,
  });
  const y = cellTraversal3D(origin.z, direction.z, enter, {
    start: north,
    delta: stepZ,
    count: rows,
  });
  const {Vector3} = T3.THREE;
  const corner = (i, j) => new Vector3(left + i * stepX, yAt(i, j), north + j * stepZ),
    hit = new Vector3();
  while (x.index >= 0 && x.index < cols - 1 && y.index >= 0 && y.index < rows - 1) {
    const a = corner(x.index, y.index),
      b = corner(x.index + 1, y.index),
      c = corner(x.index, y.index + 1),
      d = corner(x.index + 1, y.index + 1);
    if (ray.intersectTriangle(a, c, b, true, hit) || ray.intersectTriangle(b, c, d, true, hit))
      return hit;
    const axis = x.next < y.next ? x : y;
    if (axis.next > exit || !axis.sign) break;
    axis.index += axis.sign;
    axis.next += axis.interval;
  }
  return null;
}

/** The nearest point where a ray meets the displayed ground, null when it misses. */
function intersectSurface3D(ray) {
  const patches = CHUNKS.root ? [...CHUNKS.shown].map(chunkPatch3D) : [rawPatch3D()];
  const crossed = patches
    .map((patch) => ({patch, span: crossPatch3D(ray, patch)}))
    .filter(({span}) => span)
    .sort((a, b) => a.span.enter - b.span.enter);
  for (const {patch, span} of crossed) {
    const hit = intersectPatch3D(ray, patch, span);
    if (hit) return hit;
  }
  return null;
}

/** @returns {[number, number]|null} map pixels under a point of the screen */
function terrainHit3D(clientX, clientY) {
  if (!T3?.terrain || !built || !$('load3d').hidden) return null;
  const {renderer, group} = T3;
  const bounds = renderer.domElement.getBoundingClientRect();
  const ndc = {
    x: (2 * (clientX - bounds.left)) / bounds.width - 1,
    y: 1 - (2 * (clientY - bounds.top)) / bounds.height,
  };
  group.updateWorldMatrix(true, false);
  const hit = intersectSurface3D(
    rayThrough3D(ndc).ray.applyMatrix4(group.matrixWorld.clone().invert()),
  );
  if (!hit) return null;
  const coordinate = (value) => clamp((value / 1000 + 0.5) * N, 0, N - 1e-6);
  return [coordinate(hit.x), coordinate(hit.z)];
}

/** The status bar reads the ground of the 3D view under the pointer, whichever view is active. */
const isGroundRead = () => isSceneShown() && space !== 'caves';
let pendingHover3D = null;
let restingHover3D = null; // the last place of the pointer over the view, to read the ground again after an edit
let hoverVersion3D = -1; // `editVer` of the ground read there
function clearHover3D() {
  pendingHover3D = null;
  pointSceneSnap(null);
  updateReadout(-1, -1);
}
/** Reads the changed ground under a pointer that stands still, once the view shows that ground. */
function refreshHover3D() {
  if (!restingHover3D || hoverVersion3D === editVer || !isGroundRead()) return;
  if (isWalkMoving() || stroke || orbit.ptrs.size || !built || !$('load3d').hidden) return;
  readTerrain3D(restingHover3D);
}
function readTerrain3D({clientX, clientY}) {
  const hit = terrainHit3D(clientX, clientY);
  hoverVersion3D = editVer;
  if (hit) updateReadout(...hit, {height: surfaceAt(...hit), slope: surfaceSlope(...hit)});
  else clearHover3D();
  pointSceneSnap(hit, [clientX, clientY]);
}

function hoverTerrain3D(event) {
  if (isWalkMoving() || !isGroundRead() || event.buttons || orbit.ptrs.size) return;
  restingHover3D = {clientX: event.clientX, clientY: event.clientY};
  const queued = !!pendingHover3D;
  pendingHover3D = event;
  if (queued) return;
  requestAnimationFrame(() => {
    const pointer = pendingHover3D;
    pendingHover3D = null;
    if (!pointer || !isGroundRead() || orbit.ptrs.size) return;
    readTerrain3D(pointer);
  });
}

// 3D editing: a brush stroke on the 3D terrain. The ray hits the terrain mesh, the 2D brush (dab) changes elev at that
// cell, and the vertices follow the heights during the stroke; the normals and the erosion touch-up come at the end.
function start3DStroke(e) {
  if (!T3 || !T3.terrain || !built) return;
  if (!mayPaintWith(tool)) return;
  const screenAt = [e.clientX, e.clientY];
  const place = terrainHit3D(...screenAt);
  const spot = place && snapOnScene(place, screenAt);
  const step = pushUndo();
  stroke = {
    heldAt: spot && screenAt, // it stays at the target until the pointer leaves
    last: [0, 0],
    cur: [0, 0],
    sign: strokeSign(isReversed(e)),
    bb: [Infinity, Infinity, -Infinity, -Infinity],
    is3D: true,
    tool,
    step,
  };
  orbit.mode = null;
  if (place) paint3D(spot ? [spot.x, spot.y] : place);
  if (stroke.isOnGround) holdStroke();
}
/** @param {?number[]} place on the ground, in cells; none beside the map */
function paint3D(place) {
  if (!place) return;
  const [px, py] = place;
  dab(px, py, stroke.sign);
  stroke.cur = [px, py];
  stroke.isOnGround = true;
  follow3DStroke();
}
/** The 3D ground takes the change of the stroke over once a frame. */
function follow3DStroke() {
  if (follow3DStroke.queued) return;
  follow3DStroke.queued = true;
  requestAnimationFrame(() => {
    follow3DStroke.queued = false;
    refresh3DHeights();
  });
}
function end3DStroke() {
  if (!stroke || !stroke.is3D) return;
  endPointer();
  build3D(true);
  need3D = true;
}

/* ---------- the pointer over the 3D view ---------- */

/** A click on the ground reaches an object as far as on the 2D map, measured in pixels of this view. */
function withSceneReach(find) {
  const {zoom} = cam;
  cam.zoom = mppNow() / gridScale3D();
  try {
    return find();
  } finally {
    cam.zoom = zoom;
  }
}

function clickScene(e) {
  if (space === 'scene' && isPlacerOf3D(armedTool())) {
    placeInScene(e);
    return;
  }
  const place = terrainHit3D(e.clientX, e.clientY);
  if (place && space === 'scene' && (clickTown3D(place) || clickGrove3D(place))) return;
  const mode = selectionMode(e);
  const screenAt = [e.clientX, e.clientY];
  const found = refsUnder(screenAt);
  if (place) withSceneReach(() => selectAt(...place, {mode, screenAt, found}));
  else if (found.length) selectAmong(found, {mode, screenAt});
  else if (!mode) clearSelection();
}

/** Where a place of the map stands in the 3D view, above the ground that is shown. */
function worldPoint3D(x, y) {
  return new T3.THREE.Vector3(
    (x / N - 0.5) * 1000,
    (surfaceAt(x, y) - built.baseH) * built.upm * T3.group.scale.y,
    (y / N - 0.5) * 1000,
  );
}
/** @returns {?number[]} a place of the map in pixels of the window; null when it is behind the camera */
function screenPoint3D(x, y) {
  const point = worldPoint3D(x, y).project(T3.camera);
  if (point.z < -1 || point.z > 1) return null;
  const {left, top, width, height} = T3.renderer.domElement.getBoundingClientRect();
  return [left + ((point.x + 1) / 2) * width, top + ((1 - point.y) / 2) * height];
}
/** Whether no hill stands between the camera and a place that is seen at a point of the screen. */
function isUncovered3D(place, screenAt) {
  const hit = terrainHit3D(...screenAt);
  if (!hit) return false;
  const [seen, wanted] = [hit, place].map((at) =>
    worldPoint3D(...at).distanceTo(T3.camera.position),
  );
  return seen >= wanted * 0.97;
}

/** Whether the left button works with a brush now, and not with the camera. */
const isSculpting = () =>
  space !== 'caves' && v3.edit && !isDrawingPaused() && !WALK.isAiming && orbit.ptrs.size === 1;

const canFrameScene = (e) => isFrameWanted(e) && !WALK.isOn && !WALK.isAiming && !isDrawingPaused();

function pressScene(e) {
  if (isWalkMoving()) return;
  const canvas = e.currentTarget;
  startMenuPress(e);
  clearHover3D();
  canvas.setPointerCapture(e.pointerId);
  orbit.ptrs.set(e.pointerId, {x: e.clientX, y: e.clientY});
  orbit.press = null;
  const action = pressAction(e, 'scene');
  if (orbit.ptrs.size === 1 && action === 'tool' && space === 'scene' && pressObject(e)) {
    orbit.mode = null;
    canvas.style.cursor = 'grabbing';
    return;
  }
  if (orbit.ptrs.size === 2) {
    if (objectDrag) cancelObjectDrag();
    const [a, b] = [...orbit.ptrs.values()];
    dropMarquee();
    orbit.isFraming = false;
    orbit.mode = 'pinch';
    orbit.pinch = Math.hypot(a.x - b.x, a.y - b.y);
  } else if (action === 'tool' && isSculpting() && !isPlacerOf3D(tool)) {
    orbit.mode = null;
    if (mayEdit('scene')) start3DStroke(e);
  } else {
    orbit.mode = {pan: 'pan', orbit: 'rot', tool: 'rot'}[action] || null;
    if (action === 'tool' && space === 'scene') orbit.press = {x: e.clientX, y: e.clientY};
    orbit.isFraming = !!orbit.press && orbit.mode === 'rot' && canFrameScene(e);
    if (orbit.isFraming) orbit.mode = null;
  }
  if (orbit.mode === 'rot') startOrbit();
  canvas.style.cursor = 'grabbing';
}

function releaseScene(e) {
  const canvas = e.currentTarget;
  let isClick = !!orbit.press && !orbit.isSpent && e.type === 'pointerup';
  const isMenu = endMenuPress(e) && e.type === 'pointerup';
  if (objectDrag) isClick = endObjectDrag(e.type === 'pointerup' ? e : null);
  if (marquee && e.type === 'pointerup') endMarquee(e);
  else dropMarquee();
  orbit.isFraming = false;
  orbit.press = null;
  if (stroke?.is3D) end3DStroke();
  orbit.ptrs.delete(e.pointerId);
  if (orbit.ptrs.size < 2 && orbit.mode === 'pinch') orbit.mode = 'rot';
  if (!orbit.ptrs.size) {
    orbit.isSpent = false;
    canvas.style.cursor = 'grab';
  }
  if (isWalkMoving()) return;
  if (isMenu) openMenuAt(space === 'caves' ? 'caves' : 'scene', e);
  else if (isClick && !WALK.isAiming && !isDrawingPaused()) clickScene(e);
}

function bindView3D(canvas) {
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointermove', hoverTerrain3D);
  canvas.addEventListener('pointerleave', () => {
    restingHover3D = null;
    clearHover3D();
  });
  canvas.addEventListener('pointerdown', pressScene);
  canvas.addEventListener('pointermove', dragView3D);
  canvas.addEventListener('pointerup', releaseScene);
  canvas.addEventListener('pointercancel', releaseScene);
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (cycleCandidates(e, 'scene')) return;
      if (!WALK.isOn) zoomScene(Math.exp(-wheelZoom(e, WHEEL_3D)));
    },
    {passive: false},
  );
}

/** @param {number} factor of the distance: above one is farther */
function zoomScene(factor) {
  orbit.r = clamp(orbit.r * factor, minOrbit(), R_MAX);
  applyOrbit();
  hoverVersion3D = -1; // another place is under the pointer now
}

function dragView3D(e) {
  followMenuPress(e);
  followReverse(e);
  const p = orbit.ptrs.get(e.pointerId);
  if (!p || orbit.isSpent) return;
  if (objectDrag) {
    dragObject(e);
    return;
  }
  // a press that has hardly moved is still a click
  if (orbit.press && Math.hypot(e.clientX - orbit.press.x, e.clientY - orbit.press.y) <= CLICK_SLOP)
    return;
  if (orbit.isFraming && orbit.ptrs.size === 1) {
    if (!marquee) startMarquee([p.x, p.y]);
    orbit.press = null;
    moveMarquee([e.clientX, e.clientY]);
    return;
  }
  orbit.press = null;
  const dx = e.clientX - p.x,
    dy = e.clientY - p.y;
  p.x = e.clientX;
  p.y = e.clientY;
  if (stroke && stroke.is3D) {
    if (!isStrokeHeld([e.clientX, e.clientY])) paint3D(terrainHit3D(e.clientX, e.clientY));
    return;
  }
  if (WALK.isOn) {
    // the eyes stay where they are during an edit: the camera only looks around
    if (orbit.mode === 'rot') turnWalker(dx, dy);
    return;
  }
  if (orbit.mode === 'pinch' && orbit.ptrs.size === 2) {
    const [a, b] = [...orbit.ptrs.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (orbit.pinch > 0) orbit.r = clamp((orbit.r * orbit.pinch) / d, minOrbit(), R_MAX);
    orbit.pinch = d;
  } else if (orbit.mode === 'rot') {
    turnOrbit(-dx * 0.006, -dy * 0.006);
  } else if (orbit.mode === 'pan') {
    // the ground follows the pointer exactly where every place has the same scale
    const k = isParallel3D() ? pixelAt3D(1) : orbit.r * 0.0016;
    const deep = isParallel3D() ? k / Math.max(0.2, Math.cos(orbit.phi)) : k;
    const rx = Math.cos(orbit.theta),
      rz = -Math.sin(orbit.theta);
    const fx = -Math.sin(orbit.theta),
      fz = -Math.cos(orbit.theta);
    orbit.tx += -rx * dx * k + fx * dy * deep;
    orbit.tz += -rz * dx * k + fz * dy * deep;
    orbit.tx = clamp(orbit.tx, -700, 700);
    orbit.tz = clamp(orbit.tz, -700, 700);
  }
  applyOrbit();
}
