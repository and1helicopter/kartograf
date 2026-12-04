// Vegetation: zones (polygons) and per-biome overrides, the defaults the importer used to hard-code, species shares,
// the vegetation mask of a zone, the style multipliers and the vegetation panel.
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

  const r = await page.evaluate(() => {
    const k = window.__kartograf, N = k.N(), res = {};
    // defaults from the importer: taiga 320 trees per ha, all conifer; desert none
    res.taigaDefault = k.vegOf('taiga').perHa; res.desertDefault = k.vegOf('desert').perHa;
    res.mixedConifer = k.vegExport('mixed').species.conifer;
    // a per-biome override replaces the default; the export follows it
    k.setVegBiome('taiga', {perHa: 300});
    res.taigaOverride = k.vegOf('taiga').perHa; res.taigaExport = k.vegExport('taiga').trees_per_ha;
    // a vegetation zone is a polygon with its own values
    const c = Math.round(N * 0.3), h = Math.round(N * 0.06);
    k.addVeg([[c - h, c - h], [c + h, c - h], [c + h, c + h], [c - h, c + h]], {name: 'Лес', perHa: 250, share: [1, 0, 0, 0], grass: 0.9, bush: 0.4});
    const ser = JSON.parse(JSON.stringify(k.serializeProject()));
    res.zonesSaved = ser.world.vegZones.length; res.zonePerHa = ser.world.vegZones[0] && ser.world.vegZones[0].perHa;
    res.zoneBiomeSaved = ser.world.vegBiome && ser.world.vegBiome.taiga && ser.world.vegBiome.taiga.perHa;
    // a zone is a vegetation mask: its own value inside the outline, zero outside
    const mask = k.rasterVegMask(N);
    res.maskInside = mask[c * N + c]; res.maskOutside = mask[(c + h * 3) * N + c];
    // style multipliers: each built-in style carries its own vegetation settings
    k.setStyle('painted'); res.paintedDensity = k.style().vegetation.density_mul;
    k.setStyle('realism'); res.realismDensity = k.style().vegetation.density_mul;
    // the vegetation tool opens its panel
    k.setTool('veg'); res.tool = true;
    return res;
  });
  await page.evaluate(() => window.__kartograf.setTool('veg'));
  await page.waitForTimeout(500);
  const res2 = await page.evaluate(() => ({panel: !!document.querySelector('.vegbiomes'), zones: document.querySelectorAll('[data-vzname]').length}));
  await page.screenshot({path: require('path').join(dir, 'vegetation_panel.png')});

  const fails = [];
  if (r.taigaDefault !== 320) fails.push(`taiga default ${r.taigaDefault}, expected 320`);
  if (r.desertDefault !== 0) fails.push(`desert default ${r.desertDefault}, expected 0`);
  if (Math.abs(r.mixedConifer - 0.5) > 0.001) fails.push(`mixed conifer share ${r.mixedConifer}, expected 0.5`);
  if (r.taigaOverride !== 300 || r.taigaExport !== 300) fails.push(`override not applied: ${r.taigaOverride} / ${r.taigaExport}`);
  if (r.zonesSaved !== 1 || r.zonePerHa !== 250) fails.push(`zone not saved: ${r.zonesSaved}, ${r.zonePerHa}`);
  if (r.zoneBiomeSaved !== 300) fails.push(`biome override not saved: ${r.zoneBiomeSaved}`);
  if (r.maskInside !== 1 || r.maskOutside !== 0) fails.push(`zone mask wrong: inside ${r.maskInside}, outside ${r.maskOutside}`);
  if (r.paintedDensity !== 1.1 || r.realismDensity !== 1) fails.push(`style multipliers: painted ${r.paintedDensity}, realism ${r.realismDensity}`);
  if (!res2.panel) fails.push('vegetation panel did not render');
  if (res2.zones !== 1) fails.push(`zone list shows ${res2.zones} zone(s), expected 1`);
  console.log(JSON.stringify({...r, panel: res2.panel, zoneRows: res2.zones, errors: errors.concat(fails)}));
  await browser.close();
})();
