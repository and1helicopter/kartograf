/* ================= 3D surface: relief sources and the displayed height ================= */
// The 3D map takes its heights from the shared relief store: source 0 is the map itself, 1..levels
// are the levels, the last one is the export lattice. A source can be used where all its parts are
// there; everywhere else a coarser one steps in.
//
// After an edit the store is behind the map until its tiles are made again. Until then the change
// of the map is added on top of the old fine heights, part by part: each part knows the version it
// was made for, and SURF.edits knows what changed after it.
let SURF = null; // see openSurface3D

/** Starts showing the open document from the store. */
function openSurface3D() {
  ampFieldSync();
  const {G, mOut} = exportLattice(),
    levels = ampLevelCount(mOut);
  const layers = [null];
  for (let k = 1; k <= levels; k++) layers.push(ampFieldLevel(k));
  layers.push(ampFieldLattice({G, mOut}));
  SURF = {
    doc: active,
    epoch: FIELD.epoch,
    G,
    mOut,
    levels,
    layers,
    elev: elev.slice(), // the map that the store and the chunks were brought in line with
    baseVersion: FIELD.version, // parts older than this cannot be used: their edits are not known
    edits: [], // {version, area: null | {x0, y0, w, h, delta}}, the oldest first
    opened: performance.now(),
  };
  return SURF;
}

/** The store still holds what the surface was opened with. */
const surfaceAlive = () =>
  !!SURF &&
  SURF.epoch === FIELD.epoch &&
  SURF.doc === active &&
  SURF.layers.at(-1) === FIELD.lattice;

/** Cells and change of the map since the surface saw it last; null when no height changed. */
function mapChange3D(bounds = {x0: 0, y0: 0, x1: N - 1, y1: N - 1}) {
  const old = SURF.elev;
  let x0 = N,
    y0 = N,
    x1 = -1,
    y1 = -1;
  for (let y = bounds.y0; y <= bounds.y1; y++)
    for (let x = bounds.x0; x <= bounds.x1; x++) {
      if (elev[y * N + x] === old[y * N + x]) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      y1 = y;
    }
  if (x1 < 0) return null;
  const w = x1 - x0 + 1,
    h = y1 - y0 + 1,
    delta = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y0 + y) * N + x0 + x;
      delta[y * w + x] = elev[i] - old[i];
    }
  return {x0, y0, w, h, delta};
}

/**
 * Tells the surface that the map has changed. Unfinished tiles are made again from the new map.
 * @returns {{area: ?object}|null} what changed; null when the store started from scratch
 */
function editSurface3D() {
  ampFieldSync();
  if (!surfaceAlive()) return null;
  const area = mapChange3D();
  if (area) SURF.elev = elev.slice();
  const isKnown =
    SURF.edits.at(-1)?.version === FIELD.version || SURF.baseVersion === FIELD.version;
  if (area || !isKnown) SURF.edits.push({version: FIELD.version, area});
  mergeEdits3D();
  return {area};
}

const EDITS_KEPT = 12; // changes of the map kept apart; each may be as large as the map

// Edits that no part distinguishes become one, and those that all parts have seen go: while the
// user keeps on editing, the list would grow without end.
function mergeEdits3D() {
  const versions = new Set();
  for (const layer of SURF.layers)
    for (const tile of layer?.tiles.values() || [])
      for (const part of tile.parts) if (isPartUsable(part)) versions.add(part.version);
  const older = (version) => [...versions].filter((v) => v < version).length,
    merged = [];
  let count = 0;
  for (const edit of SURF.edits) {
    const seen = older(edit.version);
    if (!seen) continue;
    if (merged.length && seen === count)
      merged.push({version: edit.version, area: addAreas(merged.pop().area, edit.area)});
    else merged.push(edit);
    count = seen;
  }
  // parts from before the first kept edit are not used any more: coarser ones step in
  while (merged.length > EDITS_KEPT) SURF.baseVersion = merged.shift().version;
  SURF.edits = merged;
  if (!merged.length) SURF.baseVersion = FIELD.version;
}

