// 3D editing: with «Править рельеф в 3D» on, a left-button stroke on the 3D terrain changes the heights under the pointer
// (the same brush as on the map), and the 3D view stays open.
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

  await page.evaluate(() => { window.__kartograf.setTool('raise'); window.__kartograf.setView('3d'); });
  await page.waitForTimeout(3000);
  // manual finishing: the stroke itself is checked, not the erosion touch-up after it
  await page.evaluate(() => { window.__kartograf.world().manual = true; });
  await page.evaluate(() => { const c = document.getElementById('v3Edit'); if (!c.checked) c.click(); });
  await page.waitForTimeout(300);
  // the brush strength up, so one stroke is clearly visible
  await page.evaluate(() => { const s = document.getElementById('bStr'); if (s) { s.value = 1; s.oninput && s.oninput(); } });

  const info = await page.evaluate(() => {
    const k = window.__kartograf, N = k.N(), cx = Math.round(N * 0.5), cy = Math.round(N * 0.5);
    return {cx, cy, before: k.elevAt(cx, cy), screen: k.project3D(cx, cy)};
  });
  const [sx, sy] = info.screen;
  await page.mouse.move(sx, sy); await page.mouse.down(); await page.waitForTimeout(400);
  await page.mouse.move(sx + 3, sy + 2, {steps: 4}); await page.waitForTimeout(400); await page.mouse.up(); await page.waitForTimeout(1200);
  const after = await page.evaluate(([x, y]) => window.__kartograf.elevAt(x, y), [info.cx, info.cy]);
  const view3d = await page.evaluate(() => !document.getElementById('view3d').hidden);
  await page.screenshot({path: require('path').join(dir, 'view3d_edit.png')});

  const r = {before: +info.before.toFixed(2), after: +after.toFixed(2), view3d, screen: info.screen.map(v => Math.round(v))};
  const fails = [];
  if (!(after > info.before + 0.5)) fails.push(`stroke did not raise the terrain under the pointer: ${info.before} -> ${after}`);
  if (!view3d) fails.push('3D view closed during editing');
  console.log(JSON.stringify({...r, errors: errors.concat(fails)}));
  await browser.close();
})();
