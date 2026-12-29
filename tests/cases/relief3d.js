// The relief that the hi-res export, the 2D preview and 3D share: the preview agrees with the
// export grid, rivers lie in beds that never rise, and the tile store forgets, cancels and
// recomputes the right things.
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {openPage, runCase} = require('../relief-page');
const ui = require('../ui');
const dir = process.argv[2];

// AC-3: the 2D window over the summit against the export grid
async function comparePreview() {
  const K = window.__kartograf,
    {elev, N, meta} = window.probe(),
    lattice = K.relief.lattice();
  let summit = 0;
  for (let i = 0; i < elev.length; i++) if (elev[i] > elev[summit]) summit = i;
  const s = 16,
    n = 900,
    w = {x: (summit % N) - 28, y: Math.floor(summit / N) - 28, s, n};
  const started = performance.now(),
    heights = await K.relief.window(w),
    ms = Math.round(performance.now() - started);
  const at = [],
    own = [];
  for (
    let gy = Math.ceil(((w.y + 2) / N) * (lattice.G - 1));
    gy < ((w.y + 54) / N) * (lattice.G - 1);
    gy += 9
  )
    for (
      let gx = Math.ceil(((w.x + 2) / N) * (lattice.G - 1));
      gx < ((w.x + 54) / N) * (lattice.G - 1);
      gx += 9
    ) {
      const u = ((gx / (lattice.G - 1)) * N - w.x) * s - 0.5,
        v = ((gy / (lattice.G - 1)) * N - w.y) * s - 0.5,
        i = Math.floor(u),
        j = Math.floor(v),
        a = u - i,
        b = v - j,
        k = j * n + i;
      at.push([gx, gy]);
      own.push(
        (heights[k] * (1 - a) + heights[k + 1] * a) * (1 - b) +
          (heights[k + n] * (1 - a) + heights[k + n + 1] * a) * b,
      );
    }
  const store = await K.relief.heights(at);
  const rms = Math.sqrt(store.reduce((t, h, k) => t + (h - own[k]) ** 2, 0) / store.length);
  return {ms, points: at.length, rms: +rms.toFixed(1), metresPerCell: (meta.km * 1000) / N / s};
}

// D14: along every river the bed never rises downstream and lies below its banks. A river drawn
// along a slope may have a lower far bank, so a few sections are allowed to.
async function measureRivers() {
  const K = window.__kartograf,
    {elev, N, meta, rivers} = window.probe(),
    {G, mOut} = K.relief.lattice(),
    m = (meta.km * 1000) / N;
  let worstRise = 0,
    sections = 0,
    shallow = 0;
  for (const river of rivers.slice(0, 6)) {
    const centres = [],
      banks = [];
    for (let k = 0; k + 1 < river.pts.length; k += 4) {
      const [a, b] = [river.pts[k], river.pts[k + 1]],
        length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (elev[Math.floor(a[1]) * N + Math.floor(a[0])] < 8 || !length) continue;
      const off = (river.width / 2 + mOut) / m,
        nx = (-(b[1] - a[1]) / length) * off,
        ny = ((b[0] - a[0]) / length) * off;
      const vertex = (x, y) => [Math.round((x / N) * (G - 1)), Math.round((y / N) * (G - 1))];
      centres.push(vertex(a[0], a[1]));
      banks.push(vertex(a[0] + nx, a[1] + ny), vertex(a[0] - nx, a[1] - ny));
    }
    const beds = await K.relief.heights(centres),
      sides = await K.relief.heights(banks);
    let low = Infinity;
    beds.forEach((bed, k) => {
      worstRise = Math.max(worstRise, bed - low);
      low = Math.min(low, bed);
      sections++;
      if (Math.min(sides[2 * k], sides[2 * k + 1]) < bed) shallow++;
    });
  }
  return {sections, worstRise: +worstRise.toFixed(2), shallow};
}

// an edit recomputes the tiles it reaches and no others; undo brings the old heights back
async function checkEdit(page, report) {
  report.edit = await page.evaluate(async () => {
    const K = window.__kartograf,
      {elev, N, markDirty, pushUndo} = window.probe();
    const hashes = async () =>
      (await K.relief.prepare(8.2)).layers
        .filter((layer) => !layer.isLattice)
        .map((layer) => new Map(layer.hashes));
    const heights = () =>
      K.relief.heights([
        [1800, 5600],
        [5400, 4600],
      ]);
    const first = await hashes(),
      old = await heights();
    pushUndo();
    const x0 = Math.round((1800 / 11264) * N),
      y0 = Math.round((5600 / 11264) * N);
    for (let y = y0 - 3; y <= y0 + 3; y++)
      for (let x = x0 - 3; x <= x0 + 3; x++) elev[y * N + x] += 60;
    markDirty(x0 - 3, y0 - 3, x0 + 4, y0 + 4);
    const second = await hashes(),
      edited = await heights();
    // changed tiles and all tiles of every level
    const changed = second.map((level, k) => [
      [...level].filter(([index, hash]) => first[k].get(index) !== hash).length,
      level.size,
    ]);
    K.undo();
    const restored = await heights();
    return {
      changed,
      raised: edited[0] - old[0],
      farShift: Math.abs(edited[1] - old[1]),
      undoError: Math.max(...restored.map((h, k) => Math.abs(h - old[k]))),
    };
  });
  const {edit} = report,
    counts = JSON.stringify(edit.changed);
  assert.equal(edit.changed.length, 3, 'levels under the export grid');
  for (const [changed, tiles] of edit.changed)
    assert.ok(changed > 0 && changed < tiles, 'changed tiles of all: ' + counts);
  // seven cells of the map must not cost a fifth of the finest level
  const [changed, tiles] = edit.changed[2];
  assert.ok(changed <= tiles / 5, 'changed tiles of all: ' + counts);
  assert.ok(edit.raised > 20 && edit.farShift === 0, JSON.stringify(edit));
  assert.ok(edit.undoError <= 0.01, 'undo off by ' + edit.undoError);
}

