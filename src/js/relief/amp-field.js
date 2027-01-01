/* ================= Shared relief: levels and tile store ================= */
// The detail of a map is made in steps of two: level 1 has half the cell of the map, level 2 a
// quarter and so on, each amplified from the one before. The wanted grid (vertices of the export, a
// window of the 2D view) is one more step from the finest level that is still at least twice as
// coarse. Levels do not depend on the wanted grid, so everything that shows or exports relief
// agrees on the large forms.
//
// Tiles are computed when they are asked for and kept with a hash of everything they were made
// from. After an edit the hashes tell which tiles have to be made again.
const AMP_LEVEL_SIDE_MAX = 4096;
// a level keeps its old heights where a recomputed tile differs by less (m): tiles that depend on
// it stay valid
const AMP_SAME = 0.01;
const AMP_RAWS_MAX = 44.6e6; // bytes of finished unblended tiles of all layers together
const AMP_COARSE = 5; // unblended tiles of levels with at most this many cores a side go last
const AMP_CORES_KEPT = 60; // blended tiles of the export lattice, 0.8 MB each
const AMP_LANES = 24; // cores requested at once when a whole area is wanted

const FIELD = {
  key: null, // the document and settings the store was made for
  doc: null,
  epoch: 0, // grows when everything is thrown away
  version: 0, // grows when the map may have changed
  changes: 0, // grows when a part of a tile gets other heights
  mapVersion: '',
  guides: null, // see ampJob
  rasters: null,
  rasterKey: null,
  levels: [], // level k at index k-1
  lattice: null, // the export grid
  stops: [], // {priority, at}: work of this priority number and higher asked for before `at` is given up
  requests: 0, // grows with every request and stop
  raws: new Map(), // unblended tiles: tile entry → see ampRawTile, the latest used last
};

/** How many levels lie between the map and a grid with mOut metres per cell. */
function ampLevelCount(mOut) {
  let side = N,
    m = mppNow(),
    count = 0;
  while (side * 2 <= AMP_LEVEL_SIDE_MAX && m / 2 >= 2 * mOut * (1 - 1e-6)) {
    side *= 2;
    m /= 2;
    count++;
  }
  return count;
}

const ampFieldKey = () =>
  [N, meta.km, meta.seed, AMPSET.detail, AMPSET.erosion, seaLevel()].join(':');

// what the guides are drawn from; rasters are redone only when their own part changes
function ampObjectKeys() {
  const areas = [
    plots.map((p) => p.pts),
    towns.map((t) => t.outline),
    lakes.map((l) => l.pts),
    cliffs.map((c) => [c.pts, c.reach]),
    canyons.map((c) => [c.course, c.top]),
  ];
  const lines = [rivers, roads, ...towns.map((t) => t.streets || [])].map((list) =>
    list.map((l) => [l.width, l.pts, l.widths]),
  );
  return {areas: JSON.stringify(areas), lines: JSON.stringify(lines)};
}

/** Brings the store in line with the open document. Call it before a request that has to see the latest map. */
function ampFieldSync() {
  const key = ampFieldKey();
  if (FIELD.doc !== active || FIELD.key !== key) {
    ampFieldReset();
    FIELD.doc = active;
    FIELD.key = key;
  }
  const {areas, lines} = ampObjectKeys(),
    mapVersion = [editVer, areas, lines].join();
  if (FIELD.mapVersion === mapVersion) return;
  if (FIELD.rasterKey !== areas) FIELD.rasters = ampGuideRasters();
  FIELD.rasterKey = areas;
  // river levels follow the heights, so the lines are redone on every change
  FIELD.guides = {...FIELD.rasters, ...AMPSET, strokes: ampStrokes()};
  FIELD.mapVersion = mapVersion;
  FIELD.version++;
  // tiles that somebody still waits for are asked again by ampFieldPart
  ampCancel((job) => job.fromField);
}

