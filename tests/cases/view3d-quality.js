// Probe the live renderer inside the standalone page without adding production test APIs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ui = require('../ui');
const {launchGL} = require('../relief-page');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const dir = process.argv[2];
const {starter, valley, colours} = require('../view3d-appearance');
const errors = [];
const timeout = 240000;

async function openPage(browser) {
  const page = await browser.newPage({locale: 'ru-RU', viewport: {width: 1400, height: 880}});
  page.setDefaultTimeout(timeout);
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error' || /CONTEXT_LOST|shader error/i.test(msg.text()))
      errors.push(msg.text());
  });
  const file = path.join(dir, 'test.html');
  const html = fs.readFileSync(file, 'utf8').replace(
    'window.__kartograf = {',
    `window.probe=()=>({T3,built,orbit,elev,biome,N,baseImg,flushBase,makeNaturalCanvas,meshHeight,surfaceAt,CHUNKS,SURF,markDirty,active,updateReadout,newDoc,openProject});
window.__kartograf = {`,
  );
  await page.route('**/test.html', (route) =>
    route.fulfill({contentType: 'text/html', body: html}),
  );
  await page.goto(pathToFileURL(file).href);
  await page.waitForFunction(() => window.__kartograf?.world());
  await page.evaluate(() => {
    document.querySelector('#banner').hidden = true;
  });
  return page;
}

async function ready(page) {
  await page.waitForFunction(
    () => document.getElementById('load3d').hidden && window.probe().T3?.terrain,
  );
  await page.evaluate(
    () =>
      new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
}

async function fixture(page, size) {
  await page.evaluate((n) => {
    const {newDoc, openProject} = window.probe();
    const world = Object.assign(newDoc('world'), {
      N: n,
      km: (n - 1) / 100,
      name: 'Grid',
      manual: true,
      elev: new Float32Array(n * n).fill(10),
      biome: new Uint8Array(n * n).fill(13),
    });
    world.elev[n + 1] = -20;
    world.elev[(n / 2) * (n + 1)] = 500;
    world.elev[n * n - 1] = 77;
    openProject({world, regions: []});
    window.__kartograf.setView('3d');
  }, size);
  await ready(page);
}

async function selectWindow(page, x, y, width, height) {
  await ui.openLayers(page);
  if (!(await page.isVisible('#v3WinX'))) await page.click('#v3Borders summary');
  for (const [id, value] of Object.entries({X: x, Y: y, W: width, H: height}))
    await page.fill('#v3Win' + id, String(value));
  await page.click('#v3WinApply');
  await ready(page);
}

async function grid(page, cols, rows, x = 0, y = 0) {
  const data = await page.evaluate(
    ({cols, rows, x, y}) => {
      const {T3, built, N, elev} = window.probe();
      const {attributes, index} = T3.terrain.geometry;
      const {position, uv, normal} = attributes;
      const info = document.getElementById('v3Info').textContent;
      const reduced = built.G < N;
      let maxError = 0;
      if (!reduced) {
        for (let j = 0; j < rows; j++)
          for (let i = 0; i < cols; i++) {
            const k = j * cols + i;
            const u = (x + i) / (N - 1),
              v = (y + j) / (N - 1);
            maxError = Math.max(
              maxError,
              Math.abs(position.getY(k) / built.upm + built.baseH - elev[(y + j) * N + x + i]),
              1000 * Math.abs(uv.getX(k) - u),
              1000 * Math.abs(uv.getY(k) - (1 - v)),
              Math.abs(position.getX(k) - (u - 0.5) * 1000),
              Math.abs(position.getZ(k) - (v - 0.5) * 1000),
            );
          }
      }
      return {
        info,
        reduced,
        selected: built.window,
        textureWidth: T3.terrain.material.map.image.width,
        maxError,
        count: position.count,
        indices: index.count,
        normal: normal.getY(0),
        sea: T3.water?.position.y,
        enabled: !document.getElementById('v3Water').disabled,
        contextLost: T3.renderer.getContext().isContextLost(),
      };
    },
    {cols, rows, x, y},
  );
  console.log(data);
  if (x || y || cols !== rows) {
    assert.deepEqual(data.selected, {x, y, cols, rows});
    assert.ok(data.info.includes(`X ${x}–${x + cols - 1}, Y ${y}–${y + rows - 1}`));
  }
  assert.equal(data.count, cols * rows);
  assert.equal(data.indices, 6 * (cols - 1) * (rows - 1));
  assert.ok(data.maxError < 0.01 && data.normal > 0 && !data.contextLost);
  return data;
}

// The whole map is shown by chunks of different density: they cover it exactly once, and their
// vertices are the ground that everything else in 3D stands on.
async function overview(page) {
  await page.evaluate(() => window.__kartograf.whenRefined());
  const data = await page.evaluate(() => {
    const {T3, CHUNKS, SURF, N, built, surfaceAt} = window.probe();
    const last = SURF.G - 1;
    let area = 0,
      maxError = 0;
    const boxes = [];
    for (const node of CHUNKS.shown) {
      const {x, y, step, grid, mesh} = node;
      // a chunk on the border may be folded onto the edge of the map
      const box = [x, y, Math.min(x + step * 64, last), Math.min(y + step * 64, last)];
      area += (box[2] - x) * (box[3] - y);
      boxes.push(box);
      maxError = Math.max(
        maxError,
        Math.abs(mesh.position.x - (x / last - 0.5) * 1000),
        Math.abs(mesh.position.z - (y / last - 0.5) * 1000),
      );
      for (let k = 0; k < 65 * 65; k += 97) {
        const i = k % 65,
          j = Math.floor(k / 65);
        const height = grid[(j + 1) * 67 + i + 1],
          mx = (Math.min(x + i * step, last) / last) * N,
          my = (Math.min(y + j * step, last) / last) * N;
        // a vertex on a border is shared with a chunk that may be coarser
        if (i % 64 && j % 64) maxError = Math.max(maxError, Math.abs(surfaceAt(mx, my) - height));
      }
    }
    const overlaps = boxes.some((a, i) =>
      boxes.some((b, j) => i < j && a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]),
    );
    return {
      state: window.__kartograf.terrainInfo().state,
      info: document.getElementById('v3Info').textContent,
      selected: built.window,
      chunks: CHUNKS.shown.size,
      covered: area / (last * last),
      overlaps,
      maxError,
      textureWidth: T3.terrainMaterial.map.image.width,
      isVisible: [...CHUNKS.shown].every((node) => node.mesh.visible),
      sea: T3.water?.position.y,
      enabled: !document.getElementById('v3Water').disabled,
      contextLost: T3.renderer.getContext().isContextLost(),
    };
  });
  console.log('overview', data);
  assert.equal(data.state, 'refined');
  assert.equal(data.selected, null);
  assert.equal(data.covered, 1);
  assert.ok(!data.overlaps && data.isVisible && !data.contextLost);
  assert.ok(data.maxError < 0.01);
  return data;
}

