// A simpler screen: the tool rail with names and groups, folded fine settings, the «after the stroke» block, the
// first-run banner, the new-map and export dialogs, progress with a stop button, zoom keys, pinch, lowering in 3D.
const { chromium } = require('playwright');
const ui = require('../ui');
(async () => {
  const dir = process.argv[2], threeLocal = process.argv[3];
  const browser = await chromium.launch({args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
  const errors = [], out = {};
  const check = (name, ok, got) => { out[name] = got; if (!ok) errors.push(`${name}: ${JSON.stringify(got)}`); };
  const open = async (opts) => {
    const page = await browser.newPage(Object.assign({viewport: {width: 1400, height: 880}}, opts));
    await page.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', r => r.fulfill({path: threeLocal, contentType: 'application/javascript'}));
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    await page.goto(require('url').pathToFileURL(require('path').join(dir, 'test.html')).href); await page.waitForTimeout(1500);
    return page;
  };
  const page = await open({locale: 'ru-RU', hasTouch: true});
  const K = (f, a) => page.evaluate(f, a);
  const vis = (sel) => page.isVisible(sel);
  const toastText = () => K(() => document.getElementById('toast').textContent);

  // first run: Russian, the example, and three ways to start
  check('firstRun', !(await vis('#banner')) && await vis('#newBtn') && await vis('#vSketch') && await vis('#helpBtn'), await K(() => document.documentElement.lang));
  await page.screenshot({path: `${dir}/simple_first.png`});
  await page.click('#newBtn'); await page.click('[data-tpl=sketch]'); await page.waitForTimeout(200);
  check('welcomeSketch', await vis('#newModal') && !(await vis('#banner')) && await K(() => document.querySelector('[data-tpl="sketch"]').getAttribute('aria-pressed') === 'true'), true);
  check('newFolded', !(await vis('#newSize')) && await vis('#newKm') && await vis('#newName'), await K(() => [...document.querySelectorAll('#tplOpts .optcap')].map(e => e.textContent)));
  await page.click('[data-tpl="continent"]'); await page.locator('#newModal .dialog').screenshot({path: `${dir}/simple_new.png`});
  await page.keyboard.press('Escape');

  // the launcher: groups, names, tips, and it fits without scrolling
  await ui.openLauncher(page);
  const rail = await K(() => { const r = document.getElementById('launcher'); return {caps: [...r.querySelectorAll('h3')].map(e => e.textContent), names: [...r.querySelectorAll('[data-group="relief"] .tool .n')].map(e => e.textContent), fits: r.scrollHeight <= r.clientHeight + 1, tips: [...r.querySelectorAll('.tool')].every(b => b.title.length > 15)}; });
  await ui.closeLauncher(page);
  check('launcher', rail.caps.join('|') === 'Рельеф|Вода|Биомы|Объекты|Регионы' && rail.names.join('|') === 'Местность|Высота|Сгладить|Выровнять|Вершина|Хребет|Скала|Неровность|Эрозия|Террасы|Обрыв|Каньон' && rail.fits && rail.tips, rail);

  // a tool panel: one line on what the tool does, fine settings folded, and the fold remembers its state
  await page.keyboard.press('k'); await ui.openInspector(page); await page.waitForTimeout(150);
  check('canyonPanel', (await K(() => document.querySelector('#toolBody .what').textContent)).length > 20 && await vis('#kD') && await vis('#kT') && await vis('#kR') && !(await vis('#kF')), await K(() => document.querySelector('#toolBody .what').textContent));
  await page.locator('.inspector').screenshot({path: `${dir}/simple_canyon.png`});
  await page.click('#toolBody details[data-more="canyon"] > summary'); await page.waitForTimeout(100);
  await page.keyboard.press('c'); await page.keyboard.press('k'); await page.waitForTimeout(150);
  check('foldRemembered', await vis('#kF') && await vis('#kS'), true);
  // a long explanation folds to three lines
  const more = page.locator('#toolBody .linkbtn').first();
  const t1 = await more.textContent(); await more.click(); const t2 = await more.textContent();
  check('hintFold', t1 === 'Подробнее' && t2 === 'Свернуть', [t1, t2]);

  // after the stroke: one block; manual mode shows on the map
  const st = () => K(() => document.querySelector('#toolBody details[data-more="after"] .st').textContent);
  const s1 = await st(); await page.click('#toolBody details[data-more="after"] > summary'); await page.check('#manU'); await page.waitForTimeout(150);
  check('manualMark', s1 === 'авто-эрозия' && (await st()) === 'ручной режим' && await vis('#hudManual') && await K(() => document.getElementById('aE').disabled), [s1, await st()]);
  await page.locator('.inspector').screenshot({path: `${dir}/simple_after.png`});

  // vegetation: the per-biome table has headers and is folded
  await page.keyboard.press('a'); await ui.openInspector(page); await page.waitForTimeout(150);
  const vegSeen = [await vis('#vgDen'), await vis('[data-vbh]'), await vis('#vgS0'), await K(() => window.__kartograf.tool())];
  check('vegPanel', vegSeen[0] && !vegSeen[1] && !vegSeen[2], vegSeen);
  await page.click('#toolBody details[data-more="vegbio"] > summary'); await page.waitForTimeout(100);
  check('vegHeaders', await vis('.vbhead'), await K(() => document.querySelector('.vbhead').textContent));
  await page.locator('.inspector').screenshot({path: `${dir}/simple_veg.png`});

  // the look of the interface: a theme changes the tokens, the choice survives a reload, the mode can be forced
  const look = () => K(() => { const cs = getComputedStyle(document.documentElement), b = getComputedStyle(document.body); return {ui: document.documentElement.dataset.ui, theme: document.documentElement.dataset.theme || '', accent: cs.getPropertyValue('--accent').trim(), font: b.fontFamily.split(',')[0].replace(/"/g, ''), bg: b.backgroundColor}; });
  const l0 = await look();
  await page.click('#setBtn'); await page.waitForTimeout(200); const cards = await K(() => [...document.querySelectorAll('#uiCards .uicard')].map(c => c.dataset.ui));
  await page.selectOption('#setMode', 'light'); await page.click('#uiCards [data-ui="parchment"]'); await page.waitForTimeout(200); const l1 = await look();
  await page.selectOption('#setMode', 'dark'); await page.waitForTimeout(200); const l2 = await look();
  await page.locator('#setModal .dialog').screenshot({path: `${dir}/simple_look.png`});
  await page.keyboard.press('Escape'); await page.reload(); await page.waitForTimeout(1500); const l3 = await look();
  check('interfaceLook', cards.join('|') === 'graphite|classic|parchment|fresh' && l0.ui === 'graphite' && l0.font === 'Segoe UI' && l0.theme === 'dark' && l1.ui === 'parchment' && l1.accent !== l0.accent && l1.font === 'PT Sans' && l2.theme === 'dark' && l2.bg !== l1.bg && l3.ui === 'parchment' && l3.theme === 'dark', {l0, l1, l2, l3});
  await K(() => { window.__kartograf.setUi('graphite', 'auto'); localStorage.removeItem('kartograf.ui'); localStorage.removeItem('kartograf.mode'); document.getElementById('banner').hidden = true; });
  // fields share one look, and a toggle button shows that it is pressed
  await page.keyboard.press('f'); await page.waitForTimeout(150);
  const fieldLook = await K(() => { const f = document.getElementById('fH'), cs = getComputedStyle(f), b = document.getElementById('fPick'); b.click(); const on = getComputedStyle(b).borderTopColor; b.click(); const off = getComputedStyle(b).borderTopColor;
    return {inline: f.getAttribute('style'), radius: cs.borderTopLeftRadius, border: cs.borderTopColor, on, off}; });
  check('fieldsAndPressed', fieldLook.inline === null && fieldLook.radius === '5px' && fieldLook.on !== fieldLook.off, fieldLook);

  // zoom keys
  await page.keyboard.press('0'); // the theme changed the panel sizes above: start from a fresh fit
  const z0 = await K(() => window.__kartograf.zoom()); await page.keyboard.press('+'); const z1 = await K(() => window.__kartograf.zoom());
  await page.keyboard.press('-'); await page.keyboard.press('-'); const z2 = await K(() => window.__kartograf.zoom()); await page.keyboard.press('0'); const z3 = await K(() => window.__kartograf.zoom());
  check('zoomKeys', z1 > z0 * 1.2 && z2 < z0 && Math.abs(z3 - z0) < 1e-6, [z0, z1, z2, z3]);

  // two fingers: the first finger's dab is taken back, then the pinch zooms
  await page.keyboard.press('r'); await page.waitForTimeout(100);
  const [fx, fy] = await K(() => window.__kartograf.screenOf(256, 256)); const u0 = await K(() => window.__kartograf.undoN()), e0 = await K(() => window.__kartograf.elevAt(256, 256));
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: pts.map((p, id) => ({x: p[0], y: p[1], id}))});
  await touch('touchStart', [[fx, fy]]); await page.waitForTimeout(120);
  const eDab = await K(() => window.__kartograf.elevAt(256, 256));
  await touch('touchStart', [[fx, fy], [fx + 60, fy]]); await page.waitForTimeout(60);
  for (let k = 1; k <= 6; k++) { await touch('touchMove', [[fx - 10 * k, fy], [fx + 60 + 10 * k, fy]]); await page.waitForTimeout(20); }
  await touch('touchEnd', []); await page.waitForTimeout(200);
  const z4 = await K(() => window.__kartograf.zoom()), e1 = await K(() => window.__kartograf.elevAt(256, 256)), u1 = await K(() => window.__kartograf.undoN());
  check('pinch', eDab !== e0 && e1 === e0 && u1 === u0 && z4 > z3 * 2, {eDab, e0, e1, u0, u1, z3, z4});
  await page.keyboard.press('0');

  // Studio docks the tools and the settings beside the map, and the same button brings the map back
  await ui.openInspector(page); await page.click('#studioPin'); await page.waitForTimeout(150);
  const sides = await K(() => ({tools: document.getElementById('palette').getBoundingClientRect().right, stage: document.getElementById('stage').getBoundingClientRect().toJSON(), settings: document.getElementById('inspector').getBoundingClientRect().left, caps: [...document.querySelectorAll('#palette h3')].map(e => e.textContent)}));
  check('studioPinned', sides.tools > 150 && Math.abs(sides.stage.left - sides.tools) <= 1 && Math.abs(sides.stage.right - sides.settings) <= 1 && await vis('#palette [data-tool="raise"] .n') && sides.caps.join('|') === 'Рельеф|Вода|Биомы|Объекты|Регионы', sides);
  await page.screenshot({path: `${dir}/simple_studio.png`});
  await page.click('#studioPin'); await page.waitForTimeout(150);
  check('studioUnpinned', !(await vis('#palette')) && !(await vis('#inspector')) && await K(() => document.getElementById('stage').getBoundingClientRect().width === innerWidth), true);

  // erosion of the whole map: a bar, and stopping brings the relief back
  await page.keyboard.press('w'); await ui.openInspector(page); await page.waitForTimeout(100);
  const sample = () => K(() => { const k = window.__kartograf; let s = 0; for (let y = 16; y < 512; y += 32) for (let x = 16; x < 512; x += 32) s += k.elevAt(x, y); return s; });
  // the strongest rain makes the run long enough to be stopped; the button is pressed from inside the page, as the
  // erosion holds the page between its steps
  const sum0 = await sample(); await K(() => { window.__kartograf.ero().strength = 3; }); await page.click('#eAll'); await page.waitForSelector('#busy:not([hidden])', {timeout: 5000});
  await page.locator('#stage').screenshot({path: `${dir}/simple_busy.png`});
  const barW = await K(() => document.getElementById('busyBar').style.width);
  await page.waitForFunction(() => { const b = document.getElementById('busyStop'); if (document.getElementById('busy').hidden || b.hidden) return false; b.click(); return true; }, null, {timeout: 20000, polling: 50}); await page.waitForSelector('#busy', {state: 'hidden', timeout: 20000}); await page.waitForTimeout(200);
  check('erosionStop', /%$/.test(barW) && (await sample()) === sum0 && /остановлена/.test(await toastText()), {barW, toast: await toastText()});
  await K(() => { window.__kartograf.ero().strength = 1; });

  // a generated example can be stopped too: the open map stays
  const name0 = await K(() => window.__kartograf.state().name);
  await page.click('#newBtn'); await page.click('[data-tpl="rings"]'); await page.click('#newCreate');
  if (await vis('#askModal')) await page.click('#askGo');
  // the button is pressed from inside the page: the generator holds the page for long steps
  await page.waitForFunction(() => { const b = document.getElementById('busyStop'); if (document.getElementById('busy').hidden || b.hidden) return false; b.click(); return true; }, null, {timeout: 30000, polling: 50}); await page.waitForSelector('#busy', {state: 'hidden', timeout: 30000}); await page.waitForTimeout(200);
  check('genStop', (await K(() => window.__kartograf.state().name)) === name0 && (await toastText()) === 'Остановлено. Карта осталась как была.', [name0, await toastText()]);

  // export: the engine package on top, the rest folded; Terrain Diffusion is off; strictness is five sliders
  await page.click('#exportBtn'); await page.waitForTimeout(300);
  check('exportFolded', await vis('#exEngine') && await vis('#exHi') && !(await vis('#exRes')) && !(await vis('#exTD')) && !(await K(() => document.getElementById('exTD').checked)), true);
  await page.locator('#exportModal .dialog').screenshot({path: `${dir}/simple_export.png`});
  await page.click('#exMore > summary'); await page.check('#exTD'); await page.waitForTimeout(100);
  await K(() => { const el = document.getElementById('exSnr1'); el.value = '2'; el.dispatchEvent(new Event('input', {bubbles: true})); });
  check('strictness', (await K(() => document.getElementById('exSnr').value)) === '1.0,2.0,1.0,0.5,1.0' && (await K(() => document.querySelectorAll('#exSnrRows input[type=range]').length)) === 5, await K(() => document.getElementById('exSnr').value));
  await page.locator('#exportModal .dialog').screenshot({path: `${dir}/simple_export_more.png`});
  await page.keyboard.press('Escape');

  // 3D editing: Ctrl lowers. Manual mode is still on, so the heights are exactly what the brush made.
  await page.keyboard.press('r'); await page.click('#v3d'); await page.waitForFunction(() => document.getElementById('load3d').hidden && !document.getElementById('view3d').hidden, null, {timeout: 60000}); await page.waitForTimeout(600);
  await ui.closeInspector(page); await page.click('#v3Edit'); const [px, py] = await K(() => window.__kartograf.project3D(300, 300)); const a0 = await K(() => window.__kartograf.elevAt(300, 300));
  await page.mouse.move(px, py); await page.mouse.down(); await page.waitForTimeout(80); await page.mouse.up(); await page.waitForTimeout(400);
  const a1 = await K(() => window.__kartograf.elevAt(300, 300));
  const [qx, qy] = await K(() => window.__kartograf.project3D(300, 300));
  await page.keyboard.down('Control'); await page.mouse.move(qx, qy); await page.mouse.down(); await page.waitForTimeout(80); await page.mouse.up(); await page.keyboard.up('Control'); await page.waitForTimeout(400);
  const a2 = await K(() => window.__kartograf.elevAt(300, 300));
  check('lower3D', a1 > a0 + 0.5 && a2 < a1 - 0.5, [a0, a1, a2]);
  await page.close();

  // a browser without Russian in its languages starts in English
  const en = await open({locale: 'en-US'});
  const enInfo = await en.evaluate(() => ({lang: document.documentElement.lang, first: document.querySelector('#launcherTools .tool .n').textContent, cap: document.querySelector('#launcherTools h3').textContent, banner: document.getElementById('bannerText').textContent.slice(0, 30),
    cyr: [...document.querySelectorAll('#launcher *, #dock *, #inspector *, #toolBody *, #bannerActs button')].flatMap(e => [e.title || '', ...[...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent)]).filter(s => /[А-Яа-яЁё]/.test(s))}));
  check('english', enInfo.lang === 'en' && enInfo.first === 'Terrain' && enInfo.cap === 'Relief' && !enInfo.cyr.length, enInfo);
  await en.screenshot({path: `${dir}/simple_en.png`});

  console.log(JSON.stringify(Object.assign(out, {errors}), null, 1));
  await browser.close();
})();
