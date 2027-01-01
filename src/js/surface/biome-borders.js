/* ================= Borders of biomes: the width of the project and pairs with a width or a look of their own ================= */
// A border is a pair of biomes on one map. `biomeEdges` holds only the pairs that differ from the project. The width of
// the project is the `blend` of the world; a region made before regions could inherit keeps its own one, 0 for «авто».

const MAX_BLEND = 20000; // m
const EDGE_MODES = {pattern: 'С узором', smooth: 'Плавная', sharp: 'Резкая'};

/**
 * @typedef {{a: number, b: number, width?: number, mode?: string}} BiomeEdge places in `BIOMES`, a < b; no `width`:
 *   as in the project; no `mode`: with the pattern
 */

/** @returns {?BiomeEdge[]} */
function readBiomeEdges(raw) {
  if (!Array.isArray(raw)) return null;
  const edges = new Map();
  for (const item of raw) {
    const {a, b, width, mode} = asObject(item);
    const isPair = [a, b].every((n) => Number.isInteger(n) && n > 0 && n < BIOMES.length) && a < b;
    const isWidthGood = width === undefined || (width >= 0 && width <= MAX_BLEND);
    const isModeGood = mode === undefined || Object.hasOwn(EDGE_MODES, mode);
    if (!isPair || !isWidthGood || !isModeGood) return null;
    edges.set(`${a}:${b}`, {a, b, ...(width !== undefined && {width}), ...(mode && {mode})});
  }
  return [...edges.values()];
}
/** The own width of a stored document: null for a region that follows the project. */
function readBlend(raw, kind) {
  if (Number.isFinite(raw)) return clamp(raw, 0, MAX_BLEND);
  return kind === 'region' ? null : 0;
}

/** @returns {number} metres, 0 for «авто» */
const projectBlend = () => (isRegion() ? docs.world.blend : meta.blend) || 0;
const mapBlend = () => meta.blend ?? projectBlend();
const biomeEdgeOf = (a, b) => active?.biomeEdges?.find((edge) => edge.a === a && edge.b === b);

/**
 * How the borders of the open map are drawn.
 * @returns {{list: {reach: number, isWarped: boolean}[], ofPair: Uint8Array}} `reach` in cells; the first one is the
 *   project's; `ofPair`: the place in `list` for a × number of biomes + b, both ways
 */
function borderLooks() {
  const count = BIOMES.length;
  const list = [{reach: blendPx(), isWarped: true}];
  const ofPair = new Uint8Array(count * count);
  for (const {a, b, width, mode = 'pattern'} of active?.biomeEdges || []) {
    const wide = width === undefined ? blendPx() : blendPx(width || 1e-3);
    const look = {reach: mode === 'sharp' ? 0 : wide, isWarped: mode === 'pattern'};
    const isSharp = look.reach < 0.75;
    let k = list.findIndex(({reach, isWarped}) =>
      isSharp ? reach < 0.75 : reach === look.reach && isWarped === look.isWarped,
    );
    if (k < 0) k = list.push(look) - 1;
    ofPair[a * count + b] = ofPair[b * count + a] = k;
  }
  return {list, ofPair};
}

/** For every cell of a window the look of the nearest border, by two passes of a distance transform. */
function nearestBorderLooks({x0, y0, w, h}, ofPair) {
  const count = BIOMES.length;
  const away = new Float32Array(w * h).fill(1e9);
  const looks = new Uint8Array(w * h);
  const meet = (k, other, one, two) => {
    if (one === two || !one || !two) return;
    away[k] = away[other] = 0;
    looks[k] = looks[other] = ofPair[one * count + two];
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = y * w + x;
      const i = (y + y0) * N + x + x0;
      if (x + 1 < w) meet(k, k + 1, bioIdx[i], bioIdx[i + 1]);
      if (y + 1 < h) meet(k, k + w, bioIdx[i], bioIdx[i + N]);
    }
  const take = (k, from, step) => {
    if (away[from] + step >= away[k]) return;
    away[k] = away[from] + step;
    looks[k] = looks[from];
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = y * w + x;
      if (x) take(k, k - 1, 1);
      if (!y) continue;
      take(k, k - w, 1);
      if (x) take(k, k - w - 1, Math.SQRT2);
      if (x + 1 < w) take(k, k - w + 1, Math.SQRT2);
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const k = y * w + x;
      if (x + 1 < w) take(k, k + 1, 1);
      if (y + 1 >= h) continue;
      take(k, k + w, 1);
      if (x) take(k, k + w - 1, Math.SQRT2);
      if (x + 1 < w) take(k, k + w + 1, Math.SQRT2);
    }
  return looks;
}

/**
 * The biomes of a rectangle with their borders, see `blendPass`. A map without borders of its own takes one pass.
 * @returns {Float32Array} four numbers for each cell
 */
