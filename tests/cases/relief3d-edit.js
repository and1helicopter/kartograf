// Editing the ground in 3D and leaving it while it loads: a stroke shows at once and gets its fine
// relief soon after, undo brings the old heights back, tiles that nobody needs any more are dropped,
// a stopped export takes nothing from the 3D view, and the page works without workers.
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {openPage, openTerrain, runCase, SOFTWARE_GL} = require('../relief-page');
const dir = process.argv[2];

const NAMES = `CHUNKS,SURF,built,orbit,applyOrbit,surfaceAt,chunkAt,terrainHit3D,undo,
  setTool,editSurface3D,FIELD`;
const NEAR_PRIORITY = 4; // of the first jobs that belong to the 3D view

const lookAtSummit = async (r) => {
  const {N, built, orbit, applyOrbit, surfaceAt} = window.probe(),
    [x, y] = [244, 207];
  Object.assign(orbit, {
    tx: (x / N - 0.5) * 1000,
    tz: (y / N - 0.5) * 1000,
    ty: (surfaceAt(x, y) - built.baseH) * built.upm,
    r,
    phi: 0.9,
    theta: 0.65,
  });
  applyOrbit();
};

/** Heights around a point and far from it, and the identity of the finished tiles of the export. */
function takeState([x, y]) {
  const {surfaceAt, chunkAt, SURF, N} = window.probe(),
    scale = (SURF.G - 1) / N,
    points = [];
  const add = (px, py) => {
    const chunk = chunkAt(px * scale, py * scale),
      column = (px * scale - chunk.x) / chunk.step,
      row = (py * scale - chunk.y) / chunk.step;
    // nearer to its border a chunk also follows its neighbours
    const isOwn = Math.min(column, row, 64 - column, 64 - row) >= 8;
    points.push({height: surfaceAt(px, py), detail: `${chunk.step}:${chunk.source}`, isOwn});
  };
  for (let j = -9; j <= 9; j++) for (let i = -9; i <= 9; i++) add(x + i, y + j);
  for (let k = 0; k < 40; k++) add(20 + k * 11.3, 480 - k * 10.7);
  const lattice = window.__kartograf.relief.info().layers.find((layer) => layer.isLattice);
  return {points, hashes: lattice.hashes, map: window.mapHash()};
}

/** Largest difference where the same detail is shown, and at how many points it is. */
function compareStates(before, after) {
  const gaps = before.points.flatMap(({height, detail, isOwn}, k) => {
    const other = after.points[k];
    return isOwn && other.isOwn && other.detail === detail ? [Math.abs(other.height - height)] : [];
  });
  return {count: gaps.length, worst: Math.max(...gaps)};
}

async function editAndUndo(page) {
  await page.evaluate(lookAtSummit, 60);
  await page.evaluate(() => window.__kartograf.whenRefined());
  await page.evaluate(() => {
    const {setTool} = window.probe();
    window.__kartograf.world().manual = true; // the stroke itself, without the erosion after it
    setTool('raise');
    document.querySelector('#v3Edit').click();
    const strength = document.querySelector('#bStr');
    strength.value = 1;
    strength.oninput();
  });
  const box = await page.locator('#view3d').boundingBox(),
    screen = [Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2)],
    place = await page.evaluate((at) => window.probe().terrainHit3D(...at), screen);
  const before = await page.evaluate(takeState, place);
  await page.mouse.move(...screen);
  await page.mouse.down();
  await page.mouse.move(screen[0] + 4, screen[1]);
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  const during = await page.evaluate(takeState, place);
  await page.mouse.up();
  const refineMs = await page.evaluate(async () => {
    const released = performance.now();
    await window.__kartograf.whenRefined();
    return Math.round(performance.now() - released);
  });
  const after = await page.evaluate(takeState, place);
  const known = new Map(after.hashes),
    kept = before.hashes.filter(([key, hash]) => known.get(key) === hash).length;
  await page.evaluate(async () => {
    window.probe().undo();
    await new Promise((resolve) => setTimeout(resolve, 200));
    await window.__kartograf.whenRefined();
  });
  const undone = await page.evaluate(takeState, place);
  const far = (state) => state.points.slice(-40).map(({height}) => height),
    farBefore = far(before);
  return {
    raised: during.points[180].height - before.points[180].height,
    farMoved: Math.max(...far(during).map((height, k) => Math.abs(height - farBefore[k]))),
    refineMs,
    kept: [kept, before.hashes.length],
    isMapChanged: after.map !== before.map,
    isMapBack: undone.map === before.map,
    undone: compareStates(before, undone),
  };
}