/** The sum of two changes of the map, see mapChange3D(). */
function addAreas(a, b) {
  if (!a || !b) return a || b;
  const x0 = Math.min(a.x0, b.x0),
    y0 = Math.min(a.y0, b.y0),
    w = Math.max(a.x0 + a.w, b.x0 + b.w) - x0,
    h = Math.max(a.y0 + a.h, b.y0 + b.h) - y0,
    delta = new Float32Array(w * h);
  for (const area of [a, b])
    for (let y = 0; y < area.h; y++) {
      const row = (area.y0 - y0 + y) * w + area.x0 - x0;
      for (let x = 0; x < area.w; x++) delta[row + x] += area.delta[y * area.w + x];
    }
  return {x0, y0, w, h, delta};
}

/** All tiles in use follow the present map: older parts are looked at again before they are used. */
function settleEdits3D() {
  SURF.edits = [];
  SURF.baseVersion = FIELD.version;
}

const isPartUsable = (part) => part.hash !== null && part.version >= SURF.baseVersion;
const isPartCurrent = (part) => part.hash !== null && part.version === FIELD.version;

/** Metres between the samples of a source. */
const sourceSpacing = (k) => (k ? SURF.layers[k].mOut : mppNow());

/** The coarsest source that has detail at a spacing of s metres. */
function sourceFor(s) {
  if (s <= SURF.mOut * 1.01) return SURF.levels + 1;
  for (let k = 1; k <= SURF.levels; k++) if (sourceSpacing(k) <= s * 1.2) return k;
  return SURF.levels;
}

/**
 * Parts of a source under a square of the lattice.
 * @param {{x: number, y: number, w: number, h: number}} box in lattice steps
 * @returns {{state: object, rect: {x0: number, y0: number, x1: number, y1: number}}[]} rects in map pixels
 */
function sourceParts(k, box) {
  if (!k) return [];
  const layer = SURF.layers[k],
    isLattice = k > SURF.levels,
    scale = layer.G / (SURF.G - 1);
  const cell = (v) => (isLattice ? v : v * scale - 0.5);
  const side = (v) => clamp(v, 0, layer.G - 1);
  const x0 = side(Math.floor(cell(box.x))),
    y0 = side(Math.floor(cell(box.y)));
  const area = {x0, y0};
  area.w = side(Math.ceil(cell(box.x + box.w))) - x0 + 1;
  area.h = side(Math.ceil(cell(box.y + box.h))) - y0 + 1;
  const parts = [];
  for (let j = Math.floor(y0 / AMP_CORE); j * AMP_CORE < y0 + area.h; j++)
    for (let i = Math.floor(x0 / AMP_CORE); i * AMP_CORE < x0 + area.w; i++) {
      const {parts: states} = ampTileEntry(layer, j * layer.count + i);
      for (const part of ampPartsIn(layer, i, j, area))
        parts.push({state: states[part], rect: partMapRect(layer, i, j, part)});
    }
  return parts;
}

function partMapRect(layer, i, j, part) {
  const {x0, x1, y0, y1} = ampPartRect(layer, i, j, part),
    cell = layer.mOut / mppNow(),
    last = layer.G;
  // points beyond the first and the last cell of a level belong to its border parts
  const at = (core, v) => {
    const edge = core * AMP_CORE + v;
    return edge <= 0 ? -Infinity : edge >= last ? Infinity : (edge + layer.gOff) * cell;
  };
  return {x0: at(i, x0), x1: at(i, x1), y0: at(j, y0), y1: at(j, y1)};
}

/** Two neighbours and the weight of the second one for each of n positions on an axis of cells. */
function sampleAxis(first, step, n, toCell, side) {
  const low = new Int32Array(n),
    weight = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const cell = clamp(toCell(clamp(first + i * step, 0, SURF.G - 1)), 0, side - 1);
    low[i] = Math.min(side - 2, Math.floor(cell));
    weight[i] = cell - low[i];
  }
  return {low, weight};
}

function sampleGrid(data, side, columns, rows, out) {
  const n = columns.low.length;
  for (let j = 0; j < rows.low.length; j++) {
    const top = rows.low[j] * side,
      v = rows.weight[j];
    for (let i = 0; i < n; i++) {
      const at = top + columns.low[i],
        u = columns.weight[i];
      const north = data[at] + (data[at + 1] - data[at]) * u,
        south = data[at + side] + (data[at + side + 1] - data[at + side]) * u;
      out[j * n + i] = north + (south - north) * v;
    }
  }
}

