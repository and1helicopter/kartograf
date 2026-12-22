// The tile store of the shared relief under load: more cores at once than it keeps, edits while it
// works, edits with round heights, its memory, a stopped stream, and the 2D window that must not
// depend on what was computed before.
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {openPage, runCase} = require('../relief-page');
const dir = process.argv[2];

const MEMORY_MAX = 210e6;

// 144 cores wanted at once, 60 are kept: the same heights as asked for one by one in a fresh store
async function crowdedStore() {
  const K = window.__kartograf,
    {elev, N, ampFieldReset} = window.probe(),
    CORE = 448;
  window.openFlat({N, km: 92, elev: elev.slice()});
  const vertices = [];
  for (let j = 0; j < 12; j++)
    for (let i = 0; i < 12; i++)
      for (const at of [5, 224, 440]) vertices.push([(6 + i) * CORE + at, (6 + j) * CORE + at]);
  await K.relief.prepare(8.2);
  const together = await K.relief.heights(vertices);
  const {bytes} = K.relief.info();
  ampFieldReset();
  let worst = 0;
  for (const core of [0, 40, 143])
    for (let k = core * 3; k < core * 3 + 3; k++) {
      const [alone] = await K.relief.heights([vertices[k]]);
      worst = Math.max(worst, Math.abs(alone - together[k]));
    }
  return {worst, bytes};
}

// the map is raised when some parts of a core are done and others are not
async function editWhileRunning() {
  const K = window.__kartograf,
    N = 512;
  window.openFlat({N, km: 40, elev: new Float32Array(N * N).fill(100)});
  const {elev, markDirty, ampFieldReset} = window.probe();
  const vertices = [];
  for (const y of [5, 224, 440]) for (const x of [5, 224, 440]) vertices.push([448 + x, 448 + y]);
  const partsDone = () => {
    const lattice = K.relief.info().layers.find((layer) => layer.isLattice);
    const core = lattice?.hashes.find(([index]) => index === Math.sqrt(lattice.tiles) + 1);
    return core ? core[1].split(';').filter(Boolean).length : 0;
  };
  const running = K.relief.heights(vertices);
  while (partsDone() < 1) await new Promise((resolve) => setTimeout(resolve, 1));
  const done = partsDone();
  elev.fill(400);
  markDirty(0, 0, N, N);
  // nothing but news of the edit: this grid needs no levels
  await K.relief.prepare(1000);
  const heights = await running;
  ampFieldReset();
  const fresh = await K.relief.heights(vertices);
  return {done, worst: Math.max(...heights.map((h, k) => Math.abs(h - fresh[k])))};
}

// a pond of -10 m on ground at 10 m: only the signs of the heights change
async function digPond() {
  const K = window.__kartograf,
    N = 512;
  window.openFlat({N, km: 40, elev: new Float32Array(N * N).fill(10)});
  const {elev, markDirty, ampFieldReset} = window.probe(),
    centre = Math.round((302 / N) * (K.relief.lattice().G - 1)),
    vertices = [];
  for (let j = -40; j <= 40; j += 8)
    for (let i = -40; i <= 40; i += 8) vertices.push([centre + i, centre + j]);
  await K.relief.heights(vertices);
  for (let y = 300; y < 304; y++) for (let x = 300; x < 304; x++) elev[y * N + x] = -10;
  markDirty(300, 300, 304, 304);
  const edited = await K.relief.heights(vertices);
  ampFieldReset();
  const fresh = await K.relief.heights(vertices);
  return {
    lowest: Math.min(...edited),
    worst: Math.max(...edited.map((h, k) => Math.abs(h - fresh[k]))),
  };
}

// the window over the summit from an empty store and from one whose levels are complete
async function compareWindows() {
  const K = window.__kartograf,
    {elev, N, ampFieldReset} = window.probe();
  let summit = 0;
  for (let i = 0; i < elev.length; i++) if (elev[i] > elev[summit]) summit = i;
  const w = {x: (summit % N) - 28, y: Math.floor(summit / N) - 28, s: 16, n: 900};
  ampFieldReset();
  const cold = await K.relief.window(w);
  await K.relief.prepare((window.probe().meta.km * 1000) / N / w.s);
  const warm = await K.relief.window(w);
  return cold.filter((h, k) => h !== warm[k]).length;
}

// a stopped export takes its own tiles out of the queue, and only those
async function stopExport() {
  const K = window.__kartograf,
    {AMP} = window.probe();
  await K.relief.prepare(8.2);
  const outcome = window.hiResExport(1025, 11).then(
    () => 'finished',
    (e) => e.message,
  );
  while (!AMP.queue.some((task) => task.job.stream))
    await new Promise((resolve) => setTimeout(resolve, 1));
  const other = K.relief.window({x: 100, y: 100, s: 16, n: 900});
  while (!AMP.queue.some((task) => task.job.priority > 0))
    await new Promise((resolve) => setTimeout(resolve, 1));
  document.getElementById('exStop').onclick();
  const left = AMP.queue.filter((task) => task.job.priority === 0).length;
  return {left, outcome: await outcome, other: (await other).length};
}

// a stream that gives up by itself, without anybody emptying the queue
async function stopStream() {
  const {AMP, ampStream, ampFieldPrepare} = window.probe(),
    mOut = 15,
    relief = await ampFieldPrepare(mOut);
  let isStopped = false;
  const message = await ampStream({G: 6000, mOut, gOff: 0}, relief, {
    onRow: () => (isStopped = true),
    cancelled: () => isStopped,
  }).catch((e) => e.message);
  return {message, queued: AMP.queue.length};
}

runCase(chromium, async (browser, report, errors) => {
  // independent pages; two at a time, as they share the processor
  const inPage = async (body) => {
    const page = await openPage(browser, dir, errors);
    const result = await page.evaluate(body);
    assert.ok(await page.evaluate(() => window.__kartograf.amp().ok), 'workers given up');
    await page.close();
    return result;
  };
  const first = async () => {
    report.edit = await inPage(editWhileRunning);
    report.crowded = await inPage(crowdedStore);
  };
  const second = async () => {
    report.pond = await inPage(digPond);
    report.windowDiffers = await inPage(compareWindows);
    report.stoppedStream = await inPage(stopStream);
    report.stoppedExport = await inPage(stopExport);
  };
  const failures = (await Promise.allSettled([first(), second()])).filter((r) => r.reason);
  if (failures.length) throw failures[0].reason;

  const {crowded, edit, pond, stoppedStream, stoppedExport} = report,
    total = Object.values(crowded.bytes).reduce((sum, bytes) => sum + bytes, 0);
  report.megabytes = Math.round(total / 1e6);
  assert.equal(crowded.worst, 0, 'many cores at once differ from single ones');
  assert.ok(total <= MEMORY_MAX, `the store holds ${report.megabytes} MB`);
  assert.ok(edit.done > 0 && edit.done < 9, 'the edit came too early or too late');
  assert.equal(edit.worst, 0, 'a core mixes the map before and after an edit');
  // levels keep heights that change by less than 1 cm, and the next steps amplify that a little
  assert.ok(pond.lowest < -5 && pond.worst <= 3, JSON.stringify(pond));
  assert.equal(report.windowDiffers, 0, 'the 2D window depends on what was computed before');
  assert.deepEqual(stoppedStream, {message: 'cancelled', queued: 0});
  assert.equal(stoppedExport.left, 0, 'tiles of the stopped export still wait');
  assert.equal(stoppedExport.outcome, 'cancelled');
  assert.equal(stoppedExport.other, 900 * 900);
});