/** Forgets all tiles and drops the waiting jobs of the store. */
function ampFieldReset() {
  FIELD.epoch++;
  FIELD.levels = [];
  FIELD.lattice = null;
  FIELD.raws = new Map();
  FIELD.guides = null;
  FIELD.rasterKey = null;
  FIELD.mapVersion = '';
  FIELD.doc = null;
  ampCancel((job) => job.fromField);
}

/**
 * Gives up what was asked for with this priority number or a higher one, unless somebody in more of
 * a hurry waits for it too. Running jobs finish, finished tiles stay.
 */
function ampFieldCancel(priority) {
  // parts that still wait for their parents or for their turn look here before they queue a job
  FIELD.stops = FIELD.stops.filter((stop) => stop.priority < priority);
  FIELD.stops.push({priority, at: ++FIELD.requests});
  ampCancel((job) => job.fromField && job.priority >= priority);
}

const ampIsStopped = (priority, asked) =>
  FIELD.stops.some((stop) => stop.priority <= priority && stop.at > asked);

function ampCheckAsked(priority, asked) {
  if (ampIsStopped(priority, asked)) throw new Error('cancelled');
}

function ampLayer({G, mOut, gOff, parent, data}) {
  return {
    G,
    mOut,
    gOff,
    parent,
    data, // levels: all heights; lattice: null, its cores are kept one by one
    epoch: FIELD.epoch,
    count: Math.ceil(G / AMP_CORE),
    tiles: new Map(), // index → see ampTileEntry
  };
}

/** Level k ≥ 1 of the open map; level 0 is the map itself (null). */
function ampFieldLevel(k) {
  if (k < 1) return null;
  if (!FIELD.levels[k - 1]) {
    const G = N * 2 ** k;
    FIELD.levels[k - 1] = ampLayer({
      G,
      mOut: mppNow() / 2 ** k,
      gOff: 0.5,
      parent: ampFieldLevel(k - 1),
      data: new Float32Array(G * G),
    });
  }
  return FIELD.levels[k - 1];
}

/** The grid of the export, tile by tile: vertices with mOut metres between them. */
function ampFieldLattice({G, mOut}) {
  const old = FIELD.lattice;
  if (!old || old.G !== G || old.mOut !== mOut) {
    if (old) {
      old.epoch = -1;
      ampCancel((job) => job.layer === 'lattice');
      ampDropRaws(old);
    }
    const parent = ampFieldLevel(ampLevelCount(mOut));
    FIELD.lattice = ampLayer({G, mOut, gOff: 0, parent, data: null});
  }
  return FIELD.lattice;
}

const ampLayerSource = (layer) =>
  layer ? {data: layer.data, side: layer.G, m: layer.mOut} : {data: elev, side: N, m: mppNow()};

function ampCheckAlive(layer) {
  if (layer.epoch !== FIELD.epoch || FIELD.doc !== active) throw new Error('cancelled');
}

// Two hashes of 32 bits side by side. Round heights differ in the high bits of their floats only,
// and a multiplication carries differences upwards: the shifts bring them down again, or edits
// would cancel out.
function ampHashWords(hash, words) {
  let [a, b] = hash;
  for (let i = 0; i < words.length; i++) {
    a = Math.imul(a ^ words[i], 0x85ebca6b);
    a ^= a >>> 15;
    b = Math.imul(b + words[i], 0x9e3779b1);
    b ^= b >>> 13;
  }
  return [a, b];
}

function ampJobHash({base, map, strokes, guide}) {
  const inputs = [base, map.data, strokes].map((data) => new Uint32Array(data.buffer));
  if (guide) inputs.push(guide.calm, guide.keep);
  return inputs.reduce(ampHashWords, [-2128831035, 1540483477]).join(':');
}

