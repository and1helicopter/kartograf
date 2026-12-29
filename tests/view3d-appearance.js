// Colour, layer and physical-height checks for the live 3D renderer.
const assert = require('node:assert/strict');
const ui = require('./ui');
const path = require('node:path');
const stone = require('../examples/stone-valley.kartograf.json');

function shot(page, name) {
  return page.screenshot({path: path.join(process.argv[2], 'quality-' + name + '.png')});
}

async function seaSamples(page, top) {
  const samples = await page.evaluate(() => {
    const {T3, elev, N} = window.probe();
    const canvas = document.createElement('canvas');
    const source = T3.renderer.domElement;
    canvas.width = source.width;
    canvas.height = source.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(source, 0, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const point = new window.THREE.Vector3();
    let shelf = 0,
      deep = 0,
      nearCount = 0,
      farCount = 0,
      glare = 0;
    for (let y = 1; y < N - 1; y++) {
      for (let x = 1; x < N - 1; x++) {
        const i = y * N + x;
        if (
          elev[i] >= 0 ||
          elev[i + 1] >= 0 ||
          elev[i - 1] >= 0 ||
          elev[i - N] >= 0 ||
          elev[i + N] >= 0
        )
          continue;
        point.set((x / (N - 1) - 0.5) * 1000, 0, (y / (N - 1) - 0.5) * 1000).project(T3.camera);
        if (Math.abs(point.x) >= 1 || Math.abs(point.y) >= 1) continue;
        const col = Math.floor(((1 + point.x) * canvas.width) / 2);
        const row = Math.floor(((1 - point.y) * canvas.height) / 2);
        const offset = 4 * (row * canvas.width + col);
        const r = pixels[offset],
          g = pixels[offset + 1],
          b = pixels[offset + 2];
        const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        if (Math.min(r, g, b) >= 230) glare++;
        if (elev[i] >= -40) {
          shelf += luminance;
          nearCount++;
        }
        if (elev[i] <= -1000) {
          deep += luminance;
          farCount++;
        }
      }
    }
    return {shelf: shelf / nearCount, deep: deep / farCount, glare, nearCount, farCount};
  });
  console.log('sea', samples);
  assert.equal(samples.glare, 0);
  if (top) assert.ok(samples.shelf - samples.deep >= 15);
}

async function checkCoastDepth(page) {
  const levels = await page.evaluate(() => {
    const {T3, orbit, built} = window.probe();
    const {camera, renderer} = T3;
    const gl = renderer.getContext();
    const depthCodes = 2 ** gl.getParameter(gl.DEPTH_BITS) - 1;
    const depth = (distance) =>
      new window.THREE.Vector3(0, 0, -distance).applyMatrix4(camera.projectionMatrix).z;
    // Check whether the depth buffer can distinguish 20 m of dry land from the sea.
    return ((depth(orbit.r) - depth(orbit.r - 20 * built.upm)) * depthCodes) / 2;
  });
  assert.ok(levels > 1, `20 m at maximum distance span only ${levels} depth levels`);
}

async function starter(page, ready) {
  await ui.openLayers(page);
  await page.uncheck('#v3Labels');
  await ui.closeStructure(page);
  for (const look of ['natural', 'map']) {
    if (look === 'map') await page.selectOption('#v3Look', look);
    await ui.runCommand(page, 'wholeMap');
    await ready(page);
    assert.ok(await page.evaluate(() => !window.probe().T3.scene.fog));
    await shot(page, look + '-default');
    await seaSamples(page, false);
    await page.evaluate(() => window.__kartograf.orbit({r: 6000}));
    await ready(page);
    assert.ok(await page.evaluate(() => !window.probe().T3.scene.fog));
    await checkCoastDepth(page);
    await ui.runCommand(page, 'topView');
    await ready(page);
    await shot(page, look + '-top');
    await seaSamples(page, true);
  }
  await page.selectOption('#v3Look', 'natural');
  await ready(page);
  await page.evaluate(() => {
    const api = window.__kartograf;
    const town = api.world().towns.find((t) => t.name === 'Астера');
    const [x, y] = town.streets.find((st) => st.bridge).pts[0];
    api.orbit({
      tx: (x / 512 - 0.5) * 1000,
      tz: (y / 512 - 0.5) * 1000,
      theta: 0.55,
      phi: 0.82,
      r: 7,
    });
  });
  await ready(page);
  await shot(page, 'astera');
  await ui.openLayers(page);
  await page.check('#v3Labels');
  await ui.closeStructure(page);
}

async function valley(page, ready) {
  await page.evaluate((project) => window.__kartograf.loadProject(project), stone);
  await ready(page);
  for (const scale of [2, 1]) {
    const data = await page.evaluate((value) => {
      const field = document.getElementById('setVscale');
      field.value = value;
      field.dispatchEvent(new Event('change'));
      const {T3, built} = window.probe();
      const lake = T3.lakeMeshes[0];
      return {
        scale: T3.group.scale.y,
        height: (lake.position.y * T3.group.scale.y) / built.upm + value * built.baseH,
        count: T3.lakeMeshes.length,
      };
    }, scale);
    assert.equal(data.scale, scale);
    assert.ok(Math.abs(data.height - 120 * scale) < 0.01 && data.count === 2);
    assert.match(await page.textContent('#v3Info'), new RegExp(scale + '×\\.'));
  }
  for (const [name, x, y, r, theta] of [
    ['lake', 310, 94, 290, 0.6],
    ['falls', 254, 190, 91, 0.46],
    ['bridge', 269, 340, 76, 0.56],
  ]) {
    await page.evaluate(
      ({x, y, r, theta}) => {
        const {built, meshHeight} = window.probe();
        const ty = (meshHeight(built.hg, built.G, x, y) - built.baseH) * built.upm;
        window.__kartograf.orbit({
          tx: (x / 512 - 0.5) * 1000,
          tz: (y / 512 - 0.5) * 1000,
          ty,
          r,
          theta,
          phi: 1.06,
        });
      },
      {x, y, r, theta},
    );
    await ready(page);
    await shot(page, name);
  }
  await ui.openLayers(page);
  await page.uncheck('#v3Water');
  await ui.closeStructure(page);
  assert.ok(await page.evaluate(() => window.probe().T3.lakeMeshes.every((obj) => !obj.visible)));
  await page.evaluate(() => window.__kartograf.setShowStruct(false));
  await ready(page);
  assert.ok(
    await page.evaluate(
      () => window.probe().T3.structGroup.children.length === 0 && !window.probe().T3.water.visible,
    ),
  );
  await page.evaluate(() => window.__kartograf.setShowStruct(true));
  await ui.openLayers(page);
  await page.check('#v3Water');
  await ui.closeStructure(page);
}

async function mapPixels(page, ready, style) {
  const reference = await page.evaluate((id) => {
    const api = window.__kartograf;
    api.setView('map');
    api.setStyle(id);
    const {biome, flushBase, markDirty, baseImg, N} = window.probe();
    if (id === 'pixel') biome.fill(6);
    markDirty(0, 0, N, N);
    flushBase();
    const offset = 4 * (128 * N + 128);
    const rgb = Array.from(baseImg.data.slice(offset, offset + 3));
    api.setView('3d');
    return rgb;
  }, style);
  await ready(page);
  await page.evaluate(() =>
    window.__kartograf.orbit({
      tx: (1000 * 0.5) / 256,
      tz: (1000 * 0.5) / 256,
      r: 3,
      phi: 0.06,
      theta: 0,
    }),
  );
  await ready(page);
  const sample = await page.evaluate(() => {
    const {T3} = window.probe();
    const mat = T3.terrainMaterial;
    const canvas = document.createElement('canvas');
    const rendered = T3.renderer.domElement;
    canvas.width = rendered.width;
    canvas.height = rendered.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(rendered, 0, 0);
    const pixel = (g, x, y) => Array.from(g.getImageData(x, y, 1, 1).data.slice(0, 3));
    return {
      base: pixel(mat.map.image.getContext('2d'), 128, 128),
      frame: pixel(ctx, canvas.width >> 1, canvas.height >> 1),
      unlit:
        mat.isMeshBasicMaterial &&
        !mat.fog &&
        !mat.toneMapped &&
        mat.map.encoding === window.THREE.sRGBEncoding,
    };
  });
  console.log(style, reference, sample);
  assert.ok(sample.unlit);
  assert.deepEqual(sample.base, reference);
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(sample.frame[i] - reference[i]) <= 4);
}

