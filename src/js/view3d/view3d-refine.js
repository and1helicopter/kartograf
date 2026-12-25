/* ================= 3D surface: loading of finer relief ================= */
// The raw map is on the screen at once. Then come level 1 and 2 for the whole map, the finest level
// and the export tiles where the camera needs them, nearest first, and at last the rest of the
// finest level while nothing else is to be done.
const REFINE_WHOLE = 4; // queue priorities, after the export and the 2D preview
const REFINE_NEAR = 5;
const REFINE_REST = 6;
const REFINE_LANES = 16; // tiles asked for at once around the camera
const REFINE_AHEAD = 2.5; // a source is fetched when quads of this many of its steps would do
const EDIT_REACH = 4; // map pixels around an edit that its new relief comes first for
const REFINE_WANTED = 48; // export tiles around the camera; the store keeps AMP_CORES_KEPT

const REFINE = {
  wholeVersion: -1, // of the map that the whole levels are ready for
  hasWhole: false, // they were ready once: after an edit the place in view goes first
  wholeTiles: 0,
  isWholeRunning: false,
  near: new Map(), // key → {k, i, j} that are being made
  isRestRunning: false,
  restDone: -1,
  waiters: [], // resolved when the view is refined
  told: '',
};

/** Shows the whole document as chunks: the first picture at once, finer relief as it comes. */
function openChunks3D() {
  const {THREE, group} = T3,
    surface = openSurface3D(),
    count = (surface.G - 1) / CHUNK_QUADS;
  CHUNKS.group = new THREE.Group();
  group.add(CHUNKS.group);
  CHUNKS.wallMaterial = new THREE.MeshStandardMaterial({
    color: '#6a5646',
    roughness: 1,
    side: THREE.DoubleSide,
  });
  CHUNKS.bottom = (built.minH - built.baseH - AMP_SINK * mppNow()) * built.upm - 12;
  CHUNKS.root = chunkNode(0, 0, 2 ** Math.ceil(Math.log2(count)));
  CHUNKS.needsVisit = true;
  CHUNKS.strain = 1;
  buildChunk(CHUNKS.root);
  showChunk(CHUNKS.root, true);
  Object.assign(REFINE, {
    wholeVersion: -1,
    hasWhole: false,
    wholeTiles: 0,
    near: new Map(),
    restDone: -1,
  });
  return CHUNKS.group;
}

/** Forgets the chunks and stops loading. The store keeps its tiles for the next time. */
function closeChunks3D() {
  if (!SURF) return;
  SURF = null;
  dropChunks();
  ampFieldCancel(REFINE_WHOLE);
  REFINE.near = new Map();
}

/**
 * Notes the tiles of finer relief that a shown chunk could use at its distance.
 * @param {number} pixels per metre at its nearest point
 */
function wantTiles(view, node, pixels) {
  const finest = SURF.levels + 1;
  for (let k = finest; k > Math.min(2, SURF.levels); k--) {
    if (k === finest && isSunk(node)) continue;
    if (node.source === k && node.version === FIELD.version) return;
    const reach = CHUNK_STEP_PX / (REFINE_AHEAD * sourceSpacing(k));
    if (pixels < reach) continue;
    const layer = SURF.layers[k],
      size = (AMP_CORE / layer.G) * (SURF.G - 1), // of a tile in lattice steps
      last = layer.count - 1;
    const tileAt = (v) => clamp(Math.floor(v / size), 0, last);
    for (let j = tileAt(node.y - node.step); j <= tileAt(node.y + node.step * 65); j++)
      for (let i = tileAt(node.x - node.step); i <= tileAt(node.x + node.step * 65); i++) {
        const near = pixelsPerMetre(view, i * size, j * size, size, size, node.lo, node.hi);
        if (near >= reach) wantTile({k, i, j, pixels: near});
      }
  }
}

