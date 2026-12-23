// The natural look of the 3D map: the shade of the relief agrees with the sun, the normals of the
// whole map arrive, water and sky are there, the map look keeps its own, and nothing is left on the
// graphics card after leaving.
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');
const {openPage, runCase, SOFTWARE_GL} = require('../relief-page');
const dir = process.argv[2];
const NAMES = `T3,RELIEF,CHUNKS,SURF,BUDGET,shadeRelief,SUN_3D,init3D,applyOrbit,orbit,AMP_CORE,
  reliefNormals,measureFrame3D,restFrame3D`;

// a wall across the light on flat ground
function shadeOfWall() {
  const {shadeRelief, SUN_3D} = window.probe(),
    side = 128,
    heights = new Float32Array(side * side);
  for (let y = 0; y < side; y++) heights.fill(300, y * side + 60, y * side + 64);
  const texels = shadeRelief({heights, side, cell: 50, sun: SUN_3D});
  const sunAt = (x) => texels[(64 * side + x) * 4],
    skyAt = (x) => texels[(64 * side + x) * 4 + 1];
  return {before: sunAt(50), behind: sunAt(66), far: sunAt(100), sky: [skyAt(58), skyAt(20)]};
}

// The page keeps to the simple look where the processor draws; a small picture is quick enough.
const openView = async () => {
  const {BUDGET, init3D} = window.probe();
  init3D(window.THREE);
  BUDGET.isSoftware = false;
  document.querySelector('#v3d').click();
  await new Promise((resolve) => setTimeout(resolve, 300));
  await window.__kartograf.whenRefined();
};

