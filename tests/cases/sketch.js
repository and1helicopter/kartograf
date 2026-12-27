const { chromium } = require('playwright');
const ui = require('../ui');
const { SOFTWARE_GL } = require('../relief-page');
(async () => {
  const dir = process.argv[2], threeLocal = process.argv[3];
  const browser = await chromium.launch(SOFTWARE_GL);
  const page = await browser.newPage({locale: 'ru-RU', viewport: {width: 1400, height: 880}, deviceScaleFactor: +(process.env.DSF || 1)});
  await page.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', r => r.fulfill({path: threeLocal, contentType: 'application/javascript'}));
  const errors = []; page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL|net::|fonts/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(require('url').pathToFileURL(require('path').join(dir, 'test.html')).href); await page.waitForTimeout(1200);
  await page.click('#layersToggle');
  const K = (f, a) => page.evaluate(f, a); const out = {};
  // new sketch map through the dialog
  await page.click('#newBtn'); await page.click('[data-tpl="sketch"]'); await page.click('#newMore > summary'); await page.selectOption('#newSize', '1024'); await page.fill('#newKm', '60'); await page.fill('#newName', 'Эскиз'); await page.click('#newCreate');
  await page.waitForTimeout(400); await K(() => { document.getElementById('banner').hidden = true; });
  out.start = await K(() => ({inSketch: window.__kartograf.inSketch(), tab: window.__kartograf.state().tab}));
  out.start.rail = await ui.listTools(page);
  await ui.openInspector(page);
  const S = async (x, y) => K(([x, y]) => window.__kartograf.screenOf(x, y), [x, y]);
  const stroke = async (pts) => { const p0 = await S(...pts[0]); await page.mouse.move(p0[0], p0[1]); await page.mouse.down(); for (const p of pts.slice(1)) { const q = await S(...p); await page.mouse.move(q[0], q[1], {steps: 3}); } await page.mouse.up(); };
  const blob = (cx, cy, rx, ry, k = 40, wob = 0.12) => Array.from({length: k + 1}, (_, i) => { const a = i / k * Math.PI * 2; const f = 1 + wob * Math.sin(a * 3) + wob * 0.6 * Math.cos(a * 5); return [cx + Math.cos(a) * rx * f, cy + Math.sin(a) * ry * f]; });
  await page.keyboard.press('l'); await stroke(blob(500, 520, 380, 330));
  await stroke(blob(880, 170, 70, 55, 24));                    // an island
  await page.keyboard.press('w'); await stroke(blob(790, 640, 110, 90, 24)); // a bay
  await page.keyboard.press('g'); await ui.chooseTarget(page, 'data-rh', 'high'); await page.fill('#skLabel', 'Драконий хребет'); await page.keyboard.press('Escape'); await ui.openInspector(page);
  await stroke([[300, 330], [380, 280], [470, 260], [560, 280], [640, 330]]);
  await page.fill('#skLabel', ''); await ui.chooseTarget(page, 'data-rh', 'hills'); await stroke([[300, 650], [380, 700], [470, 720]]);
  // marks
  await page.keyboard.press('m');
  const mark = async (kind, x, y, r, label) => { await ui.chooseTarget(page, 'data-sk', kind); await page.fill('#skLabel', label || ''); const a = await S(x, y); await page.mouse.move(a[0], a[1]); await page.mouse.down(); if (r) { const b = await S(x + r, y); await page.mouse.move(b[0], b[1], {steps: 4}); } await page.mouse.up(); await page.click('#skDesel').catch(() => {}); };
  await mark('forest', 640, 470, 110, 'Тёмный лес'); await mark('forest', 300, 480, 70); await mark('desert', 380, 760, 90, 'Сухие земли');
  await mark('swamp', 520, 600, 55); await mark('meadow', 470, 430, 60); await mark('lake', 450, 520, 30, 'Зеркальное');
  await mark('mountains', 880, 170, 35); await mark('city', 560, 680, 0, 'Мирдан'); await mark('port', 700, 590, 0, 'Гавань'); await mark('village', 380, 560, 0);
  await mark('castle', 470, 330, 0, 'Крепость'); await mark('text', 520, 120, 0, 'Северное море');
  await page.keyboard.press('r'); await stroke([[470, 300], [500, 380], [480, 450], [520, 520], [560, 600], [640, 640], [700, 640]]);
  await page.keyboard.press('d'); await stroke([[560, 680], [480, 640], [380, 560]]);
  // move one mark by dragging it
  await page.keyboard.press('m'); { const a = await S(300, 480), b = await S(280, 470); await page.mouse.move(a[0], a[1]); await page.mouse.down(); await page.mouse.move(b[0], b[1], {steps: 4}); await page.mouse.up(); }
  out.sketch = await K(() => { const s = window.__kartograf.sketch(); return {land: s.land.length, marks: s.marks.map(m => m.kind + ':' + (m.label || '') + ':' + Math.round(m.r)), lines: s.lines.map(l => l.kind + ':' + (l.h || '') + ':' + l.pts.length)}; });
  await page.screenshot({path: dir + '/sk_1_paper.png'});
  // undo/redo in the sketch
  await page.keyboard.press('Control+z'); out.afterUndo = await K(() => window.__kartograf.sketch().lines.length); await page.keyboard.press('Control+Shift+z'); out.afterRedo = await K(() => window.__kartograf.sketch().lines.length);
  await page.click('#skNext'); await page.waitForTimeout(400);
  await page.screenshot({path: dir + '/sk_2_points.png'});
  out.points = await K(() => window.__kartograf.sketch().stage);
  out.t0 = Date.now(); await page.click('#skBuild');
  await page.waitForFunction(() => /Модель построена|Не получилось/.test(document.getElementById('toast').textContent), null, {timeout: 300000});
  out.nan = await K(() => { const e = window.__kartograf.world().elev; let c = 0; for (const v of e) if (!Number.isFinite(v)) c++; const b = window.__kartograf.world().biome; return {elevNaN: c, len: e.length, bLen: b.length}; });
  out.buildMs = Date.now() - out.t0; out.toast = await K(() => document.getElementById('toast').textContent);
  await K(() => { document.getElementById('banner').hidden = true; });
  out.model = await K(() => ({st: window.__kartograf.state(), inSketch: window.__kartograf.inSketch(), pois: window.__kartograf.world().pois.map(p => p.type + ':' + p.name), zones: window.__kartograf.world().zones.map(z => z.type + ':' + z.name), back: !document.getElementById('skBack').hidden}));
  await page.screenshot({path: dir + '/sk_3_model.png'});
  await page.click('#vRelief'); await page.waitForTimeout(600); await page.locator('#stage').screenshot({path: dir + '/sk_4_relief.png'}); await page.click('#vMap');
  await page.click('#v3d'); await page.waitForFunction(() => document.getElementById('load3d').hidden, null, {timeout: 300000});
  await K(() => window.__kartograf.orbit({r: 780, theta: 0.55, phi: 0.95}));
  await page.waitForTimeout(2500);
  await page.locator('#stage').screenshot({path: dir + '/sk_5_3d.png'});
  await page.click('#v2d');
  // back to the sketch and Ctrl+Z of the build
  await page.click('#skBack'); await page.waitForTimeout(300); out.back = await K(() => ({stage: window.__kartograf.sketch().stage, tab: window.__kartograf.state().tab}));
  await page.screenshot({path: dir + '/sk_6_back.png'});
  // project round trip keeps the sketch
  out.round = await K(() => { const k = window.__kartograf; const j = JSON.stringify(k.serializeProject()); k.loadProject(JSON.parse(j)); const s = k.world().sketch; return s ? {stage: s.stage, marks: s.marks.length, land: s.land.length} : null; });
  out.errors = errors; await browser.close(); console.log(JSON.stringify(out, null, 1));
})();
