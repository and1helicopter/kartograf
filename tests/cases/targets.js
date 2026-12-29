// Export targets: the target table and its presets, the selector in the export dialog, the numbers in
// world.json and the README of every target, the choice kept in the project file and the autosave, regions
// exported with the world's target, and the format document naming every top-level key of world.json.
const {chromium} = require('playwright');
const fs = require('fs');
const path = require('path');
const readZip = require('../read-zip');
const ui = require('../ui');
const {pathToFileURL} = require('url');

const FORMAT_DOC = path.join(__dirname, '..', '..', 'docs', 'FORMAT.md');
const TARGETS = ['unity', 'godot', 'unreal', 'generic'];
const WORLD_RES = {unity: 1025, godot: 1024, unreal: 1009, generic: 1025};
const REGION_RES = {
  unity: [513, 1025, 2049],
  godot: [512, 1024, 2048],
  unreal: [505, 1009, 2017],
  generic: [513, 1025, 2049],
};
const REGION_GRIDS = [512, 1024, 2048];
const PACKAGE = 'Kartograf_Unity_Importer.unitypackage';

const near = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));

async function openPage(dir, threeLocal, errors) {
  const browser = await chromium.launch({
    args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage({
    locale: 'ru-RU',
    viewport: {width: 1400, height: 880},
    acceptDownloads: true,
  });
  await page.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', (route) =>
    route.fulfill({path: threeLocal, contentType: 'application/javascript'}),
  );
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto(pathToFileURL(path.join(dir, 'test.html')).href);
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    document.getElementById('banner').hidden = true;
  });
  return {browser, page};
}

async function newPlainMap(page) {
  await ui.openNewWorld(page);
  await page.click('[data-tpl="plain"]');
  await page.fill('#newName', 'Мир');
  await page.click('#newCreate');
  await page.waitForTimeout(800);
}

// An export archive of the open map, read in node: {names, files}.
async function exportArchive(page, options) {
  const base64 = await page.evaluate(async (opt) => {
    const out = await window.__kartograf.buildExport(opt);
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.readAsDataURL(out.blob);
    });
  }, options);
  const files = readZip(Buffer.from(base64, 'base64'));
  return {names: Object.keys(files), files};
}

function exportOptions(target, resolution, extra = {}) {
  return {
    engine: true,
    glb: false,
    td: false,
    project: false,
    mu: false,
    res: resolution,
    hires: false,
    importer: true,
    target,
    ...extra,
  };
}

const worldJson = (archive, prefix = '') =>
  JSON.parse(archive.files[`${prefix}engine/world.json`].toString('utf8'));

async function checkTable(page, check) {
  const table = await page.evaluate(
    ({ids, grids}) => {
      const fns = window.__kartograf.exportTargetFns;
      const out = {};
      for (const id of ids) {
        const world = fns.exportTargetPreset(id, {isRegion: false, gridN: 512});
        out[id] = {
          world,
          regions: grids.map((n) => fns.exportTargetResolution(id, {isRegion: true, gridN: n})),
        };
      }
      const bad = ['x', 7, undefined, 'GODOT', '__proto__'].map(fns.normalizeExportTarget);
      return {out, bad, ids: window.__kartograf.exportTargets()};
    },
    {ids: TARGETS, grids: REGION_GRIDS},
  );
  const rows = TARGETS.map((id) => {
    const {world, regions} = table.out[id];
    const hiRes = {unity: 'auto', godot: 'disabled', unreal: 'disabled', generic: 'optional'}[id];
    const importer = id === 'unity';
    const ok =
      world.resolution === WORLD_RES[id] &&
      world.hiRes === hiRes &&
      world.importer === importer &&
      JSON.stringify(regions) === JSON.stringify(REGION_RES[id]);
    return ok;
  });
  check('targetTable', rows.every(Boolean) && table.bad.every((v) => v === 'unity'), table);
  check('targetHooks', JSON.stringify(table.ids) === JSON.stringify(TARGETS), table.ids);
}

