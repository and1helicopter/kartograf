// Exercise the five workspaces together, including file, browser and engine round trips.
const {chromium} = require('playwright');
const {pathToFileURL} = require('node:url');
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const readZip = require('../read-zip');
(async () => {
  const dir = process.argv[2],
    errors = [];
  const browser = await chromium.launch({args: ['--enable-unsafe-swiftshader']});
  try {
    const page = await browser.newPage({
      locale: 'ru-RU',
      viewport: {width: 1440, height: 900},
      offline: true,
    });
    page.on('pageerror', (e) => errors.push(e.stack));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.setDefaultTimeout(12000);
    await page.goto(pathToFileURL(path.join(dir, 'test.html')).href);
    await page.waitForSelector('#tool-terrain');
    const file = () => page.evaluate(() => window.__kartograf.serializeProject());
    const state = () =>
      page.evaluate(() => {
        const w = window.__kartograf.world();
        return {atlas: w.atlas, caves: w.caves, sketch: w.sketch};
      });
    const map = await file();
    await page.click('#vHeight');
    await page.click('#vSketch');
    await page.mouse.move(700, 350);
    await page.mouse.down();
    for (const [x, y] of [
      [800, 340],
      [850, 440],
      [730, 480],
      [700, 350],
    ])
      await page.mouse.move(x, y, {steps: 6});
    await page.mouse.up();
    assert.equal((await state()).sketch.land.length, 1);
    await page.click('#v2d');
    assert.equal(await page.getAttribute('#vHeight', 'aria-pressed'), 'true');
    await page.check('#skOverlay');
    await page.uncheck('#skOverlay');
    assert.equal((await file()).world.elevation_q05_int16_b64, map.world.elevation_q05_int16_b64);
    await page.click('#vMap');
    await page.click('#vAtlas');
    await page.selectOption('#paper', '1');
    await page.fill('#markName', 'Маяк');
    await page.mouse.click(793, 438);
    assert.equal((await state()).atlas.marks[0].text, 'Маяк');
    await page.mouse.move(793, 438);
    await page.mouse.down();
    await page.mouse.move(857, 465, {steps: 12});
    await page.mouse.up();
    assert((await state()).atlas.marks[0].x > 430);
    await page.click('[data-mark=trail]');
    await page.mouse.click(856, 568);
    await page.mouse.click(928, 540);
    assert.equal((await state()).atlas.marks[1].pts.length, 2);
    await page.click('#undoBtn');
    assert.equal((await state()).atlas.marks[1].pts.length, 1);
    await page.click('#redoBtn');
    assert.equal((await state()).atlas.marks[1].pts.length, 2);
    const [png] = await Promise.all([page.waitForEvent('download'), page.click('#printAtlas')]);
    const bytes = fs.readFileSync(await png.path());
    assert.equal(bytes.readUInt32BE(16), 2000);
    assert(bytes.length > 30000);
    await page.click('#v2d');
    await page.check('#overlayOn');
    await page.click('#vCaves');
    await page.waitForSelector('#load3d', {state: 'hidden'});
    await page.mouse.click(818, 414);
    await page.mouse.click(914, 471);
    // Focusing an underground point changes all three camera target coordinates.
    const centre = () =>
      page.evaluate(async () => {
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return window.__kartograf.project3D(256, 256);
      });
    const beforeFocus = await centre();
    await page.click('#focusStation');
    assert.notDeepEqual(await centre(), beforeFocus);
    await page.click('#caveReset');
    assert.deepEqual(await centre(), beforeFocus);
    await page.fill('#caveName', 'Западный ход');
    await page.fill('#depth', '300');
    await page.click('#portal');
    await page.fill('#radius', '48');
    await page.click('#finishCave');
    assert(await page.isHidden('#stationBox'));
    const art = await state();
    assert.equal(art.caves[0].name, 'Западный ход');
    assert.equal(art.caves[0].points.length, 2);
    assert.equal(art.caves[0].points[1].depth, 0);
    assert.equal(art.caves[0].radius, 48);
    await page.click('#v2d');
    await page.uncheck('#pathsOn');
    await page.keyboard.press('2');
    assert(await page.isVisible('#panel3d'));
    assert(await page.isVisible('#xray'));
    await page.uncheck('#xray');
    await page.waitForTimeout(300);
    await page.check('#xray');
    await page.click('#v2d');
    assert(await page.isVisible('#pathsOn'));
    assert(!(await page.isChecked('#pathsOn')));
    await page.check('#pathsOn');
    await page.waitForFunction(() => window.__kartograf.saveInfo().state === 'saved');
    await page.reload();
    await page.waitForSelector('#tool-terrain');
    assert.deepEqual(await state(), art);
    const saved = await file();
    await page.evaluate((project) => window.__kartograf.loadProject(project), saved);
    assert.deepEqual(await state(), art);
    const zip = await page.evaluate(async () => {
      const {blob} = await window.__kartograf.buildExport({
        engine: true,
        target: 'generic',
        glb: true,
        project: true,
        res: 513,
        hires: false,
        td: false,
        mu: false,
      });
      const r = new FileReader();
      return await new Promise((resolve) => {
        r.onload = () => resolve(r.result.split(',')[1]);
        r.readAsDataURL(blob);
      });
    });
    const files = readZip(Buffer.from(zip, 'base64')),
      world = JSON.parse(files['engine/world.json']);
    assert.equal(world.caves[0].radius_m, 48);
    assert.equal(world.caves[0].points[1].depth_m, 0);
    assert.equal(world.caves[0].points[0].x_m, art.caves[0].points[0].x * saved.world.km);
    const glb = files['engine/terrain_preview.glb'];
    const gltf = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
    assert.equal(gltf.materials[0].alphaMode, 'MASK');
    assert.equal(gltf.meshes[2].name, 'passage');
    assert.equal(gltf.nodes[gltf.scenes[0].nodes[1]].children.length, 3);
    assert(
      gltf.bufferViews.every((v) => v.byteOffset + v.byteLength <= gltf.buffers[0].byteLength),
    );
    delete saved.world.atlas;
    delete saved.world.caves;
    await page.evaluate((project) => window.__kartograf.loadProject(project), saved);
    assert.deepEqual((await state()).atlas.marks, []);
    assert.deepEqual((await state()).caves, []);
    await page.setViewportSize({width: 390, height: 820});
    await page.waitForTimeout(300);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= 390));
    await page.click('#tabWater');
    await page.click('#tool-river');
    await page.click('#railToggle');
    assert.equal(await page.evaluate(() => window.__kartograf.tool()), 'river');
  } catch (e) {
    errors.push(e.stack);
    process.exitCode = 1;
  } finally {
    await browser.close();
    console.log(JSON.stringify({errors}, null, 2));
  }
})();
