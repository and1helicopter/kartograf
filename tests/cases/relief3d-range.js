// AC-5: the range of a hi-res export covers every height, also with the strongest detail, on small
// cells and where roads and rivers meet a cliff.
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {openPage, measureExport, runCase} = require('../relief-page');
const dir = process.argv[2];

async function checkStrongestDetail(page, report) {
  await page.evaluate(async () => {
    for (const id of ['exDet', 'exEro']) {
      const slider = document.getElementById(id);
      slider.value = slider.max;
      slider.dispatchEvent(new Event('input'));
    }
    window.exported = await window.hiResExport(1025, 3);
  });
  report.strongest = await page.evaluate(measureExport);
  assert.ok(report.strongest.atEnds <= 3, 'plateau at the end of the range');
  // small maps with points of one metre: one step from cells of 2 m, then all steps from 16 m
  const small = {N: 512, km: 1, tiles: 1},
    stepped = {N: 128, km: 2, tiles: 2};
  report.cliffs = [];
  for (const map of [small, stepped]) {
    const cliff = await page.evaluate(measureCliff, map);
    report.cliffs.push(cliff);
    assert.ok(cliff.workers, 'workers given up');
  }
  for (const {atEnds, worstRise} of report.cliffs) {
    assert.ok(atEnds <= 3, 'cliff cut off: ' + atEnds);
    assert.ok(worstRise <= 0.1, 'river over the cliff rises by ' + worstRise);
  }
}

// Exports a cliff of 280 m between two plains with a road on its edge, a road at its foot and a river
// over it.
async function measureCliff({N, km, tiles: T}) {
  const middle = N / 2,
    elev = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) elev[y * N + x] = x < middle ? 300 : 20;
  const road = (x) => ({
    name: 'Road',
    width: 8,
    pts: [
      [x, 5],
      [x, N - 5],
    ],
  });
  const course = Array.from({length: 100}, (_, k) => [middle - 50 + k, middle + 0.5]);
  window.openFlat({
    N,
    km,
    elev,
    roads: [road(middle - 0.8), road(middle + 0.8)],
    rivers: [{name: 'River', width: 14, pts: course}],
  });
  const K = window.__kartograf,
    out = (window.exported = await window.hiResExport(1025, T)),
    step = (out.hi - out.lo) / 65535;
  let atEnds = 0;
  const tiles = [];
  for (let tz = 0; tz < T; tz++)
    for (let tx = 0; tx < T; tx++) {
      const tile = await out.tile(tx, tz);
      tiles.push(tile);
      for (const value of tile) if (value === 0 || value === 65535) atEnds++;
    }
  let low = Infinity,
    worstRise = 0;
  for (const [x, y] of course) {
    const gx = Math.round((x / N) * (out.G - 1)),
      gy = Math.round((y / N) * (out.G - 1)),
      tx = Math.min(T - 1, Math.floor(gx / 1024)),
      tz = Math.min(T - 1, Math.floor(gy / 1024));
    const bed = out.lo + tiles[tz * T + tx][(gy - tz * 1024) * 1025 + gx - tx * 1024] * step;
    worstRise = Math.max(worstRise, bed - low);
    low = Math.min(low, bed);
  }
  return {ms: out.ms, range: [out.lo, out.hi], atEnds, worstRise, workers: K.amp().ok};
}

runCase(chromium, async (browser, report, errors) => {
  await checkStrongestDetail(await openPage(browser, dir, errors), report);
});
