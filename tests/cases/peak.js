const { chromium } = require('playwright');
(async () => {
  const dir = process.argv[2], threeLocal = process.argv[3], page_ = process.argv[4] || 'test.html', tag = process.argv[5] || 'pk';
  const browser = await chromium.launch({args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
  const page = await browser.newPage({locale: 'ru-RU', viewport: {width: 1400, height: 880}});
  await page.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', r => r.fulfill({path: threeLocal, contentType: 'application/javascript'}));
  const errors = []; page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.addInitScript(() => { try { localStorage.setItem('kartograf.lang', 'ru'); } catch {} });
  await page.goto(require('url').pathToFileURL(require('path').join(dir, page_)).href); await page.waitForTimeout(1500);
  const K = (f, a) => page.evaluate(f, a); const o = {};
  await K(() => { document.getElementById('banner').hidden = true; });
  const n = await K(() => window.__kartograf.N());
  // stats of a box: highest point, its slope neighbourhood
  const stats = (b) => K(([x0, y0, x1, y1]) => { const k = window.__kartograf, N = k.N(), E = k.elevRef ? k.elevRef() : null, mpp = k.world().km * 1000 / N; let top = -1e9, ti = 0, smax = 0, s40 = 0, cnt = 0;
    for (let y = Math.max(1, y0); y < Math.min(N - 1, y1); y++) for (let x = Math.max(1, x0); x < Math.min(N - 1, x1); x++) { const i = y * N + x; if (E[i] > top) { top = E[i]; ti = i; }
      if (!E) return null; const sl = Math.atan(Math.hypot((E[i + 1] - E[i - 1]) / (2 * mpp), (E[i + N] - E[i - N]) / (2 * mpp))) * 57.3; if (E[i] > 2500) { cnt++; if (sl > 40) s40++; smax = Math.max(smax, sl); } }
    return {top: Math.round(top), at: [ti % N, Math.floor(ti / N)], maxSlope: Math.round(smax), steepShare: cnt ? +(s40 / cnt).toFixed(2) : 0, mpp: +mpp.toFixed(1)}; }, b);
  // 1) the «Relief» brush, «High mountains», dragged on the map with the mouse (natural shape, erosion touch-up)
  await page.click('#tNature').catch(() => {}); await page.click('#t_terrain').catch(() => {});
  await K(() => { const k = window.__kartograf; }); 
  const toolIds = await K(() => [...document.querySelectorAll('#rail .tool')].map(b => b.id)); o.tools = toolIds;
  await page.click('#' + toolIds.find(t => /terrain/.test(t)));
  const sw = await K(() => [...document.querySelectorAll('[data-ter]')].map(b => b.dataset.ter)); await page.click(`[data-ter="${sw[sw.length > 9 ? 8 : 8]}"]`);
  await K(() => { const s = document.getElementById('bSize'); s.value = 60; s.oninput(); const t = document.getElementById('bStr'); t.value = 1; t.oninput(); });
  const pA = [0.42 * n, 0.46 * n], [ax, ay] = await K(([x, y]) => window.__kartograf.screenOf(x, y), pA);
  await page.mouse.move(ax, ay); await page.mouse.down(); await page.waitForTimeout(2500); await page.mouse.move(ax + 30, ay + 10, {steps: 10}); await page.waitForTimeout(1500); await page.mouse.up(); await page.waitForTimeout(3000);
  o.brushHigh = await stats([Math.round(pA[0] - 60), Math.round(pA[1] - 60), Math.round(pA[0] + 90), Math.round(pA[1] + 70)]);
  // 2) peaks
  const hasPeak = await K(() => typeof window.__kartograf.peakAt === 'function');
  if (hasPeak) {
    const spots = {matterhorn: [0.3, 0.42], tetnuldi: [0.56, 0.36], ushba: [0.66, 0.55], elbrus: [0.45, 0.62]};
    const PR = {matterhorn: {peakForm: 'horn', peakH: 4478, peakSteep: 52, peakFaces: 4, peakTwin: 0, peakRough: 0.6}, tetnuldi: {peakForm: 'pyramid', peakH: 4858, peakSteep: 42, peakFaces: 3, peakTwin: 0, peakRough: 0.5},
      ushba: {peakForm: 'twin', peakH: 4710, peakSteep: 56, peakFaces: 4, peakTwin: 900, peakRough: 0.7}, elbrus: {peakForm: 'volcano', peakH: 5642, peakSteep: 28, peakFaces: 4, peakTwin: 1500, peakRough: 0.5}};
    for (const [id, [u, v]] of Object.entries(spots)) {
      const r = await K(([x, y, p]) => window.__kartograf.peakAt(x, y, Object.assign({peakWidth: 0, peakRot: 20, peakGlacier: true, peakSnow: 3300}, p)), [u * n, v * n, PR[id]]);
      o[id] = r ? Object.assign({base: Math.round(r.base), footKm: +(r.R * 2 / 1000).toFixed(1)}, await stats(r.box)) : null;
      await page.waitForTimeout(300);
    }
    // close-ups in the relief view and in 3D
    await page.click('#vRelief'); await page.waitForTimeout(400);
    for (const [id, [u, v]] of Object.entries(spots)) { await page.click('#zFit'); const [sx, sy] = await K(([x, y]) => window.__kartograf.screenOf(x, y), [u * n, v * n]);
      for (let q = 0; q < (id === 'elbrus' ? 3 : 5); q++) { await page.mouse.move(sx, sy); await page.mouse.wheel(0, -240); await page.waitForTimeout(40); } await page.mouse.move(5, 5); await page.waitForTimeout(800);
      await page.locator('#stage').screenshot({path: `${dir}/${tag}_${id}.png`}); }
    await page.click('#v3d'); await page.waitForTimeout(6000); await page.locator('#stage').screenshot({path: `${dir}/${tag}_3d.png`});
  }
  o.errors = errors; console.log(JSON.stringify(o)); await browser.close();
})();
