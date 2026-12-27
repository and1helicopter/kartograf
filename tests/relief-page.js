'use strict';
// Shared by the relief cases: opens the page with its internals exposed and measures hi-res exports
// inside the page.
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');

/**
 * Launch options of a 3D case: its own software arguments, or with KARTOGRAF_GPU=1 the graphics card of
 * the machine, where the natural look is many times faster.
 */
const launchGL = (softwareArgs) => ({
  args: process.env.KARTOGRAF_GPU
    ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist']
    : softwareArgs,
});

// WebGL without a graphics card
const SOFTWARE_GL = launchGL([
  '--use-gl=swiftshader',
  '--enable-unsafe-swiftshader',
  '--ignore-gpu-blocklist',
]);

/** @param {string} names further names of the page's scope that window.probe() gives out */
async function openPage(browser, dir, errors, names = '') {
  const page = await browser.newPage({locale: 'ru-RU', viewport: {width: 1400, height: 880}});
  page.setDefaultTimeout(400000);
  page.on('pageerror', (err) => errors.push(err.message));
  // three.js reports a shader that does not compile only here
  page.on('console', (message) => {
    if (message.type() === 'error' && /THREE|WebGL|shader/i.test(message.text()))
      errors.push(`console: ${message.text().slice(0, 400)}`);
  });
  const file = path.join(dir, 'test.html');
  const html = fs.readFileSync(file, 'utf8').replace(
    'window.__kartograf = {',
    `window.probe=()=>({elev,N,meta,rivers,active,newDoc,openProject,markDirty,pushUndo,AMP,ampFieldReset,ampStream,ampFieldPrepare,${names}});
window.openFlat=(o)=>openProject({world:Object.assign(newDoc("world"),{name:"Test",biome:new Uint8Array(o.N*o.N).fill(4),...o}),regions:[]});
window.__kartograf = {`,
  );
  await page.route('**/test.html', (route) =>
    route.fulfill({contentType: 'text/html', body: html}),
  );
  await page.goto(pathToFileURL(file).href);
  await page.waitForFunction(() => window.__kartograf?.world());
  await page.evaluate(installHelpers);
  return page;
}

// Helpers that live in the page: the archive is too big to carry over.
function installHelpers() {
  document.querySelector('#banner').hidden = true;
  const entries = (bytes) => {
    const view = new DataView(bytes.buffer),
      files = new Map();
    for (let at = 0; view.getUint32(at, true) === 0x04034b50; ) {
      const method = view.getUint16(at + 8, true),
        size = view.getUint32(at + 18, true),
        nameEnd = at + 30 + view.getUint16(at + 26, true),
        dataAt = nameEnd + view.getUint16(at + 28, true);
      const name = new TextDecoder().decode(bytes.subarray(at + 30, nameEnd));
      files.set(name, {method, data: bytes.subarray(dataAt, dataAt + size)});
      at = dataAt + size;
    }
    return files;
  };
  const inflate = async (data, format) =>
    new Uint8Array(
      await new Response(
        new Blob([data]).stream().pipeThrough(new DecompressionStream(format)),
      ).arrayBuffer(),
    );
  // 16-bit grey, one IDAT, no row filter: what the page writes
  const decodePng = async (png) => {
    const view = new DataView(png.buffer, png.byteOffset),
      side = view.getUint32(16);
    let at = 8;
    while (view.getUint32(at + 4) !== 0x49444154) at += view.getUint32(at) + 12;
    const raw = await inflate(png.subarray(at + 8, at + 8 + view.getUint32(at)), 'deflate');
    const out = new Uint16Array(side * side);
    for (let y = 0; y < side; y++) {
      const row = y * (side * 2 + 1) + 1;
      if (raw[row - 1] !== 0) throw new Error('unexpected PNG filter ' + raw[row - 1]);
      for (let x = 0; x < side; x++)
        out[y * side + x] = (raw[row + 2 * x] << 8) | raw[row + 2 * x + 1];
    }
    return out;
  };
  window.hiResExport = async (tileRes, tiles) => {
    const started = performance.now();
    const options = {engine: true, glb: false, td: false, project: false, mu: false};
    const result = await window.__kartograf.buildExport(
      {...options, res: 1025, hires: true, tileRes, tiles},
      () => {},
    );
    const ms = Math.round(performance.now() - started);
    const files = entries(new Uint8Array(await result.blob.arrayBuffer()));
    const world = files.get('engine/world.json'),
      text = world.method === 8 ? await inflate(world.data, 'deflate-raw') : world.data;
    const {min_height_m: lo, max_height_m: hi} = JSON.parse(
      new TextDecoder().decode(text),
    ).heightmap;
    const tile = (i, j) => decodePng(files.get(`engine/heightmap_tiles/tile_${i}_${j}.png`).data);
    return {ms, lo, hi, tile, tileRes, tiles, G: tiles * (tileRes - 1) + 1};
  };
  window.mapHash = () => {
    const words = new Uint32Array(window.probe().elev.buffer);
    let hash = 5381;
    for (const word of words) hash = Math.imul(hash ^ word, 16777619);
    return hash;
  };
}

