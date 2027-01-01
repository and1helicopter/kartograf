/* ================= Detail amplifier: workers and jobs ================= */
// Tiles wait in one queue, the lowest priority number first. When workers are not allowed here, the
// page computes them itself, one tile per timer tick, so that it still answers input in between.
const AMP = {workers: [], busy: [], queue: [], ok: null, url: null, pageBusy: false, streams: 0};
// the sliders of the export dialog: strength of the added relief and of its erosion
const AMPSET = {detail: 1, erosion: 1};

function ampInit() {
  if (AMP.ok !== null) return AMP.ok;
  try {
    AMP.url = URL.createObjectURL(new Blob([ampWorkerSource()], {type: 'text/javascript'}));
    const count = clamp((navigator.hardwareConcurrency || 4) - 1, 1, 8);
    for (let k = 0; k < count; k++) {
      const worker = new Worker(AMP.url);
      worker.onmessage = (e) => ampDone(k, e.data);
      worker.onerror = (e) => {
        e.preventDefault?.();
        ampBroken(e.message);
      };
      AMP.workers.push(worker);
      AMP.busy.push(null);
    }
    AMP.ok = true;
  } catch {
    AMP.ok = false; // sandboxed page: no blob workers
  }
  return AMP.ok;
}

// From here on the page computes the tiles itself: slow, so the reason goes to the console.
function ampBroken(reason) {
  if (AMP.ok === false) return;
  console.warn('Detail amplifier: workers given up, the page computes alone.', reason || 'blocked');
  AMP.ok = false;
  AMP.queue = AMP.busy.filter(Boolean).concat(AMP.queue);
  for (const worker of AMP.workers) worker.terminate();
  AMP.workers = [];
  AMP.busy = [];
  ampPump();
}

/** Queues a tile job; resolves with its heights (n×n), rejects with 'cancelled'. */
function ampRun(job) {
  ampInit();
  return new Promise((resolve, reject) => {
    AMP.queue.push({job, resolve, reject});
    ampPump();
  });
}

// first task with the lowest priority number
function ampNextTask() {
  let best = 0;
  for (let i = 1; i < AMP.queue.length; i++)
    if (AMP.queue[i].job.priority < AMP.queue[best].job.priority) best = i;
  return AMP.queue.splice(best, 1)[0];
}

function ampPump() {
  if (!AMP.ok) {
    if (AMP.pageBusy || !AMP.queue.length) return;
    AMP.pageBusy = true;
    setTimeout(ampPageStep, 0);
    return;
  }
  for (let k = 0; k < AMP.workers.length && AMP.queue.length; k++) {
    if (AMP.busy[k]) continue;
    const task = ampNextTask();
    AMP.busy[k] = task;
    // the job is cloned, not transferred: it stays whole here in case workers turn out to be
    // blocked
    AMP.workers[k].postMessage(task.job);
  }
}

function ampPageStep() {
  AMP.pageBusy = false;
  if (!AMP.queue.length) return;
  const task = ampNextTask();
  try {
    task.resolve(ampOnMap(task.job, ampTile(task.job)));
  } catch (e) {
    task.reject(e);
  }
  ampPump();
}

function ampDone(k, heights) {
  const task = AMP.busy[k];
  AMP.busy[k] = null;
  task?.resolve(ampOnMap(task.job, heights));
  ampPump();
}

/**
 * Drops the waiting jobs that the filter accepts; running ones finish.
 * @param {boolean} [isExport] an export was stopped: others who wait for the same tiles ask again
 */
function ampCancel(filter, isExport = false) {
  const dropped = AMP.queue.filter((task) => filter(task.job));
  AMP.queue = AMP.queue.filter((task) => !dropped.includes(task));
  for (const task of dropped) task.reject(Object.assign(new Error('cancelled'), {isExport}));
}

// A tile is made in metres from the sea level: its rules for shores and beds know nothing of another zero.
function ampShift(heights, metres) {
  if (metres) for (let i = 0; i < heights.length; i++) heights[i] += metres;
  return heights;
}
const ampOnMap = ({sea}, heights) => ampShift(heights, sea);
/** River segments with the levels of their water from the sea; the other numbers stay. */
function ampStrokesFromSea(strokes, sea) {
  for (let s = 0; sea && s < strokes.length; s += AMP_STROKE)
    if (strokes[s] === 1) {
      strokes[s + 6] -= sea;
      strokes[s + 7] -= sea;
    }
  return strokes;
}