const dialogState = (page) =>
  page.evaluate(() => {
    const byId = (id) => document.getElementById(id);
    return {
      target: document.querySelector('[name="exTarget"]:checked').value,
      options: document.querySelectorAll('[name="exTarget"]').length,
      res: byId('exRes').value,
      hi: byId('exHi').checked,
      hiDisabled: byId('exHi').disabled,
      importer: byId('exImporter').checked,
      importerShown: !byId('exImporter').closest('.row').hidden,
      hint: document.querySelector('[name="exTarget"]:checked').parentElement.querySelector('span')
        .textContent,
      firstControl: document.querySelector(
        '#exportModal select, #exportModal input, #exportModal button',
      ).name,
    };
  });

async function checkDialog(page, check) {
  await page.click('#exportBtn');
  await page.waitForTimeout(300);
  const unity = await dialogState(page);
  const states = {unity};
  for (const id of ['godot', 'unreal', 'generic', 'unity']) {
    await ui.chooseExportTarget(page, id);
    states[id] = await dialogState(page);
  }
  const hints = new Set(TARGETS.map((id) => states[id].hint));
  check(
    'dialogFirstControl',
    unity.firstControl === 'exTarget' && unity.options === 4 && unity.target === 'unity',
    unity,
  );
  check('dialogUnityDefaults', states.unity.res === '1025' && states.unity.importer, states.unity);
  for (const id of ['godot', 'unreal']) {
    const s = states[id];
    const ok = s.res === String(WORLD_RES[id]) && !s.hi && s.hiDisabled && !s.importer;
    check(`dialogPreset_${id}`, ok && !s.importerShown, s);
  }
  const generic = states.generic;
  check(
    'dialogPreset_generic',
    generic.res === '1025' && !generic.hi && !generic.hiDisabled && !generic.importer,
    generic,
  );
  check('dialogHints', hints.size === 4, [...hints]);
  const unityAgain = states.unity;
  check(
    'dialogBackToUnity',
    unityAgain.importer && unityAgain.importerShown && !unityAgain.hiDisabled,
    unityAgain,
  );
  await checkDialogMemory(page, check);
}

// What the dialog keeps across closing and opening, and what choosing a target again resets.
async function checkDialogMemory(page, check) {
  await ui.chooseExportTarget(page, 'godot');
  // the resolution lives in a folded block
  await page.evaluate(() => {
    document.getElementById('exMore').open = true;
  });
  await page.selectOption('#exRes', '2048');
  await page.keyboard.press('Escape');
  await page.click('#exportBtn');
  const kept = await dialogState(page);
  check('dialogKeepsHandChoice', kept.target === 'godot' && kept.res === '2048', kept);
  await ui.chooseExportTarget(page, 'godot');
  const reapplied = await dialogState(page);
  check('dialogReapplies', reapplied.res === '1024', reapplied);
  await ui.chooseExportTarget(page, 'generic');
  await page.keyboard.press('Escape');
  await page.click('#exportBtn');
  const genericAgain = await dialogState(page);
  check(
    'dialogGenericStaysOff',
    genericAgain.target === 'generic' && !genericAgain.hi,
    genericAgain,
  );
  await ui.chooseExportTarget(page, 'unity');
  await page.keyboard.press('Escape');
}

async function checkArchives(page, check) {
  const unity = await exportArchive(page, exportOptions('unity', 513));
  const unityWorld = worldJson(unity);
  const packages = unity.names.filter((n) => n.endsWith(PACKAGE));
  check(
    'archiveUnity',
    packages.length === 1 &&
      unityWorld.export_target === 'unity' &&
      !unityWorld.targets &&
      Boolean(unityWorld.unity),
    {packages, keys: Object.keys(unityWorld)},
  );
  const unityReadme = unity.files['README.md'].toString('utf8');
  const keepsUnity =
    unityReadme.includes('## Unity') && !/Unreal|Поставьте аддон/.test(unityReadme);
  check('readmeUnity', keepsUnity, unityReadme.slice(0, 80));
  for (const id of ['godot', 'unreal']) {
    const archive = await exportArchive(page, exportOptions(id, WORLD_RES[id]));
    const world = worldJson(archive);
    const block = world.targets && world.targets[id];
    const noPackage = !archive.names.some((n) => n.endsWith('.unitypackage'));
    check(`archive_${id}`, noPackage && world.export_target === id && Boolean(world.unity), {
      names: archive.names.length,
      target: world.export_target,
    });
    check(`block_${id}`, Boolean(block) && blockMatches(id, block, world), block);
  }
  const generic = worldJson(await exportArchive(page, exportOptions('generic', 1025)));
  check(
    'archive_generic',
    generic.export_target === 'generic' && !generic.targets,
    generic.targets,
  );
}

