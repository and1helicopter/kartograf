// Coordinate grid: one state for 2D and 3D, steps and coordinates, settings, shortcut, places of the
// lines in the picture, labels, and that nothing of it gets into what is saved or exported.
// Parts: map (2D), view (3D from above), walk.
const assert = require('node:assert/strict');
const path = require('node:path');
const ui = require('../ui');
const {chromium} = require('playwright');
const {openPage, openTerrain, runCase, SOFTWARE_GL} = require('../relief-page');
const dir = process.argv[2];
const NAMES = [
  'cam,draw,hover,built,T3,GRID3D,gridUniforms,orbit,CHUNKS,WALK,WALKING,BORES,v3,mapGrid,toScreen',
  'updateReadout,buildGLB,drawCaves3D,resetOrbit,surfaceAt',
  'vExag,build3D,docs,toShown,groundAtM,toAltitude,lookFromWalk3D',
].join();

const near = (value, wanted, tolerance, text) =>
  assert.ok(Math.abs(value - wanted) <= tolerance, `${text}: ${value}, not ${wanted}`);
const shot = (page, name) => page.screenshot({path: path.join(dir, `grid-${name}.png`)});
const grid = (page) => page.evaluate(() => window.__kartograf.grid());
const frames = (page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

async function setField(page, id, value) {
  await page.evaluate(
    ([field, v]) => {
      const element = document.getElementById(field);
      // the labels are a row of radio buttons
      const choice = element.querySelector(`[type="radio"][value="${v}"]`);
      if (choice) choice.checked = true;
      else if (element.type === 'checkbox') element.checked = v;
      else element.value = v;
      (choice || element).dispatchEvent(new Event('change', {bubbles: true}));
    },
    [id, value],
  );
  await frames(page);
}

const press = (page, options, target = 'body') =>
  page.evaluate(
    ([init, selector]) =>
      document
        .querySelector(selector)
        .dispatchEvent(
          new KeyboardEvent('keydown', {bubbles: true, cancelable: true, shiftKey: true, ...init}),
        ),
    [{key: 'G', code: 'KeyG', ...options}, target],
  );

/** Whether a key press changes the switch. */
async function toggles(page, options, target) {
  const before = (await grid(page)).on;
  await press(page, options, target);
  return (await grid(page)).on !== before;
}

/* ---------- 2D ---------- */

async function checkState(page) {
  const boxes = () =>
    page.evaluate(() => ['gridOn', 'v3Grid'].map((id) => document.getElementById(id).checked));
  assert.deepEqual(await boxes(), [false, false], 'the grid is on in a new browser');
  await setField(page, 'gridOn', true);
  assert.deepEqual(await boxes(), [true, false], 'one view switches the grid of the other');
  await setField(page, 'v3Grid', true);
  assert.deepEqual(await boxes(), [true, true]);
  await setField(page, 'v3Grid', false);
  assert.deepEqual(await boxes(), [true, false]);
  const wanted = {on: true, step: 2500, labels: 'km', origin: 'corner', show: 'axes'};
  await setField(page, 'gridStep', '2500');
  await setField(page, 'gridLabels', 'km');
  await setField(page, 'gridOrigin', 'corner');
  await setField(page, 'gridShow', 'axes');
  const stateAfter = async (record) => {
    if (record) await page.evaluate((text) => localStorage.setItem('kartograf.grid', text), record);
    await page.reload();
    await page.waitForFunction(() => window.__kartograf?.world());
    const {on, step, labels, origin, show} = await grid(page);
    return {on, step, labels, origin, show};
  };
  assert.deepEqual(await stateAfter(), wanted, 'the state is lost on reload');
  const defaults = {on: false, step: null, labels: 'auto', origin: 'centre', show: 'both'};
  for (const record of ['"bogus"', '{"step":-5,"origin":"x"}', '{"on":1}', '{broken', 'null'])
    assert.deepEqual(await stateAfter(record), defaults, `record ${record}`);
  assert.deepEqual(await stateAfter('{"on":true,"step":1e9,"labels":7}'), {
    ...defaults,
    on: true,
    step: 1000000,
  });
  await stateAfter('null');
}

const FLAT = {N: 512, km: 40};
const openFlatMap = (page, {N, km} = FLAT, height = 100) =>
  page.evaluate(
    ([n, side, h]) => window.openFlat({N: n, km: side, elev: new Float32Array(n * n).fill(h)}),
    [N, km, height],
  );

async function checkKeys2D(page) {
  const tool = () => page.evaluate(() => window.__kartograf.tool());
  await press(page, {key: 'r', code: 'KeyR', shiftKey: false});
  const before = await tool();
  assert.ok(await toggles(page, {}), 'Shift+G does nothing in 2D');
  assert.ok(await toggles(page, {key: 'П'}), 'Shift+G on a Russian layout');
  assert.ok(!(await toggles(page, {repeat: true})), 'a held key toggles again');
  assert.equal(await tool(), before, 'Shift+G changes the tool');
  assert.ok(!(await toggles(page, {key: 'g', shiftKey: false})), 'plain G toggles the grid');
  assert.equal(await tool(), 'biome');
  assert.ok(!(await toggles(page, {ctrlKey: true})));
  await ui.openProject(page);
  assert.ok(!(await toggles(page, {}, '#worldKm')), 'typing in a field toggles the grid');
  await page.click('#closeProject');
  await page.evaluate(() => window.__kartograf.openSettings());
  assert.ok(!(await toggles(page, {})), 'the grid toggles behind the settings');
  await press(page, {key: 'Escape', code: 'Escape', shiftKey: false});
  for (const space of ['sketch', 'atlas']) {
    await ui.openSpace(page, space);
    assert.ok(!(await toggles(page, {})), `the grid toggles in ${space}`);
  }
  await page.click('#v2d');
}

const canvasHash = (page) =>
  page.evaluate(() => {
    window.probe().draw();
    return document.querySelector('#view').toDataURL();
  });

async function checkSettings(page) {
  await setField(page, 'gridOn', true);
  await page.evaluate(() => window.__kartograf.openSettings());
  let picture = await canvasHash(page);
  for (const [id, field, value] of [
    ['gridShow', 'show', 'grid'],
    ['gridShow', 'show', 'axes'],
    ['gridShow', 'show', 'both'],
    ['gridLabels', 'labels', 'm'],
    ['gridLabels', 'labels', 'none'],
    ['gridLabels', 'labels', 'auto'],
    ['gridOrigin', 'origin', 'corner'],
    ['gridOrigin', 'origin', 'centre'],
  ]) {
    await setField(page, id, value);
    assert.equal((await grid(page))[field], value);
    const next = await canvasHash(page);
    assert.notEqual(next, picture, `${id} = ${value} does not change the picture`);
    picture = next;
  }
  for (const [text, step] of [
    ['3000', 3000],
    ['', null],
    ['0', null],
    ['-3', null],
    ['0.2', 1],
    ['5000000', 1000000],
  ]) {
    await setField(page, 'gridStep', text);
    assert.equal((await grid(page)).step, step, `step «${text}»`);
  }
  await page.evaluate(() => document.querySelector('#gridShow').scrollIntoView({block: 'center'}));
  await shot(page, 'settings');
  await setField(page, 'gridStep', '');
  await press(page, {key: 'Escape', code: 'Escape', shiftKey: false});
}

const ROUND = [1, 2, 5];
async function checkSteps(page, report) {
  report.steps = [];
  for (const zoom of [0.7, 1.43, 4, 13, 47]) {
    const {major, minor, mpp, parts} = await page.evaluate((z) => {
      window.probe().cam.zoom = z;
      window.probe().draw();
      return window.__kartograf.grid();
    }, zoom);
    report.steps.push([zoom, major, minor]);
    const ten = 10 ** Math.floor(Math.log10(major * 1.000001)),
      lead = Math.round(major / ten);
    assert.ok(ROUND.includes(lead), `step ${major}`);
    assert.equal(parts, lead === 2 ? 4 : 5);
    near(minor * parts, major, 1e-6, 'minor step');
    assert.ok(major / mpp >= 90 - 1e-6, `major lines ${major / mpp} px apart`);
    const smaller = lead === 1 ? ten / 2 : lead === 2 ? ten : 2 * ten;
    assert.ok(smaller / mpp < 90, `a step of ${smaller} m would do at zoom ${zoom}`);
  }
  await setField(page, 'gridStep', '1');
  await page.click('#zFit');
  report.crowded = await page.evaluate(() => {
    const times = [];
    for (let k = 0; k < 7; k++) {
      const start = performance.now();
      window.probe().draw();
      times.push(performance.now() - start);
    }
    const {major, minor, mpp} = window.__kartograf.grid();
    return {pixels: major / mpp, minor, ms: times.sort((a, b) => a - b)[3]};
  });
  assert.ok(report.crowded.pixels >= 8 && report.crowded.ms < 50, JSON.stringify(report.crowded));
  await setField(page, 'gridStep', '');
}

async function readout(page, x, y) {
  await page.evaluate(([px, py]) => window.probe().updateReadout(px, py), [x, y]);
  await frames(page); // the translation follows the change of the text
  return page.textContent('#roXY');
}

async function checkCoordinates(page, report) {
  const at = 512 / 40; // pixels in a kilometre
  assert.equal(await readout(page, 256, 256), '0 · 0');
  assert.equal(await readout(page, 256 + 10 * at, 256 - 5 * at), '10 км · 5 км');
  assert.equal(await readout(page, 256 - 10 * at, 256 + 5 * at), '−10 км · −5 км');
  assert.equal(await readout(page, 255, 256), '−78 м · 0');
  await page.evaluate(() => window.__kartograf.setLang('en'));
  assert.equal(await readout(page, 256 + 1.25 * at, 256), '1.25 km · 0');
  await page.evaluate(() => window.__kartograf.setLang('ru'));
  assert.equal(await readout(page, 256 + 1.25 * at, 256), '1,25 км · 0');
  await setField(page, 'gridOrigin', 'corner');
  assert.equal(await readout(page, 384, 320), '30 км · 25 км');
  await setField(page, 'gridOn', false);
  assert.equal(await readout(page, 384, 320), '30 км · 25 км');
  assert.equal(await readout(page, 256 + 1.25 * at, 0), '21 км · 0.0 м', 'the old way of writing');
  await setField(page, 'gridOrigin', 'centre');

  // pixels on a line, in the middle of a cell and outside the map
  const pixels = () =>
    page.evaluate((scale) => {
      const {cam, draw, toScreen} = window.probe(),
        canvas = document.querySelector('#view');
      draw();
      const {major, parts} = window.__kartograf.grid(),
        km = major / 1000;
      const read = ([x, y]) => [
        ...canvas.getContext('2d').getImageData(Math.floor(x), Math.floor(y), 1, 1).data,
      ];
      const cell = km / parts;
      return {
        line: read(toScreen(256 + km * scale, 256 - 0.5 * cell * scale)),
        cell: read(toScreen(256 + (km + 0.5 * cell) * scale, 256 - 0.5 * cell * scale)),
        outside: read([cam.x - 6, cam.y + 200]),
      };
    }, at);
  const off = await pixels();
  await setField(page, 'gridOn', true);
  const on = await pixels();
  report.pixels = {off, on};
  assert.notDeepEqual(on.line, off.line, 'no line where one is due');
  assert.deepEqual(on.cell, off.cell);
  assert.deepEqual(on.outside, off.outside);

  const {written} = await grid(page);
  report.labels2D = written.map(({text}) => text);
  assert.ok(written.some(({text}) => text === '−10 км'));
  assert.equal(written.filter(({text}) => text === '0').length, 1);
  const wrong = await page.evaluate(() => {
    const {cam, N, meta} = {...window.probe()};
    const pixel = (metres) => (metres / (meta.km * 1000) + 0.5) * N * cam.zoom;
    return window.__kartograf
      .grid()
      .written.filter(
        ({axis, value, x, y}) =>
          (axis === 'x' && Math.abs(cam.x + pixel(value) + 5 - x) > 1) ||
          (axis === 'y' && Math.abs(cam.y + pixel(-value) - 9 - y) > 1),
      );
  });
  assert.deepEqual(wrong, [], 'labels away from their lines');
}

/** Everything that is saved is the same with the grid and without it. */
async function checkOverlay(page) {
  const save = () =>
    page.evaluate(async () => {
      const api = window.__kartograf,
        digest = async (body) => {
          const bytes = await new Response(body).arrayBuffer(),
            hash = await crypto.subtle.digest('SHA-1', bytes);
          return [...new Uint8Array(hash)].join();
        };
      const project = {...api.serializeProject(), savedAt: ''},
        town = api.world().towns[0];
      return {
        picture: await digest(await api.mapPicture()),
        town: town ? await digest(await api.mapPicture(town)) : '',
        project: await digest(JSON.stringify(project)),
        style: JSON.stringify(await api.styleFiles()),
        glb: await digest(await window.probe().buildGLB(129, 256)),
        undo: api.undoN(),
        dirty: api.saveInfo().dirty,
      };
    });
  await setField(page, 'gridOn', true);
  const withGrid = await save();
  await setField(page, 'gridOn', false);
  assert.deepEqual(await save(), withGrid);
  assert.ok(withGrid.town, 'no town to compare');
  await setField(page, 'gridOn', true);
}

async function drawMaps(page) {
  await page.evaluate(() => document.fonts.ready);
  for (const origin of ['centre', 'corner'])
    for (const show of ['both', 'grid', 'axes']) {
      await setField(page, 'gridOrigin', origin);
      await setField(page, 'gridShow', show);
      await shot(page, `2d-${origin}-${show}`);
    }
  await setField(page, 'gridOrigin', 'centre');
  await setField(page, 'gridShow', 'both');
  await page.evaluate(() => {
    const {cam} = window.probe();
    cam.zoom *= 8;
    cam.x = -2300;
    cam.y = -1500;
    window.probe().draw();
  });
  await shot(page, '2d-near');
}

/* ---------- 3D ---------- */

/** The picture of the 3D view as it is drawn now, kept in the page under a name. */
const keepPicture = (page, name) =>
  page.evaluate((key) => {
    const {T3} = window.probe(),
      canvas = document.createElement('canvas'),
      source = T3.renderer.domElement;
    canvas.width = source.width;
    canvas.height = source.height;
    canvas.getContext('2d').drawImage(source, 0, 0);
    (window.pictures ||= {})[key] = canvas
      .getContext('2d')
      .getImageData(0, 0, canvas.width, canvas.height);
  }, name);

/** Greatest change between the kept pictures around places of the map given in kilometres from the centre. */
const changesAt = (page, places, reach) =>
  page.evaluate(
    ([points, around]) => {
      const {on, off} = window.pictures,
        {T3, N, meta} = window.probe(),
        bounds = T3.renderer.domElement.getBoundingClientRect(),
        ratio = on.width / bounds.width;
      return points.map(([east, north]) => {
        const at = window.__kartograf.project3D(
          (east / meta.km + 0.5) * N,
          (0.5 - north / meta.km) * N,
        );
        const [x, y] = [(at[0] - bounds.left) * ratio, (at[1] - bounds.top) * ratio].map(
          Math.floor,
        );
        let change = 0;
        for (let j = y - around; j <= y + around; j++)
          for (let i = x - around; i <= x + around; i++)
            for (let c = 0; c < 3; c++) {
              const k = 4 * (j * on.width + i) + c;
              change = Math.max(change, Math.abs(on.data[k] - off.data[k]));
            }
        return change;
      });
    },
    [places, reach],
  );

async function pictures(page) {
  for (const [name, isOn] of [
    ['off', false],
    ['on', true],
  ]) {
    await setField(page, 'v3Grid', isOn);
    await page.waitForTimeout(150);
    await keepPicture(page, name);
  }
}

const settle = (page, limit = 20000) =>
  page.evaluate(
    (ms) =>
      Promise.race([
        window.__kartograf.whenRefined(),
        new Promise((resolve) => setTimeout(resolve, ms)),
      ]).then(() => {}),
    limit,
  );

const setStretch = async (page, value) => {
  await setField(page, 'setVscale', value);
  await settle(page);
};

/** A map with hills, a sea in the west and lines at known kilometres. */
const openHills = (page) =>
  page.evaluate(() => {
    const N = 512,
      elev = new Float32Array(N * N);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++)
        elev[y * N + x] =
          (x - 170) * 3 + 260 * Math.sin(x / 23) * Math.cos(y / 31) * Math.min(1, x / 170);
    window.openFlat({N, km: 40, elev});
  });

