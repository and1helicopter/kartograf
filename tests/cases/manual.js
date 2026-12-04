// Manual finishing: with the flag on, a stroke sets heights as drawn (no recalculation, no erosion touch-up), so it
// changes fewer cells than the same stroke with the flag off. The new rock and ridge brushes also change the relief.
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

  // one stroke with the mouse at a fixed place; returns how many cells changed in a window around it
  const stroke = async (tool, manual) => {
    const info = await page.evaluate(([t, m]) => {
      const k = window.__kartograf; k.world().manual = m; k.setTool(t);
      const N = k.N(), c = Math.round(N * 0.55); return {N, cx: c, cy: c, before: Array.from(k.elevRef())};
    }, [tool, manual]);
    const [sx, sy] = await page.evaluate(([x, y]) => window.__kartograf.screenOf(x, y), [info.cx, info.cy]);
    await page.mouse.move(sx, sy); await page.mouse.down(); await page.waitForTimeout(300);
    await page.mouse.move(sx + 12, sy + 4, {steps: 6}); await page.waitForTimeout(300); await page.mouse.up(); await page.waitForTimeout(1500);
    const res = await page.evaluate(([before, cx, cy, N]) => {
      const E = window.__kartograf.elevRef(); let changed = 0, maxd = 0;
      for (let y = Math.max(0, cy - 90); y < Math.min(N, cy + 90); y++) for (let x = Math.max(0, cx - 90); x < Math.min(N, cx + 90); x++) {
        const i = y * N + x, d = Math.abs(E[i] - before[i]); if (d > 1e-4) { changed++; if (d > maxd) maxd = d; } }
      return {changed, maxd: +maxd.toFixed(2)};
    }, [info.before, info.cx, info.cy, info.N]);
    await page.evaluate(() => window.__kartograf.undo());
    await page.waitForTimeout(300);
    return res;
  };

  const r = {};
  r.raiseAuto = await stroke('raise', false);
  r.raiseManual = await stroke('raise', true);
  r.rock = await stroke('rock', true);
  r.ridge = await stroke('ridge', true);

  const fails = [];
  if (!(r.raiseAuto.changed > 0)) fails.push('raise stroke changed nothing');
  if (!(r.raiseManual.changed > 0)) fails.push('manual raise stroke changed nothing');
  if (!(r.raiseManual.changed < r.raiseAuto.changed)) fails.push(`manual stroke changed ${r.raiseManual.changed} cells, auto ${r.raiseAuto.changed}: expected fewer`);
  if (!(r.rock.changed > 0)) fails.push('rock brush changed nothing');
  if (!(r.ridge.changed > 0)) fails.push('ridge brush changed nothing');
  console.log(JSON.stringify({...r, errors: errors.concat(fails)}));
  await browser.close();
})();
