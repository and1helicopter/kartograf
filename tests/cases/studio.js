// Exercise the five workspaces together, including file, browser and engine round trips.
const {chromium} = require('playwright');
const {pathToFileURL} = require('node:url');
const path = require('node:path');
const ui = require('../ui');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const readZip = require('../read-zip');

/** Triangles of the ground whose centre stands over the floor of the passage. */
function countInside(glb, gltf) {
  const start = 28 + glb.readUInt32LE(12);
  const read = (k, Type) => {
    const {byteOffset, byteLength} = gltf.bufferViews[gltf.accessors[k].bufferView],
      part = glb.subarray(start + byteOffset, start + byteOffset + byteLength);
    return new Type(Uint8Array.from(part).buffer);
  };
  const facesOf = ({mesh, translation = [0, 0, 0]}) => {
    const {attributes, indices} = gltf.meshes[mesh].primitives[0],
      position = read(attributes.POSITION, Float32Array),
      index = read(indices, Uint32Array);
    const corner = (i) => translation.map((v, axis) => v + position[i * 3 + axis]);
    return Array.from({length: index.length / 3}, (_, i) =>
      [0, 1, 2].map((k) => corner(index[i * 3 + k])),
    );
  };
  const nodes = gltf.scenes[0].nodes.map((k) => gltf.nodes[k]),
    cell = 10, // metres
    walls = new Map();
  for (const wall of facesOf(nodes[1])) {
    const [[x0, x1], [z0, z1]] = [0, 2].map((axis) => {
      const line = wall.map((p) => Math.floor(p[axis] / cell));
      return [Math.min(...line), Math.max(...line)];
    });
    for (let x = x0; x <= x1; x++)
      for (let z = z0; z <= z1; z++) {
        const key = `${x}:${z}`;
        if (!walls.has(key)) walls.set(key, []);
        walls.get(key).push(wall);
      }
  }
  // height of a face at a place, and whether the face looks up
  const hitAt = ([a, b, c], x, z) => {
    const area = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]),
      v = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / area,
      w = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / area;
    if (!(v >= 0 && w >= 0 && v + w <= 1)) return null;
    return {height: a[1] + v * (b[1] - a[1]) + w * (c[1] - a[1]), isUp: area < 0};
  };
  const roof = 0.92 * 48; // metres from the floor to the vault of a passage of this radius
  const isInside = (x, y, z) => {
    const near = walls.get(`${Math.floor(x / cell)}:${Math.floor(z / cell)}`) || [],
      hits = near.map((wall) => hitAt(wall, x, z)).filter(Boolean);
    // the faces look inwards; the roof is missing where it would stand out of the ground
    const below = hits.filter(({height}) => height < y).sort((a, b) => b.height - a.height)[0],
      above = hits.filter(({height}) => height > y).sort((a, b) => a.height - b.height)[0];
    return !!below?.isUp && !above?.isUp && y - below.height < roof;
  };
  // faces of a long tube are up to 20 m long and leave its exact shape by a few hundredths of the
  // radius: what counts is ground that stands into it further than that
  const slack = 3;
  return facesOf(nodes[0]).filter((face) => {
    const [x, y, z] = [0, 1, 2].map((axis) => face.reduce((sum, p) => sum + p[axis] / 3, 0));
    return [
      [0, 0, 0],
      [slack, 0, 0],
      [-slack, 0, 0],
      [0, slack, 0],
      [0, -slack, 0],
      [0, 0, slack],
      [0, 0, -slack],
    ].every(([dx, dy, dz]) => isInside(x + dx, y + dy, z + dz));
  }).length;
}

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
    page.setDefaultTimeout(60000); // on a busy machine the page may be still for many seconds
    await page.goto(pathToFileURL(path.join(dir, 'test.html')).href);
    await ui.whenReady(page);
    const file = () => page.evaluate(() => window.__kartograf.serializeProject());
    const state = () =>
      page.evaluate(() => {
        const w = window.__kartograf.world();
        return {atlas: w.atlas, caves: w.caves, sketch: w.sketch};
      });
    // the workspaces are painted in the next frame, and a click before that is lost
    const painted = () =>
      page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      );
    const marked = (count, points = 1) =>
      page.waitForFunction(
        ([marks, pts]) => {
          const {atlas} = window.__kartograf.world();
          return atlas.marks.length === marks && atlas.marks.at(-1).pts.length === pts;
        },
        [count, points],
      );
    /** A place on the flat map, in shares of its side. */
    const onMap = (u, v) =>
      page.evaluate(([x, y]) => window.__kartograf.screenOf(x * 512, y * 512), [u, v]);
    const inScene = (x, y) => page.evaluate((at) => window.__kartograf.project3D(...at), [x, y]);
    const map = await file();
    await ui.setMapMode(page, 'height');
    await ui.openSpace(page, 'sketch');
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
    assert.equal(await page.evaluate(() => window.__kartograf.viewState().mode2d), 'height');
    await ui.openLayers(page);
    await page.check('#skOverlay');
    await page.uncheck('#skOverlay');
    assert.equal((await file()).world.elevation_q05_int16_b64, map.world.elevation_q05_int16_b64);
    await ui.setMapMode(page, 'map');
    await ui.openSpace(page, 'atlas');
    await ui.openLayers(page); // «Вид схемы» here
    await page.selectOption('#paper', '1');
    await ui.closeStructure(page);
    await page.fill('#markName', 'Маяк');
    await page.waitForSelector('#atlasCanvas canvas', {state: 'attached'});
    await painted();
    await page.mouse.click(...(await onMap(0.361, 0.455)));
    await marked(1);
    assert.equal((await state()).atlas.marks[0].text, 'Маяк');
    await painted();
    await page.mouse.move(...(await onMap(0.361, 0.455)));
    await page.mouse.down();
    await page.mouse.move(...(await onMap(0.446, 0.491)), {steps: 12});
    await page.mouse.up();
    await page.waitForFunction(() => window.__kartograf.world().atlas.marks[0].x > 430);
    await ui.runCommand(page, 'mark_trail');
    await painted();
    await page.mouse.click(...(await onMap(0.444, 0.627)));
    await marked(2);
    await painted();
    await page.mouse.click(...(await onMap(0.54, 0.59)));
    await marked(2, 2);
    assert.equal((await state()).atlas.marks[1].pts.length, 2);
    await page.click('#undoBtn');
    assert.equal((await state()).atlas.marks[1].pts.length, 1);
    await page.click('#redoBtn');
    assert.equal((await state()).atlas.marks[1].pts.length, 2);
    const [png] = await Promise.all([
      page.waitForEvent('download'),
      ui.runCommand(page, 'paperPng'),
    ]);
    const bytes = fs.readFileSync(await png.path());
    assert.equal(bytes.readUInt32BE(16), 2000);
    assert(bytes.length > 30000);
    await page.click('#v2d');
    await ui.openLayers(page);
    await page.check('#overlayOn');
    await ui.closeStructure(page);
    await ui.openSpace(page, 'caves');
    await page.waitForSelector('#load3d', {state: 'hidden'});
    await page.mouse.click(...(await inScene(200, 230)));
    await page.mouse.click(...(await inScene(270, 290)));
    // Focusing an underground point changes all three camera target coordinates.
    const centre = () =>
      page.evaluate(async () => {
        // the ground under the point moves while finer relief arrives
        await window.__kartograf.whenRefined();
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return window.__kartograf.project3D(256, 256);
      });
    const beforeFocus = await centre();
    await ui.openProps(page);
    await page.click('#focusStation');
    assert.notDeepEqual(await centre(), beforeFocus);
    await ui.runCommand(page, 'wholeMap');
    assert.deepEqual(await centre(), beforeFocus);
    await page.fill('#caveName', 'Западный ход');
    await page.fill('#depth', '300');
    await page.click('#portal');
    await page.fill('#radius', '48');
    await page.click('#finishCave');
    assert.equal(await page.locator('#caveBox').count(), 1);
    assert(await page.isHidden('#caveBox'));
    const art = await state();
    assert.equal(art.caves[0].name, 'Западный ход');
    assert.equal(art.caves[0].points.length, 2);
    assert.equal(art.caves[0].points[1].depth, 0);
    assert.equal(art.caves[0].radius, 48);
    await page.click('#v2d');
    await ui.closeProps(page);
    await ui.openLayers(page);
    await page.uncheck('#pathsOn');
    await page.keyboard.press('2');
    await page.waitForSelector('#load3d', {state: 'hidden'});
    await ui.openLayers(page);
    await page.waitForSelector('#xray', {state: 'visible'});
    await page.uncheck('#xray');
    await painted();
    await page.check('#xray');
    await page.click('#v2d');
    await ui.openLayers(page);
    assert(await page.isVisible('#pathsOn'));
    assert(!(await page.isChecked('#pathsOn')));
    await page.check('#pathsOn');
    await page.waitForFunction(() => window.__kartograf.saveInfo().state === 'saved');
    await page.reload();
    await ui.whenReady(page);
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
    // the ground is cut, see also tunnels3d.js: no triangle of it lies inside a bore
    assert.equal(gltf.materials[0].alphaMode, undefined);
    assert.equal(countInside(glb, gltf), 0);
    assert.equal(gltf.meshes[1].name, 'passage');
    const passage = gltf.nodes[gltf.scenes[0].nodes[1]];
    assert.equal(passage.mesh, 1);
    assert.equal(passage.children, undefined);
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
    await ui.pickTool(page, 'river');
    await ui.openProps(page);
    await ui.closeProps(page);
    assert.equal(await page.evaluate(() => window.__kartograf.tool()), 'river');
  } catch (e) {
    errors.push(e.stack);
    process.exitCode = 1;
  } finally {
    await browser.close();
    console.log(JSON.stringify({errors}, null, 2));
  }
})();