function wantTile(want) {
  const {k, i, j, pixels} = want,
    layer = SURF.layers[k],
    entry = ampTileEntry(layer, j * layer.count + i),
    key = `${k}:${i}:${j}`;
  if (entry.parts.every(isPartCurrent)) return;
  const known = CHUNKS.wants.get(key);
  if (known && known.pixels >= pixels) return;
  CHUNKS.wants.set(key, {key, ...want, isEdited: isTileEdited(want)});
}

// Erosion lets a stroke move the smallest forms far around it a little, so many tiles are made again.
// The place of the stroke itself comes first.
function isTileEdited({k, i, j}) {
  const layer = SURF.layers[k],
    size = (AMP_CORE / layer.G) * N; // map pixels
  return SURF.edits.some(
    ({area}) =>
      area &&
      area.x0 <= (i + 1) * size + EDIT_REACH &&
      area.x0 + area.w >= i * size - EDIT_REACH &&
      area.y0 <= (j + 1) * size + EDIT_REACH &&
      area.y0 + area.h >= j * size - EDIT_REACH,
  );
}

const nearestWants = () =>
  [...CHUNKS.wants.values()]
    .sort((a, b) => b.isEdited - a.isEdited || b.pixels - a.pixels)
    .slice(0, REFINE_WANTED);

// A tile job of the 3D view may end by 'cancelled': the map changed or the view went away.
function refineFailed(error) {
  if (error.message !== 'cancelled') throw error;
}

async function loadWholeLevels(surface) {
  REFINE.isWholeRunning = true;
  const version = FIELD.version,
    priority = REFINE.hasWhole ? REFINE_REST : REFINE_WHOLE;
  REFINE.wholeTiles = 0;
  try {
    for (let k = 1; k <= Math.min(2, surface.levels); k++) {
      await ampFieldArea(surface.layers[k], null, {
        priority,
        cancelled: () => SURF !== surface,
        onTile: () => {
          REFINE.wholeTiles++;
          CHUNKS.needsVisit = true;
        },
      });
    }
    if (version === FIELD.version) {
      REFINE.wholeVersion = version;
      REFINE.hasWhole = true;
      CHUNKS.needsVisit = true;
    }
  } catch (e) {
    refineFailed(e);
  } finally {
    REFINE.isWholeRunning = false;
  }
}

async function loadNearTile(surface, want) {
  const {key, k, i, j} = want,
    mine = REFINE.near;
  mine.set(key, want);
  try {
    await ampFieldTile(surface.layers[k], i, j, REFINE_NEAR);
    CHUNKS.needsVisit = true;
  } catch (e) {
    refineFailed(e);
  } finally {
    mine.delete(key);
  }
}

// Part by part, so that no long row of jobs stands in the way of what somebody looks at.
async function loadRest(surface) {
  REFINE.isRestRunning = true;
  const version = FIELD.version,
    layer = surface.layers[surface.levels],
    lanes = Math.max(1, Math.floor(AMP.workers.length / 2));
  const isStopped = () =>
    SURF !== surface || version !== FIELD.version || REFINE.near.size > 0 || !!stroke;
  let next = 0;
  const lane = async () => {
    while (next < layer.count ** 2 && !isStopped()) {
      const index = next++;
      for (let part = 0; part < 9 && !isStopped(); part++)
        await ampFieldPart(layer, index % layer.count, Math.floor(index / layer.count), part, {
          priority: REFINE_REST,
        });
    }
  };
  try {
    await Promise.all(Array.from({length: lanes}, lane));
    if (!isStopped()) {
      REFINE.restDone = version;
      CHUNKS.needsVisit = true;
    }
  } catch (e) {
    refineFailed(e);
  } finally {
    REFINE.isRestRunning = false;
  }
}