// AC-6: jobs of the 3D view that still wait after the time that a tile takes
async function leaveWhileLoading([how, firstPriority]) {
  const {AMP, ampFieldReset, newDoc, openProject} = window.probe();
  ampFieldReset();
  const waiting = () => AMP.queue.filter(({job}) => job.priority >= firstPriority).length;
  document.querySelector('#v3d').click();
  const started = performance.now();
  while (!waiting() && performance.now() - started < 20000)
    await new Promise((resolve) => setTimeout(resolve, 5));
  const loading = waiting();
  if (how === 'leave') document.querySelector('#v2d').click();
  else {
    const other = Object.assign(newDoc('world'), {
      name: 'Other',
      N: 256,
      km: 20,
      elev: new Float32Array(256 * 256).fill(50),
      biome: new Uint8Array(256 * 256).fill(4),
    });
    openProject({world: other, regions: []});
  }
  await new Promise((resolve) => setTimeout(resolve, 300));
  const {SURF, active} = window.probe();
  return {
    loading,
    left: how === 'leave' ? waiting() : null,
    isOldSurface: !!SURF && SURF.doc !== active,
  };
}

// AC-6: jobs of the 3D view that start after it was left, for several moments of its loading. A part
// that waits for its parents has no job yet when the queue is emptied.
async function countAfterLeaving([moments, firstPriority]) {
  const {AMP, ampFieldReset} = window.probe(),
    pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    tasks = () =>
      [...AMP.queue, ...AMP.busy].filter((task) => task && task.job.priority >= firstPriority);
  const started = [];
  for (const moment of moments) {
    ampFieldReset();
    document.querySelector('#v3d').click();
    while (!tasks().length) await pause(2);
    await pause(moment);
    document.querySelector('#v2d').click();
    const known = new Set(tasks()),
      late = new Set(),
      end = performance.now() + 1500;
    while (performance.now() < end) {
      for (const task of tasks()) if (!known.has(task)) late.add(task);
      await pause(3);
    }
    started.push(late.size);
  }
  return started;
}

// 40 edits before the tiles of the first one are there: the list of changes stays short and the
// ground still follows the map
async function editManyTimes() {
  const {elev, N, editSurface3D, SURF, FIELD, markDirty} = window.probe();
  const first = elev.slice();
  for (let k = 0; k < 40; k++) {
    for (let y = 0; y < 20; y++) elev.fill(100 + k, (k * 3 + y) * N + 50, (k * 3 + y) * N + 90);
    markDirty(0, 0, N, N);
    editSurface3D();
  }
  const {edits} = SURF,
    change = new Float32Array(N * N);
  for (const {area} of edits)
    for (let y = 0; area && y < area.h; y++)
      for (let x = 0; x < area.w; x++)
        change[(area.y0 + y) * N + area.x0 + x] += area.delta[y * area.w + x];
  let worst = 0;
  for (let i = 0; i < N * N; i++) worst = Math.max(worst, Math.abs(first[i] + change[i] - elev[i]));
  const isLatest = edits.at(-1).version === FIELD.version;
  elev.set(first);
  markDirty(0, 0, N, N);
  editSurface3D();
  return {kept: edits.length, worst, isLatest};
}