async function checkAccuracy(page, report) {
  await page.evaluate(() => document.querySelector('[data-command="topView"]').click());
  await setField(page, 'gridStep', '5000');
  await setField(page, 'v3Look', 'map');
  report.accuracy = {};
  for (const stretch of [1, 3]) {
    await page.waitForFunction(() => document.querySelector('#load3d').hidden);
    await setStretch(page, stretch);
    await pictures(page);
    const lines = await changesAt(
        page,
        [
          [5, 2.5],
          [10, -7.5],
          [2.5, 10],
        ],
        1,
      ),
      cells = await changesAt(
        page,
        [
          [7.5, 8.5],
          [3.5, -8.5],
        ],
        1,
      );
    report.accuracy[stretch] = {lines, cells};
    assert.ok(Math.min(...lines) > 20, `no line at vertical scale ${stretch}: ${lines}`);
    assert.ok(Math.max(...cells) <= 8, `a line inside a cell: ${cells}`);

    const heights = await page.evaluate(() => {
      const {built, vExag, surfaceAt, N, meta} = window.probe(),
        unit = built.upm * vExag();
      return window.__kartograf.grid().written.map(({axis, value, place: [east, y, south]}) => {
        const ground = surfaceAt((east / 1000 + 0.5) * N, (south / 1000 + 0.5) * N);
        const altitude = axis === 'z' ? value : Math.max(0, ground);
        const coordinate = {x: east * meta.km, y: -south * meta.km}[axis] ?? value;
        return [axis, y / unit - (altitude - built.baseH), coordinate - value];
      });
    });
    report.accuracy[stretch].labels = heights.length;
    assert.ok(heights.some(([axis]) => axis === 'z') && heights.some(([axis]) => axis === 'x'));
    for (const [axis, height, coordinate] of heights) {
      near(height, 0, 0.5, `height of a label of ${axis}`);
      near(coordinate, 0, 0.5, `place of a label of ${axis}`);
    }
  }
  await setStretch(page, 1);
  const foot = await page.evaluate(() => {
    const {GRID3D, built, toShown} = window.probe();
    return GRID3D.pole.material.uniforms.uFoot.value[1] - toShown(0) * built.upm;
  });
  near(foot, 0, 1e-9, 'foot of the height axis');
  await setField(page, 'gridStep', '');
}

