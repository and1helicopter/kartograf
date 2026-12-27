const { chromium } = require('playwright');
const ui = require('../ui');
(async () => {
  const dir = process.argv[2], threeLocal = process.argv[3], page_ = process.argv[4] || 'test.html';
  const browser = await chromium.launch({args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
  const page = await browser.newPage({locale: 'ru-RU', viewport: {width: 1400, height: 880}});
  await page.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', r => r.fulfill({path: threeLocal, contentType: 'application/javascript'}));
  const errors = []; page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.addInitScript(() => { try { localStorage.setItem('kartograf.lang', 'ru'); } catch {} });
  await page.goto(require('url').pathToFileURL(require('path').join(dir, page_)).href); await page.waitForTimeout(1500);
  const K = (f, a) => page.evaluate(f, a); const o = {};
  await K(() => { document.getElementById('banner').hidden = true; });
  const n = await K(() => window.__kartograf.N());
  const top = (c, r) => K(([cx, cy, r]) => { const k = window.__kartograf; let t = -1e9; for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) t = Math.max(t, k.elevAt(x, y)); return Math.round(t); }, [Math.round(c[0]), Math.round(c[1]), r]);
  await ui.pickTool(page, 'terrain');
  const stroke = async (ter, size, ms) => { await ui.chooseTarget(page, 'data-ter', ter); await K((sz) => { const s = document.getElementById('bSize'); s.value = sz; s.oninput(); const t = document.getElementById('bStr'); t.value = 1; t.oninput(); }, size);
    const [ax, ay] = await K(([x, y]) => window.__kartograf.screenOf(x, y), [0.42 * n, 0.46 * n]); await page.mouse.move(ax, ay); await page.mouse.down(); await page.waitForTimeout(ms); await page.mouse.up(); await page.waitForTimeout(4000); };
  if (process.argv[5] === 'massif') { await stroke(7, 160, 2500); o.massif = await top([0.42 * n, 0.46 * n], 40); }
  await ui.chooseTarget(page, 'data-ter', 8);
  o.sel = await K(() => [window.__kartograf.brush().terrain, window.__kartograf.brush().natural, window.__kartograf.ero().auto]);
  await K(() => { const s = document.getElementById('bSize'); s.value = 60; s.oninput(); const t = document.getElementById('bStr'); t.value = 1; t.oninput(); });
  const pA = [0.42 * n, 0.46 * n]; const [ax, ay] = await K(([x, y]) => window.__kartograf.screenOf(x, y), pA);
  o.before = await top(pA, 40);
  await page.mouse.move(ax, ay); await page.mouse.down(); await page.waitForTimeout(3000);
  o.held = await top(pA, 40);
  await page.mouse.up(); await page.waitForTimeout(4000);
  o.after = await top(pA, 40);
  o.errors = errors; console.log(JSON.stringify(o)); await browser.close();
})();