// The block recomputed from the heightmap facts of the same world.json.
function blockMatches(id, block, world) {
  const {min_height_m: lo, max_height_m: hi, resolution} = world.heightmap;
  const spacing = world.world.width_m / (resolution - 1);
  if (block.schema !== 1 || block.resolution !== resolution) return false;
  if (id === 'godot') {
    return (
      block.r16_height_range_m[0] === lo &&
      block.r16_height_range_m[1] === hi &&
      block.r16_size[0] === resolution &&
      block.import_scale === 1 &&
      block.import_offset_m === 0 &&
      near(block.vertex_spacing_m, spacing)
    );
  }
  return (
    near(block.scale_xy_cm, 100 * spacing) &&
    near(block.scale_z, (100 * (hi - lo)) / 512) &&
    near(block.location_z_cm, (100 * (lo + hi)) / 2)
  );
}

// A README section names the target, carries its computed numbers and says that no import was run.
function readmeOk(id, lang, text, block) {
  if (text.includes('## Unity')) return false;
  if (id === 'generic') return /docs\/FORMAT\.md/.test(text);
  const heading = {godot: 'Godot (Terrain3D)', unreal: 'Unreal Engine (Landscape)'}[id];
  const number = id === 'godot' ? block.godot.vertex_spacing_m : block.unreal.scale_z;
  const marker = lang === 'ru' ? 'не запускался' : 'was not run here';
  const steps =
    lang === 'ru' ? 'Поставьте аддон|Режим Landscape' : 'Install the Terrain3D|Landscape mode';
  return (
    text.includes(heading) &&
    text.includes(String(number)) &&
    text.includes(marker) &&
    new RegExp(steps).test(text)
  );
}

async function checkReadmes(page, check) {
  for (const lang of ['ru', 'en']) {
    await page.evaluate((l) => window.__kartograf.setLang(l), lang);
    for (const id of ['godot', 'unreal', 'generic']) {
      const archive = await exportArchive(page, exportOptions(id, WORLD_RES[id]));
      const text = archive.files['README.md'].toString('utf8');
      check(
        `readme_${id}_${lang}`,
        readmeOk(id, lang, text, worldJson(archive).targets),
        text.length,
      );
    }
  }
  await page.evaluate(() => window.__kartograf.setLang('ru'));
}

async function checkPersistence(page, check) {
  await page.evaluate(() => window.__kartograf.setExportTarget('godot'));
  const round = await page.evaluate(() => {
    const k = window.__kartograf;
    const plain = JSON.parse(JSON.stringify(k.serializeProject()));
    const kept = k.parseProject(plain).world.exportTarget;
    delete plain.world.exportTarget;
    const old = k.parseProject(plain).world.exportTarget;
    plain.world.exportTarget = 'bogus';
    return {kept, old, bogus: k.parseProject(plain).world.exportTarget};
  });
  check('projectRoundTrip', round.kept === 'godot' && round.old === 'unity', round);
  check('projectBogusTarget', round.bogus === 'unity', round);
  await page.waitForFunction(() => window.__kartograf.saveInfo().state === 'saved');
  await page.reload();
  await page.waitForTimeout(2000);
  const after = await page.evaluate(() => window.__kartograf.exportTarget());
  await page.click('#exportBtn');
  const shown = await dialogState(page);
  check('autosaveKeepsTarget', after === 'godot' && shown.target === 'godot', {after, shown});
  check('autosaveKeepsPreset', shown.res === '1024' && shown.hiDisabled, shown);
  await page.keyboard.press('Escape');
}

