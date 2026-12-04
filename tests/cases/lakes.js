// Lakes: an outline with a water level. A lake is placed on the highest ground (a mountain lake), its basin is dug
// below the level, the level follows the lowest point of the rim, the lake survives a project round trip and is
// drawn in the 2D map and in the 3D view.
const { chromium } = require('playwright');
(async () => {
  const dir = process.argv[2], threeLocal = process.argv[3], page_ = 'test.html';
  const browser = await chromium.launch({args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
  const page = await browser.newPage({locale: 'ru-RU', viewport: {width: 1400, height: 880}});
  await page.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', r => r.fulfill({path: threeLocal, contentType: 'application/javascript'}));
  const errors = []; page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.addInitScript(() => { try { localStorage.setItem('kartograf.lang', 'ru'); } catch {} });
  await page.goto(require('url').pathToFileURL(require('path').join(dir, page_)).href); await page.waitForTimeout(1500);
  await page.evaluate(() => { document.getElementById('banner').hidden = true; });

  const r = await page.evaluate(() => {
    const k = window.__kartograf, N = k.N(), E = k.elevRef();
    // a land site: a square whose rim lies on dry ground between 60 and 400 m, with higher ground inside (a basin)
    const ring = (x0, y0, x1, y1) => { let lo = Infinity, hi = -Infinity; for (let x = x0; x <= x1; x++) for (const y of [y0, y1]) { lo = Math.min(lo, E[y * N + x]); hi = Math.max(hi, E[y * N + x]); } for (let y = y0; y <= y1; y++) for (const x of [x0, x1]) { lo = Math.min(lo, E[y * N + x]); hi = Math.max(hi, E[y * N + x]); } return [lo, hi]; };
    let top = -1e9; for (let i = 0; i < E.length; i++) if (E[i] > top) top = E[i]; let pts = null, h = Math.max(20, Math.round(N * 0.05));
    for (let cy = h + 2; cy < N - h - 2 && !pts; cy += 6) for (let cx = h + 2; cx < N - h - 2 && !pts; cx += 6) {
      const [lo] = ring(cx - h, cy - h, cx + h, cy + h); if (lo < 60 || lo > 400) continue;
      let inMax = -Infinity; for (let y = cy - h + 1; y < cy + h; y++) for (let x = cx - h + 1; x < cx + h; x++) inMax = Math.max(inMax, E[y * N + x]);
      if (inMax > lo + 40) pts = [[cx - h, cy - h], [cx + h, cy - h], [cx + h, cy + h], [cx - h, cy + h]];
    }
    if (!pts) return {error: "no basin site on this map"};
    // the ground inside before the lake: its sum and its lowest point
    let sum0 = 0, floor = Infinity; for (let y = pts[0][1] + 1; y < pts[2][1]; y++) for (let x = pts[0][0] + 1; x < pts[1][0]; x++) sum0 += E[y * N + x];
    for (let y = pts[0][1]; y < pts[2][1]; y++) for (let x = pts[0][0]; x < pts[1][0]; x++) floor = Math.min(floor, E[y * N + x]); // every pixel whose centre is inside the outline
    const level = k.addLake(pts, {flood: true});
    const inside = [], rimMin = [];
    const E2 = k.elevRef();
    for (let y = pts[0][1] + 1; y < pts[2][1]; y++) for (let x = pts[0][0] + 1; x < pts[1][0]; x++) inside.push(E2[y * N + x]);
    const maxInside = Math.max(...inside);
    const ser = JSON.parse(JSON.stringify(k.serializeProject()));
    const res = {top: Math.round(top), level, floor: +floor.toFixed(2), unchanged: inside.reduce((a, b) => a + b, 0) === sum0, cover: +k.lakeCover(0).toFixed(3), maxInside: +maxInside.toFixed(2), lakesSaved: ser.world.lakes ? ser.world.lakes.length : -1, levelSaved: ser.world.lakes && ser.world.lakes[0] ? ser.world.lakes[0].level : null};
    // round trip: the lake and its water level come back
    k.loadProject(ser);
    res.lakesAfterLoad = k.world().lakes.length;
    res.levelAfterLoad = k.world().lakes[0] && k.world().lakes[0].level;
    // the default lake: the whole outline is water at its lowest point, and the ground around is cut to gentle banks
    res.carveLevel = k.addLake(pts); const E3 = k.elevRef(); let cm = -Infinity, far = -Infinity;
    for (let y = pts[0][1] + 1; y < pts[2][1]; y++) for (let x = pts[0][0] + 1; x < pts[1][0]; x++) cm = Math.max(cm, E3[y * N + x]);
    // three pixels outside the outline the ground may stand no higher than a 30° bank allows (with some slack)
    const x0 = pts[0][0] - 3, x1 = pts[1][0] + 2, y0 = pts[0][1] - 3, y1 = pts[2][1] + 2;
    for (let x = x0; x <= x1; x++) for (const y of [y0, y1]) far = Math.max(far, E3[y * N + x]); for (let y = y0; y <= y1; y++) for (const x of [x0, x1]) far = Math.max(far, E3[y * N + x]);
    res.carveMax = +cm.toFixed(2); res.carveCover = +k.lakeCover(1).toFixed(3); res.ringMax = +far.toFixed(1); res.ringAllowed = +(res.carveLevel + Math.tan(Math.PI / 6) * k.world().km * 1000 / N * 5).toFixed(1);
    return res;
  });
  await page.waitForTimeout(600);
  await page.evaluate(() => window.__kartograf.setView('map'));
  await page.waitForTimeout(800);
  await page.screenshot({path: require('path').join(dir, 'lakes_map.png')});
  await page.evaluate(() => window.__kartograf.setView('3d'));
  await page.waitForTimeout(3500);
  await page.screenshot({path: require('path').join(dir, 'lakes_3d.png')});
  r.view3d = await page.evaluate(() => !document.getElementById('view3d').hidden);

  const fails = [];
  if (r.lakesSaved !== 1) fails.push(`lake not saved (${r.lakesSaved})`);
  if (!r.unchanged) fails.push('the lake changed the relief');
  if (!(r.level >= r.floor && r.level <= r.floor + 6.05)) fails.push(`level ${r.level} is not the lowest point ${r.floor} plus the depth`);
  if (!(r.cover > 0 && r.cover < 1)) fails.push(`the water should take the low part of the area, covers ${r.cover}`);
  if (!(r.carveMax <= r.carveLevel + 0.5 && r.carveCover === 1)) fails.push(`dug basin above the water level: max inside ${r.carveMax} > level ${r.carveLevel}, cover ${r.carveCover}`);
  if (!(r.ringMax <= r.ringAllowed)) fails.push(`sheer wall at the lake: ${r.ringMax} m three pixels from the shore, a 30° bank allows ${r.ringAllowed}`);
  if (r.lakesAfterLoad !== 1 || Math.abs(r.levelAfterLoad - r.level) > 0.01) fails.push(`lake lost on load: ${r.lakesAfterLoad}, level ${r.levelAfterLoad}`);
  if (!r.view3d) fails.push('3D view did not open');
  console.log(JSON.stringify({...r, errors: errors.concat(fails)}));
  await browser.close();
})();
