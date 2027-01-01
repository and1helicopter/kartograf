// What is drawn can be found and removed, and documents keep their own history: lists of rivers, roads, cliffs,
// canyons and plots with a mark on the map; undo per world and region; regions opened from one another, restored
// after deletion, carrying cliffs, canyons and plots; the question before the grid is doubled; the map as a picture;
// an export with every region; a project opened straight from an export archive.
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
  const st = () => K(() => { const k = window.__kartograf, s = k.state(); return {name: s.name, kind: s.kind, N: s.N, rivers: s.rivers, roads: s.roads, cliffs: s.cliffs, plots: s.plots, canyons: k.canyonCourses().length, regions: k.regions().length, undo: k.undoN()}; });
  const rows = () => K(() => [...document.querySelectorAll('#toolBody .olist .row')].map(r => (r.querySelector('.oname') || r.querySelector('input')).value || r.textContent.replace('✕', '').trim()));
  const toastText = () => K(() => document.getElementById('toast').textContent);
  await page.goto(require('url').pathToFileURL(require('path').join(dir, 'test.html')).href); await page.waitForTimeout(1500);
  await K(() => { document.getElementById('banner').hidden = true; });
  await ui.openNewWorld(page); await page.click('[data-tpl="plain"]'); await page.fill('#newName', 'Мир'); await page.click('#newCreate'); await page.waitForTimeout(600);
  await K(() => { const k = window.__kartograf, sq = (x, y, d) => [[x, y], [x + d, y], [x + d, y + d], [x, y + d]]; k.world().manual = true;
    k.lineTool('river', [[120, 120], [180, 170], [240, 200]]); k.lineTool('cliff', [[100, 300], [160, 320], [220, 300]]); k.lineTool('canyon', [[280, 120], [340, 160], [400, 150]], {canyonRiver: false});
    k.lineTool('road', [[300, 320], [340, 350], [380, 400]]); k.lineTool('plot', sq(260, 240, 40)); });

  // the lists: a row per object, the pointer on a row marks the object on the map, ✕ removes it, Ctrl+Z brings it back
  await page.keyboard.press('v'); await ui.openProps(page); await page.waitForTimeout(150);
  const rv = await rows(); await page.hover('#toolBody .olist .row'); await page.waitForTimeout(150);
  const hl1 = await K(() => window.__kartograf.hl()); await page.locator('#stage').screenshot({path: `${dir}/objects_mark.png`}); await page.locator('#props').screenshot({path: `${dir}/objects_list.png`});
  await page.mouse.move(700, 500); await page.waitForTimeout(100);
  check('riverList', rv.length === 1 && /^Река 1 · /.test(rv[0]) && hl1 === 'river:0' && (await K(() => window.__kartograf.hl())) === null, {rv, hl1});
  await page.click('#toolBody .olist [data-odel]'); await page.waitForTimeout(150); const noRiver = (await st()).rivers;
  await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
  check('listDeleteUndo', noRiver === 0 && (await st()).rivers === 1, noRiver);
  await page.keyboard.press('c'); await page.waitForTimeout(100); const cl = await rows();
  await page.keyboard.press('k'); await page.waitForTimeout(100); const cn = await rows();
  await page.keyboard.press('d'); await page.waitForTimeout(100); const rd = await rows();
  await page.keyboard.press('p'); await page.waitForTimeout(100); await page.fill('#toolBody [data-pname]', 'Рыночная площадь');
  check('otherLists', /^Обрыв 1 · /.test(cl[0]) && /^Каньон 1 · глубина /.test(cn[0]) && /^Дорога 1 · /.test(rd[0]) && (await K(() => window.__kartograf.world().plots[0].name)) === 'Рыночная площадь', {cl, cn, rd});

  // undo: the world and a region each keep their own history
  await K(() => document.activeElement.blur()); // the name field must not swallow the tool key
  await page.keyboard.press('r'); const tRaise = await K(() => window.__kartograf.tool()); const [sx, sy] = await K(() => window.__kartograf.screenOf(100, 430)); await page.mouse.click(sx, sy); await page.waitForTimeout(300);
  const uWorld = (await st()).undo;
  await K(() => { window.__kartograf.createRegion({x: 40, y: 40, size: 430}, 'Первый', 512, 0); }); await page.waitForTimeout(500);
  let s = await st(); const r1 = s;
  check('regionCarries', s.kind === 'region' && s.name === 'Первый' && s.cliffs === 1 && s.canyons === 1 && s.plots === 1 && s.rivers === 1 && s.roads === 1, s);
  const [rx, ry] = await K(() => window.__kartograf.screenOf(256, 256)); await page.mouse.click(rx, ry); await page.waitForTimeout(300);
  const uRegion = (await st()).undo;
  await page.click('#backWorld'); await page.waitForTimeout(300); const uBack = (await st()).undo;
  await page.keyboard.press('Control+z'); await page.waitForTimeout(200); const uAfter = (await st()).undo;
  check('undoPerDocument', tRaise === 'raise' && uWorld >= 1 && r1.undo === 0 && uRegion === 1 && uBack === uWorld && uAfter === uWorld - 1, {uWorld, inRegion: r1.undo, uRegion, uBack, uAfter});

  // regions: opened from one another, a deleted one comes back
  await K(() => { window.__kartograf.createRegion({x: 200, y: 200, size: 200}, 'Второй', 512, 0); }); await page.waitForTimeout(500);
  await ui.openPlaces(page);
  const list1 = await K(() => [...document.querySelectorAll('#placeList .arearow')].map(e => [e.querySelector('.treename').textContent, e.classList.contains('opendoc')]));
  await page.click('#placeList .arearow:has-text("Первый") [data-open]'); await page.waitForTimeout(400); s = await st();
  check('regionToRegion', JSON.stringify(list1) === JSON.stringify([['Мир', false], ['Первый', false], ['Второй', true]]) && s.name === 'Первый' && s.undo === 1, {list1, s});
  await ui.openPlaces(page); await page.click('#placeList .arearow:has-text("Второй") .treename', {button: 'right'}); await ui.chooseItem(page, 'Удалить регион'); await page.waitForSelector('#placeList .reg.gone', {timeout: 10000}); const afterDel = (await st()).regions; const gone = await page.isVisible('#placeList .reg.gone');
  await page.locator('#places').screenshot({path: `${dir}/objects_regions.png`});
  await page.click('#placeList [data-back]'); await page.waitForTimeout(200);
  check('regionRestored', afterDel === 1 && gone && (await st()).regions === 2 && !(await page.isVisible('#placeList .reg.gone')), afterDel);

  // the grid is doubled only after a question; canyon lines and region frames follow the new grid
  await page.click('#backWorld'); await page.waitForTimeout(300);
  const c0 = await K(() => window.__kartograf.canyonCourses()[0][0]); const rect0 = await K(() => window.__kartograf.regions()[0].rect.size);
  await ui.openPlaces(page); await ui.openProject(page); await page.click('#upBtn'); await page.waitForTimeout(200);
  const asked = await K(() => !document.getElementById('askModal').hidden && document.getElementById('askTitle').textContent);
  await page.locator('#askModal .dialog').screenshot({path: `${dir}/objects_double.png`});
  await page.click('#askCancel'); await page.waitForTimeout(200); const nKept = (await st()).N;
  await page.click('#upBtn'); await page.click('#askGo'); await page.waitForFunction(() => window.__kartograf.N() === 1024, null, {timeout: 180000}); await page.waitForTimeout(400);
  await page.click('#closeProject');
  const c1 = await K(() => window.__kartograf.canyonCourses()[0][0]); const rect1 = await K(() => window.__kartograf.regions()[0].rect.size);
  check('doubleGrid', asked === 'Удвоить сетку?' && nKept === 512 && Math.abs(c1[0] - c0[0] * 2) < 1e-6 && rect1 === rect0 * 2 && (await st()).undo === 0, {asked, nKept, c0, c1, rect0, rect1});

  // the map as a picture
  await page.click('#exportBtn'); await page.waitForTimeout(300);
  const regionsOffered = await page.isVisible('#exRegionsRow').catch(() => false);
  const [png] = await Promise.all([page.waitForEvent('download', {timeout: 30000}), page.click('#exPng').then(() => page.click('#imageSave'))]);
  await page.click('#exportBtn');
  await page.waitForTimeout(300);
  const pngSize = require('fs').statSync(await png.path()).size;
  check('picture', /_map\.png$/.test(png.suggestedFilename()) && pngSize > 20000, [png.suggestedFilename(), pngSize]);
  await K(() => { document.querySelectorAll('#exportModal details').forEach(d => d.open = true); }); await page.waitForTimeout(100);
  check('regionsOption', await page.isVisible('#exRegions'), regionsOffered); await page.keyboard.press('Escape');

  // an export with every region, and the project opened straight from that archive
  const ex = await K(async () => { const k = window.__kartograf; const o = await k.buildExport({engine: true, glb: false, td: false, project: true, mu: false, res: 513, model: 30, cells: 5, snr: '1,1,1,1,1', hires: false, tileRes: 1025, tiles: 1, regions: true, importer: true});
    const b64 = await new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result.split(',')[1]); r.readAsDataURL(o.blob); });
    return {names: o.names, b64, back: k.state().kind, id: k.world().id, savedId: JSON.parse(JSON.stringify(k.serializeProject())).world.id}; });
  const rdirs = [...new Set(ex.names.filter(n => n.startsWith('regions/')).map(n => n.split('/')[1]))];
  check('exportRegions', rdirs.length === 2 && ex.names.includes(`regions/${rdirs[0]}/engine/world.json`) && ex.names.includes(`regions/${rdirs[0]}/README.md`) && ex.names.some(n => /^[^/]+\.kartograf\.json$/.test(n)) && ex.back === 'world', {rdirs, files: ex.names.length});
  // the archive carries the Unity importer once, at its root; the map has a short id that the project file keeps
  const PKG = 'Kartograf_Unity_Importer.unitypackage';
  check('importerInArchive', ex.names.filter(n => n.endsWith(PKG)).join('|') === PKG && /^[a-z0-9]{4,8}$/.test(ex.id) && ex.savedId === ex.id, {pkg: ex.names.filter(n => n.endsWith(PKG)), id: ex.id, savedId: ex.savedId});
  await page.click('#exportBtn'); await page.waitForTimeout(300);
  const impOn = await K(() => document.getElementById('exImporter').checked);
  const [pkg] = await Promise.all([page.waitForEvent('download', {timeout: 30000}), page.click('#exImpGet')]);
  const head = require('fs').readFileSync(await pkg.path()).subarray(0, 2);
  check('importerDownload', impOn && pkg.suggestedFilename() === PKG && head[0] === 0x1f && head[1] === 0x8b, [impOn, pkg.suggestedFilename(), [...head]]);
  await page.keyboard.press('Escape');
  await page.fill('#mapName', 'Мир после экспорта'); await page.waitForTimeout(200);
  await page.setInputFiles('#openFile', {name: 'world.zip', mimeType: 'application/zip', buffer: Buffer.from(ex.b64, 'base64')}); await page.waitForTimeout(800);
  if (await page.isVisible('#askModal')) await page.click('#askGo'); await page.waitForTimeout(1200);
  s = await st(); check('openArchive', s.name === 'Мир' && s.regions === 2 && s.N === 1024 && (await toastText()) === 'Проект открыт', {s, toast: await toastText()});
  // an archive without a project says so and changes nothing
  const bare = await K(async () => { const o = await window.__kartograf.buildExport({engine: false, glb: false, td: false, project: false, mu: true, res: 513, model: 30, cells: 5, snr: '1,1,1,1,1', hires: false, tileRes: 1025, tiles: 1});
    return new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result.split(',')[1]); r.readAsDataURL(o.blob); }); });
  await page.setInputFiles('#openFile', {name: 'bare.zip', mimeType: 'application/zip', buffer: Buffer.from(bare, 'base64')}); await page.waitForTimeout(800);
  check('archiveNoProject', /В архиве нет файла проекта/.test(await toastText()) && !(await page.isVisible('#askModal')) && (await st()).name === 'Мир', await toastText());

  console.log(JSON.stringify(Object.assign(out, {errors}), null, 1));
  await browser.close();
})();