async function colours(page, ready) {
  await page.evaluate(() => {
    const {newDoc, openProject} = window.probe();
    const world = Object.assign(newDoc('world'), {
      name: 'Colour',
      N: 256,
      km: 1,
      elev: new Float32Array(256 ** 2).fill(30),
      biome: new Uint8Array(256 ** 2).fill(13),
    });
    openProject({world, regions: []});
  });
  await page.selectOption('#v3Look', 'map');
  await ready(page);
  for (const style of ['realism', 'pixel']) await mapPixels(page, ready, style);
  await page.evaluate(() => {
    const {biome, N, markDirty} = window.probe();
    for (let y = 0; y < N; y++) biome.fill(13, y * N, y * N + 128);
    markDirty(0, 0, N, N);
    window.__kartograf.setStyle({id: 'realism', palette: {meadow: '#1b9817'}});
  });
  await page.selectOption('#v3Look', 'natural');
  await ready(page);
  const colours = await page.evaluate(() => {
    const {T3, makeNaturalCanvas} = window.probe();
    const pixel = (canvas) => Array.from(canvas.getContext('2d').getImageData(70, 112, 1, 1).data);
    window.__kartograf.orbit({r: 38, tx: 0, tz: 0, theta: 0, phi: 0.45});
    return [pixel(T3.terrainMaterial.map.image), pixel(makeNaturalCanvas(true, true))];
  });
  assert.deepEqual(colours[0], colours[1]);
  assert.ok(colours[0][1] > 3 * colours[0][0]);
  await ready(page);
  await shot(page, 'material-border');
  await page.evaluate(() => window.__kartograf.setStyle('realism'));
}
module.exports = {starter, valley, colours};
