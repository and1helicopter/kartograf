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
  const {renderer, camera, THREE, group} = T3;
  const bounds = renderer.domElement.getBoundingClientRect();
  const ndc = {
    x: (2 * (clientX - bounds.left)) / bounds.width - 1,
    y: 1 - (2 * (clientY - bounds.top)) / bounds.height,
  };
  camera.updateMatrixWorld();
  group.updateWorldMatrix(true, false);
  const caster = new THREE.Raycaster();
  caster.setFromCamera(ndc, camera);
  const hit = intersectSurface3D(caster.ray.applyMatrix4(group.matrixWorld.clone().invert()));
  if (!hit) return null;
  const coordinate = (value) => clamp((value / 1000 + 0.5) * N, 0, N - 1e-6);
  return [coordinate(hit.x), coordinate(hit.z)];
}

let pendingHover3D = null;
let restingHover3D = null; // the last place of the pointer over the view, to read the ground again after an edit
let hoverVersion3D = -1; // `editVer` of the ground read there
function clearHover3D() {
  pendingHover3D = null;
  updateReadout(-1, -1);
}
/** Reads the changed ground under a pointer that stands still, once the view shows that ground. */
function refreshHover3D() {
  if (!restingHover3D || hoverVersion3D === editVer || space !== 'scene') return;
  if (WALK.isOn || stroke || orbit.ptrs.size || !built || !$('load3d').hidden) return;
  readTerrain3D(restingHover3D);
}
function readTerrain3D({clientX, clientY}) {
  const hit = terrainHit3D(clientX, clientY);
  hoverVersion3D = editVer;
  if (hit) updateReadout(...hit, {height: surfaceAt(...hit), slope: surfaceSlope(...hit)});
  else clearHover3D();
}

function hoverTerrain3D(event) {
  if (WALK.isOn || space !== 'scene' || event.buttons || orbit.ptrs.size) return;
  restingHover3D = {clientX: event.clientX, clientY: event.clientY};
  const queued = !!pendingHover3D;
  pendingHover3D = event;
  if (queued) return;
  requestAnimationFrame(() => {
    const pointer = pendingHover3D;
    pendingHover3D = null;
    if (!pointer || space !== 'scene' || orbit.ptrs.size) return;
    readTerrain3D(pointer);
  });
}

// 3D editing: a brush stroke on the 3D terrain. The ray hits the terrain mesh, the 2D brush (dab) changes elev at that
// cell, and the vertices follow the heights during the stroke; the normals and the erosion touch-up come at the end.
function start3DStroke(e) {
  if (!BRUSH_TOOLS.includes(tool)) {
    toast('Выберите кисть рельефа на панели слева');
    return;
  }
  if (!T3 || !T3.terrain || !built) return;
  pushUndo();
  stroke = {
    last: [0, 0],
    cur: [0, 0],
    sign: e.ctrlKey ? -1 : 1,
    bb: [Infinity, Infinity, -Infinity, -Infinity],
    is3D: true,
    undoEntry: undoStack.at(-1),
  };
  orbit.mode = null;
  paint3D(e);
}
function paint3D(e) {
  const hit = terrainHit3D(e.clientX, e.clientY);
  if (!hit) return;
  const [px, py] = hit;
  dab(px, py, stroke.sign);
  stroke.cur = [px, py];
  if (!paint3D.queued) {
    paint3D.queued = true;
    requestAnimationFrame(() => {
      paint3D.queued = false;
      refresh3DHeights();
    });
  }
}
function end3DStroke() {
  if (!stroke || !stroke.is3D) return;
  endPointer();
  build3D(true);
  need3D = true;
}

function bindView3D(canvas) {
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointermove', hoverTerrain3D);
  canvas.addEventListener('pointerleave', () => {
    restingHover3D = null;
    clearHover3D();
  });
  canvas.addEventListener('pointerdown', (e) => {
    if (WALK.isOn) return;
    clearHover3D();
    canvas.setPointerCapture(e.pointerId);
    orbit.ptrs.set(e.pointerId, {x: e.clientX, y: e.clientY});
    if (orbit.ptrs.size === 2) {
      const [a, b] = [...orbit.ptrs.values()];
      orbit.mode = 'pinch';
      orbit.pinch = Math.hypot(a.x - b.x, a.y - b.y);
    } else orbit.mode = e.button === 2 || e.shiftKey ? 'pan' : 'rot';
    if (
      space !== 'caves' &&
      v3.edit &&
      !WALK.isAiming &&
      e.button === 0 &&
      !e.shiftKey &&
      !e.altKey &&
      orbit.ptrs.size === 1
    )
      start3DStroke(e);
    canvas.style.cursor = 'grabbing';
  });
  canvas.addEventListener('pointermove', dragView3D);
  const up = (e) => {
    if (stroke && stroke.is3D) end3DStroke();
    orbit.ptrs.delete(e.pointerId);
    if (orbit.ptrs.size < 2 && orbit.mode === 'pinch') orbit.mode = 'rot';
    if (!orbit.ptrs.size) canvas.style.cursor = 'grab';
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (WALK.isOn) return;
      orbit.r = clamp(orbit.r * Math.exp(e.deltaY * 0.0012), minOrbit(), R_MAX);
      applyOrbit();
    },
    {passive: false},
  );
}

function dragView3D(e) {
  const p = orbit.ptrs.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x,
    dy = e.clientY - p.y;
  p.x = e.clientX;
  p.y = e.clientY;
  if (stroke && stroke.is3D) {
    paint3D(e);
    return;
  }
  if (orbit.mode === 'pinch' && orbit.ptrs.size === 2) {
    const [a, b] = [...orbit.ptrs.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (orbit.pinch > 0) orbit.r = clamp((orbit.r * orbit.pinch) / d, minOrbit(), R_MAX);
    orbit.pinch = d;
  } else if (orbit.mode === 'rot') {
    orbit.theta -= dx * 0.006;
    orbit.phi = clamp(orbit.phi - dy * 0.006, 0.06, 1.5);
  } else if (orbit.mode === 'pan') {
    const k = orbit.r * 0.0016;
    const rx = Math.cos(orbit.theta),
      rz = -Math.sin(orbit.theta);
    const fx = -Math.sin(orbit.theta),
      fz = -Math.cos(orbit.theta);
    orbit.tx += -rx * dx * k + fx * dy * k;
    orbit.tz += -rz * dx * k + fz * dy * k;
    orbit.tx = clamp(orbit.tx, -700, 700);
    orbit.tz = clamp(orbit.tz, -700, 700);
  }
  applyOrbit();
}