const waitForNormals = async () => {
  const {RELIEF} = window.probe(),
    end = performance.now() + 180000; // a busy processor takes more than a minute
  while (RELIEF.tiles.some((tile) => !tile.shown) || RELIEF.isShading) {
    if (performance.now() > end) return false;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return true;
};

/**
 * The texels beside the borders of the tiles, read back from the graphics card, against the normals
 * of the finished heights. A tile may be made before its neighbour is there.
 */
async function compareBorders() {
  const {T3, RELIEF, SURF, AMP_CORE, reliefNormals} = window.probe(),
    gl = T3.renderer.getContext(),
    {side} = RELIEF,
    {data} = SURF.layers[SURF.levels];
  const read = ({x0, y0, w, h}) => {
    const frame = gl.createFramebuffer(),
      texture = T3.renderer.properties.get(RELIEF.normals).__webglTexture,
      texels = new Uint8Array(w * h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.readPixels(x0, y0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, texels);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(frame);
    T3.renderer.state.reset();
    return texels;
  };
  const count = () => {
    let wrong = 0,
      all = 0;
    for (let at = AMP_CORE; at < side; at += AMP_CORE)
      for (const strip of [
        {x0: at - 1, y0: 0, w: 2, h: side},
        {x0: 0, y0: at - 1, w: side, h: 2},
      ]) {
        const shown = read(strip),
          wanted = reliefNormals(strip, {data, side});
        for (let k = 0; k < wanted.length / 2; k++, all++)
          if ([0, 1].some((c) => Math.abs(shown[k * 4 + c] - wanted[k * 2 + c]) > 12)) wrong++;
      }
    return {wrong, all};
  };
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    isFine = ({shown}) => shown && shown !== 'coarse';
  for (const end = performance.now() + 90000; !RELIEF.tiles.every(isFine); await pause(200))
    if (performance.now() > end) throw new Error('the finest normals did not arrive');
  let found = count();
  for (const end = performance.now() + 8000; found.wrong && performance.now() < end; ) {
    await pause(500);
    found = count();
  }
  return found;
}

/** Feeds the rule for detail with times of frames: the step it ends at, and the lowest on the way. */
function feedBudget() {
  const {BUDGET, measureFrame3D, restFrame3D} = window.probe();
  // the frames that the processor has drawn so far may have lowered the detail already
  Object.assign(BUDGET, {step: 0, times: []});
  let now = 0,
    lowest = 0;
  const draw = (gap, isAfterRest = false) => {
    if (isAfterRest) restFrame3D();
    now += gap;
    measureFrame3D(now);
    lowest = Math.max(lowest, BUDGET.step);
  };
  const run = (feed) => {
    now += 1e6; // long after whatever came before
    lowest = BUDGET.step;
    feed(now);
    return {step: BUDGET.step, lowest};
  };
  const forSeconds = (seconds, feed) => () => {
    for (const end = now + seconds * 1000; now < end; ) feed();
  };
  const good = forSeconds(60, () => draw(16.7));
  const result = {
    // every eighth frame waits for the hand, a notch of the wheel comes every 120 ms
    drag: run(
      forSeconds(40, () => {
        for (let k = 0; k < 7; k++) draw(16.7);
        draw(50, true);
      }),
    ),
    wheel: run(forSeconds(40, () => draw(120, true))),
    slow: run(forSeconds(10, () => draw(45))),
    again: run(good),
  };
  Object.assign(BUDGET, {times: [], last: performance.now()});
  return result;
}

// textures, geometries and programs that three.js knows of, and buffers that WebGL holds
async function reopen(times) {
  const {T3} = window.probe(),
    counts = [];
  const gl = T3.renderer.getContext(),
    create = gl.createBuffer.bind(gl),
    remove = gl.deleteBuffer.bind(gl);
  let buffers = 0;
  gl.createBuffer = () => (buffers++, create());
  gl.deleteBuffer = (buffer) => (buffers--, remove(buffer));
  for (let k = 0; k < times; k++) {
    document.querySelector('#v2d').click();
    await new Promise((resolve) => setTimeout(resolve, 200));
    document.querySelector('#v3d').click();
    await new Promise((resolve) => setTimeout(resolve, 300));
    await window.__kartograf.whenRefined();
    const {memory, programs} = T3.renderer.info;
    const own = window.probe().CHUNKS.built.size * 3; // position, normal and morph of a chunk
    counts.push([memory.textures, programs.length, buffers - own]);
  }
  return counts;
}

runCase(
  chromium,
  async (browser, report, errors) => {
    const page = await openPage(browser, dir, errors, NAMES);
    report.shade = await page.evaluate(shadeOfWall);
    assert.ok(report.shade.before > 250 && report.shade.far > 250, 'open ground lies in shadow');
    assert.ok(report.shade.behind < 5, 'no shadow behind the wall');
    assert.ok(report.shade.sky[0] < report.shade.sky[1] - 40, 'the foot of the wall is not darker');

    await page.setViewportSize({width: 640, height: 400});
    await page.evaluate(openView);
    assert.ok(await page.evaluate(waitForNormals), 'the normals of the map did not arrive');
    report.borders = await page.evaluate(compareBorders);
    const {wrong, all} = report.borders;
    assert.ok(all > 10000 && !wrong, `${wrong} of ${all} texels at borders of tiles are wrong`);

    report.budget = await page.evaluate(feedBudget);
    const {drag, wheel, slow, again} = report.budget;
    assert.equal(drag.lowest, 0, 'pauses of the hand lower the detail');
    assert.equal(wheel.lowest, 0, 'turning the wheel slowly lowers the detail');
    assert.ok(slow.step > 0, 'slow frames do not lower the detail');
    assert.equal(again.step, 0, 'the detail does not come back within a minute');

    report.natural = await page.evaluate(() => {
      const {T3} = window.probe();
      return [T3.sky.visible, T3.water.visible, T3.ocean.visible, !!T3.scene.fog];
    });
    assert.deepEqual(report.natural, [true, true, true, false]);
    await page.screenshot({path: path.join(dir, 'natural.png')});

    report.counts = await page.evaluate(reopen, 4);
    const [first, ...later] = report.counts;
    for (const count of later) {
      assert.ok(count[0] <= first[0] && count[1] <= first[1], 'textures or programs pile up');
      assert.ok(count[2] - first[2] <= 6, 'graphics buffers pile up');
    }

    await page.selectOption('#v3Look', 'map');
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 400)));
    await page.evaluate(() => window.__kartograf.whenRefined());
    report.map = await page.evaluate(() => {
      const {T3} = window.probe();
      return [T3.sky.visible, T3.ocean, T3.terrainMaterial.type];
    });
    assert.deepEqual(report.map, [false, null, 'MeshBasicMaterial']);
  },
  SOFTWARE_GL,
);
