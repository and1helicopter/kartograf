/* ================= 3D surface: which chunks are shown ================= */
// The map is a tree of chunks. The smallest ones are 64 lattice steps wide, so that their vertices
// are samples of the export; a larger one takes every w-th lattice point. The chunks on the screen
// always cover the map exactly once: a chunk gives way to its children only when all of them are
// built, and children to their parent the same way.
const CHUNKS_KEPT = 380; // built chunks, about 125 KB of graphics memory each
const CHUNKS_SHOWN = 240; // on the screen at once; a view that needs more gets coarser ones
const CHUNKS_SEEN = 155; // of them inside the view: 1.35 M triangles, the shadow pass adds some
const CHUNKS_SHOWN_SOFTWARE = 110; // the same without a graphics card, where triangles cost most
const CHUNK_ERROR_PX = 1.5; // deviation from the finer shape that calls for a finer chunk
const CHUNK_STEP_PX = 2.2; // quad size that calls for a finer chunk where the ground is not even
const CHUNK_EVEN = 0.02; // deviation per spacing below which ground counts as even
const CHUNK_UNSEEN = 4; // how much coarser chunks outside the view may be
const CHUNK_SUNK = 2.5; // the same for the ground deep under the sea
const DEEP_SEA_M = 80;
const CHUNK_SLICE_MS = 6; // of building per frame

const CHUNKS = {
  root: null, // null while the raw mesh of an inspection window is shown
  group: null,
  index: null, // shared by all chunks for the life of the renderer
  wallMaterial: null,
  bottom: 0,
  built: new Set(), // nodes with heights and a mesh, the latest used last
  shown: new Set(),
  last: null, // the chunk that chunkAt() found last: the next point is mostly near
  serial: 0, // grows with every new shape on the screen
  stitched: 0, // the serial for which all borders fit
  queue: [], // {node, score}
  wants: new Map(), // see wantTile
  strain: 1, // how much coarser than wanted the chunks are because of CHUNKS_SHOWN
  relief: 0, // attempts left to get finer again since the camera moved
  blendEnd: 0,
  needsVisit: true,
  hasMoved: false, // the camera, since the wanted tiles were looked at
  materialIn: 0, // steps until the changed colours of the map are drawn, 0: nothing to do
};

function chunkNode(x, y, step) {
  return {
    x, // lattice position and lattice steps per quad, a power of two
    y,
    step,
    children: null,
    isShown: false,
    grid: null, // CHUNK_GRID² heights
    pure: null, // heights before the border was fitted to the neighbours, when it was
    seam: null, // the neighbours that the border was fitted to
    calm: null, // heights without the running brush stroke
    mesh: null,
    source: -1,
    hashes: null, // of the parts the heights were taken from
    version: -1, // of the map that these heights are known to be right for
    isPatched: false, // an edit was added to the heights: the store has better ones soon
    bend: 0, // estimated distance to the finer shape, m
    lo: 0,
    hi: 0,
    serial: 0,
    blendEnd: 0,
    parts: [], // per source, see sourceParts
  };
}

function chunkChildren(node) {
  if (node.children) return node.children;
  const {x, y} = node,
    step = node.step / 2,
    size = step * CHUNK_QUADS,
    last = SURF.G - 1;
  const corners = [
    [x, y],
    [x + size, y],
    [x, y + size],
    [x + size, y + size],
  ];
  // nothing is needed beyond the map
  node.children = corners
    .filter(([cx, cy]) => cx < last && cy < last)
    .map(([cx, cy]) => chunkNode(cx, cy, step));
  return node.children;
}

/** The points of the lattice that a chunk samples, see sampleSource3D. */
const chunkGrid = (node) => ({
  x: node.x - node.step,
  y: node.y - node.step,
  step: node.step,
  n: CHUNK_GRID,
});

const chunkSpacing = (node) => node.step * SURF.mOut;

// a chunk on the border may be folded onto the edge of the map
const chunkRight = ({x, step}) => Math.min(x + step * CHUNK_QUADS, SURF.G - 1);
const chunkBottom = ({y, step}) => Math.min(y + step * CHUNK_QUADS, SURF.G - 1);

