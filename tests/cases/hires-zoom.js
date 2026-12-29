const { chromium } = require('playwright');
const ui = require('../ui');
const fs = require('fs');
(async () => {
  const dir = process.argv[2], threeLocal = process.argv[3];
  const browser = await chromium.launch({args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
  const page = await browser.newPage({locale: 'ru-RU', viewport: {width: 1400, height: 880}, deviceScaleFactor: +(process.env.DSF || 1), acceptDownloads: true});
  await page.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', r => r.fulfill({path: threeLocal, contentType: 'application/javascript'}));
  const errors = []; page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL|net::|fonts/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(require('url').pathToFileURL(require('path').join(dir, 'test.html')).href); await page.waitForTimeout(1200);
  const K = (f, a) => page.evaluate(f, a); const out = {};
  await K(() => { const b = document.getElementById('banner'); if (b) b.hidden = true; });
  out.amp = await K(() => window.__kartograf.amp());
  // zoomed detail preview
  const N = await K(() => window.__kartograf.N());
  const scr = (x, y) => K(([x, y]) => window.__kartograf.screenOf(x, y), [x, y]);
  await ui.setMapMode(page, 'relief'); await page.waitForTimeout(400);
  const [px, py] = await scr(N * 0.55, N * 0.52);
  for (let q = 0; q < 9; q++) { await page.mouse.move(px, py); await page.mouse.wheel(0, -240); await page.waitForTimeout(40); }
  await page.waitForTimeout(400); await page.locator('#stage').screenshot({path: dir + '/h_zoom_before.png'});
  const t0 = Date.now(); await page.waitForFunction(() => window.__kartograf.dp().cur, null, {timeout: 60000}); out.previewMs = Date.now() - t0;
  out.dp = await K(() => window.__kartograf.dp().rect);
  await page.waitForTimeout(300); await page.locator('#stage').screenshot({path: dir + '/h_zoom_detail.png'});
  await ui.setMapMode(page, 'map'); await page.waitForFunction(() => { const d = window.__kartograf.dp(); return d.cur && d.view === 'map'; }, null, {timeout: 60000}); await page.waitForTimeout(300);
  await page.locator('#stage').screenshot({path: dir + '/h_zoom_detail_map.png'});
  await page.click('#zFit'); await page.waitForTimeout(300);
  // hi-res export of the sample (small): 2×2 tiles of 1025
  await page.click('#exportBtn'); await page.check('#exHi'); await K(() => document.querySelectorAll('#exportModal details').forEach(d => d.open = true)); await page.selectOption('#exTile', '1025');
  out.tileOpts = await K(() => [...document.querySelectorAll('#exTiles option')].map(o => o.textContent));
  await page.selectOption('#exTiles', '2'); await page.waitForTimeout(100);
  out.hiInfo = await K(() => document.getElementById('exHiInfo').textContent);
  await page.uncheck('#exGlb'); await page.uncheck('#exTD').catch(() => {}); await page.uncheck('#exProject');
  const t1 = Date.now();
  const res = await K(async () => { const k = window.__kartograf; const r = await k.buildExport({engine: true, glb: false, td: false, project: false, mu: false, res: 1025, hires: true, tileRes: 1025, tiles: 2}, () => {}); return {names: r.names, size: r.blob.size, b64: await new Promise(rs => { const fr = new FileReader(); fr.onload = () => rs(fr.result.split(',')[1]); fr.readAsDataURL(r.blob); })}; });
  out.exportMs = Date.now() - t1; out.names = res.names; out.size = res.size;
  fs.writeFileSync(dir + '/hires_test.zip', Buffer.from(res.b64, 'base64'));
  out.rate = await K(() => window.__kartograf.amp().rate);
  out.errors = errors; console.log(JSON.stringify(out, null, 1)); await browser.close();
})();