function sampleLattice(layer, {x, y, step, n}, out) {
  const last = layer.G - 1;
  for (let j = 0; j < n; j++) {
    const gy = clamp(y + j * step, 0, last),
      tileY = Math.floor(gy / AMP_CORE);
    let tileX = -1,
      core = null;
    for (let i = 0; i < n; i++) {
      const gx = clamp(x + i * step, 0, last),
        wanted = Math.floor(gx / AMP_CORE);
      if (wanted !== tileX) {
        tileX = wanted;
        core = layer.tiles.get(tileY * layer.count + tileX).core;
      }
      out[j * n + i] = core[(gy - tileY * AMP_CORE) * AMP_CORE + gx - tileX * AMP_CORE];
    }
  }
}

/**
 * Heights of a source at n×n points of the lattice, with the edits that its parts have not seen.
 * @param {{x: number, y: number, step: number, n: number}} grid in lattice steps
 */
function sampleSource3D(k, grid, parts) {
  const out = new Float32Array(grid.n * grid.n),
    layer = SURF.layers[k];
  if (k > SURF.levels) sampleLattice(layer, grid, out);
  else {
    const side = k ? layer.G : N,
      toCell = (v) => (v / (SURF.G - 1)) * side - 0.5;
    const columns = sampleAxis(grid.x, grid.step, grid.n, toCell, side),
      rows = sampleAxis(grid.y, grid.step, grid.n, toCell, side);
    sampleGrid(k ? layer.data : elev, side, columns, rows, out);
  }
  if (k)
    for (const {version, area} of SURF.edits) {
      if (!area) continue;
      for (const {state, rect} of parts)
        if (state.version < version) addEdit(out, grid, area, rect);
    }
  return out;
}

/** Adds a change of the map to heights on the lattice, inside `within` (map pixels) when given. */
function addEdit(heights, {x, y, step, n}, {x0, y0, w, h, delta}, within = null) {
  const scale = N / (SURF.G - 1);
  let changed = false;
  const at = (cx, cy) => (cx < 0 || cy < 0 || cx >= w || cy >= h ? 0 : delta[cy * w + cx]);
  for (let j = 0; j < n; j++) {
    const my = clamp(y + j * step, 0, SURF.G - 1) * scale;
    if (within && (my < within.y0 || my >= within.y1)) continue;
    // cells beyond the border repeat it, as in the sampled map
    const cy = clamp(my - 0.5, 0, N - 1) - y0,
      top = Math.floor(cy);
    if (top < -1 || top >= h) continue;
    for (let i = 0; i < n; i++) {
      const mx = clamp(x + i * step, 0, SURF.G - 1) * scale;
      if (within && (mx < within.x0 || mx >= within.x1)) continue;
      const cx = clamp(mx - 0.5, 0, N - 1) - x0,
        left = Math.floor(cx);
      if (left < -1 || left >= w) continue;
      const u = cx - left,
        v = cy - top;
      const north = at(left, top) * (1 - u) + at(left + 1, top) * u,
        south = at(left, top + 1) * (1 - u) + at(left + 1, top + 1) * u;
      heights[j * n + i] += north * (1 - v) + south * v;
      changed = true;
    }
  }
  return changed;
}

/**
 * The displayed ground (m) at a point of the map: the triangle of the chunk that is on the screen, or
 * of the raw mesh in an inspection window. Everything that stands or lies on the ground in 3D asks here.
 * @param {number} x @param {number} y map pixels
 */
function surfaceAt(x, y) {
  if (!CHUNKS.root) return meshHeight(built.hg, built.G, x, y);
  const gx = clamp(x / N, 0, 1) * (SURF.G - 1),
    gy = clamp(y / N, 0, 1) * (SURF.G - 1);
  return chunkHeight(chunkAt(gx, gy), gx, gy);
}

/** Slope of the displayed ground (degrees), over the spacing of its samples there. */
function surfaceSlope(x, y) {
  const step = surfaceStep(x, y),
    run = 2 * step * mppNow();
  const east = surfaceAt(x + step, y) - surfaceAt(x - step, y),
    south = surfaceAt(x, y + step) - surfaceAt(x, y - step);
  return (Math.atan(Math.hypot(east, south) / run) * 180) / Math.PI;
}

/** Map pixels between the displayed samples around a point. */
function surfaceStep(x, y) {
  if (!CHUNKS.root) return N / (built.G - 1);
  const last = SURF.G - 1;
  return (chunkAt(clamp(x / N, 0, 1) * last, clamp(y / N, 0, 1) * last).step * N) / last;
}