async function geometry(page) {
  await page.click('#v3d');
  await ready(page);
  const start = await overview(page);
  assert.equal(start.sea, 0);
  assert.match(start.info, /92 км.*512.*1×/);
  await starter(page, ready);
  await valley(page, ready);
  await colours(page, ready);
  await page.selectOption('#v3Look', 'map');
  await ready(page);
  await fixture(page, 2048);
  await hoverCheck(page, [800, 900], 10, 0);
  const whole = await overview(page);
  assert.match(whole.info, /Обзор/);
  assert.match(whole.info, /-20…500 м/);
  assert.ok(whole.enabled && whole.sea === 0);
  await page.click('#v3Native');
  await ready(page);
  await grid(page, 1024, 1024, 512, 512);
  await selectWindow(page, -1, 0, 32, 40);
  await grid(page, 32, 40);
  await page.click('#v3Overview');
  await ready(page);
  await fixture(page, 4096);
  const large = await overview(page);
  assert.equal(large.textureWidth, 4096);
  await selectWindow(page, 0, 0, 65, 68);
  await grid(page, 65, 68);
  await selectWindow(page, 3072, 3072, 8192, 1024);
  await grid(page, 1024, 1024, 3072, 3072);
  await selectWindow(page, 1900, 1800, 340, 390);
  await grid(page, 340, 390, 1900, 1800);
  await checkOrbit(page);
  await ui.runCommand(page, 'topView');
  await ready(page);
  await page.screenshot({path: path.join(dir, 'quality-window.png')});
  await selectWindow(page, 2000, 1940, 144, 196);
  await grid(page, 144, 196, 2000, 1940);
  await page.click('#v3Overview');
  await ready(page);
  await overview(page);
}