async function checkRegions(page, check) {
  await page.evaluate(() => {
    const k = window.__kartograf;
    k.setExportTarget('unreal');
    k.createRegion({x: 40, y: 40, size: 430}, 'Первый', 512, 0);
  });
  await page.waitForTimeout(500);
  await page.evaluate(() => window.__kartograf.activate(window.__kartograf.world()));
  // no target in the options: the archive takes the world's own
  const options = exportOptions('unreal', 1009, {importer: false, regions: true, target: null});
  const archive = await exportArchive(page, options);
  const dirs = [...new Set(archive.names.filter((n) => n.startsWith('regions/')))];
  const worldPath = dirs.find((n) => n.endsWith('/engine/world.json'));
  const region = JSON.parse(archive.files[worldPath].toString('utf8'));
  const main = worldJson(archive);
  const ok =
    main.export_target === 'unreal' &&
    region.export_target === 'unreal' &&
    region.targets.unreal.resolution === 505 &&
    region.heightmap.file === 'heightmap_505.r16';
  check('regionUsesWorldTarget', ok, {main: main.export_target, region: region.targets});
  const readme = archive.files['README.md'].toString('utf8');
  const unityArchive = await exportArchive(page, exportOptions('unity', 513, {regions: true}));
  const unityReadme = unityArchive.files['README.md'].toString('utf8');
  const note = 'Импортёру Unity укажите папку региона';
  check('regionsNoteByTarget', !readme.includes(note) && unityReadme.includes(note), readme.length);
}

// An autosave record holding an unknown target comes back as Unity.
async function checkBogusAutosave(page, check) {
  await page.waitForFunction(() => window.__kartograf.saveInfo().state === 'saved');
  await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('kartograf', 1);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const store = open.result.transaction('maps', 'readwrite').objectStore('maps');
          const get = store.get('current');
          get.onsuccess = () => {
            get.result.world.exportTarget = 'bogus';
            store.put(get.result, 'current').onsuccess = resolve;
          };
        };
      }),
  );
  await page.reload();
  await page.waitForTimeout(2000);
  const raw = await page.evaluate(() => window.__kartograf.world().exportTarget);
  check('autosaveBogusTarget', raw === 'unity', raw);
}

function checkFormatDoc(archive, check) {
  const doc = fs.readFileSync(FORMAT_DOC, 'utf8');
  const keys = Object.keys(worldJson(archive));
  const missing = keys.filter((key) => !doc.includes('`' + key + '`'));
  check('formatDocNamesKeys', missing.length === 0 && doc.includes('export_target'), missing);
}

async function shoot(page, dir) {
  for (const lang of ['ru', 'en']) {
    await page.evaluate((l) => window.__kartograf.setLang(l), lang);
    for (const id of TARGETS) {
      await page.evaluate((target) => window.__kartograf.setExportTarget(target), id);
      await page.click('#exportBtn');
      await page.waitForTimeout(200);
      await page.screenshot({path: `${dir}/targets_${id}_${lang}.png`});
      await page.keyboard.press('Escape');
    }
  }
  await page.evaluate(() => window.__kartograf.setLang('ru'));
}

(async () => {
  const dir = process.argv[2];
  const threeLocal = process.argv[3];
  const errors = [];
  const out = {};
  const check = (name, ok, got) => {
    out[name] = got;
    if (!ok) errors.push(`${name}: ${JSON.stringify(got)}`);
  };
  const {browser, page} = await openPage(dir, threeLocal, errors);
  await newPlainMap(page);
  await checkTable(page, check);
  await checkDialog(page, check);
  await checkArchives(page, check);
  await checkReadmes(page, check);
  checkFormatDoc(await exportArchive(page, exportOptions('godot', 1024)), check);
  await shoot(page, dir);
  await checkRegions(page, check);
  await checkPersistence(page, check);
  await checkBogusAutosave(page, check);
  console.log(JSON.stringify({checks: Object.keys(out).length, errors}));
  await browser.close();
})();
