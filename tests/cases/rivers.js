const { chromium } = require('playwright');
const ui = require('../ui');
(async () => {
  const dir = process.argv[2], threeLocal = process.argv[3], tag = process.argv[4] || 'rt';
  const browser = await chromium.launch({args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
  const page = await browser.newPage({locale: 'ru-RU', viewport: {width: 1400, height: 880}});
  await page.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', r => r.fulfill({path: threeLocal, contentType: 'application/javascript'}));
  const errors = []; page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.goto(require('url').pathToFileURL(require('path').join(dir, 'test.html')).href); await page.waitForTimeout(1200);
  const K = (f, a) => page.evaluate(f, a); const out = {};
  await ui.openNewWorld(page); await page.click('[data-tpl="plain"]'); await page.click('#newMore > summary'); await page.selectOption('#newSize', '1024'); await page.fill('#newKm', '30'); await page.click('#newCreate'); await page.waitForTimeout(800);
  await K(() => { document.getElementById('banner').hidden = true; window.__kartograf.mapElev((x, y, h) => { const c = 760 + 40 * Math.sin(x / 90); return y < c ? 2 + 420 * Math.pow((c - y) / c, 1.3) + (h - 140) * 0.25 : -4 - (y - c) * 0.6; }); window.__kartograf.ero().auto = false; });
  // main river with sharp corners, a delta at the sea
  await K(() => window.__kartograf.lineTool('river', [[260, 80], [330, 300], [250, 470], [420, 620], [470, 900]], {riverW: 90, deltaArms: 4, deltaLen: 0, riverMeander: 0.7, riverAutoW: true, riverKind: 'auto', carve: true}));
  const main = await K(() => window.__kartograf.riverList()[0]);
  // tributary ending on the main river: pick a main-river point
  const L1 = await K(() => window.__kartograf.riverList());
  const j = L1[0]; out.mainN = j.n; out.count1 = L1.length;
  const mp = await K(() => { const r = window.__kartograf.rivers ? null : null; return null; });
  out.tribPt = await K(() => { const k = window.__kartograf; const rv = k.world().rivers[0]; return rv.pts[Math.floor(rv.pts.length * 0.35)]; });
  await K((p) => window.__kartograf.lineTool('river', [[700, 120], [640, 260], [p[0] + 3, p[1] + 2]], {deltaArms: 0}), out.tribPt);
  out.tribPt2 = await K(() => { const rv = window.__kartograf.world().rivers[0]; return rv.pts[Math.floor(rv.pts.length * 0.6)]; });
  // a second tributary drawn the other way round: from the junction up to the hills
  await K((p) => window.__kartograf.lineTool('river', [[p[0] - 2, p[1] + 1], [120, 420], [60, 300]], {deltaArms: 0}), out.tribPt2);
  out.rivers = await K(() => window.__kartograf.world().rivers.map(r => [r.role, r.width, r.kind, r.pts.length]));
  // canyon with a corner + a side canyon joining it
  await K(() => window.__kartograf.lineTool('canyon', [[820, 80], [900, 250], [800, 420], [880, 600]], {canyonDepth: 160, canyonTop: 900, canyonFloor: 120, canyonSteps: 2, canyonJag: 0.3, canyonRiver: true}));
  out.cnPt = await K(() => { const c = window.__kartograf.world().canyons[0].course; return c[Math.floor(c.length * 0.5)]; });
  await K((p) => window.__kartograf.lineTool('canyon', [[980, 300], [960, 380], [p[0] + 2, p[1]]], {canyonJag: 0.2}), out.cnPt);
  out.canyons = await K(() => window.__kartograf.world().canyons.length);
  out.junctionFloor = await K((p) => [window.__kartograf.elevAt(p[0], p[1]), window.__kartograf.elevAt(p[0] + 25, p[1] - 40)], out.cnPt);
  const shot = async (u, v, wheel, name, view) => { await page.click('#zFit'); await ui.setMapMode(page, view || 'map'); const [sx, sy] = await K(([x, y]) => window.__kartograf.screenOf(x, y), [u * 1024, v * 1024]);
    for (let q = 0; q < wheel; q++) { await page.mouse.move(sx, sy); await page.mouse.wheel(0, -240); await page.waitForTimeout(40); }
    if (await K(() => window.__kartograf.zoom() * devicePixelRatio >= 2.2)) await page.waitForFunction(() => window.__kartograf.dp().cur, null, {timeout: 60000}); await page.waitForTimeout(600); await page.mouse.move(5, 5); await page.locator('#stage').screenshot({path: dir + `/${tag}_${name}.png`}); };
  await shot(0.5, 0.5, 0, 'full', 'relief');
  await shot(0.44, 0.82, 3, 'delta');
  await shot(0.3, 0.35, 3, 'junction');
  await shot(0.86, 0.35, 3, 'canyon', 'relief');
  out.errors = errors; console.log(JSON.stringify(out)); await browser.close();
})();