/** Which of the chunks covers a point of the lattice. */
const chunkOver = (chunks, gx, gy) =>
  chunks.find((chunk) => gx <= chunkRight(chunk) && gy <= chunkBottom(chunk));

function chunkParts(node, k) {
  node.parts[k] ||= sourceParts(k, {
    x: node.x - node.step,
    y: node.y - node.step,
    w: node.step * (CHUNK_QUADS + 2),
    h: node.step * (CHUNK_QUADS + 2),
  });
  return node.parts[k];
}

/** The best source for a chunk that is there now. */
function chunkSource(node) {
  let k = sourceFor(chunkSpacing(node));
  while (k > 0 && !chunkParts(node, k).every(({state}) => isPartUsable(state))) k--;
  return k;
}

function isChunkFresh(node) {
  if (!node.grid) return false;
  const k = chunkSource(node);
  if (k !== node.source) return k < node.source; // the parts were given up to save memory
  const parts = chunkParts(node, k);
  if (!parts.every(({state}) => isPartCurrent(state))) return true; // wait for the new ones
  const isSame = !node.isPatched && parts.every(({state}, i) => state.hash === node.hashes[i]);
  if (isSame) node.version = FIELD.version;
  return isSame;
}

function buildChunk(node) {
  const k = chunkSource(node),
    parts = chunkParts(node, k),
    old = node.isShown && node.grid;
  node.source = k;
  node.hashes = parts.map(({state}) => state.hash);
  node.isPatched = parts.some(({state}) => !isPartCurrent(state));
  node.version = node.isPatched ? -1 : FIELD.version;
  node.grid = sampleSource3D(k, chunkGrid(node), parts);
  node.calm = node.pure = node.seam = null;
  measureChunk(node);
  meshChunk(node);
  touchChunk(node);
  if (!old) return;
  blendChunk(node, (gx, gy) => chunkHeight({...node, grid: old}, gx, gy));
  noteShape(node);
}

// The deviation from a shape twice as fine is about half of the deviation from one twice as coarse,
// which the samples themselves tell.
function measureChunk(node) {
  const {grid} = node;
  let lo = Infinity,
    hi = -Infinity,
    bend = 0;
  for (let j = 1; j <= CHUNK_SIDE; j++)
    for (let i = 1; i <= CHUNK_SIDE; i++) {
      const at = j * CHUNK_GRID + i,
        h = grid[at];
      if (h < lo) lo = h;
      if (h > hi) hi = h;
      const across = Math.abs(2 * h - grid[at - 1] - grid[at + 1]),
        along = Math.abs(2 * h - grid[at - CHUNK_GRID] - grid[at + CHUNK_GRID]);
      if (across > bend) bend = across;
      if (along > bend) bend = along;
    }
  Object.assign(node, {lo, hi, bend: bend / 4});
}

function noteShape(node) {
  node.serial = ++CHUNKS.serial;
  need3D = true;
}

function touchChunk(node) {
  CHUNKS.built.delete(node);
  CHUNKS.built.add(node);
}

function showChunk(node, isShown) {
  node.isShown = isShown;
  node.mesh.visible = isShown;
  if (isShown) {
    CHUNKS.shown.add(node);
    touchChunk(node);
    noteShape(node);
  } else CHUNKS.shown.delete(node);
}

function splitChunk(node) {
  for (const child of node.children) {
    blendChunk(child, (gx, gy) => chunkHeight(node, gx, gy));
    showChunk(child, true);
  }
  showChunk(node, false);
}

function mergeChunks(node) {
  blendChunk(node, (gx, gy) => {
    const x = Math.min(gx, chunkRight(node)),
      y = Math.min(gy, chunkBottom(node));
    return chunkHeight(chunkOver(node.children, x, y), x, y);
  });
  for (const child of node.children) showChunk(child, false);
  showChunk(node, true);
}