/** A brush stroke lifts the labels with the ground. */
async function checkStroke(page, report) {
  report.stroke = await page.evaluate(async () => {
    const {surfaceAt, N, elev, markDirty, build3D, built} = window.probe(),
      api = window.__kartograf;
    const height = () => api.grid().written.find(({axis}) => axis === 'origin').place[1];
    const before = height();
    for (let y = -30; y <= 30; y++)
      for (let x = -30; x <= 30; x++) elev[(N / 2 + y) * N + N / 2 + x] += 400;
    markDirty(N / 2 - 30, N / 2 - 30, N / 2 + 31, N / 2 + 31);
    build3D(true);
    await api.whenRefined();
    return {
      rise: (height() - before) / built.upm,
      gap: height() / built.upm - surfaceAt(N / 2, N / 2),
    };
  });
  near(report.stroke.gap, 0, 0.5, 'label over the edited ground');
  assert.ok(report.stroke.rise > 300, `the label rose ${report.stroke.rise} m`);
}

async function checkCost(page, report) {
  const state = () =>
    page.evaluate(() => {
      const {T3} = window.probe(),
        {programs, memory, render} = T3.renderer.info;
      return {
        terrain: T3.terrain.id,
        programs: programs.length,
        geometries: memory.geometries,
        textures: memory.textures,
        calls: render.calls,
      };
    });
  await setField(page, 'v3Grid', false);
  await page.waitForTimeout(200);
  const before = await state();
  for (let k = 0; k < 10; k++) {
    await setField(page, 'v3Grid', true);
    await setField(page, 'v3Grid', false);
  }
  await page.waitForTimeout(200);
  assert.deepEqual(await state(), before, 'toggling leaves something behind');
  report.cost = before;

  await setField(page, 'v3Grid', true);
  report.times = await page.evaluate(async () => {
    const {T3, orbit} = window.probe(),
      api = window.__kartograf,
      gl = T3.renderer.getContext(),
      from = orbit.theta;
    const box = document.querySelector('#v3Grid'),
      pixel = new Uint8Array(4);
    const count = window.isOnCard ? 200 : 8;
    const median = async (isOn) => {
      box.checked = isOn;
      box.onchange({target: box});
      const times = [];
      for (let k = 0; k < count; k++) {
        const start = performance.now();
        api.orbit({theta: from + k * 0.01});
        T3.renderer.render(T3.scene, T3.camera);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); // waits for the card
        times.push(performance.now() - start);
      }
      return times.sort((a, b) => a - b)[Math.floor(count / 2)];
    };
    const rounds = [];
    for (let k = 0; k < 3; k++) rounds.push([await median(false), await median(true)]);
    return rounds;
  });
  const best = [0, 1].map((k) => Math.min(...report.times.map((round) => round[k])));
  if (process.env.KARTOGRAF_GPU)
    assert.ok(best[1] - best[0] <= Math.max(1, best[0] * 0.1), `frame times ${best}`);
}

