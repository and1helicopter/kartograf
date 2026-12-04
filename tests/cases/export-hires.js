const { chromium } = require('playwright'); const fs = require('fs');
(async () => {
  const dir = process.argv[2], threeLocal = process.argv[3], T = +(process.argv[4] || 4), out = process.argv[5];
  const browser = await chromium.launch({args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
  const page = await browser.newPage({locale: 'ru-RU', viewport: {width: 1400, height: 880}});
  await page.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', r => r.fulfill({path: threeLocal, contentType: 'application/javascript'}));
  const errors = []; page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.goto(require('url').pathToFileURL(require('path').join(dir, 'test.html')).href); await page.waitForTimeout(1200);
  const K = (f, a) => page.evaluate(f, a); const o = {};
  await K(() => { const k = window.__kartograf; k.newSketch(1024, 60, 11, 'Долины'); const n = 1024, P = (a) => a.map(([u, v]) => [u * n, v * n]);
    k.setSketch({land: [{cut: false, pts: P([[0, 0], [1, 0], [1, 1], [0.3, 1], [0.12, 0.9], [0, 0.78]])}],
      lines: [{kind: 'ridge', h: 'high', w: 0.09 * n, pts: P([[0.05, 0.14], [0.3, 0.2], [0.55, 0.16], [0.8, 0.24], [0.98, 0.3]]), label: 'Главный хребет'},
              {kind: 'valley', w: 0.08 * n, pts: P([[0.5, 0.25], [0.45, 0.45], [0.38, 0.65], [0.22, 0.88]]), river: true, label: 'Долина'}],
      marks: [{kind: 'forest', x: 0.3 * n, y: 0.5 * n, r: 0.15 * n, label: ''}, {kind: 'town', x: 0.42 * n, y: 0.5 * n, r: 0, label: 'Город'}]}); document.getElementById('banner').hidden = true; });
  await K(() => window.__kartograf.skStage('points')); await page.waitForTimeout(400); await K(() => window.__kartograf.skStage('model'));
  await page.waitForFunction(() => !window.__kartograf.inSketch() && /Модель построена|готов/.test(document.getElementById('toast').textContent), null, {timeout: 600000}).catch(() => {});
  await page.click('#exportBtn'); await page.waitForTimeout(300);
  o.ui = await K(() => ({hi: document.getElementById('exHi').checked, tile: document.getElementById('exTile').value, tiles: document.getElementById('exTiles').value, info: document.getElementById('exHiInfo').textContent}));
  const t0 = Date.now();
  const res = await K(async (T) => { const k = window.__kartograf; const r = await k.buildExport({engine: true, glb: false, td: false, project: false, mu: false, res: 1025, hires: true, tileRes: 1025, tiles: T}, () => {});
    return {names: r.names.length, size: r.blob.size, b64: r.blob.size < 3e8 ? await new Promise(rs => { const fr = new FileReader(); fr.onload = () => rs(fr.result.split(',')[1]); fr.readAsDataURL(r.blob); }) : null}; }, T);
  o.exportMs = Date.now() - t0; o.names = res.names; o.size = res.size;
  if (res.b64 && out) fs.writeFileSync(out, Buffer.from(res.b64, 'base64'));
  o.errors = errors; console.log(JSON.stringify(o)); await browser.close();
})();