// a border belongs to the chunk before it, as in chunkOver()
const isOverChunk = (node, gx, gy) =>
  (gx > node.x || !node.x) &&
  (gy > node.y || !node.y) &&
  gx <= chunkRight(node) &&
  gy <= chunkBottom(node);

/** The shown chunk over a point of the lattice. */
function chunkAt(gx, gy) {
  const {last} = CHUNKS;
  if (last?.isShown && isOverChunk(last, gx, gy)) return last;
  let node = CHUNKS.root;
  while (!node.isShown) node = chunkOver(node.children, gx, gy);
  CHUNKS.last = node;
  return node;
}

/* ---------- what the camera needs ---------- */

// The camera in the coordinates of the terrain, for one pass over the tree
function chunkView() {
  const {THREE, camera, renderer} = T3;
  camera.updateMatrixWorld();
  const matrix = new THREE.Matrix4().multiplyMatrices(
    camera.projectionMatrix,
    camera.matrixWorldInverse,
  );
  const height = renderer.domElement.height / renderer.getPixelRatio();
  return {
    eye: camera.position,
    frustum: new THREE.Frustum().setFromProjectionMatrix(matrix),
    pixels: height / (2 * Math.tan((camera.fov * Math.PI) / 360)), // per unit at distance 1
    scaleY: built.upm * vExag(),
    unit: 1000 / (SURF.G - 1),
    around: WALK.isOn ? WALK_AROUND_M / meta.km : 0, // a walker turns quickly
    coarser: detailStep3D().error,
    box: new THREE.Box3(),
  };
}

/** Pixels per metre at the nearest point of a box of the lattice, less when it is out of sight. */
function pixelsPerMetre(view, x, y, w, h, lo, hi) {
  const {box, unit, scaleY} = view,
    {baseH, upm} = built;
  box.min.set(x * unit - 500, (lo - baseH) * scaleY, y * unit - 500);
  box.max.set((x + w) * unit - 500, (hi - baseH) * scaleY, (y + h) * unit - 500);
  const distance = Math.max(1e-3, box.distanceToPoint(view.eye)),
    seen = view.frustum.intersectsBox(box) || distance < view.around ? 1 : CHUNK_UNSEEN;
  return (view.pixels * upm) / (distance * seen * view.coarser);
}

const isSunk = (node) => v3.water && node.hi < -DEEP_SEA_M;

function chunkPixels(view, node) {
  const {x, y, lo, hi, bend} = node;
  const pixels = pixelsPerMetre(
    view,
    x,
    y,
    chunkRight(node) - x,
    chunkBottom(node) - y,
    lo - bend,
    hi + bend,
  );
  return isSunk(node) ? pixels / CHUNK_SUNK : pixels;
}

/** How much too coarse a chunk is; above 1 it should be split. */
function chunkExcess(node, pixels) {
  if (node.step === 1) return 0;
  const spacing = chunkSpacing(node),
    error = (node.bend * pixels) / CHUNK_ERROR_PX;
  if (node.bend < CHUNK_EVEN * spacing) return error;
  return Math.max(error, (spacing * pixels) / CHUNK_STEP_PX);
}

function queueChunk(node, score) {
  CHUNKS.queue.push({node, score});
}

// More vertices than the relief has samples show nothing new.
function isSplitUseful(node) {
  const spacing = Math.max(...chunkChildren(node).map(chunkSpacing));
  return (
    spacing > 0.7 * sourceSpacing(node.source) ||
    node.children.some((child) => chunkSource(child) > node.source)
  );
}

function visitChunk(view, node) {
  const pixels = chunkPixels(view, node),
    excess = chunkExcess(node, pixels / CHUNKS.strain);
  if (node.isShown) {
    if (!isChunkFresh(node)) queueChunk(node, 1000 + excess);
    wantTiles(view, node, pixels);
    if (excess <= 1) return;
    if (!isSplitUseful(node)) return;
    const missing = chunkChildren(node).filter((child) => !isChunkFresh(child));
    if (!missing.length) splitChunk(node);
    else for (const child of missing) queueChunk(child, excess);
    if (missing.length) return;
  } else if (node.children.every((child) => child.isShown) && excess < 0.7) {
    if (isChunkFresh(node)) {
      mergeChunks(node);
      return;
    }
    queueChunk(node, excess);
  }
  for (const child of node.children) visitChunk(view, child);
}