// AC-3: zooming in shows a coarse picture first; leaving the zoom drops the tiles that still wait
async function checkPreviewStages(page, report) {
  await ui.setMapMode(page, 'relief');
  const [x, y] = await page.evaluate(() => {
    const {N} = window.probe();
    return window.__kartograf.screenOf(N * 0.3, N * 0.55);
  });
  const zoomIn = async () => {
    await page.mouse.move(x, y);
    for (let k = 0; k < 9; k++) await page.mouse.wheel(0, -240);
    return Date.now();
  };
  const stage = (name) =>
    page.waitForFunction((key) => window.__kartograf.dp()[key], name, {timeout: 60000});
  const start = await zoomIn();
  await stage('first');
  const first = Date.now() - start,
    wasFinished = await page.evaluate(() => window.__kartograf.dp().cur);
  await page.click('#zFit');
  // the page notices after a quarter of a second; a tile whose source was ready may still follow
  await page.waitForTimeout(500);
  const isQueueEmpty = () => window.probe().AMP.queue.length === 0;
  await page.waitForFunction(isQueueEmpty, null, {timeout: 3000});
  await zoomIn();
  await stage('cur');
  const last = await page.evaluate(() => window.__kartograf.dp());
  report.stages = {first, wasFinished, isCoarseLeft: last.first};
  assert.ok(!wasFinished && !last.first, JSON.stringify(report.stages));
}

// AC-6, the store part: changing the document empties the queue; without workers the page still
// answers
async function checkCancel(page, report) {
  report.cancel = await page.evaluate(async () => {
    const K = window.__kartograf,
      {newDoc, openProject, AMP, ampFieldReset} = window.probe();
    ampFieldReset();
    const outcome = K.relief.prepare(8.2).then(
      () => 'finished',
      (e) => e.message,
    );
    while (!AMP.queue.length) await new Promise((resolve) => setTimeout(resolve, 1));
    const queuedBefore = AMP.queue.length;
    const flat = Object.assign(newDoc('world'), {
      N: 512,
      km: 40,
      name: 'Flat',
      elev: new Float32Array(512 * 512).fill(100),
      biome: new Uint8Array(512 * 512).fill(4),
    });
    openProject({world: flat, regions: []});
    const queuedAfter = AMP.queue.length;
    const height = (await K.relief.heights([[1000, 1000]]))[0];
    return {queuedBefore, queuedAfter, outcome: await outcome, height};
  });
  const {cancel} = report;
  assert.ok(cancel.queuedBefore > 0 && cancel.queuedAfter === 0, JSON.stringify(cancel));
  assert.equal(cancel.outcome, 'cancelled');
  assert.ok(Math.abs(cancel.height - 100) < 15, 'heights of the new map: ' + cancel.height);
}

async function checkWithoutWorkers(page, report) {
  const warnings = [];
  page.on('console', (message) => {
    if (message.type() === 'warning') warnings.push(message.text());
  });
  report.noWorkers = await page.evaluate(async () => {
    const K = window.__kartograf;
    let ticks = 0;
    const timer = setInterval(() => ticks++, 1);
    const pending = K.relief.heights([[3000, 3000]]);
    K.relief.blockWorkers();
    const height = (await pending)[0];
    clearInterval(timer);
    return {ticks, height, ok: K.amp().ok};
  });
  assert.ok(!report.noWorkers.ok && report.noWorkers.ticks > 3, JSON.stringify(report.noWorkers));
  assert.ok(
    warnings.some((text) => text.includes('workers given up')),
    'no warning in the console',
  );
}

runCase(chromium, async (browser, report, errors) => {
  const page = await openPage(browser, dir, errors);
  await checkPreviewStages(page, report);
  report.preview = await page.evaluate(comparePreview);
  assert.ok(report.preview.rms <= 25, 'preview RMS ' + report.preview.rms);
  const rivers = (report.rivers = await page.evaluate(measureRivers));
  assert.ok(rivers.sections > 50 && rivers.worstRise <= 0.1, 'river rises by ' + rivers.worstRise);
  assert.ok(rivers.shallow <= rivers.sections * 0.03, 'banks below the bed: ' + rivers.shallow);
  await checkEdit(page, report);
  await checkCancel(page, report);
  assert.ok(await page.evaluate(() => window.__kartograf.amp().ok), 'workers given up');
  await checkWithoutWorkers(page, report);
});
