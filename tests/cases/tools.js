const { chromium } = require('playwright');
const ui = require('../ui');
(async () => {
  const dir = process.argv[2], threeLocal = process.argv[3];
  const browser = await chromium.launch({args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
  const page = await browser.newPage({locale: 'ru-RU', viewport: {width: 1400, height: 880}, deviceScaleFactor: +(process.env.DSF || 1)});
  await page.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', r => r.fulfill({path: threeLocal, contentType: 'application/javascript'}));
  const errors = []; page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL|net::|fonts/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(require('url').pathToFileURL(require('path').join(dir, 'test.html')).href); await page.waitForTimeout(1200);
  const K = (f, a) => page.evaluate(f, a); const out = {};
  await K(() => { const b = document.getElementById('banner'); if (b) b.hidden = true; });
  const scr = (x, y) => K(([x, y]) => window.__kartograf.screenOf(x, y), [x, y]);
  out.N = await K(() => window.__kartograf.N());
  // contours on
  await ui.openLayers(page); await page.check('#ctOn'); await page.selectOption('#ctStep', '50'); await page.waitForTimeout(400);
  await page.locator('#stage').screenshot({path: dir + '/t_contours_map.png'});
  await ui.setMapMode(page, 'relief'); await page.waitForTimeout(500); await page.locator('#stage').screenshot({path: dir + '/t_contours_relief.png'});
  await ui.setMapMode(page, 'height'); await page.waitForTimeout(500); await page.locator('#stage').screenshot({path: dir + '/t_height_bands.png'});
  await page.selectOption('#hMode', 'smooth'); await page.waitForTimeout(300); await page.locator('#stage').screenshot({path: dir + '/t_height_smooth.png'});
  await page.selectOption('#hMode', 'bands');
  await ui.setMapMode(page, 'map'); await page.waitForTimeout(300);
  // flatten tool
  await page.locator('#stage').click({position: {x: 5, y: 5}}).catch(() => {}); await page.keyboard.press('Escape');
  await page.keyboard.press('f'); out.tool = await K(() => document.getElementById('toolTitle').textContent);
  out.rail = await ui.listTools(page);
  const N = out.N; const c = N / 2;
  await page.fill('#fH', '300'); await page.dispatchEvent('#fH', 'input');
  let [sx, sy] = await scr(c, c); await page.mouse.move(sx, sy); await page.waitForTimeout(200);
  await page.locator('#stage').screenshot({path: dir + '/t_flatten_hover.png'});
  out.before = await K(([x, y]) => window.__kartograf.elevAt(x, y), [c, c]);
  await K(() => { const b = window.__kartograf.brush(); b.size = 40; b.strength = 1; });
  await page.mouse.down(); for (let k = 0; k <= 10; k++) { const [px, py] = await scr(c - 30 + k * 6, c); await page.mouse.move(px, py); } await page.mouse.up(); await page.waitForTimeout(300);
  out.after = await K(([x, y]) => [window.__kartograf.elevAt(x - 20, y), window.__kartograf.elevAt(x, y), window.__kartograf.elevAt(x + 20, y)], [c, c]);
  await page.locator('#stage').screenshot({path: dir + '/t_flatten_done.png'});
  // alt-pick
  [sx, sy] = await scr(c - 59.5, c - 39.5); await page.keyboard.down('Alt'); await page.mouse.click(sx, sy); await page.keyboard.up('Alt');
  out.pick = [await K(() => window.__kartograf.brush().flatH), await K(([x, y]) => Math.round(window.__kartograf.elevAt(x, y)), [c - 60, c - 40])];
  // terrace overlay
  await page.keyboard.press('t'); [sx, sy] = await scr(c + 40, c + 40); await page.mouse.move(sx, sy); await page.waitForTimeout(250);
  await page.locator('#stage').screenshot({path: dir + '/t_terrace_hover.png'});
  // canyon
  await page.keyboard.press('k'); out.tool2 = await K(() => document.getElementById('toolTitle').textContent);
  await K(() => { const b = window.__kartograf.brush(); b.canyonDepth = 120; b.canyonTop = 900; b.canyonFloor = 120; b.canyonSteps = 2; });
  const line = await K(() => { const k = window.__kartograf, n = k.N(); let bx = 0, by = 0, bh = -1e9; for (let y = 0; y < n; y += 2) for (let x = 0; x < n; x += 2) { const h = k.elevAt(x, y); if (h > bh) { bh = h; bx = x; by = y; } }
    let ex = bx; while (ex < n - 1 && k.elevAt(ex, by + (ex - bx) * 0.3) > -5) ex += 2; const ey = by + (ex - bx) * 0.3;
    return [0, 0.33, 0.66, 1].map(t => [bx + (ex - bx) * t + 0.5, by + (ey - by) * t + (t > 0 && t < 1 ? 8 : 0) + 0.5]); });
  out.line = line;
  const rv0 = await K(() => window.__kartograf.riversN());
  const prof0 = await K((line) => line.map(p => window.__kartograf.elevAt(p[0], p[1])), line);
  for (const p of line) { const [px, py] = await scr(p[0], p[1]); await page.mouse.click(px, py); }
  await page.mouse.move(...(await scr(c + 130, c - 10))); await page.waitForTimeout(200);
  await page.locator('#stage').screenshot({path: dir + '/t_canyon_draft.png'});
  await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  out.canyon = {before: prof0.map(v => Math.round(v)), after: (await K((line) => line.map(p => window.__kartograf.elevAt(p[0], p[1])), line)).map(v => Math.round(v)), rivers: [rv0, await K(() => window.__kartograf.riversN())]};
  await page.locator('#stage').screenshot({path: dir + '/t_canyon_map.png'});
  { const mid = line[1]; const [px, py] = await scr(mid[0], mid[1]); for (let q = 0; q < 6; q++) { await page.mouse.move(px, py); await page.mouse.wheel(0, -240); await page.waitForTimeout(60); } await page.waitForTimeout(300); }
  await page.locator('#stage').screenshot({path: dir + '/t_canyon_zoom.png'});
  await ui.setMapMode(page, 'relief'); await page.waitForTimeout(500); await page.locator('#stage').screenshot({path: dir + '/t_canyon_zoom_relief.png'}); await ui.setMapMode(page, 'map');
  await page.click('#zFit'); await page.waitForTimeout(200);
  await ui.setMapMode(page, 'relief'); await page.waitForTimeout(500); await page.locator('#stage').screenshot({path: dir + '/t_canyon_relief.png'}); await ui.setMapMode(page, 'map');
  // undo restores
  await K(() => window.__kartograf.undo()); out.undo = (await K((line) => line.map(p => window.__kartograf.elevAt(p[0], p[1])), line)).map(v => Math.round(v));
  // cliff lower mode
  await page.keyboard.press('c'); await ui.openProps(page); await page.click('[data-cm="lower"]'); await ui.closeProps(page);
  const cl = [[c - 80, c + 60], [c + 80, c + 70]]; const h0 = await K(([x, y]) => [window.__kartograf.elevAt(x, y - 8), window.__kartograf.elevAt(x, y + 8)], [c, c + 65]);
  for (const p of cl) { const [px, py] = await scr(p[0], p[1]); await page.mouse.click(px, py); } await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  out.cliff = {before: h0.map(Math.round), after: (await K(([x, y]) => [window.__kartograf.elevAt(x, y - 8), window.__kartograf.elevAt(x, y + 8)], [c, c + 65])).map(Math.round)};
  await page.locator('#stage').screenshot({path: dir + '/t_cliff.png'});
  out.errors = errors; console.log(JSON.stringify(out, null, 1)); await browser.close();
})();
