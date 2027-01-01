// Generated settlements, runoff, style edits and the actual offline export package.
const {chromium} = require('playwright');
const {pathToFileURL} = require('node:url');
const path = require('node:path');
const assert = require('node:assert/strict');
const readZip = require('../read-zip');
const ui = require('../ui');
(async () => {
  const dir = process.argv[2],
    errors = [];
  const browser = await chromium.launch({args: ['--enable-unsafe-swiftshader']});
  try {
    const page = await browser.newPage({
      locale: 'ru-RU',
      viewport: {width: 1440, height: 940},
      offline: true,
    });
    page.on('pageerror', (e) => errors.push(e.stack));
    page.setDefaultTimeout(16000);
    await page.goto(pathToFileURL(path.join(dir, 'test.html')).href);
    await ui.whenReady(page);
    const click = async (x, y) =>
      page.mouse.click(
        ...(await page.evaluate(([u, v]) => window.__kartograf.screenOf(u, v), [x, y])),
      );
    const shot = (name) => page.screenshot({path: path.join(dir, name + '.jpg'), quality: 93});
    await ui.pickTool(page, 'town');
    await ui.openProps(page);
    await page.selectOption('#townList', '1');
    await page.waitForTimeout(850);
    await shot('town');
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#townPng').then(() => page.click('#imageSave'))]);
    const png = require('node:fs').readFileSync(await download.path());
    assert.equal(png.readUInt32BE(16), 2048);
    assert(png.length > 70000);
    assert(
      await page.evaluate(() => window.__kartograf.world().towns[1].streets.some((s) => s.bridge)),
    );
    await page.click('#townScene');
    await page.waitForSelector('#load3d', {state: 'hidden'});
    await page.waitForTimeout(600);
    await shot('town3d');
    await page.click('#v2d');
    await page.evaluate(() => {
      const k = window.__kartograf,
        project = k.serializeProject();
      Object.assign(project.world, {
        km: 5.12,
        towns: [],
        rivers: [],
        pois: [],
        plots: [],
        lakes: [],
      });
      k.loadProject(project);
      k.mapElev((x, y) => {
        const r = Math.hypot(x - 172, y - 235);
        if (r < 36) return 40 + r;
        if (y < 160) return 50;
        return x >= 420 ? -10 : x < 271 ? 180 - x * 0.2 : 80 - (x - 271) * 0.2;
      });
      k.addPlot(
        [
          [150, 90],
          [193, 90],
          [193, 118],
          [174, 118],
          [174, 130],
          [150, 130],
        ],
        {name: 'West'},
      );
    });
    await ui.pickTool(page, 'plot');
    await ui.openProps(page);
    await page.click('#townFromPlot');
    const getPlan = () => page.evaluate(() => window.__kartograf.world().towns[0]);
    const t = await getPlan();
    assert(t.buildings.length > 15 && t.walls.length && t.streets.length);
    assert(
      t.buildings.every((b) =>
        b.pts.every(
          ([x, y]) => x >= 150 && x <= 193 && y >= 90 && y <= 130 && (x < 174 || y < 118),
        ),
      ),
    );
    assert.equal(t.name, 'West');
    await page.fill('#cardName', 'East');
    await page.uncheck('#townWalls');
    await page.selectOption('#townLayout', 'grid');
    await page.click('#townApply');
    assert.equal((await getPlan()).walls.length, 0);
    assert.equal((await getPlan()).name, 'East');
    await page.click('#undoBtn'); // the plan
    await page.click('#undoBtn'); // the name typed in the card
    assert.deepEqual(await getPlan(), t);
    await page.click('#zFit');
    await ui.pickTool(page, 'lake');
    await ui.openProps(page);
    await page.check('#fillBasin');
    await click(172.5, 235.5);
    const lake = await page.evaluate(() => window.__kartograf.world().lakes[0]);
    assert(lake.level > 40 && lake.level <= 76);
    assert.equal(await page.evaluate(() => window.__kartograf.elevAt(172, 235)), 40);
    const mapImage = () => page.evaluate(() => window.__kartograf.mapImage());
    const withLake = await mapImage();
    await ui.openLayers(page);
    await page.uncheck('#waterOn');
    assert.notEqual((await mapImage()) === withLake, true);
    await page.check('#waterOn');
    assert((await mapImage()) === withLake);
    await ui.pickTool(page, 'runoff');
    await click(235.5, 280.5);
    const spring = await page.evaluate(() => window.__kartograf.world().rivers[0]);
    assert.equal(spring.role, 'spring');
    assert(spring.falls.length >= 1);
    await ui.openProps(page);
    await page.click('#toolBody #drainGenerate');
    const net = await page.evaluate(() => window.__kartograf.world().rivers);
    assert(net.some((r) => r.runoff));
    assert.deepEqual(net[0], spring);
    await page.click('#toolBody #drainGenerate');
    assert.deepEqual(await page.evaluate(() => window.__kartograf.world().rivers), net);
    await ui.pickTool(page, 'falls');
    await ui.openProps(page);
    await page.click('#toolBody #findFalls');
    assert((await page.locator('[data-fall]').count()) > 0);
    await page.click('#undoBtn');
    await page.click('#undoBtn');
    await page.click('#undoBtn');
    assert.equal(await page.evaluate(() => window.__kartograf.riversN()), 1);
    await ui.pickTool(page, 'river');
    await ui.openProps(page);
    const width = page.locator('[data-hl="river:0"] input');
    await width.fill('27.5');
    await width.press('Tab');
    assert.equal(await page.evaluate(() => window.__kartograf.world().rivers[0].width), 27.5);
    await page.click('#undoBtn');
    assert.deepEqual(await page.evaluate(() => window.__kartograf.world().rivers[0]), spring);
    await ui.pickTool(page, 'falls');
    await page.locator('.zlist input').first().fill('28');
    await page.keyboard.press('Tab');
    await ui.pickTool(page, 'materials');
    await page.click('[data-look="1"]');
    assert.equal(await page.evaluate(() => window.__kartograf.style().base), 'painted');
    await page.click('#undoBtn');
    assert.equal(await page.evaluate(() => window.__kartograf.style().base), 'realism');
    await page.click('[data-look="3"]');
    await page.selectOption('#materialLayer', 'taiga');
    await page.locator('#materialTint').evaluate((el) => {
      el.value = '#558866';
      el.dispatchEvent(new Event('change'));
    });
    await ui.openLayers(page);
    await page.check('#wetOn');
    await page.click('#exportBtn');
    assert(await page.isVisible('#worldReview'));
    await page.keyboard.press('Escape');
    const zip = await page.evaluate(async () => {
      const k = window.__kartograf;
      const p = JSON.parse(JSON.stringify(k.serializeProject()));
      k.loadProject(p);
      const {blob} = await k.buildExport({
        target: 'generic',
        res: 513,
        engine: true,
        glb: true,
        project: true,
        hires: false,
      });
      return await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(',')[1]);
        reader.readAsDataURL(blob);
      });
    });
    const files = readZip(Buffer.from(zip, 'base64'));
    const world = JSON.parse(files['engine/world.json']);
    const style = JSON.parse(files['engine/style/style.json']);
    assert.equal(style.palette.taiga, '#558866');
    assert.equal(world.towns[0].buildings.length, t.buildings.length);
    assert.equal(world.towns[0].boundary.length, 6);
    assert.equal(world.lakes.length, 1);
    assert.equal(world.rivers[0].width_m, 28);
    assert(world.rivers[0].waterfalls.some((f) => f.drop_m > 5));
    for (const key of ['wetness', 'buildings', 'lakes', 'roads', 'rivers']) {
      const mask = files['engine/' + world.masks[key]];
      assert.equal(mask.readUInt32BE(16), 513);
      assert(mask.length > 120);
    }
    const glb = files['engine/terrain_preview.glb'];
    const gltf = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
    for (const name of ['lakes', 'settlements', 'rivers'])
      assert(gltf.meshes.some((m) => m.name === name));
    assert(
      gltf.bufferViews.every((v) => v.byteOffset + v.byteLength <= gltf.buffers[0].byteLength),
    );
    const bin = 28 + glb.readUInt32LE(12);
    for (const m of gltf.meshes.filter((m) =>
      ['rivers', 'lakes', 'settlements'].includes(m.name),
    )) {
      const a = gltf.accessors[m.primitives[0].attributes.NORMAL];
      const start = bin + gltf.bufferViews[a.bufferView].byteOffset;
      for (let j = start; j < start + a.count * 12; j += 12) {
        const length = Math.hypot(
          glb.readFloatLE(j),
          glb.readFloatLE(j + 4),
          glb.readFloatLE(j + 8),
        );
        assert(Math.abs(length - 1) < 0.0001, m.name + ' has an invalid normal');
      }
    }
    await page.evaluate(() => window.__kartograf.mapElev((x, y, h) => (y < 160 ? -100 : h)));
    await page.click('#exportBtn');
    await page.click('#worldReview button');
    assert(await page.isVisible('#townList'));
  } catch (e) {
    errors.push(e.stack);
  } finally {
    await browser.close();
    console.log(JSON.stringify({errors}, null, 2));
  }
})();