// The rims of a core are blended with its neighbours, its middle is not. So a core has nine parts,
// three by three, and a request for a small area does not have to wait for all the tiles around.
function ampTileEntry(layer, index) {
  let tile = layer.tiles.get(index);
  if (!tile) {
    const parts = Array.from({length: 9}, () => ({
      version: -1, // FIELD.version for which the part is known to be right
      hash: null, // of the unblended tiles it was made from
      task: null, // running computation
      priority: 0, // of that computation
    }));
    // users: requests for the whole core that still run
    tile = {hash: '', hashVersion: -1, parts, core: null, users: 0};
    layer.tiles.set(index, tile);
  }
  return tile;
}

// cells of part (px, py) of core (i, j), relative to the core
function ampPartRect({G}, i, j, part) {
  const span = (k, side) => {
    const size = Math.min(G - k * AMP_CORE, AMP_CORE),
      first = Math.min(size, AMP_MARGIN),
      last = Math.max(first, AMP_CORE - AMP_MARGIN);
    const stops = [0, first, Math.min(size, last), size];
    return [stops[side], stops[side + 1]];
  };
  const [x0, x1] = span(i, part % 3),
    [y0, y1] = span(j, Math.floor(part / 3));
  return {x0, x1, y0, y1};
}

// unblended tiles that a part is made of, in the order of ampStream
function ampPartSources({count}, i, j, part) {
  const near = (k, side) => [k, k + side - 1].filter((t) => t >= 0 && t < count);
  const columns = [...new Set(near(i, part % 3))].sort((a, b) => a - b),
    rows = [...new Set(near(j, Math.floor(part / 3)))].sort((a, b) => a - b);
  return rows.flatMap((y) => columns.map((x) => [x, y]));
}

function ampRawJob(layer, i, j, priority) {
  const {mOut, gOff} = layer;
  const area = {ox: ampTileOrigin(i), oy: ampTileOrigin(j), n: AMP_SIDE, mOut, gOff};
  const job = ampJob(area, ampLayerSource(layer.parent), FIELD.guides, priority);
  job.fromField = true;
  job.layer = layer.data ? 'level' : 'lattice';
  return job;
}

// hash of the inputs of an unblended tile; its part of the parent has to be ready
function ampRawHash(layer, i, j) {
  const tile = ampTileEntry(layer, j * layer.count + i);
  if (tile.hashVersion !== FIELD.version) {
    tile.hash = ampJobHash(ampRawJob(layer, i, j, 0));
    tile.hashVersion = FIELD.version;
  }
  return tile.hash;
}

// The middle of an unblended tile lies in its core as it is. Once it is there, only the rims, which
// are blended with the neighbours, have to be kept: half of the tile. An edit then finds the
// neighbours of the changed tiles and does not have to compute them again.
function ampRimRows(copy) {
  const rim = 2 * AMP_MARGIN,
    inner = AMP_SIDE - rim;
  let packed = 0;
  for (let y = 0; y < AMP_SIDE; y++) {
    const isWhole = y < rim || y >= inner;
    for (const [x, length] of isWhole
      ? [[0, AMP_SIDE]]
      : [
          [0, rim],
          [inner, rim],
        ]) {
      copy(y * AMP_SIDE + x, packed, length);
      packed += length;
    }
  }
  return packed;
}

function ampPackRaw(raw) {
  const {heights} = raw,
    rims = new Float32Array(AMP_SIDE ** 2 - (AMP_SIDE - 4 * AMP_MARGIN) ** 2);
  ampRimRows((at, packed, length) => rims.set(heights.subarray(at, at + length), packed));
  Object.assign(raw, {rims, heights: null});
}

function ampUnpackRaw({rims}) {
  const heights = new Float32Array(AMP_SIDE * AMP_SIDE);
  ampRimRows((at, packed, length) => heights.set(rims.subarray(packed, packed + length), at));
  return heights;
}

const ampRawBytes = ({heights, rims}) => (heights || rims)?.byteLength || 0;