async function checkOrbit(page) {
  const id = await page.evaluate(() => window.probe().T3.terrain.id);
  await page.mouse.move(755, 361);
  for (const button of ['left', 'right']) {
    await page.mouse.down({button});
    await page.mouse.move(778, 389);
    await page.mouse.up({button});
    await page.mouse.move(755, 361);
  }
  await page.mouse.wheel(0, -100);
  await ready(page);
  await ui.runCommand(page, 'wholeMap');
  await ready(page);
  assert.equal(await page.evaluate(() => window.probe().T3.terrain.id), id);
}

async function hoverCheck(page, point, height, slope) {
  const position = await page.evaluate(([x, y]) => window.__kartograf.project3D(x, y), point);
  await page.mouse.move(...position);
  await ready(page);
  const readout = await page.evaluate(() =>
    ['roXY', 'roH', 'roS'].map((id) => document.getElementById(id).textContent),
  );
  console.log('hover', point, readout);
  assert.notEqual(readout[0], '—');
  assert.ok(Math.abs(parseFloat(readout[1]) - height) <= 1);
  assert.equal(parseInt(readout[2], 10), slope);
  await page.mouse.move(10, 10);
  await ready(page);
  assert.equal(await page.textContent('#roH'), '—');
}

async function slopeDocument(page) {
  await page.evaluate(() => {
    const {newDoc, openProject} = window.probe();
    const n = 1088;
    const world = Object.assign(newDoc('world'), {
      name: 'Slope',
      N: n,
      km: (n - 1) / 100,
      manual: true,
      elev: new Float32Array(n * n),
      biome: new Uint8Array(n * n).fill(13),
    });
    for (let i = 0; i < n * n; i++) world.elev[i] = (i % n) - 100;
    world.roads.push({
      width: 24,
      pts: [
        [256, 605],
        [712, 605],
      ],
    });
    world.rivers.push({
      width: 35,
      pts: [
        [620, 660],
        [295, 660],
      ],
      falls: [],
    });
    world.pois.push({x: 400.2, y: 580.1, type: 'label', name: 'Sample'});
    openProject({world, regions: []});
    window.__kartograf.setTool('raise');
  }, null);
  await ready(page);
}

async function slopeMeasurements(page, scale) {
  const result = await page.evaluate((value) => {
    const input = document.getElementById('setVscale');
    input.value = value;
    input.dispatchEvent(new Event('change'));
    const {built, T3, meshHeight} = window.probe();
    const {normal, position} = T3.terrainGeo.attributes;
    const pin = T3.poiGroup.children.find((object) => object.isMesh);
    const h = meshHeight(built.hg, built.G, 400.2, 580.1);
    const distance = (pin.position.y - 8) / built.upm - (h - built.baseH) * value;
    const rise = ((position.getY(20) - position.getY(0)) * T3.group.scale.y) / built.upm;
    return {
      distance,
      rise,
      normal: [normal.getX(0), normal.getY(0), normal.getX(5000)],
      planes: T3.lakeMeshes[0].material.clippingPlanes.length,
      dry: !T3.water && !T3.renderer.clippingPlanes.length,
    };
  }, scale);
  console.log('slope', result);
  assert.ok(Math.abs(result.distance) < 0.01 && Math.abs(result.rise - 20 * scale) < 0.01);
  assert.ok(
    result.normal.every((v, i) => Math.abs(v - (i === 1 ? 1 : -0.1) / Math.sqrt(1.01)) < 0.02),
  );
  assert.equal(result.planes, 4);
  assert.ok(result.dry);
  await ready(page);
  await hoverCheck(page, [450.5, 620.5], 350, 6);
}