/** Starts what is to be loaded next; called for every frame. */
function pumpRefinement() {
  if (stroke) return;
  const surface = SURF,
    wants = nearestWants();
  const isFree = !wants.length && !REFINE.near.size && !CHUNKS.needsVisit;
  if (REFINE.wholeVersion !== FIELD.version && !REFINE.isWholeRunning)
    if (!REFINE.hasWhole || isFree) loadWholeLevels(surface);
  const wanted = new Set(wants.map((want) => want.key));
  if (CHUNKS.hasMoved && !CHUNKS.needsVisit) {
    // the camera went elsewhere: tiles that are still wanted are asked for again
    if ([...REFINE.near.keys()].some((key) => !wanted.has(key))) dropNearJobs();
    CHUNKS.hasMoved = false;
  }
  for (const want of wants) {
    if (REFINE.near.size >= REFINE_LANES) break;
    if (!REFINE.near.has(want.key)) loadNearTile(surface, want);
  }
  const isIdle = !wants.length && REFINE.wholeVersion === FIELD.version;
  if (isIdle && surface.levels > 2 && !REFINE.isRestRunning && REFINE.restDone !== FIELD.version)
    loadRest(surface);
}

function dropNearJobs() {
  if (AMP.queue.some(({job}) => job.fromField && job.priority >= REFINE_NEAR))
    ampFieldCancel(REFINE_NEAR);
}

// After an edit the whole levels do not count: the far ground, whose smallest forms a stroke changes a
// little through the erosion, catches up in the background.
const isRefined3D = () =>
  !CHUNKS.root ||
  (REFINE.hasWhole &&
    !CHUNKS.wants.size &&
    !CHUNKS.needsVisit &&
    !CHUNKS.queue.length &&
    CHUNKS.stitched === CHUNKS.serial &&
    !CHUNKS.materialIn &&
    chunkClock.value >= CHUNKS.blendEnd &&
    !stroke);

/** One step of the 3D surface before a frame is drawn. */
function stepSurface3D() {
  if (!CHUNKS.root) return;
  chunkClock.value = (performance.now() - SURF.opened) / 1000;
  if (chunkClock.value < CHUNKS.blendEnd + 0.1) need3D = true;
  if (!$('load3d').hidden || SURF.doc !== active) return;
  if (!surfaceAlive()) {
    build3D(true); // the relief settings changed and the store started from scratch
    return;
  }
  stepChunks();
  const isStanding = settleObjects3D();
  if (CHUNKS.materialIn && !--CHUNKS.materialIn) swapChunkMaterial3D(T3.THREE);
  pumpRefinement();
  const isDone = isRefined3D() && isStanding;
  if (isDone && SURF.edits.length && REFINE.wholeVersion === FIELD.version) settleEdits3D();
  if (isDone) for (const resolve of REFINE.waiters.splice(0)) resolve();
  updateRefineInfo3D(isDone);
}

/** Share of the refinement that is done, 0..1. */
function refineProgress() {
  const {layers, levels} = SURF;
  let total = 0;
  for (let k = 1; k <= Math.min(2, levels); k++) total += layers[k].count ** 2;
  const whole = REFINE.hasWhole ? total : REFINE.wholeTiles,
    left = CHUNKS.wants.size;
  // tiles around the camera count as much as the whole-map levels
  return total + left ? (whole + (left ? 0 : total)) / (2 * total || 1 + left) : 1;
}

/** State of the 3D ground for the interface and the tests. */
function terrainInfo() {
  if (!CHUNKS.root) return {state: 'raw', spacing: (meta.km * 1000) / (built.G - 1)};
  const chunks = [...CHUNKS.shown];
  return {
    state: isRefined3D() ? 'refined' : 'refining',
    spacing: SURF.mOut,
    shownSpacing: SURF.mOut * Math.min(...chunks.map(({step}) => step)),
    isSettled: isRefined3D() && !SURF.edits.length, // nothing is left to do in the background either
    tiles: {wanted: CHUNKS.wants.size, loading: REFINE.near.size},
    chunks: chunks.length,
    built: CHUNKS.built.size,
    triangles: chunks.length * CHUNK_TRIANGLES,
    step: detailStep3D(),
  };
}

/** Resolves when the ground has the detail that the present view needs. */
function whenRefined() {
  CHUNKS.needsVisit = true;
  need3D = true;
  return new Promise((resolve) => {
    if (CHUNKS.root) REFINE.waiters.push(resolve);
    else resolve();
  });
}