// Finished unblended tiles beyond the limit go, least recently used first, those of the coarse
// levels last: every edit needs them. Waiting ones hold no heights yet.
function ampTrimRaws() {
  let bytes = 0;
  for (const [tile, raw] of FIELD.raws) {
    if (raw.heights && tile.parts[4].hash === raw.hash) ampPackRaw(raw);
    bytes += ampRawBytes(raw);
  }
  const finished = [...FIELD.raws].filter(([, raw]) => !raw.job),
    isCoarse = ([, {layer}]) => layer.count <= AMP_COARSE;
  for (const [tile, raw] of [
    ...finished.filter((entry) => !isCoarse(entry)),
    ...finished.filter(isCoarse),
  ]) {
    if (bytes <= AMP_RAWS_MAX) return;
    bytes -= ampRawBytes(raw);
    FIELD.raws.delete(tile);
  }
}

function ampDropRaws(layer) {
  for (const [tile, raw] of FIELD.raws) if (raw.layer === layer) FIELD.raws.delete(tile);
}

/** Heights (AMP_SIDE²) of an unblended tile, computed when there are none for its present inputs. */
function ampRawTile(layer, i, j, priority) {
  const tile = ampTileEntry(layer, j * layer.count + i),
    hash = ampRawHash(layer, i, j);
  let raw = FIELD.raws.get(tile);
  FIELD.raws.delete(tile);
  // the rims are enough only while the middle lies in the core
  if (raw?.rims && (raw.hash !== hash || tile.parts[4].hash !== hash)) raw = null;
  if (raw?.hash === hash) ampHurry(raw, priority);
  else {
    const job = ampRawJob(layer, i, j, priority);
    raw = {layer, hash, job, task: ampRun(job), heights: null, rims: null};
    raw.task.then(
      (heights) => {
        // the windows of the job are not needed any more
        Object.assign(raw, {heights, job: null, task: null});
        ampTrimRaws();
      },
      () => {
        if (FIELD.raws.get(tile) === raw) FIELD.raws.delete(tile);
      },
    );
  }
  FIELD.raws.set(tile, raw);
  return raw.task || Promise.resolve(raw.heights || ampUnpackRaw(raw));
}

// somebody in more of a hurry waits for a tile that is already queued
function ampHurry(raw, priority) {
  if (raw?.job) raw.job.priority = Math.min(raw.job.priority, priority);
}

// the part of the parent that an unblended tile reads
async function ampParentReady(layer, i, j, {priority, cancelled}) {
  if (!layer.parent) return;
  const {mOut, gOff, parent} = layer;
  const area = {ox: ampTileOrigin(i), oy: ampTileOrigin(j), n: AMP_SIDE, mOut, gOff};
  await ampFieldArea(parent, ampWindowRect(area, parent.mOut), {priority, cancelled});
}

// writes one part of a core out of the unblended tiles it is made of
function ampBlendPart(layer, i, j, part, sources, raws) {
  const {G, data} = layer,
    {x0, x1, y0, y1} = ampPartRect(layer, i, j, part),
    w = x1 - x0;
  const blended = new Float32Array(w * (y1 - y0));
  sources.forEach(([ti, tj], k) => {
    const wx = ampBlendWeights(ti, G),
      wy = ampBlendWeights(tj, G),
      heights = raws[k];
    const dx = i * AMP_CORE + x0 - ampTileOrigin(ti),
      dy = j * AMP_CORE + y0 - ampTileOrigin(tj);
    for (let y = 0; y < y1 - y0; y++) {
      const rowWeight = wy[y + dy];
      for (let x = 0; x < w; x++)
        blended[y * w + x] += rowWeight * wx[x + dx] * heights[(y + dy) * AMP_SIDE + x + dx];
    }
  });
  const tile = ampTileEntry(layer, j * layer.count + i),
    isFirst = tile.parts[part].hash === null;
  if (!data && !tile.core) tile.core = new Float32Array(AMP_CORE * AMP_CORE);
  const out = data || tile.core,
    stride = data ? G : AMP_CORE,
    corner = data ? j * AMP_CORE * G + i * AMP_CORE : 0;
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const at = corner + y * stride + x,
        value = blended[(y - y0) * w + x - x0];
      if (isFirst || !data || Math.abs(out[at] - value) > AMP_SAME) out[at] = value;
    }
}