/** The view that nobody moves draws nothing. */
async function checkRest(page, report) {
  await settle(page);
  await page.waitForTimeout(1200);
  report.restFrames = await page.evaluate(async () => {
    const {renderer} = window.probe().T3,
      before = renderer.info.render.frame;
    await new Promise((done) => setTimeout(done, 800));
    return renderer.info.render.frame - before;
  });
  assert.equal(report.restFrames, 0, 'the grid keeps the view busy');
}

async function drawViews(page) {
  await ui.runCommand(page, 'wholeMap');
  for (const look of ['natural', 'map']) {
    await setField(page, 'v3Look', look);
    await page.waitForFunction(() => document.querySelector('#load3d').hidden);
    for (const [name, place] of [
      ['above', {r: 1300, phi: 0.5, theta: 0.4, tx: 0, tz: 0}],
      ['low', {r: 330, phi: 1.32, theta: 0.65, tx: 120, tz: 130}],
      ['shore', {r: 90, phi: 1.1, theta: 0.65, tx: 240, tz: -20}],
    ]) {
      await page.evaluate((o) => window.__kartograf.orbit(o), place);
      await settle(page);
      await page.waitForTimeout(300);
      await shot(page, `3d-${look}-${name}`);
    }
  }
}

/** An inspection window of a large map: nothing outside it. */
async function checkWindow(page, report) {
  await page.evaluate(() => {
    const N = 1200,
      elev = new Float32Array(N * N);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) elev[y * N + x] = 120 + 200 * Math.sin(x / 40) * Math.cos(y / 55);
    window.openFlat({N, km: 24, elev});
  });
  await page.waitForFunction(
    () =>
      document.querySelector('#load3d').hidden &&
      window.probe().built?.doc === window.probe().active,
  );
  await page.evaluate(() => {
    for (const [id, value] of Object.entries({v3WinX: 640, v3WinY: 640, v3WinW: 400, v3WinH: 300}))
      document.getElementById(id).value = value;
    document.querySelector('#v3WinApply').click();
  });
  await page.waitForFunction(() => window.probe().built?.window);
  await page.waitForTimeout(700);
  await setField(page, 'v3Grid', true);
  report.window = await page.evaluate(() => {
    const {built, GRID3D} = window.probe();
    const labels = window.__kartograf.grid().written;
    return {
      count: labels.length,
      isPoleShown: GRID3D.pole.visible,
      outside: labels.filter(
        ({place: [x, , z]}) =>
          x < built.left - 0.01 ||
          x > built.right + 0.01 ||
          z < built.north - 0.01 ||
          z > built.south + 0.01,
      ).length,
    };
  });
  assert.ok(report.window.count > 0 && !report.window.outside && !report.window.isPoleShown);
  await shot(page, '3d-window');
}