// a window of a square raster; cells outside repeat the border
function ampWindow(data, side, {x0, y0, w, h}, Kind) {
  const out = new Kind(w * h);
  for (let y = 0; y < h; y++) {
    const row = clamp(y0 + y, 0, side - 1) * side;
    for (let x = 0; x < w; x++) out[y * w + x] = data[row + clamp(x0 + x, 0, side - 1)];
  }
  return out;
}

// cells of a grid with m metres per cell that a tile reads, two more on every side for the cubic
function ampWindowRect({ox, oy, n, mOut, gOff}, m) {
  const cell = (fine) => ((fine + gOff) * mOut) / m - 0.5;
  const x0 = Math.floor(cell(ox)) - 2,
    y0 = Math.floor(cell(oy)) - 2;
  return {x0, y0, w: Math.ceil(cell(ox + n)) - x0 + 4, h: Math.ceil(cell(oy + n)) - y0 + 4};
}

/**
 * A job over fine cells [ox, ox+n) × [oy, oy+n) of a grid with mOut metres per cell.
 * @param {{ox: number, oy: number, n: number, mOut: number, gOff: number}} tile
 * @param {{data: Float32Array, side: number, m: number}} source grid to amplify (cells are pixel centres)
 * @param {{calm: ?Uint8Array, keep: ?Uint8Array, strokes: Float64Array, detail: number,
 *   erosion: number}} guides FIELD.guides, made by ampFieldSync()
 * @param {number} priority 0 first
 */
function ampJob(tile, source, guides, priority = 0) {
  const rect = ampWindowRect(tile, source.m);
  const mapRect = ampWindowRect(tile, mppNow()),
    mapWindow = {...mapRect, m: mppNow()};
  const guide = guides.calm && {
    ...mapWindow,
    calm: ampWindow(guides.calm, N, mapRect, Uint8Array),
    keep: ampWindow(guides.keep, N, mapRect, Uint8Array),
  };
  const sea = seaLevel();
  return {
    ...tile,
    sea,
    base: ampShift(ampWindow(source.data, source.side, rect, Float32Array), -sea),
    bx0: rect.x0,
    by0: rect.y0,
    bw: rect.w,
    bh: rect.h,
    m0: source.m,
    map: {...mapWindow, data: ampShift(ampWindow(elev, N, mapRect, Float32Array), -sea)},
    guide,
    strokes: ampStrokesFromSea(ampTileStrokes(guides.strokes, tile), sea),
    seed: (meta.seed * 2654435761) >>> 0 || 1,
    detail: guides.detail,
    erosion: guides.erosion,
    priority,
  };
}

/* ---------- what the amplifier must respect: plots, towns, lakes, rock drawn by hand, roads and rivers ---------- */

// A river is cut at most this deep to keep it flowing down; where the ground rises more, the
// channel is broken off.
const AMP_CUT_MAX = 25;