// a stopped export empties its own jobs; the 3D view still gets all tiles it waits for
async function stopExportIn3D() {
  const {AMP, ampFieldReset} = window.probe();
  document.querySelector('#v3d').click();
  await new Promise((resolve) => setTimeout(resolve, 300));
  await window.__kartograf.whenRefined();
  ampFieldReset();
  const outcome = window.hiResExport(1025, 11).then(
    () => 'finished',
    (error) => error.message,
  );
  while (!AMP.queue.some(({job}) => job.priority === 0))
    await new Promise((resolve) => setTimeout(resolve, 2));
  const refined = window.__kartograf.whenRefined().then(() => 'refined');
  const preview = window.__kartograf.relief.window({x: 100, y: 100, s: 16, n: 900});
  await new Promise((resolve) => setTimeout(resolve, 300));
  document.querySelector('#exStop').onclick();
  return {
    left: AMP.queue.filter(({job}) => job.priority === 0).length,
    outcome: await outcome,
    preview: (await preview).length,
    refined: await refined,
    state: window.__kartograf.terrainInfo().state,
  };
}

// a small map without workers: the page refines it alone and still answers in between
async function refineAlone() {
  window.__kartograf.relief.blockWorkers();
  const N = 256,
    elev = Float32Array.from({length: N * N}, (_, i) => 200 + 150 * Math.sin((i % N) / 9));
  window.openFlat({N, km: 4, elev});
  document.querySelector('#v3d').click();
  let ticks = 0,
    longest = 0,
    last = performance.now();
  const timer = setInterval(() => {
    const now = performance.now();
    longest = Math.max(longest, now - last);
    last = now;
    ticks++;
  }, 10);
  await new Promise((resolve) => setTimeout(resolve, 500));
  while (window.__kartograf.terrainInfo().state !== 'refined')
    await new Promise((resolve) => setTimeout(resolve, 50));
  clearInterval(timer);
  return {ticks, longest: Math.round(longest), ...window.__kartograf.terrainInfo()};
}

runCase(
  chromium,
  async (browser, report, errors) => {
    const page = await openPage(browser, dir, errors, NAMES);
    await openTerrain(page);
    const edit = (report.edit = await editAndUndo(page));
    assert.ok(edit.isMapChanged && edit.raised > 1, 'the stroke is not on the screen');
    assert.ok(edit.kept[0] >= edit.kept[1] / 3, 'an edit made too many tiles again');
    assert.ok(edit.undone.count > 100, 'too few points show the same detail again');
    assert.ok(edit.farMoved <= 0.01, 'an edit moved the ground elsewhere');
    assert.ok(edit.isMapBack && edit.undone.worst <= 0.01, `undo leaves ${edit.undone.worst} m`);

    report.many = await page.evaluate(editManyTimes);
    assert.ok(report.many.kept <= 12 && report.many.isLatest, 'the list of edits grows');
    assert.ok(report.many.worst < 0.01, 'merged edits lose a change');

    report.stopped = await page.evaluate(stopExportIn3D);
    assert.deepEqual(report.stopped, {
      left: 0,
      outcome: 'cancelled',
      preview: 900 * 900,
      refined: 'refined',
      state: 'refined',
    });

    await page.click('#v2d');
    report.leave = await page.evaluate(leaveWhileLoading, ['leave', NEAR_PRIORITY]);
    assert.ok(report.leave.loading > 0, 'nothing was loading');
    assert.equal(report.leave.left, 0, 'the closed 3D view still waits for tiles');
    report.late = await page.evaluate(countAfterLeaving, [[0, 150, 500, 1200], NEAR_PRIORITY]);
    assert.deepEqual(report.late, [0, 0, 0, 0], 'the closed 3D view starts new jobs');
    report.change = await page.evaluate(leaveWhileLoading, ['switch', NEAR_PRIORITY]);
    assert.equal(report.change.isOldSurface, false, 'the ground of the old map is shown');

    const alone = await openPage(browser, dir, errors, NAMES);
    report.alone = await alone.evaluate(refineAlone);
    assert.equal(report.alone.state, 'refined');
    assert.ok(report.alone.ticks > 10, 'the page did not answer while it computed');
  },
  SOFTWARE_GL,
);