/* ---------- on foot ---------- */

const walkStep = (page, seconds, ...codes) =>
  page.evaluate(([s, keys]) => window.__kartograf.walk().step(s, keys), [seconds, codes]);

/** Lines near the east edge of a map 5000 km wide are where they belong, also after a few steps. */
async function checkWideMap(page, report) {
  await openFlatMap(page, {N: 256, km: 5000}, 300);
  await openTerrain(page);
  await setField(page, 'v3Look', 'map');
  await page.waitForFunction(() => document.querySelector('#load3d').hidden);
  await page.evaluate(() => {
    const {WALK} = window.probe();
    window.__kartograf.walk().start(255.3, 100);
    Object.assign(WALK, {pitch: -35, yaw: 20});
    window.__kartograf.walk().step(1 / 60);
  });
  await settle(page, 8000);
  report.wide = [];
  for (let k = 0; k < 3; k++) {
    await walkStep(page, 0.4, 'KeyW');
    await walkStep(page, 0.6);
    await pictures(page);
    const state = await page.evaluate(() => {
      // the nearest crossing ahead and the middle of a small cell beside it, in true numbers
      const {WALK, T3, built, toShown, groundAtM} = window.probe(),
        {major, parts} = window.__kartograf.grid(),
        yaw = (WALK.yaw * Math.PI) / 180;
      const [x, z] = [WALK.x + 3 * Math.sin(yaw), WALK.z - 3 * Math.cos(yaw)].map(
        (v) => Math.round(v / major) * major,
      );
      const canvas = T3.renderer.domElement,
        {on, off} = window.pictures;
      const change = (east, south) => {
        const at = new T3.THREE.Vector3(east, toShown(groundAtM(east, south)), south)
          .multiplyScalar(built.upm)
          .project(T3.camera);
        const px = Math.floor(((at.x + 1) / 2) * canvas.width),
          py = Math.floor(((1 - at.y) / 2) * canvas.height);
        let most = 0;
        for (let j = -1; j <= 1; j++)
          for (let i = -1; i <= 1; i++) {
            const p = 4 * ((py + j) * canvas.width + px + i);
            for (let c = 0; c < 3; c++)
              most = Math.max(most, Math.abs(on.data[p + c] - off.data[p + c]));
          }
        return most;
      };
      const half = major / parts / 2;
      return {
        major,
        line: change(x + 2 * half * 0.5, z),
        cross: change(x, z - half),
        cell: change(x + half, z - half),
      };
    });
    report.wide.push(state);
    await shot(page, 'walk-wide');
    assert.ok(state.line > 20 && state.cross > 20, `no line on foot: ${JSON.stringify(state)}`);
    assert.ok(state.cell <= 8, `a line in a cell on foot: ${JSON.stringify(state)}`);
  }
}