// Rasters of the map (0..255): `calm` gets no noise, `keep` also keeps its level against erosion.
function ampGuideRasters() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = N;
  const g = canvas.getContext('2d', {willReadFrequently: true}),
    mpp = mppNow();
  const trace = (pts) => {
    g.beginPath();
    pts.forEach((p, k) => (k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
  };
  const read = () => {
    const rgba = g.getImageData(0, 0, N, N).data,
      out = new Uint8Array(N * N);
    for (let i = 0; i < out.length; i++) out[i] = rgba[i * 4];
    return out;
  };
  g.fillStyle = '#000';
  g.fillRect(0, 0, N, N);
  g.fillStyle = g.strokeStyle = '#fff';
  g.lineCap = g.lineJoin = 'round';
  g.lineWidth = 2;
  const grounds = plots.concat(towns.filter((t) => t.outline).map((t) => ({pts: t.outline})));
  for (const ground of grounds) {
    trace(ground.pts);
    g.closePath();
    g.fill();
  }
  // a lake with its shore
  for (const lake of lakes) {
    trace(lake.pts);
    g.closePath();
    g.fill();
    g.stroke();
  }
  const keep = read();
  // cliffs and canyons: added noise must not soften hand-made rock
  const rock = cliffs
    .map((c) => ({pts: c.pts, width: c.reach || 40}))
    .concat(canyons.filter((c) => c.course).map((c) => ({pts: c.course, width: c.top || 200})));
  for (const line of rock) {
    g.lineWidth = Math.max(2, line.width / mpp);
    trace(line.pts);
    g.stroke();
  }
  if (!grounds.length && !lakes.length && !rock.length) return {calm: null, keep: null};
  return {calm: read(), keep};
}

// Ground under a river. The smooth surface swings below the foot of a cliff, often under the sea,
// and a level that never rises again would keep that for the rest of the river: so it stays within
// the cells around, as the relief itself does (ampWithinExtremes).
function ampRiverGround(p) {
  const cx = Math.floor(p[0]),
    cy = Math.floor(p[1]);
  let lo = Infinity,
    hi = -Infinity;
  for (let y = cy - 1; y <= cy + 1; y++)
    for (let x = cx - 1; x <= cx + 1; x++) {
      const h = elev[clamp(y, 0, N - 1) * N + clamp(x, 0, N - 1)];
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
  const ground = surfaceHeight(p);
  // a lake lies above its ground
  return Math.max(lo, dryGround(...p) ? Math.min(hi, ground) : ground);
}

// The water level along a river: the ground at its line, never rising downstream. Lakes and the sea
// have their own level, so there is no channel there.
function ampRiverStrokes(river, out) {
  const m = mppNow(),
    pts = river.pts;
  let level = Infinity;
  for (let k = 0; k + 1 < pts.length; k++) {
    const [ax, ay] = pts[k],
      [bx, by] = pts[k + 1];
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) * 2));
    for (let s = 0; s < steps; s++) {
      const p = [ax + ((bx - ax) * s) / steps, ay + ((by - ay) * s) / steps],
        q = [ax + ((bx - ax) * (s + 1)) / steps, ay + ((by - ay) * (s + 1)) / steps];
      const half = lerp(widthAt(river, k), widthAt(river, k + 1), (s + 0.5) / steps) / 2;
      const ground = ampRiverGround(p);
      if (ground - level > AMP_CUT_MAX) level = Infinity;
      level = Math.min(level, ground);
      const next = Math.min(level, ampRiverGround(q));
      if (!dryGround(...p) || !dryGround(...q) || level <= seaLevel() + 0.3) continue;
      out.push(1, p[0] * m, p[1] * m, q[0] * m, q[1] * m, half, level, next);
    }
  }
}

/** Roads, streets and rivers as segments in metres, AMP_STROKE numbers each. */
function ampStrokes() {
  const m = mppNow(),
    out = [];
  for (const road of roads.concat(...towns.map((t) => t.streets || [])))
    for (let k = 0; k + 1 < road.pts.length; k++) {
      const [a, b] = [road.pts[k], road.pts[k + 1]];
      out.push(0, a[0] * m, a[1] * m, b[0] * m, b[1] * m, road.width / 2, 0, 0);
    }
  for (const river of rivers) ampRiverStrokes(river, out);
  return Float64Array.from(out);
}

// the segments that can reach a tile
function ampTileStrokes(strokes, {ox, oy, n, mOut, gOff}) {
  const x0 = (ox + gOff) * mOut,
    y0 = (oy + gOff) * mOut,
    size = n * mOut,
    out = [];
  for (let s = 0; s < strokes.length; s += AMP_STROKE) {
    const half = strokes[s + 5],
      // the widest shoulder or bank in ampTile
      reach = half + Math.max(half * 0.6, 9 + 2.25 * mOut);
    const ax = strokes[s + 1],
      ay = strokes[s + 2],
      bx = strokes[s + 3],
      by = strokes[s + 4];
    if (Math.max(ax, bx) + reach < x0 || Math.min(ax, bx) - reach > x0 + size) continue;
    if (Math.max(ay, by) + reach < y0 || Math.min(ay, by) - reach > y0 + size) continue;
    for (let k = 0; k < AMP_STROKE; k++) out.push(strokes[s + k]);
  }
  return Float64Array.from(out);
}

/* ---------- tiles to a grid ---------- */
// Tiles have a core of AMP_CORE cells and a margin of AMP_MARGIN on every side. Neighbours are
// blended over the 2·margin wide overlap with weights that add up to one, so their erosion meets
// without a seam.
const AMP_CORE = 448;
const AMP_MARGIN = 40;
const AMP_SIDE = AMP_CORE + 2 * AMP_MARGIN;

