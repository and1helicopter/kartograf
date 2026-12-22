// The default hi-res export of the starter world, every tile of it: true to the map, never clipped,
// and the same heights that the tile store gives to 3D.
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {openPage, measureExport, runCase} = require('../relief-page');
const dir = process.argv[2];

// AC-1 at data level: the store gives what the archive contains
async function compareWithStore() {
  const {elev, N, active} = window.probe(),
    out = window.exported,
    R = out.tileRes;
  let summit = 0;
  for (let i = 0; i < elev.length; i++) if (elev[i] > elev[summit]) summit = i;
  const port = active.pois.find((p) => p.name === 'Миравель'),
    places = [
      [summit % N, Math.floor(summit / N)],
      [port.x, port.y],
    ];
  const result = [];
  for (const [mx, my] of places) {
    const tx = Math.floor((mx / N) * out.tiles),
      tz = Math.floor((my / N) * out.tiles),
      tile = await out.tile(tx, tz);
    const cells = [];
    for (let k = 0; k < 200; k++) cells.push([(k * 397) % R, (k * 613 + 31) % R]);
    const heights = await window.__kartograf.relief.heights(
      cells.map(([x, y]) => [tx * (R - 1) + x, tz * (R - 1) + y]),
    );
    const step = (out.hi - out.lo) / 65535;
    const off = heights.map((h, k) =>
      Math.abs(h - (out.lo + tile[cells[k][1] * R + cells[k][0]] * step)),
    );
    result.push({worst: Math.max(...off), allowed: step / 2 + 0.01});
  }
  return result;
}

runCase(chromium, async (browser, report, errors) => {
  const page = await openPage(browser, dir, errors);
  const snapshot = () => [
    window.mapHash(),
    JSON.stringify(window.__kartograf.serializeProject().world),
  ];
  const before = await page.evaluate(snapshot);
  const lattice = await page.evaluate(() => window.__kartograf.relief.lattice());
  assert.deepEqual([lattice.tileRes, lattice.tiles, lattice.G], [1025, 11, 11265]);
  await page.evaluate(async () => {
    window.exported = await window.hiResExport(1025, 11);
  });
  const main = (report.export = await page.evaluate(measureExport));
  report.store = await page.evaluate(compareWithStore);
  assert.ok(await page.evaluate(() => window.__kartograf.amp().ok), 'workers given up');
  assert.deepEqual(await page.evaluate(snapshot), before, 'the map itself stays as it was');
  assert.ok(main.landBlocks > 20);
  assert.ok(Math.abs(main.worstDrifts[0]) <= 10, 'block mean ' + main.worstDrifts[0]);
  assert.ok(Math.abs(main.summit) <= 150, 'summit ' + main.summit);
  assert.equal(main.flipped, 0, 'land stays land and sea stays sea');
  assert.ok(main.atEnds <= 3, 'no plateau at the end of the range');
  for (const {worst, allowed} of report.store) assert.ok(worst <= allowed, `store off by ${worst}`);
});