/** The labels take no longer on a wide map: they are made anew for every frame of a walk. */
async function checkWideCost(page, report) {
  await setField(page, 'v3Grid', true);
  report.wideFrame = await page.evaluate(() => {
    const {lookFromWalk3D} = window.probe(),
      times = [];
    for (let k = 0; k < 21; k++) {
      const start = performance.now();
      lookFromWalk3D();
      times.push(performance.now() - start);
    }
    return times.sort((a, b) => a - b)[10];
  });
  assert.ok(report.wideFrame < 8, `${report.wideFrame} ms per frame for the grid on a wide map`);
}

/**
 * Lines on the sea of a very wide map have no gaps, although its surface is only two triangles. At
 * 5000 km the software renderer loses those triangles next to the camera, and the sea with them.
 */
async function checkWideSea(page, report) {
  const km = process.env.KARTOGRAF_GPU ? 5000 : 2000;
  await openFlatMap(page, {N: 256, km}, -100);
  await openTerrain(page);
  report.sea = {};
  for (const look of ['natural', 'map']) {
    await setField(page, 'v3Look', look);
    await page.waitForFunction(() => document.querySelector('#load3d').hidden);
    await page.evaluate(() => {
      window.__kartograf.walk().leave();
      window.__kartograf.walk().start(230.3, 100);
      Object.assign(window.probe().WALK, {pitch: -35, yaw: 20});
      window.__kartograf.walk().step(1 / 60);
    });
    await settle(page, 8000);
    await pictures(page);
    await shot(page, `sea-wide-${look}`);
    const found = await page.evaluate(() => {
      const {WALK, T3, built, toShown} = window.probe(),
        {major, parts} = window.__kartograf.grid(),
        {on, off} = window.pictures;
      const change = (east, south) => {
        const at = new T3.THREE.Vector3(east, toShown(0), south)
          .multiplyScalar(built.upm)
          .project(T3.camera);
        const px = Math.floor(((at.x + 1) / 2) * on.width),
          py = Math.floor(((1 - at.y) / 2) * on.height);
        if (at.z > 1 || px < 2 || py < 2 || px > on.width - 3 || py > on.height - 3) return null;
        let most = 0;
        for (let j = -1; j <= 1; j++)
          for (let i = -1; i <= 1; i++)
            for (let c = 0; c < 3; c++) {
              const p = 4 * ((py + j) * on.width + px + i) + c;
              most = Math.max(most, Math.abs(on.data[p] - off.data[p]));
            }
        return most;
      };
      // along the lines around the place that is looked at, and through the middles of small cells
      const yaw = (WALK.yaw * Math.PI) / 180,
        [x, z] = [WALK.x + 40 * Math.sin(yaw), WALK.z - 40 * Math.cos(yaw)].map(
          (v) => Math.round(v / major) * major,
        );
      const small = major / parts,
        found = {major, lines: [], cells: []};
      for (let k = -60; k <= 60; k++) {
        found.lines.push(change(x + (k * major) / 40, z), change(x, z + (k * major) / 40));
        found.cells.push(change(x + (k + 0.5) * small, z + 0.5 * small));
      }
      for (const name of ['lines', 'cells'])
        found[name] = found[name].filter((v) => v !== null).sort((a, b) => a - b);
      return found;
    });
    const {lines, cells} = found,
      least = lines[0],
      most = cells.at(-1);
    report.sea[look] = {major: found.major, count: [lines.length, cells.length], least, most};
    assert.ok(lines.length > 100 && least > 20, `gaps on the sea: ${JSON.stringify(lines)}`);
    if (look === 'map') assert.ok(most <= 8, `lines in cells on the sea: ${JSON.stringify(cells)}`);
  }
  await page.evaluate(() => window.__kartograf.walk().leave());
}