/** Weight of each cell of tile k along one axis of a grid with G cells; the tile starts at k·core − margin. */
function ampBlendWeights(k, G) {
  const start = k * AMP_CORE,
    end = Math.min(G, start + AMP_CORE),
    weights = new Float32Array(AMP_SIDE);
  for (let i = 0; i < AMP_SIDE; i++) {
    const u = start - AMP_MARGIN + i;
    if (u < 0 || u >= G) continue;
    let w = 1;
    if (start > 0)
      w = Math.min(w, clamp((u - (start - AMP_MARGIN) + 0.5) / (2 * AMP_MARGIN), 0, 1));
    if (end < G) w = Math.min(w, clamp((end + AMP_MARGIN - u - 0.5) / (2 * AMP_MARGIN), 0, 1));
    weights[i] = w;
  }
  return weights;
}

const ampTileOrigin = (k) => k * AMP_CORE - AMP_MARGIN;

/**
 * Amplifies the map onto a G×G grid. Rows leave top to bottom through onRow(y, row); the row is a
 * view that is reused, copy what you keep. Tiles are added in a fixed order, so the same source
 * always gives the same bytes. The source itself may depend on earlier edits by up to AMP_SAME per
 * level, which the next steps amplify: 3D and export share the store and so agree, but a store
 * filled from scratch can differ by a metre or two on edited ground. When it fails or is cancelled,
 * its waiting jobs leave the queue.
 * @param {{G: number, mOut: number, gOff: number, x0?: number, y0?: number}} grid x0, y0: first cell, for a window
 * @param {{source: object, guides: object}} relief from ampFieldPrepare() for this mOut
 * @param {{onRow: function, onProgress?: function, cancelled?: function, priority?: number}} o
 */
async function ampStream(
  {G, mOut, gOff, x0 = 0, y0 = 0},
  relief,
  {onRow, onProgress, cancelled, priority = 0},
) {
  const count = Math.ceil(G / AMP_CORE),
    band = new Float32Array(G * AMP_SIDE),
    stream = ++AMP.streams;
  const startRow = (k) => {
    if (k >= count) return null;
    const jobs = Array.from({length: count}, (_, j) => {
      const tile = {ox: x0 + ampTileOrigin(j), oy: y0 + ampTileOrigin(k), n: AMP_SIDE, mOut, gOff};
      return ampRun({...ampJob(tile, relief.source, relief.guides, priority), stream});
    });
    const row = Promise.all(jobs);
    row.catch(() => {}); // reported where the row is awaited
    return row;
  };
  // the next row waits in the queue, so that no worker idles at the end of a row
  let ahead = startRow(0);
  try {
    for (let k = 0; k < count; k++) {
      const current = ahead;
      ahead = startRow(k + 1);
      const tiles = await current;
      if (cancelled?.()) throw new Error('cancelled');
      ampAddRow(band, G, k, tiles);
      const oy = ampTileOrigin(k),
        last = k === count - 1 ? G : (k + 1) * AMP_CORE - AMP_MARGIN;
      for (let y = Math.max(0, oy); y < last; y++)
        await onRow(y, band.subarray((y - oy) * G, (y - oy + 1) * G));
      if (k < count - 1) {
        const kept = last - oy;
        band.copyWithin(0, kept * G);
        band.fill(0, (AMP_SIDE - kept) * G);
      }
      onProgress?.(k + 1, count);
    }
  } catch (e) {
    ampCancel((job) => job.stream === stream);
    throw e;
  }
}

// adds a row of unblended tiles to a band of the grid that starts at the origin of the row
function ampAddRow(band, G, k, tiles) {
  const rowWeights = ampBlendWeights(k, G);
  tiles.forEach((heights, j) => {
    const ox = ampTileOrigin(j),
      weights = ampBlendWeights(j, G);
    for (let y = 0; y < AMP_SIDE; y++) {
      const wy = rowWeights[y];
      if (wy <= 0) continue;
      for (let x = 0; x < AMP_SIDE; x++) {
        const wx = weights[x];
        if (wx > 0) band[y * G + ox + x] += wy * wx * heights[y * AMP_SIDE + x];
      }
    }
  });
}