function visitChunks() {
  CHUNKS.queue = [];
  CHUNKS.wants = new Map();
  const view = chunkView();
  visitChunk(view, CHUNKS.root);
  CHUNKS.queue.sort((a, b) => a.score - b.score); // taken from the end
  CHUNKS.needsVisit = false;
  strainChunks(countSeen(view));
  CHUNKS.seesWater = seesWater3D(view);
}

function countSeen({frustum}) {
  let count = 0;
  for (const {mesh} of CHUNKS.shown) if (frustum.intersectsObject(mesh)) count++;
  return count;
}

// Keeps the number of chunks within its limits. It is raised again only after the camera has moved,
// a limited number of times, or the picture would never come to rest.
function strainChunks(seen) {
  const limit = BUDGET.isSoftware ? CHUNKS_SHOWN_SOFTWARE : CHUNKS_SHOWN,
    share = Math.max(CHUNKS.shown.size / limit, seen / CHUNKS_SEEN);
  // an edit and its undo should not change which chunks are shown elsewhere
  if (SURF.edits.length && share < 1.3) return;
  if (share > 1) {
    CHUNKS.strain *= Math.sqrt(share) + 0.01;
    CHUNKS.relief = 0;
  } else if (CHUNKS.strain > 1 && CHUNKS.relief > 0 && share < 0.85 && !CHUNKS.queue.length) {
    CHUNKS.strain = Math.max(1, CHUNKS.strain * Math.max(0.7, Math.sqrt(share / 0.95)));
    CHUNKS.relief--;
  } else return;
  CHUNKS.needsVisit = true;
}

// Builds until the time is up. Returns whether anything is left.
function buildChunks(until) {
  while (CHUNKS.queue.length) {
    const {node} = CHUNKS.queue.pop();
    if (!isChunkFresh(node)) buildChunk(node);
    CHUNKS.needsVisit = true;
    if (performance.now() >= until) return true;
  }
  return false;
}

function trimChunks() {
  let surplus = CHUNKS.built.size - CHUNKS_KEPT;
  for (const node of CHUNKS.built) {
    if (surplus <= 0) return;
    if (node.isShown) continue;
    // ancestors of shown chunks keep their measures, which decide when they come back
    dropChunkMesh(node);
    node.grid = node.calm = node.pure = null;
    CHUNKS.built.delete(node);
    surplus--;
  }
}

/** One step of refinement, called for every frame of the 3D view. */
function stepChunks() {
  if (stroke?.is3D) return;
  const until = performance.now() + CHUNK_SLICE_MS;
  // a visit after a build shows what is complete; the queue it leaves is built in the same slice
  do {
    if (CHUNKS.needsVisit) visitChunks();
  } while (!buildChunks(until) && CHUNKS.needsVisit && performance.now() < until);
  stitchChunks(until + CHUNK_SLICE_MS / 2);
  trimChunks();
}

/** Builds the first picture: all chunks the view needs, from what is there now. */
function fillChunks(limitMs) {
  const until = performance.now() + limitMs;
  while (CHUNKS.needsVisit && performance.now() < until) {
    visitChunks();
    buildChunks(until);
  }
  stitchChunks(Infinity);
  for (const node of CHUNKS.shown) node.mesh.geometry.attributes.morph.array.fill(0);
}

function dropChunks() {
  for (const node of CHUNKS.built) dropChunkMesh(node);
  CHUNKS.wallMaterial?.dispose();
  Object.assign(CHUNKS, {
    root: null,
    last: null,
    group: null,
    wallMaterial: null,
    queue: [],
  });
  CHUNKS.built = new Set();
  CHUNKS.shown = new Set();
  CHUNKS.wants = new Map();
}