// AC-4 and AC-5 on every tile of an export: block means, summit, coast, samples at the ends of the
// range
async function measureExport() {
  const {elev, N} = window.probe(),
    out = window.exported,
    BLOCK = 32,
    blocks = Math.ceil(N / BLOCK);
  const sum = new Float64Array(blocks * blocks),
    count = new Float64Array(blocks * blocks);
  const step = (out.hi - out.lo) / 65535;
  const isInland = (x, y) => {
    const sign = elev[y * N + x] > 0;
    if (Math.abs(elev[y * N + x]) <= 20) return false;
    for (let j = Math.max(0, y - 1); j <= Math.min(N - 1, y + 1); j++)
      for (let i = Math.max(0, x - 1); i <= Math.min(N - 1, x + 1); i++)
        if (elev[j * N + i] > 0 !== sign) return false;
    return true;
  };
  const inland = new Uint8Array(N * N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) inland[y * N + x] = isInland(x, y) ? 1 : 0;
  let top = -Infinity,
    flipped = 0,
    atEnds = 0;
  for (let tz = 0; tz < out.tiles; tz++)
    for (let tx = 0; tx < out.tiles; tx++) {
      const tile = await out.tile(tx, tz),
        R = out.tileRes;
      for (let k = 0; k < tile.length; k++) if (tile[k] === 0 || tile[k] === 65535) atEnds++;
      for (let y = 0; y < R - 1; y += 4)
        for (let x = 0; x < R - 1; x += 4) {
          const h = out.lo + tile[y * R + x] * step;
          const mx = Math.floor(((tx * (R - 1) + x) / (out.G - 1)) * N + 1e-6),
            my = Math.floor(((tz * (R - 1) + y) / (out.G - 1)) * N + 1e-6);
          const block = Math.floor(my / BLOCK) * blocks + Math.floor(mx / BLOCK);
          sum[block] += h;
          count[block]++;
          if (h > top) top = h;
          if (inland[my * N + mx] && h > 0 !== elev[my * N + mx] > 0) flipped++;
        }
    }
  let mapTop = -Infinity;
  for (const h of elev) if (h > mapTop) mapTop = h;
  const drifts = [];
  for (let b = 0; b < blocks * blocks; b++) {
    let mean = 0,
      isLand = true;
    for (let y = 0; y < BLOCK && isLand; y++)
      for (let x = 0; x < BLOCK; x++) {
        const h = elev[(Math.floor(b / blocks) * BLOCK + y) * N + (b % blocks) * BLOCK + x];
        mean += h / BLOCK / BLOCK;
        if (!(h > 0)) isLand = false;
      }
    if (isLand) drifts.push(+(sum[b] / count[b] - mean).toFixed(2));
  }
  drifts.sort((a, b) => Math.abs(b) - Math.abs(a));
  return {
    ms: out.ms,
    range: [out.lo, out.hi],
    landBlocks: drifts.length,
    worstDrifts: drifts.slice(0, 5),
    summit: +(top - mapTop).toFixed(1),
    flipped,
    atEnds,
  };
}

/** The way every relief case ends: errors into the report, exit code for the runner. */
async function runCase(chromium, body, launch = {}) {
  const errors = [],
    report = {},
    browser = await chromium.launch(launch);
  try {
    await body(browser, report, errors);
  } catch (e) {
    // the runner reads the list up to the first closing bracket
    errors.push(e.stack.replaceAll(/[[\]"]/g, ' '));
  }
  await browser.close();
  console.log(JSON.stringify({...report, errors}, null, 1));
  process.exit(errors.length ? 1 : 0);
}

/** Opens 3D and waits until the ground has the detail that the view needs. */
async function openTerrain(page) {
  await page.click('#v3d');
  await page.waitForFunction(
    () =>
      document.querySelector('#load3d').hidden && window.__kartograf.terrainInfo().state !== 'raw',
  );
  await page.evaluate(() => window.__kartograf.whenRefined());
}

module.exports = {SOFTWARE_GL, launchGL, openTerrain, openPage, measureExport, runCase};