// Least recently used cores of the lattice give their memory back, except those that somebody waits
// for: their parts come one by one.
function ampTouchCore(layer, index) {
  const tile = layer.tiles.get(index);
  layer.tiles.delete(index);
  layer.tiles.set(index, tile);
  const kept = [...layer.tiles.values()].filter((other) => other.core);
  let surplus = kept.length - AMP_CORES_KEPT;
  for (const old of kept) {
    if (surplus <= 0) break;
    if (old.users) continue;
    old.core = null;
    for (const part of old.parts) Object.assign(part, {version: -1, hash: null});
    surplus--;
  }
}

// Tiles are prepared on the page, a few milliseconds each. They share slices of this length, so that
// the page answers and draws in between.
const AMP_SLICE_MS = 12;
const ampSlice = {end: 0, next: null};

/** Waits while the running slice is used up. */
async function ampTurn() {
  while (performance.now() > ampSlice.end) {
    // a message comes sooner than a timer, also in a hidden tab
    ampSlice.next ||= new Promise((resolve) => {
      const {port1, port2} = new MessageChannel();
      port1.onmessage = () => {
        port1.close();
        ampSlice.end = performance.now() + AMP_SLICE_MS;
        ampSlice.next = null;
        resolve();
      };
      port2.postMessage(null);
    });
    await ampSlice.next;
  }
}

// state.priority may fall while the part is being made: somebody in more of a hurry has joined.
async function ampMakePart(layer, i, j, part) {
  const version = FIELD.version,
    sources = ampPartSources(layer, i, j, part),
    state = ampTileEntry(layer, j * layer.count + i).parts[part],
    asked = ++FIELD.requests;
  const cancelled = () => ampIsStopped(state.priority, asked);
  await Promise.all(
    sources.map(([x, y]) => ampParentReady(layer, x, y, {priority: state.priority, cancelled})),
  );
  // the map changed while the parent was made: the caller starts again
  const isOver = () => {
    ampCheckAlive(layer);
    ampCheckAsked(state.priority, asked);
    return version !== FIELD.version;
  };
  const hashes = [];
  for (const [x, y] of sources) {
    await ampTurn();
    if (isOver()) return;
    hashes.push(ampRawHash(layer, x, y));
  }
  const hash = hashes.join();
  if (state.hash !== hash) {
    const waiting = [];
    for (const [x, y] of sources) {
      await ampTurn();
      if (isOver()) return;
      const raw = ampRawTile(layer, x, y, state.priority);
      raw.catch(() => {}); // reported below, unless an earlier one fails first
      waiting.push(raw);
    }
    const raws = await Promise.all(waiting);
    ampCheckAlive(layer);
    ampBlendPart(layer, i, j, part, sources, raws);
    state.hash = hash;
    FIELD.changes++;
  }
  state.version = version;
}

// Makes one part of a core valid for the present map.
async function ampFieldPart(layer, i, j, part, {priority, cancelled}) {
  ampCheckAlive(layer);
  const state = ampTileEntry(layer, j * layer.count + i).parts[part],
    asked = ++FIELD.requests;
  while (state.version !== FIELD.version) {
    ampCheckAsked(priority, asked);
    if (cancelled?.()) throw new Error('cancelled');
    const isOwn = !state.task || priority >= state.priority;
    if (state.task) {
      for (const [x, y] of ampPartSources(layer, i, j, part))
        ampHurry(FIELD.raws.get(ampTileEntry(layer, y * layer.count + x)), priority);
      state.priority = Math.min(state.priority, priority);
    } else {
      state.priority = priority;
      state.task = ampMakePart(layer, i, j, part).finally(() => (state.task = null));
    }
    const {version} = FIELD;
    try {
      await state.task;
    } catch (e) {
      // given up because the map changed, or for work of a lower priority: this caller still wants
      // the part
      if (cancelled?.()) throw e;
      if (isOwn && version === FIELD.version && !(e.isExport && priority > 0)) throw e;
    }
    ampCheckAlive(layer);
  }
}