function biomeBlendRect(x0, y0, x1, y1, valueOf) {
  if (!bioIdx || bioIdx.length !== N * N) bioUpdate(0, 0, N, N);
  const {list, ofPair} = borderLooks();
  const out = blendPass([x0, y0, x1, y1], valueOf, list[0]);
  if (list.length < 2) return out;
  const margin = blendReach();
  const left = Math.max(0, x0 - margin);
  const top = Math.max(0, y0 - margin);
  const frame = {
    ...{x0: left, y0: top},
    w: Math.min(N, x1 + margin) - left,
    h: Math.min(N, y1 + margin) - top,
  };
  const looks = nearestBorderLooks(frame, ofPair);
  const width = x1 - x0;
  for (let look = 1; look < list.length; look++) {
    let own = null;
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        if (looks[(y - top) * frame.w + x - left] !== look) continue;
        own ||= blendPass([x0, y0, x1, y1], valueOf, list[look]);
        const o = ((y - y0) * width + x - x0) * 4;
        for (let c = 0; c < 4; c++) out[o + c] = own[o + c];
      }
  }
  return out;
}

/* ---------- the borders that the map has ---------- */

let bordersFound = {key: '', list: []};
/** @returns {{a: number, b: number, metres: number}[]} the longest first */
function bordersOnMap() {
  const key = [active.id, N, editVer, seaLevel()].join(':');
  if (bordersFound.key === key) return bordersFound.list;
  if (!bioIdx || bioIdx.length !== N * N) bioUpdate(0, 0, N, N);
  const count = BIOMES.length;
  const sides = new Float64Array(count * count);
  const meet = (one, two) => {
    if (one !== two && one && two) sides[Math.min(one, two) * count + Math.max(one, two)]++;
  };
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      if (x + 1 < N) meet(bioIdx[i], bioIdx[i + 1]);
      if (y + 1 < N) meet(bioIdx[i], bioIdx[i + N]);
    }
  const list = [];
  // a line across the grid is counted by steps: on the average 4 / π of its length
  sides.forEach((number, pair) => {
    if (number)
      list.push({
        ...{a: Math.floor(pair / count), b: pair % count},
        metres: (number * mppNow() * Math.PI) / 4,
      });
  });
  bordersFound = {key, list: list.sort((one, two) => two.metres - one.metres)};
  return bordersFound.list;
}

/** One step: the pair gets what differs from the project. @param {{width?: number, mode?: string}} changes */
function changeBiomeEdge(a, b, changes) {
  const next = {...biomeEdgeOf(a, b), ...changes};
  const edge = {
    ...{a, b},
    ...(Number.isFinite(next.width) && {width: clamp(next.width, 0, MAX_BLEND)}),
    ...(next.mode && next.mode !== 'pattern' && {mode: next.mode}),
  };
  const isOwn = Object.keys(edge).length > 2;
  pushUndo();
  const others = (active.biomeEdges || []).filter((one) => one.a !== a || one.b !== b);
  active.biomeEdges = isOwn ? [...others, edge] : others;
  bordersChanged();
}
function bordersChanged() {
  markDirty(0, 0, N, N);
  scheduleSave();
  if (isSceneShown()) build3D(true);
  renderToolBody();
}
/** A region with a width of its own goes back to the one of the project. */
function inheritBlend() {
  if (!isRegion() || !mayEditProject()) return;
  meta.blend = null;
  saveActive();
  syncBlendUI();
  bordersChanged();
}

/* ---------- a biome for an area or a mask ---------- */

/**
 * The cells that would change: dry ground inside, whose painted biome is another one.
 * @param {{area?: object, mask?: object}} place @param {number} value 0 for «Авто»
 * @returns {{cells: Uint8Array, count: number, box: number[]}}
 */
function cellsToAssign({area, mask}, value) {
  const inside = area
    ? rasterAreas([{pts: area.pts, holes: area.holes}], N)
    : wholeMask(active, mask);
  const least = area ? 1 : 128;
  const cells = new Uint8Array(N * N);
  const box = [N, N, 0, 0];
  const sea = seaLevel();
  let count = 0;
  for (let i = 0; i < cells.length; i++) {
    if (inside[i] < least || biome[i] === value || elev[i] < sea) continue;
    cells[i] = 1;
    count++;
    const [x, y] = [i % N, Math.floor(i / N)];
    box[0] = Math.min(box[0], x);
    box[1] = Math.min(box[1], y);
    box[2] = Math.max(box[2], x + 1);
    box[3] = Math.max(box[3], y + 1);
  }
  return {cells, count, box};
}
function assignBiome({cells, count, box}, value) {
  if (!count || !mayPaintWith('biome')) return false;
  pushUndo();
  for (let i = 0; i < cells.length; i++) if (cells[i]) biome[i] = value;
  markDirty(...box);
  scheduleSave();
  if (isSceneShown()) build3D(true);
  return true;
}