async function checkWalkKeys(page, report) {
  assert.ok(await toggles(page, {}), 'Shift+G does nothing on foot');
  assert.ok(await toggles(page, {key: 'П'}));
  assert.ok(!(await toggles(page, {repeat: true})));
  const place = () =>
    page.evaluate(() => {
      const {WALKING} = window.probe();
      WALKING.hudAt = 0;
      return new Promise((done) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => done(document.querySelector('#walkPlace').textContent)),
        ),
      );
    });
  await setField(page, 'v3Grid', true);
  const {east, south} = await page.evaluate(() => window.__kartograf.walk());
  const text = (value) => (value < 0 ? '−' : '') + Math.abs(value).toFixed(2).replace('.', ',');
  assert.equal(await place(), `${text(east - 2500)} · ${text(2500 - south)}`);
  await setField(page, 'v3Grid', false);
  assert.equal(await place(), `${text(east)} · ${text(south)}`);
  report.place = [east, south];
  await page.evaluate(() => window.__kartograf.walk().leave());
  await ui.openSpace(page, 'caves');
  assert.ok(await toggles(page, {}), 'Shift+G does nothing in the caves');
  await page.click('#v3d');
}

/** Nothing is left of ten walks. */
async function checkMemory(page, report) {
  const memory = () =>
    page.evaluate(async () => {
      const api = window.__kartograf;
      api.walk().start(100, 100);
      await new Promise((done) => setTimeout(done, 120));
      api.walk().leave();
      await new Promise((done) => setTimeout(done, 120));
      const {geometries, textures} = window.probe().T3.renderer.info.memory;
      return {geometries, textures, children: window.probe().T3.scene.children.length};
    });
  await settle(page);
  // three.js counts a piece of ground once it is drawn, so the first walks still add some
  for (let k = 0; k < 10; k++) await memory();
  await settle(page);
  const first = await memory();
  let last = first;
  for (let k = 0; k < 10; k++) last = await memory();
  report.memory = {first, last};
  assert.deepEqual(last, first, 'walks leave something behind');
}