/**
 * Makes the whole core of tile (i, j) valid. Resolves with its AMP_CORE² heights for the lattice
 * and with null for a level, whose heights lie in layer.data. Rejects with 'cancelled'.
 */
async function ampFieldTile(layer, i, j, priority = 0) {
  const index = j * layer.count + i,
    tile = ampTileEntry(layer, index);
  tile.users++;
  try {
    // again if the map changed after some of the parts were done
    while (tile.parts.some((part) => part.version !== FIELD.version))
      await Promise.all(tile.parts.map((_, part) => ampFieldPart(layer, i, j, part, {priority})));
    ampCheckAlive(layer);
  } finally {
    tile.users--;
  }
  if (layer.data) return null;
  const {core} = tile;
  ampTouchCore(layer, index);
  return core;
}

// parts of core (i, j) that touch a rectangle of cells of the layer
function ampPartsIn(layer, i, j, {x0, y0, w, h}) {
  const parts = [];
  for (let part = 0; part < 9; part++) {
    const rect = ampPartRect(layer, i, j, part),
      left = i * AMP_CORE,
      top = j * AMP_CORE;
    const isEmpty = rect.x1 <= rect.x0 || rect.y1 <= rect.y0;
    if (isEmpty || left + rect.x1 <= x0 || left + rect.x0 >= x0 + w) continue;
    if (top + rect.y1 <= y0 || top + rect.y0 >= y0 + h) continue;
    parts.push(part);
  }
  return parts;
}

/**
 * Makes a rectangle of cells of a layer valid, or the whole layer. Cells outside the grid count as
 * its border.
 * @param {{priority?: number, onTile?: function, cancelled?: function}} o
 */
async function ampFieldArea(layer, rect, {priority = 0, onTile, cancelled} = {}) {
  const inside = (cell) => clamp(cell, 0, layer.G - 1),
    whole = {x0: 0, y0: 0, w: layer.G, h: layer.G},
    {x0, y0, w, h} = rect || whole;
  const area = {x0: inside(x0), y0: inside(y0)};
  area.w = inside(x0 + w - 1) - area.x0 + 1;
  area.h = inside(y0 + h - 1) - area.y0 + 1;
  const tileAt = (cell) => Math.floor(cell / AMP_CORE),
    wanted = [];
  for (let j = tileAt(area.y0); j <= tileAt(area.y0 + area.h - 1); j++)
    for (let i = tileAt(area.x0); i <= tileAt(area.x0 + area.w - 1); i++) wanted.push([i, j]);
  let next = 0;
  const lane = async () => {
    while (next < wanted.length) {
      const [i, j] = wanted[next++];
      try {
        const parts = ampPartsIn(layer, i, j, area);
        await Promise.all(
          parts.map((part) => ampFieldPart(layer, i, j, part, {priority, cancelled})),
        );
        if (cancelled?.()) throw new Error('cancelled');
      } catch (e) {
        next = wanted.length; // the other lanes stop too
        throw e;
      }
      onTile?.();
    }
  };
  await Promise.all(Array.from({length: Math.min(AMP_LANES, wanted.length)}, lane));
}

/** Tiles of the finest level below a grid with mOut metres per cell. */
function ampLevelTiles(mOut) {
  const k = ampLevelCount(mOut);
  return k ? Math.ceil((N * 2 ** k) / AMP_CORE) ** 2 : 0;
}

/** Cells that the levels below a grid with mOut metres per cell have together, for time estimates. */
function ampLevelCells(mOut) {
  let cells = 0;
  for (let k = ampLevelCount(mOut); k > 0; k--) cells += (N * 2 ** k) ** 2;
  return cells;
}

