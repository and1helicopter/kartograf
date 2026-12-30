// Nothing is lost by accident: shortcuts on a non-Latin layout, the save mark, the question before a map is
// replaced, the way back to the replaced map, deleting a canyon, a picture that fails to load.
const { chromium } = require('playwright');
const ui = require('../ui');
(async () => {
  const dir = process.argv[2], threeLocal = process.argv[3];
  const browser = await chromium.launch({args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
  const page = await browser.newPage({locale: 'ru-RU', viewport: {width: 1400, height: 880}, acceptDownloads: true});
  await page.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', r => r.fulfill({path: threeLocal, contentType: 'application/javascript'}));
  const errors = [], out = {}; page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  const check = (name, ok, got) => { out[name] = got; if (!ok) errors.push(`${name}: ${JSON.stringify(got)}`); };
  const K = (f, a) => page.evaluate(f, a);
  // a key press as a Russian layout sends it: the typed character is Cyrillic, the physical key is the same
  const ruKey = (key, code, mods) => K(([key, code, mods]) => { window.dispatchEvent(new KeyboardEvent('keydown', Object.assign({key, code, bubbles: true, cancelable: true}, mods || {}))); }, [key, code, mods]);
  const info = () => K(() => { const k = window.__kartograf, textOf = id => { const m = document.getElementById(id); return m.hidden ? null : m.textContent; }; return Object.assign({mark: textOf('saveState'), copy: textOf('fileState'), name: k.state().name, N: k.N(), tool: k.tool(), ask: !document.getElementById('askModal').hidden, toast: document.getElementById('toast').textContent}, k.saveInfo()); });
  const scr = (x, y) => K(([x, y]) => window.__kartograf.screenOf(x, y), [x, y]);
  await page.goto(require('url').pathToFileURL(require('path').join(dir, 'test.html')).href); await page.waitForTimeout(1500);

  let s = await info(); check('fresh', s.mark === null && s.copy === null && s.dirty === false, s);

  // shortcuts on the Russian layout
  await ruKey('к', 'KeyR'); s = await info(); check('ruKeyR', s.tool === 'raise', s.tool);
  await ruKey('и', 'KeyB'); s = await info(); check('ruKeyB', s.tool === 'terrain', s.tool);
  const b0 = await K(() => window.__kartograf.brush().size); await ruKey('ъ', 'BracketRight'); const b1 = await K(() => window.__kartograf.brush().size);
  check('ruBracket', b1 === b0 + 4, [b0, b1]);
  await page.keyboard.press('r'); s = await info(); check('latinKey', s.tool === 'raise', s.tool);

  // a stroke, then Ctrl+Z as the Russian layout sends it
  const h0 = await K(() => window.__kartograf.elevAt(256, 256)); const [sx, sy] = await scr(256, 256);
  await page.mouse.move(sx, sy); await page.mouse.down(); await page.waitForTimeout(250); await page.mouse.up(); await page.waitForTimeout(2600);
  const h1 = await K(() => window.__kartograf.elevAt(256, 256));
  s = await info(); check('markSaved', s.mark === 'Изменён' && /^Есть копия/.test(s.copy) && s.state === 'saved' && s.dirty === true, s);
  await ruKey('я', 'KeyZ', {ctrlKey: true}); await page.waitForTimeout(300);
  const h2 = await K(() => window.__kartograf.elevAt(256, 256));
  check('ruUndo', Math.abs(h1 - h0) > 1 && Math.abs(h2 - h0) < 0.01, [h0, h1, h2]);
  await page.locator('.strip').screenshot({path: `${dir}/safety_strip.png`});

  // Ctrl+S asks for a place; a download is a request, and the map counts as saved after the person has seen the file
  await ruKey('ы', 'KeyS', {ctrlKey: true});
  const [dl] = await Promise.all([page.waitForEvent('download', {timeout: 15000}), page.click('#saveWays [data-way="download"]')]);
  await page.waitForTimeout(300);
  s = await info();
  check('ctrlS', /\.kartograf\.json$/.test(dl.suggestedFilename()) && s.mark === 'Скачивание запущено' && s.dirty === true, [dl.suggestedFilename(), s]);
  await page.click('#saveState');
  await page.click('text="Файл на месте"');
  await page.waitForTimeout(200);
  s = await info();
  check('fileArrived', s.mark === 'Сохранён' && s.dirty === false, s);

  // nothing unsaved: a new map is made without a question
  await ui.openNewWorld(page); await page.click('[data-tpl="plain"]'); await page.fill('#newName', 'Первая'); await page.click('#newCreate'); await page.waitForTimeout(600);
  s = await info(); check('newClean', s.name === 'Первая' && !s.ask && s.dirty === true, s);

  // a canyon is deleted with the delete tool
  await K(() => window.__kartograf.lineTool('canyon', [[120, 140], [220, 230], [330, 260]], {canyonRiver: false}));
  const course = (await K(() => window.__kartograf.canyonCourses()))[0] || [];
  await K(() => window.__kartograf.setTool('erase')); await page.waitForTimeout(250);
  await page.locator('#stage').screenshot({path: `${dir}/safety_canyon.png`});
  const mid = course[course.length >> 1] || [0, 0]; const [cx, cy] = await scr(mid[0], mid[1]); await page.mouse.click(cx, cy); await page.waitForTimeout(200);
  check('canyonDeleted', course.length > 1 && (await K(() => window.__kartograf.canyonCourses().length)) === 0, course.length);

  // every line and outline tool still makes its object (a guard against a tool silently doing nothing)
  const made = await K(() => { const k = window.__kartograf, sq = (x, y, d) => [[x, y], [x + d, y], [x + d, y + d], [x, y + d]];
    k.lineTool('cliff', [[100, 300], [160, 320], [220, 300]]); k.lineTool('canyon', [[60, 400], [140, 430], [220, 420]], {canyonRiver: false}); k.lineTool('plot', sq(300, 100, 40));
    k.lineTool('zone', sq(380, 100, 60)); k.lineTool('lake', sq(380, 300, 50)); k.lineTool('veg', sq(60, 60, 50)); k.lineTool('river', [[420, 420], [450, 450], [480, 470]]); k.lineTool('road', [[300, 420], [330, 440], [360, 470]]);
    const st = k.state(), w = k.world(); return {cliffs: st.cliffs, canyons: k.canyonCourses().length, plots: st.plots, zones: st.zones, lakes: k.lakeList().length, veg: w.vegZones.length, rivers: st.rivers, roads: st.roads}; });
  check('everyLineTool', Object.values(made).every(n => n === 1), made);

  // «Из картинки»: no file, then a file that is not a picture — the open map stays
  const hBefore = await K(() => window.__kartograf.elevAt(300, 300));
  await ui.openNewWorld(page); await page.click('[data-tpl="image"]'); await page.selectOption('#imgMode', 'height'); await page.click('#newCreate'); await page.waitForTimeout(200);
  s = await info(); check('imageNoFile', s.toast === 'Выберите картинку' && s.name === 'Первая' && !s.ask, s);
  await page.setInputFiles('#imgFile', {name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not a picture')}); await page.click('#newCreate'); await page.waitForTimeout(500);
  s = await info(); const hAfter = await K(() => window.__kartograf.elevAt(300, 300));
  check('imageBroken', s.toast === 'Не удалось прочитать картинку' && s.name === 'Первая' && !s.ask && hAfter === hBefore && s.N === 512, [s, hBefore, hAfter]);
  await page.keyboard.press('Escape');

  // unsaved edits: the editor asks first; «Отмена» keeps the map and the dialog
  await ui.openNewWorld(page); await page.click('[data-tpl="continent"]'); await page.fill('#newName', 'Вторая'); await page.click('#newCreate'); await page.waitForTimeout(300);
  s = await info(); check('asks', s.ask && s.name === 'Первая', s);
  await page.locator('#askModal .dialog').screenshot({path: `${dir}/safety_ask.png`});
  await page.click('#askCancel'); await page.waitForTimeout(200);
  s = await info(); check('askCancel', !s.ask && s.name === 'Первая' && await page.isVisible('#newModal'), s);
  await page.click('#newCreate'); await page.waitForTimeout(300); await page.click('#askGo'); await page.waitForTimeout(900);
  s = await info(); check('replaced', s.name === 'Вторая' && !s.ask, s);
  const second = await K(() => JSON.stringify(window.__kartograf.serializeProject()));

  // the replaced map comes back, and the two swap places
  const openRecovery = async () => {
    await ui.runFromMenu(page, 'file', 'keptMaps');
    await page.waitForTimeout(500);
  };
  const replaced = page.locator('#recoveryList .projrow', {hasText: 'Заменённая карта'});
  const keptNames = () => replaced.locator('b').first().waitFor({timeout: 2000}).then(() => replaced.evaluateAll(rows => rows.map(row => row.querySelector('b').textContent)), () => []);
  await openRecovery();
  check('prevOffered', (await keptNames())[0] === 'Первая', await keptNames());
  await page.locator('#projectsModal .dialog').screenshot({path: `${dir}/safety_new.png`});
  await replaced.first().locator('text="Подробнее"').click();
  await page.locator('.copydetails >> text="Открыть вместо текущего"').click();
  await page.waitForTimeout(300);
  if (await page.isVisible('#askModal')) await page.click('#askGo');
  await page.waitForTimeout(900);
  s = await info();
  check('prevBack', s.name === 'Первая' && s.toast === 'Проект открыт из копии', s);
  // the copy that was opened stays in the list, below the map that it has replaced
  await openRecovery();
  check('prevSwapped', (await keptNames()).join('|') === 'Вторая|Первая', await keptNames());
  // a kept map can be dropped from the list, after a question
  await replaced.first().locator('text="Подробнее"').click();
  await page.locator('.copydetails >> text="Удалить…"').click();
  await page.click('#askGo');
  await page.waitForTimeout(400);
  check('keptDropped', (await keptNames()).join('|') === 'Первая', await keptNames()); await page.keyboard.press('Escape');

  // the autosave survives a reload, mark included
  await page.waitForTimeout(1800); await page.reload(); await page.waitForTimeout(1800);
  s = await info(); check('reload', s.name === 'Первая' && s.mark === 'Изменён' && /^Есть копия/.test(s.copy) && s.dirty === true, s);

  // opening a file: a wrong one changes nothing, a good one asks first
  await page.setInputFiles('#openFile', {name: 'wrong.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"something-else"}')}); await page.waitForTimeout(400);
  s = await info(); check('openWrong', s.toast === 'Это не файл проекта Картографа' && s.name === 'Первая' && !s.ask, s);
  await page.setInputFiles('#openFile', {name: 'second.kartograf.json', mimeType: 'application/json', buffer: Buffer.from(second)}); await page.waitForTimeout(600);
  s = await info(); check('openAsks', s.ask && s.name === 'Первая', s);
  await page.click('#askGo'); await page.waitForTimeout(900);
  s = await info(); check('opened', s.name === 'Вторая' && s.dirty === false, s);

  // the browser refuses to store the map: the mark and a message say so
  await K(() => { IDBObjectStore.prototype.put = function(){ throw new DOMException('no space', 'QuotaExceededError'); }; });
  await page.fill('#mapName', 'Третья'); await page.waitForTimeout(1800);
  s = await info(); check('saveFailed', s.state === 'failed' && /^Новой копии нет, прежняя: |^Прежняя копия, /.test(s.copy) && /Не удалось записать копию для восстановления/.test(s.toast), s);
  await K(() => { document.getElementById('toast').textContent = ''; }); await page.fill('#mapName', 'Третья!'); await page.waitForTimeout(1800);
  s = await info(); check('saveFailedOnce', s.state === 'failed' && /^Новой копии нет, прежняя: |^Прежняя копия, /.test(s.copy) && s.toast === '', s);
  await K(() => window.__kartograf.setLang('en')); await page.waitForTimeout(300);
  s = await info(); check('markEn', /^No new copy, |^Earlier copy, /.test(s.copy), s.copy);
  await page.locator('.strip').screenshot({path: `${dir}/safety_strip_failed_en.png`});

  console.log(JSON.stringify(Object.assign(out, {errors}), null, 1));
  await browser.close();
})();