/** The pole in the open and in a tunnel. */
async function checkPole(page, report) {
  await page.evaluate(() => {
    const N = 512,
      elev = new Float32Array(N * N);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++)
        elev[y * N + x] = 200 + 180 * Math.exp(-((x - 256) ** 2 + (y - 256) ** 2) / 900);
    window.openFlat({N, km: 10, elev, biome: new Uint8Array(N * N).fill(13)});
    window.probe().active.caves = [
      {
        name: 'Hall',
        radius: 6,
        points: [
          {x: 440, y: 500, depth: 0},
          {x: 500, y: 500, depth: 170},
          {x: 560, y: 500, depth: 0},
        ],
      },
    ];
  });
  await page.waitForFunction(
    () =>
      document.querySelector('#load3d').hidden &&
      window.probe().built?.doc === window.probe().active,
  );
  await page.evaluate(() => window.probe().drawCaves3D());
  await setField(page, 'v3Grid', true);
  await checkMemory(page, report);

  for (const look of ['natural', 'map']) {
    await setField(page, 'v3Look', look); // only the natural look has shadows
    await page.waitForFunction(() => document.querySelector('#load3d').hidden);
    await page.evaluate(() => {
      window.__kartograf.walk().leave();
      window.__kartograf.walk().start(100, 100);
      window.probe().WALK.pitch = -8;
    });
    await settle(page);
    await page.waitForTimeout(400);
    await shot(page, `pole-${look}`);
  }
  report.tunnel = await page.evaluate(async () => {
    // on foot one starts in the open: in the cutting of the portal, with a view into the tunnel
    const {BORES, WALK, WALKING, N, meta, toAltitude, orbit, groundAtM} = window.probe(),
      [{bore}] = [...BORES.solids.values()],
      api = window.__kartograf;
    const portal = bore.rings.find(({at}) => groundAtM(at[0], at[2]) >= at[1]),
      [east, , south] = portal.at,
      pixel = (v) => (v / (meta.km * 1000) + 0.5) * N;
    api.walk().leave();
    orbit.theta = -Math.PI / 2; // the tunnel goes to the east
    api.walk().start(pixel(east), pixel(south));
    await new Promise((done) => setTimeout(done, 700));
    return {
      isInside: WALK.isInside,
      pole: WALKING.ruler?.floor,
      feet: toAltitude(WALK.y),
      inTunnel: WALKING.ruler?.isInside,
    };
  });
  const {isInside, inTunnel, pole, feet} = report.tunnel;
  assert.ok(isInside && inTunnel, 'the pole is not in the tunnel with the walker');
  assert.ok(Math.abs(pole - feet) < 6, `the pole stands at ${pole} m, the walker at ${feet} m`);
  await settle(page);
  await page.waitForTimeout(400);
  await shot(page, 'pole-tunnel');
}

const PARTS = {
  async map(browser, report, errors) {
    const page = await openPage(browser, dir, errors, NAMES);
    page.setDefaultTimeout(120000);
    await checkState(page);
    await openFlatMap(page);
    await checkKeys2D(page);
    await openFlatMap(page);
    await page.click('#zFit');
    await checkSettings(page);
    await checkSteps(page, report);
    await checkCoordinates(page, report);
    await page.close();
    const example = await openPage(browser, dir, errors, NAMES);
    await setField(example, 'gridOn', true);
    await checkOverlay(example);
    await drawMaps(example);
    await example.close();
  },
  async view(browser, report, errors) {
    const page = await openPage(browser, dir, errors, NAMES);
    await page.evaluate((isOnCard) => (window.isOnCard = isOnCard), !!process.env.KARTOGRAF_GPU);
    await openTerrain(page);
    await setField(page, 'v3Grid', true);
    assert.ok(await toggles(page, {}), 'Shift+G does nothing in 3D');
    await setField(page, 'v3Grid', true);
    await drawViews(page);
    await openHills(page);
    await checkAccuracy(page, report);
    await checkCost(page, report);
    await setField(page, 'v3Grid', true);
    await checkRest(page, report);
    await page.evaluate(() => window.__kartograf.orbit({tx: 0, tz: 0, r: 700}));
    await settle(page);
    await checkStroke(page, report);
    await checkWindow(page, report);
    await page.close();
  },
  async walk(browser, report, errors) {
    const page = await openPage(browser, dir, errors, NAMES);
    await checkWideMap(page, report);
    await checkWideCost(page, report);
    await checkWalkKeys(page, report);
    await checkWideSea(page, report);
    await checkPole(page, report);
    await page.close();
  },
};

// `node grid.js <dir> map` runs one part
runCase(
  chromium,
  async (browser, report, errors) => {
    const part = PARTS[process.argv[3]];
    for (const check of part ? [part] : Object.values(PARTS)) await check(browser, report, errors);
  },
  SOFTWARE_GL,
);