async function editWindow(page) {
  const before = await page.evaluate(() => {
    const {orbit, built} = window.probe();
    return [orbit.tx, orbit.ty, orbit.tz, orbit.r, orbit.theta, orbit.phi, built.window];
  });
  await page.selectOption('#v3Look', 'natural');
  await ready(page);
  await page.evaluate(() =>
    window.__kartograf.setStyle({id: 'realism', palette: {meadow: '#448822'}}),
  );
  await ready(page);
  const albedo = await page.evaluate(() => window.probe().T3.terrain.material.map.id);
  await ui.setSculpting(page, true);
  await ready(page);
  const screen = await page.evaluate(() => window.__kartograf.project3D(450.5, 620.5));
  await page.mouse.click(...screen);
  await ready(page);
  assert.ok(await page.evaluate(() => window.__kartograf.elevAt(450, 620) > 350));
  assert.notEqual(await page.evaluate(() => window.probe().T3.terrain.material.map.id), albedo);
  await page.evaluate(() => window.__kartograf.undo());
  await ready(page);
  assert.equal(await page.evaluate(() => window.__kartograf.elevAt(450, 620)), 350);
  await ui.setSculpting(page, false);
  const after = await page.evaluate(() => {
    const {orbit, built} = window.probe();
    return [orbit.tx, orbit.ty, orbit.tz, orbit.r, orbit.theta, orbit.phi, built.window];
  });
  assert.deepEqual(before, after);
  const counts = [];
  for (let i = 0; i < 5; i++) {
    await page.evaluate(() => window.__kartograf.setShowStruct(true));
    await ready(page);
    counts.push(await page.evaluate(() => ({...window.probe().T3.renderer.info.memory})));
  }
  console.log('resources', counts);
  for (const key of ['textures', 'geometries']) assert.ok(counts[4][key] <= counts[0][key] + 2);
}

async function slopeSample(page) {
  return page.evaluate(() => {
    const {T3, built} = window.probe();
    const {normal, position} = T3.terrainGeo.attributes;
    const i = (620 - built.y) * built.cols + 450 - built.x;
    const pixel = T3.terrain.material.map.image.getContext('2d').getImageData(450, 620, 1, 1);
    return [
      position.getX(i),
      position.getY(i),
      position.getZ(i),
      normal.getX(i),
      normal.getY(i),
      normal.getZ(i),
      ...pixel.data,
    ];
  });
}

async function inspection(page) {
  await slopeDocument(page);
  await selectWindow(page, 0, 0, 480, 720);
  const overlap = await slopeSample(page);
  const originalTexture = await page.evaluate(() => window.probe().T3.terrain.material.map.id);
  const outer = await page.evaluate(() => window.probe().T3.terrainGeo.attributes.normal.getX(0));
  assert.ok(Math.abs(outer + 0.1 / Math.sqrt(1.01)) < 0.02);
  await selectWindow(page, 330, 510, 240, 220);
  await ui.runCommand(page, 'topView');
  await ready(page);
  assert.deepEqual(await slopeSample(page), overlap);
  assert.equal(
    await page.evaluate(() => window.probe().T3.terrain.material.map.id),
    originalTexture,
  );
  await slopeMeasurements(page, 1);
  await slopeMeasurements(page, 2);
  await page.screenshot({path: path.join(dir, 'quality-layers.png')});
  await page.evaluate(() => window.__kartograf.setLang('en'));
  assert.match(await page.textContent('#v3Info'), /Native samples.*Spacing/);
  assert.equal(await page.textContent('#v3Native'), 'Inspect here');
  assert.match(await page.textContent('#v3NativeHelp'), /original elevation/);
  await page.evaluate(() => window.__kartograf.setLang('ru'));
  assert.match(await page.textContent('#v3Info'), /Исходные точки/);
  await editWindow(page);
  await page.evaluate(() => {
    window.probe().T3.renderer.capabilities.maxTextureSize = 1024;
  });
  await selectWindow(page, 420, 545, 192, 180);
  const constrained = await grid(page, 192, 180, 420, 545);
  assert.equal(constrained.textureWidth, 192);
  await page.screenshot({path: path.join(dir, 'quality-constrained.png')});
  await ui.openSpace(page, 'caves');
  await ready(page);
  assert.ok(
    await page.evaluate(
      () => !window.probe().built.window && !window.probe().T3.renderer.localClippingEnabled,
    ),
  );
  const outside = await page.evaluate(() => window.__kartograf.project3D(710, 512));
  await page.mouse.click(...outside);
  assert.ok(await page.evaluate(() => window.probe().active.caves[0].points[0].x > 570));
  await page.click('#v2d');
  assert.equal(await page.evaluate(() => window.__kartograf.viewState().view), 'map');
}
async function main() {
  const browser = await chromium.launch(
    launchGL(['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']),
  );
  try {
    const page = await openPage(browser);
    await geometry(page);
    await inspection(page);
  } finally {
    await browser.close();
  }
}
main()
  .catch((err) => {
    errors.push(err.stack);
    process.exitCode = 1;
  })
  .finally(() => console.log(JSON.stringify({errors})));