/**
 * Gets the source of a grid with mOut metres per cell ready, for the whole map or for the part
 * under a tile.
 * @returns {Promise<{source: object, guides: object}>} what ampJob and ampStream need
 */
async function ampFieldPrepare(mOut, {tile, priority = 0, onTile, cancelled} = {}) {
  ampFieldSync();
  const level = ampFieldLevel(ampLevelCount(mOut));
  let version = level ? -1 : FIELD.version;
  // again if the map changed while its tiles were being made
  while (version !== FIELD.version) {
    version = FIELD.version;
    const rect = tile ? ampWindowRect(tile, level.mOut) : null;
    await ampFieldArea(level, rect, {priority, onTile, cancelled});
  }
  // the whole level is there, and with it all levels above
  if (!tile) for (let layer = level; layer; layer = layer.parent) ampDropRaws(layer);
  return {source: ampLayerSource(level), guides: FIELD.guides};
}

/**
 * Heights that no point of the step from this source can leave: see ampLimit, ampWithinExtremes and
 * ampRiverChannel.
 * @param {{source: object, guides: object}} relief from ampFieldPrepare()
 */
function ampReliefRange({source: {data, m}, guides: {strokes}}) {
  let lo = Infinity,
    hi = -Infinity;
  for (let i = 0; i < data.length; i++) {
    if (data[i] < lo) lo = data[i];
    if (data[i] > hi) hi = data[i];
  }
  lo -= AMP_SINK * m + 2;
  hi += AMP_RISE * m;
  // water levels come from the map, and a bed lies up to 2 m below its level
  for (let s = 0; s < strokes.length; s += AMP_STROKE) {
    if (strokes[s] !== 1) continue;
    lo = Math.min(lo, strokes[s + 7] - 2);
    hi = Math.max(hi, strokes[s + 6]);
  }
  return {lo, hi};
}

/** Bytes that the store holds, by kind. */
function ampFieldBytes() {
  const bytes = {levels: 0, cores: 0, raws: 0, jobs: 0};
  for (const level of FIELD.levels) bytes.levels += level.data.byteLength;
  for (const tile of FIELD.lattice?.tiles.values() || []) bytes.cores += tile.core?.byteLength || 0;
  for (const raw of FIELD.raws.values()) {
    const {job} = raw;
    bytes.raws += ampRawBytes(raw);
    if (job) bytes.jobs += job.base.byteLength + job.map.data.byteLength + job.strokes.byteLength;
  }
  return bytes;
}

/** State of the store, for tests and the interface. */
function ampFieldInfo() {
  const layers = [...FIELD.levels, FIELD.lattice].filter(Boolean);
  return {
    epoch: FIELD.epoch,
    version: FIELD.version,
    queued: AMP.queue.length,
    running: AMP.busy.filter(Boolean).length,
    bytes: ampFieldBytes(),
    layers: layers.map((layer) => ({
      G: layer.G,
      isLattice: !layer.data,
      mOut: layer.mOut,
      tiles: layer.count ** 2,
      ready: [...layer.tiles.values()].filter((t) => t.parts.every((p) => p.hash !== null)).length,
      hashes: [...layer.tiles].map(([index, t]) => [index, t.parts.map((p) => p.hash).join(';')]),
    })),
  };
}

/** Heights of the export lattice at vertices [x, y], made on demand. */
async function ampLatticeHeights(vertices) {
  ampFieldSync();
  const layer = ampFieldLattice(exportLattice());
  return Promise.all(
    vertices.map(async ([x, y]) => {
      const i = Math.floor(x / AMP_CORE),
        j = Math.floor(y / AMP_CORE),
        core = await ampFieldTile(layer, i, j);
      return core[(y - j * AMP_CORE) * AMP_CORE + x - i * AMP_CORE];
    }),
  );
}
