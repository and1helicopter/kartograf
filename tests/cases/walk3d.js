// Walk mode: going down to the map and back, speeds in true metres at any size of the map, keys that
// do not reach the editor, a frame without pointer lock, a way through a tunnel, the numbers of the
// HUD and the measuring pole before the walker. Time is simulated where it matters.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');
const {openPage, openTerrain, runCase, SOFTWARE_GL} = require('../relief-page');
const ui = require('../ui');
const dir = process.argv[2];
// lifts the ground without a new surface; gives back a function that ends it
const LIFT = `liftGround: (metres) => {
  const real = surfaceAt;
  surfaceAt = (x, y) => real(x, y) + metres;
  return () => { surfaceAt = real; };
}`;
const NAMES = [
  LIFT,
  'T3,WALK,WALKING,BORES,built,orbit,surfaceAt,terrainHit3D,boreAt,vExag,view,space,tool,brush',
  'resetOrbit,applyOrbit,drawCaves3D,rayDistance,rayInMetres,build3D,CHUNKS,toAltitude,toMapPx,groundAtM',
].join();
const TUNNEL = {
  name: 'Narrow',
  radius: 6,
  points: [
    {x: 462.6, y: 408.2, depth: 0},
    {x: 464.2, y: 408, depth: 45},
    {x: 466.5, y: 408.4, depth: 0},
  ],
};

// 10 km of flat ground, so one unit of a route is 10 m
const STEEP = {
  shaft: [
    [500, 0],
    [500, 200],
  ],
  'dead end of 70 degrees': [
    [500, 0],
    [507.3, 200],
  ],
  'shaft and gallery': [
    [500, 0],
    [500, 200],
    [530, 200],
  ],
};

const near = (value, wanted, tolerance, text) =>
  assert.ok(Math.abs(value - wanted) <= tolerance, `${text}: ${value}, not ${wanted}`);

const walk = (page) =>
  page.evaluate(() => {
    const {start, leave, step, ...state} = window.__kartograf.walk();
    return state;
  });

const step = (page, seconds, ...codes) =>
  page.evaluate(([s, keys]) => window.__kartograf.walk().step(s, keys), [seconds, codes]);

/** Waits for the finest ground under the walker, but not for all of it: the processor draws here. */
const settle = (page, limit = 25000) =>
  page.evaluate(
    (ms) =>
      Promise.race([
        window.__kartograf.whenRefined(),
        new Promise((resolve) => setTimeout(resolve, ms)),
      ]).then(() => {}),
    limit,
  );

/** Metres between the walker and a point of the map, both in map pixels. */
const away = (page, state, [x, y]) =>
  page.evaluate(
    ([dx, dy]) => (Math.hypot(dx, dy) * window.probe().meta.km * 1000) / window.probe().N,
    [state.x - x, state.y - y],
  );

/** Eye above the ground, m, as the camera stands. */
const eyeOverGround = (page) =>
  page.evaluate(() => {
    const {T3, built, surfaceAt, vExag} = window.probe(),
      {x, y} = window.__kartograf.walk();
    const ground = (surfaceAt(x, y) - built.baseH) * vExag();
    return T3.camera.position.y / built.upm - ground;
  });

async function checkStart(page, report) {
  await ui.runCommand(page, 'walk');
  assert.ok((await walk(page)).isAiming, 'the button does not ask for a place');
  await page.keyboard.press('Escape');
  assert.ok(!(await walk(page)).isAiming, 'Esc does not cancel');

  await ui.runCommand(page, 'walk');
  const at = await page.evaluate(() => {
    // land in the middle of the picture
    const {left, top, width, height} = document.querySelector('#view3d').getBoundingClientRect(),
      {terrainHit3D, surfaceAt} = window.probe();
    for (let k = 0; k < 400; k++) {
      const x = Math.round(left + width * (0.35 + 0.3 * ((k * 0.618) % 1))),
        y = Math.round(top + height * (0.35 + 0.3 * ((k * 0.377) % 1)));
      const hit = terrainHit3D(x, y);
      if (hit && surfaceAt(...hit) > 20) return {x, y, hit};
    }
    return null;
  });
  await page.mouse.click(at.x, at.y);
  const state = await walk(page);
  assert.ok(state.isOn && !state.isFlying, 'a click on the ground does not start the walk');
  report.start = +(await away(page, state, at.hit)).toFixed(3);
  assert.ok(report.start < 1, `started ${report.start} m away`);
  await settle(page);
  await step(page, 1);
  report.eye = +(await eyeOverGround(page)).toFixed(4);
  near(report.eye, 1.7, 0.02, 'eye over the ground');
  assert.ok(await page.isHidden('#scale3d'), 'the scale bar stays');
}

/** The view from above, over the place of the walker; the standard choice is the view before the walk. */
async function returnAbove(page) {
  await ui.runCommand(page, 'camera');
  await ui.chooseItem(page, 'Сверху над этим местом');
}

async function checkReturn(page, report) {
  await step(page, 4, 'KeyW');
  const last = await walk(page);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  assert.ok((await walk(page)).isOn, 'the walk ends when the window loses the focus');
  await page.keyboard.press('Escape');
  assert.ok(!(await walk(page)).isOn, 'Esc does not end the walk');
  const target = await page.evaluate(() => {
    const {orbit, N} = window.probe();
    return [(orbit.tx / 1000 + 0.5) * N, (orbit.tz / 1000 + 0.5) * N];
  });
  report.back = +(await away(page, last, target)).toFixed(3);
  assert.ok(report.back < 5, `the view from above is ${report.back} m away`);
  assert.ok(await page.isVisible('#scale3d'));

  // the other way: the button twice takes the middle of the view
  await ui.runCommand(page, 'walk');
  await ui.runCommand(page, 'walk');
  const state = await walk(page);
  assert.ok(state.isOn, 'the second press does not start the walk');
  assert.ok((await away(page, state, target)) < 1, 'not in the middle of the view');
  await page.evaluate(() => window.__kartograf.walk().leave());
}

/** Clean ends: 2D, another document. */
async function checkEnds(page) {
  const start = () =>
    page.evaluate(() => {
      const {N} = window.probe();
      window.__kartograf.walk().start(N / 2, N / 2);
    });
  const isClean = () =>
    page.evaluate(
      () =>
        !window.__kartograf.walk().isOn &&
        document.querySelector('#walkHud').hidden &&
        !document.querySelector('#stage').matches('.walking, .aiming') &&
        !window.probe().WALKING.ruler &&
        window.probe().T3.camera.fov === 42,
    );
  await start();
  await page.click('#v2d');
  assert.ok(await isClean(), '2D leaves something of the walk');
  await page.keyboard.press('KeyR');
  await openTerrain(page);
  await start();
  await page.keyboard.press('5');
  assert.ok(await isClean(), 'the caves leave something of the walk');
  await page.evaluate(() => document.querySelector('#v3d').click());
  await start();
  await page.evaluate(() =>
    window.openFlat({N: 256, km: 92, elev: new Float32Array(256 * 256).fill(100)}),
  );
  assert.ok(await isClean(), 'another document leaves something of the walk');
}

async function checkSpeeds(page, report) {
  report.speeds = [];
  for (const km of [1, 92, 200]) {
    await page.evaluate((side) => {
      window.openFlat({N: 256, km: side, elev: new Float32Array(256 * 256).fill(100)});
    }, km);
    if (await page.isHidden('#view3d')) await page.click('#v3d');
    await page.waitForFunction(
      () =>
        document.querySelector('#load3d').hidden &&
        window.probe().built?.doc === window.probe().active,
    );
    await page.evaluate(() => window.__kartograf.walk().start(128, 128));
    await settle(page, 15000);
    const run = async (seconds, ...codes) => {
      const from = await walk(page);
      await step(page, seconds, ...codes);
      return away(page, from, [(await walk(page)).x, (await walk(page)).y]);
    };
    const walked = await run(10, 'KeyW'),
      ran = await run(10, 'KeyS', 'ShiftLeft');
    near(walked, 50, 1, `10 s on foot, ${km} km`);
    near(ran, 300, 5, `10 s running, ${km} km`);
    report.speeds.push([km, +walked.toFixed(2), +ran.toFixed(2)]);
    report.still = await page.evaluate(checkStillness);
    // a graphics card draws a few single pixels anew each time; an edge that crawls is far more
    const {changed, pixels} = report.still;
    assert.ok(changed < pixels * 1e-4, `the picture trembles while standing: ${changed} pixels`);
    assert.ok(report.still.rounded < 40, `${report.still.rounded} values differ while standing`);
    near(report.still.share, 1, 0.1, `one centimetre on ${km} km`);
  }
  report.jump = await page.evaluate(() => {
    const {WALK} = window.probe(),
      {step: go} = window.__kartograf.walk();
    go(0.5);
    const floor = WALK.y;
    let top = 0;
    go(1 / 60, ['Space']);
    for (let k = 0; k < 60; k++) {
      go(1 / 60);
      top = Math.max(top, WALK.y - floor);
    }
    return {top, isDown: WALK.isStanding && Math.abs(WALK.y - floor) < 0.02};
  });
  near(report.jump.top, 0.9, 0.05, 'height of a jump');
  assert.ok(report.jump.isDown);
}

// Two pictures from one place are the same; one centimetre moves what is 3 m away as it should,
// in the numbers that the graphics card gets.
function checkStillness() {
  const {T3, built, WALK, CHUNKS} = window.probe(),
    {camera, renderer, THREE} = {...T3},
    gl = renderer.getContext(),
    [w, h] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
  const picture = () => {
    window.__kartograf.walk().step(1 / 60);
    window.renderWalkForTest();
    const pixels = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    return pixels;
  };
  window.__kartograf.walk().step(1); // comes to a stop
  const [a, b] = [picture(), picture()];
  let changed = 0; // pixels that differ by more than anybody could see
  // software drawing rounds single pixels up or down by one level from frame to frame
  let rounded = 0;
  for (let i = 0; i < a.length; i += 4) {
    const change = Math.max(...[0, 1, 2].map((k) => Math.abs(a[i + k] - b[i + k])));
    if (change > 8) changed++;
    else if (change) rounded++;
  }

  const chunk = [...CHUNKS.shown].sort((p, q) => p.step - q.step)[0].mesh,
    yaw = (WALK.yaw * Math.PI) / 180;
  const point = new THREE.Vector3(
    WALK.x + Math.sin(yaw) * 3,
    WALK.y + 1.7,
    WALK.z - Math.cos(yaw) * 3,
  ).multiplyScalar(built.upm);
  chunk.updateMatrixWorld();
  const local = chunk.worldToLocal(point.clone()).toArray().map(Math.fround);
  const across = () => {
    camera.updateMatrixWorld();
    const view = new THREE.Matrix4().multiplyMatrices(camera.matrixWorldInverse, chunk.matrixWorld);
    view.elements = view.elements.map(Math.fround);
    const at = new THREE.Vector3(...local).applyMatrix4(view);
    return at.x / -at.z;
  };
  const before = across();
  WALK.x += Math.cos(yaw) * 0.01;
  WALK.z += Math.sin(yaw) * 0.01;
  window.__kartograf.walk().step(1 / 60);
  return {changed, rounded, pixels: w * h, share: (before - across()) / (0.01 / 3)};
}

async function checkKeys(page, report) {
  const press = (type, key, code) =>
    page.evaluate(
      ([t, k, c]) => {
        const event = new KeyboardEvent(t, {key: k, code: c, bubbles: true, cancelable: true});
        document.body.dispatchEvent(event);
      },
      [type, key, code],
    );
  const editor = () =>
    page.evaluate(() => {
      const {view, space, tool, brush} = window.probe();
      return JSON.stringify([view, space, tool, brush]);
    });
  const before = await editor();
  for (const digit of '12345') await press('keydown', digit, `Digit${digit}`);
  for (const letter of 'QWERTYUIOPASDGHJKLZXVBNM') {
    await press('keydown', letter.toLowerCase(), `Key${letter}`);
    await press('keyup', letter.toLowerCase(), `Key${letter}`);
  }
  await press('keydown', '[', 'BracketLeft');
  await press('keydown', ' ', 'Space');
  await press('keyup', ' ', 'Space');
  assert.equal(await editor(), before, 'keys of the walk reach the editor');

  // another layout; the time is real here
  const from = await walk(page);
  await press('keydown', 'ц', 'KeyW');
  await page.waitForTimeout(700);
  await press('keyup', 'ц', 'KeyW');
  const to = await walk(page);
  assert.ok((await away(page, from, [to.x, to.y])) > 1, 'a Russian layout does not walk');

  const wheel = async (deltaY, times) => {
    await page.evaluate(
      ([dy, n]) => {
        const canvas = document.querySelector('#view3d');
        for (let k = 0; k < n; k++)
          canvas.dispatchEvent(
            new WheelEvent('wheel', {deltaY: dy, bubbles: true, cancelable: true}),
          );
      },
      [deltaY, times],
    );
    return (await walk(page)).speed;
  };
  report.limits = [await wheel(-100, 40), await wheel(100, 60)];
  await press('keydown', 'а', 'KeyF');
  assert.ok((await walk(page)).isFlying, 'F does not take off');
  const {altitude} = await walk(page);
  await step(page, 2, 'Space');
  near((await walk(page)).altitude - altitude, 240, 12, 'climb in 2 s');
  await step(page, 1); // comes to a stop, or the descent begins with the speed of the climb
  const high = (await walk(page)).altitude;
  await step(page, 1, 'KeyC');
  near(high - (await walk(page)).altitude, 120, 12, 'descent in 1 s');
  report.limits.push(await wheel(-100, 40), await wheel(100, 60));
  assert.deepEqual(report.limits, [60, 1, 3000, 5]);
  await press('keydown', 'f', 'KeyF');
  await step(page, 12);
  assert.ok((await walk(page)).isStanding, 'the walker does not come down');

  // the edge of the map
  await page.evaluate(() => window.__kartograf.walk().start(0.01, 128));
  await page.evaluate(() => Object.assign(window.probe().WALK, {yaw: 270, walkSpeed: 60}));
  await step(page, 5, 'KeyW', 'ShiftLeft');
  assert.equal((await walk(page)).east, 0, 'the walker leaves the map');
  await page.evaluate(() => Object.assign(window.probe().WALK, {walkSpeed: 5}));
}

/** The pole has the right size in the picture, and the HUD tells the truth. */
function readHud() {
  const {T3, WALKING, WALK, built, meta, surfaceAt, N, rayInMetres} = window.probe(),
    {THREE, camera} = T3,
    {mesh} = WALKING.ruler,
    info = window.__kartograf.walk();
  mesh.updateMatrixWorld();
  camera.updateMatrixWorld();
  const box = new THREE.Box3().setFromObject(mesh),
    height = (box.max.y - box.min.y) / built.upm;
  const foot = mesh.position.clone(),
    head = foot.clone().setY(foot.y + 3 * built.upm);
  const top = new THREE.Vector3(mesh.position.x, box.max.y, mesh.position.z);
  const seen = top.project(camera).y - foot.clone().project(camera).y,
    wanted = head.project(camera).y - mesh.position.clone().project(camera).y;

  // the crosshair by small steps over the displayed ground
  const {origin, way} = rayInMetres(0, 0),
    pixel = (v) => (v / (meta.km * 1000) + 0.5) * N;
  let t = 0;
  while (t < 60000) {
    const [x, y, z] = origin.map((v, axis) => v + way[axis] * t);
    if (y <= surfaceAt(pixel(x), pixel(z)) - built.baseH) break;
    t += Math.max(0.02, t * 0.001);
  }
  const text = [...document.querySelectorAll('#walkHud dd')].map((e) => e.textContent);
  return {
    height,
    seen: seen / wanted,
    aim: info.aim,
    marched: t,
    altitude: info.altitude - surfaceAt(info.x, info.y),
    position: [info.east - (info.x / N) * meta.km, info.south - (info.y / N) * meta.km],
    crossing: info.crossing - (meta.km * 1000) / info.speed,
    ahead: Math.hypot(WALKING.ruler.x - WALK.x, WALKING.ruler.z - WALK.z),
    text,
  };
}

/** From one portal to the other, a step at a time, along the middle of the bore. */
function crossTunnel() {
  const {BORES, WALK, boreAt, surfaceAt, meta, N, T3, built} = window.probe(),
    {step: go, start} = window.__kartograf.walk(),
    [{bore}] = [...BORES.solids.values()],
    {rings} = bore,
    pixel = (v) => (v / (meta.km * 1000) + 0.5) * N,
    ground = (x, z) => surfaceAt(pixel(x), pixel(z));
  // begin where the floor meets the open ground
  const open = ({at, r}) => ground(at[0], at[2]) < at[1] + r;
  const first = rings.findIndex((ring) => !open(ring)),
    [bx, , bz] = rings[Math.max(0, first - 3)].at;
  start(pixel(bx), pixel(bz));
  const floorAt = () => boreAt(bore, WALK.x, WALK.y + built.baseH + 1, WALK.z);
  let aim = Math.max(0, first - 3),
    jump = 0,
    deepest = 0,
    steps = 0,
    inside = 0;
  const eyes = [Infinity, -Infinity],
    last = rings.findLastIndex((ring) => !open(ring)),
    end = rings[Math.min(rings.length - 1, last + 2)].at;
  for (; steps < 60 * 200; steps++) {
    if (Math.hypot(WALK.x - end[0], WALK.z - end[2]) < 3) break;
    // the next point of the path in plan: on a slope the distance along the bore misleads
    while (
      aim < rings.length - 1 &&
      Math.hypot(rings[aim].at[0] - WALK.x, rings[aim].at[2] - WALK.z) < 3
    )
      aim++;
    const ahead = rings[aim];
    WALK.yaw = (Math.atan2(ahead.at[0] - WALK.x, -(ahead.at[2] - WALK.z)) * 180) / Math.PI;
    const before = WALK.y;
    go(1 / 60, ['KeyW']);
    jump = Math.max(jump, Math.abs(WALK.y - before));
    const now = floorAt(),
      under = ground(WALK.x, WALK.z) - (WALK.y + built.baseH);
    // steep parts have no flat floor to compare with
    if (now && now.edge < 1 && under > 10 && now.round < 0.05) {
      const eye = T3.camera.position.y / built.upm + built.baseH - now.floor;
      eyes[0] = Math.min(eyes[0], eye);
      eyes[1] = Math.max(eyes[1], eye);
      deepest = Math.max(deepest, under);
      inside++;
    }
  }
  return {seconds: steps / 60, jump, deepest, inside, eyes};
}

async function checkTunnel(page, report) {
  await page.evaluate((route) => {
    window.probe().active.caves = [route];
    document.querySelector('#v3d').click();
  }, TUNNEL);
  await page.evaluate((route) => {
    const {N, orbit, applyOrbit, drawCaves3D, resetOrbit} = window.probe();
    resetOrbit(false);
    drawCaves3D();
    window.__kartograf.walk().start((route.points[1].x * N) / 1000, (route.points[1].y * N) / 1000);
    return [orbit, applyOrbit].length;
  }, TUNNEL);
  await settle(page, 40000);
  await page.waitForTimeout(1200); // the tube follows the finer ground after a pause
  report.tunnel = await page.evaluate(crossTunnel);
  const {seconds, jump, deepest, eyes, inside} = report.tunnel;
  assert.ok(seconds < 190, 'the walker is stuck in the tunnel');
  assert.ok(inside > 60 && deepest > 30, 'the walker did not go through the rock');
  near(eyes[0], 1.7, 0.1, 'eye over the floor');
  near(eyes[1], 1.7, 0.1, 'eye over the floor');
  assert.ok(jump <= 0.3, `a step of ${jump} m`);
}

/** Down a steep route with the key for ahead: how far a step of 1/60 s moves, and the end. */
function goDown(route) {
  const {active, WALK, drawCaves3D, toAltitude, N} = window.probe(),
    {step: go, start} = window.__kartograf.walk();
  active.caves = [
    {name: 'Steep', radius: 10, points: route.map(([x, depth]) => ({x, y: 500, depth}))},
  ];
  drawCaves3D();
  start((route[0][0] / 1000) * N - 0.02, N / 2);
  Object.assign(WALK, {yaw: 90, isFlying: false});
  let up = 0,
    down = 0;
  for (let k = 0; k < 60 * 45; k++) {
    const before = WALK.y;
    go(1 / 60, ['KeyW']);
    up = Math.max(up, WALK.y - before);
    down = Math.max(down, before - WALK.y);
  }
  return {up, down, isInside: WALK.isInside, altitude: toAltitude(WALK.y), east: WALK.x};
}

async function checkSteepRoutes(page, report) {
  await page.evaluate(() => {
    window.openFlat({N: 256, km: 10, elev: new Float32Array(256 * 256).fill(500)});
  });
  if (await page.isHidden('#view3d')) await page.click('#v3d');
  await page.waitForFunction(
    () =>
      document.querySelector('#load3d').hidden &&
      window.probe().built?.doc === window.probe().active,
  );
  report.steep = {};
  for (const [name, route] of Object.entries(STEEP)) {
    const end = await page.evaluate(goDown, route);
    report.steep[name] = end;
    assert.ok(end.up < 0.6, `${name}: thrown up by ${end.up} m`);
    assert.ok(end.down < 1.8, `${name}: a step of ${end.down} m down`);
    assert.ok(end.isInside && end.altitude < 303, `${name}: ends at ${end.altitude} m`);
  }
  assert.ok(report.steep['shaft and gallery'].east > 150, 'the gallery is out of reach');

  // another vertical scale: the same place in the tunnel, and in the air
  const stretch = (value) =>
    page.evaluate((v) => {
      const field = document.querySelector('#setVscale');
      field.value = v;
      field.onchange({target: field});
      window.__kartograf.walk().step(1 / 60);
      const {WALK, toAltitude} = window.probe();
      return {altitude: toAltitude(WALK.y), isInside: WALK.isInside};
    }, value);
  const {altitude} = report.steep['shaft and gallery'],
    stretched = await stretch(2);
  near(stretched.altitude, altitude, 0.3, 'altitude in a tunnel at vertical scale 2');
  assert.ok(stretched.isInside);
  const from = await walk(page);
  await page.evaluate(() => (window.probe().WALK.yaw = 270));
  await step(page, 4, 'KeyW');
  near(
    await away(page, from, [(await walk(page)).x, (await walk(page)).y]),
    20,
    1,
    '4 s at scale 2',
  );
  near((await walk(page)).altitude, altitude, 1, 'altitude after a walk at vertical scale 2');
  await page.evaluate(() => {
    const {WALK, N} = window.probe();
    window.__kartograf.walk().start(N / 4, N / 4);
    WALK.isFlying = true;
    WALK.y += 200;
  });
  const flying = (await walk(page)).altitude;
  near((await stretch(1)).altitude, flying, 0.5, 'altitude in flight at another vertical scale');
  await page.evaluate(() => window.__kartograf.walk().leave());
}

/**
 * The ground rises under a walker near a portal, as it does when it gets finer: they go with it.
 * The tunnel is fitted to the ground only some frames later, so it stays where it was.
 */
async function raiseGround(rise) {
  const {N, active, WALK, drawCaves3D, groundAtM, toAltitude, liftGround} = window.probe(),
    {start, step: go} = window.__kartograf.walk(),
    under = () => groundAtM(WALK.x, WALK.z) - toAltitude(WALK.y);
  active.caves = [
    {
      name: 'Ramp',
      radius: 10,
      points: [
        {x: 500, y: 500, depth: 0},
        {x: 530, y: 500, depth: 80},
        {x: 560, y: 500, depth: 0},
      ],
    },
  ];
  drawCaves3D();
  start(N / 2 - (35 * N) / 10000, N / 2); // 35 m before the portal, whose cutting is shorter
  await window.__kartograf.whenRefined();
  go(0.5);
  const putBack = liftGround(rise);
  go(1);
  const from = [WALK.x, WALK.z],
    state = {under: under(), isInside: WALK.isInside};
  WALK.yaw = 270; // away from the portal
  go(4, ['KeyW']);
  state.moved = Math.hypot(WALK.x - from[0], WALK.z - from[1]);
  putBack();
  WALK.yaw = 90; // back and down the ramp
  go(20, ['KeyW']);
  return {...state, isInsideLater: WALK.isInside, depth: under()};
}

async function checkRisingGround(page, report) {
  report.rise = await page.evaluate(raiseGround, 3);
  const {under, isInside, moved, isInsideLater, depth} = report.rise;
  assert.ok(!isInside && Math.abs(under) < 0.3, `the feet are ${under} m under the new ground`);
  near(moved, 20, 1, '4 s after the ground has risen');
  assert.ok(isInsideLater && depth > 5, 'no way into the tunnel after the ground has risen');
  await page.evaluate(() => window.__kartograf.walk().leave());
}

/** A start before a wall of rock looks along it or away from it. */
async function checkFacing(page, report) {
  report.facing = await page.evaluate(async () => {
    const {elev, N, active, WALK, markDirty, build3D, orbit, groundAtM, drawCaves3D} =
      window.probe();
    active.caves = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) elev[y * N + x] = 200 + 60 * x;
    markDirty(0, 0, N, N);
    build3D(true);
    drawCaves3D();
    await window.__kartograf.whenRefined();
    orbit.theta = -Math.PI / 2; // looks east, where the ground goes up by 57 degrees
    window.__kartograf.walk().start(N / 2, N / 2);
    const ahead = (m) =>
      groundAtM(
        WALK.x + m * Math.sin((WALK.yaw * Math.PI) / 180),
        WALK.z - m * Math.cos((WALK.yaw * Math.PI) / 180),
      ) - groundAtM(WALK.x, WALK.z);
    return {yaw: WALK.yaw, rises: [2, 5, 9].map(ahead)};
  });
  for (const rise of report.facing.rises)
    assert.ok(rise < 1.7, `the walk starts before rock: ${JSON.stringify(report.facing)}`);
  await page.evaluate(() => window.__kartograf.walk().leave());
}

/** Down from an inspection window: the walk waits for the whole map and then stays on. */
async function checkWindowStart(page, report) {
  await page.evaluate(() => {
    window.openFlat({N: 2048, km: 40, elev: new Float32Array(2048 * 2048).fill(300)});
  });
  if (await page.isHidden('#view3d')) await page.click('#v3d');
  const isReady = () =>
    document.querySelector('#load3d').hidden && window.probe().built?.doc === window.probe().active;
  await page.waitForFunction(isReady);
  const openWindow = async () => {
    await page.evaluate(() => document.querySelector('#v3Native').click());
    await page.waitForFunction(() => window.probe().built?.window);
    await page.waitForFunction(isReady);
  };
  await openWindow();
  await ui.runCommand(page, 'walk');
  await ui.runCommand(page, 'walk');
  await page.waitForFunction(() => window.__kartograf.walk().isOn);
  await page.waitForTimeout(700);
  assert.ok((await walk(page)).isOn, 'the walk from an inspection window ends by itself');

  // the next click takes the pointer; the page gives it back itself without ending the next walk
  const isLocked = () => page.evaluate(() => !!document.pointerLockElement);
  await page.mouse.click(700, 450);
  await page.waitForTimeout(300);
  report.lock = await isLocked();
  assert.ok(report.lock && (await walk(page)).isLocked, 'a click does not take the pointer');
  await page.evaluate(() => {
    window.__kartograf.walk().leave();
    window.__kartograf.walk().start(300, 300);
  });
  await page.waitForTimeout(400);
  assert.ok((await walk(page)).isOn, 'the lock given back by the page ends the next walk');
  await page.evaluate(() => window.__kartograf.walk().leave());

  // a start that still waits is forgotten with the view
  await openWindow();
  await page.evaluate(() => {
    window.__kartograf.walk().start(300, 300);
    document.querySelector('#v2d').click();
  });
  await page.click('#v3d');
  await page.waitForFunction(isReady);
  await page.waitForTimeout(700);
  assert.ok(!(await walk(page)).isOn, 'an old start begins a walk later');
}

/** The page in a frame that may not take the pointer. */
async function checkFrame(browser, report, errors) {
  const page = await browser.newPage({locale: 'ru-RU', viewport: {width: 1100, height: 760}});
  page.setDefaultTimeout(120000);
  page.on('pageerror', (error) => errors.push(error.message));
  const inner = fs.readFileSync(path.join(dir, 'test.html'), 'utf8');
  await page.route('http://walk.test/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: route.request().url().endsWith('inner.html')
        ? inner
        : '<body style="margin:0"><iframe sandbox="allow-scripts" src="inner.html" style="width:1100px;height:760px;border:0"></iframe>',
    }),
  );
  await page.goto('http://walk.test/index.html');
  const frame = page.frames().find((f) => f.url().endsWith('inner.html'));
  await frame.waitForFunction(() => window.__kartograf?.world());
  await frame.evaluate(() => (document.querySelector('#banner').hidden = true));
  await frame.click('#v3d');
  await frame.waitForFunction(() => document.querySelector('#load3d').hidden);
  await ui.runCommand(frame, 'walk');
  await ui.runCommand(frame, 'walk');
  const state = () =>
    frame.evaluate(() => {
      const {isOn, yaw, east, south, isLocked} = window.__kartograf.walk();
      return {isOn, yaw, east, south, isLocked};
    });
  const box = await frame.locator('#view3d').boundingBox(),
    [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  // the first look ends the turn away from a slope, which the page may make by itself
  await page.mouse.move(x + 10, y);
  const before = await state();
  assert.ok(before.isOn && !before.isLocked);
  await page.mouse.move(x + 110, y, {steps: 4});
  await page.mouse.up();
  const turned = await state();
  near((turned.yaw - before.yaw + 360) % 360, 12, 0.5, 'turn by dragging 100 px');
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1200);
  await page.keyboard.up('KeyW');
  const moved = await state();
  report.frame = Math.hypot(moved.east - turned.east, moved.south - turned.south) * 1000;
  assert.ok(report.frame > 1, 'the walker stands still in a frame');
  await page.keyboard.press('Escape');
  assert.ok(!(await state()).isOn);
  await page.close();
}

async function checkHud(page, report) {
  await page.evaluate(() => {
    const {N, WALK} = window.probe();
    window.__kartograf.walk().start(N * 0.5117, N * 0.5859);
    WALK.pitch = -12;
  });
  await settle(page);
  await step(page, 0.5);
  await page.waitForTimeout(400);
  report.hud = await page.evaluate(readHud);
  const {height, seen, aim, marched, altitude, position, crossing, ahead} = report.hud;
  near(height, 3, 0.02, 'height of the pole');
  near(seen, 1, 0.03, 'height of the pole in the picture');
  near(ahead, 5, 0.1, 'distance to the pole');
  near(aim / marched, 1, 0.02, 'distance under the crosshair');
  near(altitude, 0, 1, 'altitude');
  near(position[0], 0, 0.01, 'east');
  near(position[1], 0, 0.01, 'south');
  near(crossing, 0, 0.01, 'time to cross the map');
  await page.screenshot({path: path.join(dir, 'walk3d.png')});
  await page.evaluate(() => window.__kartograf.setLang('en'));
  await page.waitForTimeout(500);
  const english = await page.evaluate(async () => {
    const texts = [document.querySelector('#walkHud').textContent];
    const {step: go, leave} = window.__kartograf.walk();
    window.probe().WALK.isFlying = true;
    go(0.1);
    await new Promise((resolve) => setTimeout(resolve, 400));
    texts.push(document.querySelector('#walkHud').textContent);
    leave();
    const button = () => document.querySelector('[data-command="walk"]');
    button().click();
    await new Promise((resolve) => setTimeout(resolve, 200));
    texts.push(document.querySelector('#walkAsk').textContent);
    texts.push(button().textContent);
    button().click();
    leave();
    return texts;
  });
  for (const text of english) assert.ok(!/[а-яё]/i.test(text), `Russian in English: ${text}`);
  await page.evaluate(() => window.__kartograf.setLang('ru'));
}

const PARTS = {
  async world(browser, report, errors) {
    const page = await openPage(browser, dir, errors, NAMES);
    await openTerrain(page);
    await returnAbove(page);
    await checkStart(page, report);
    await checkReturn(page, report);
    await checkHud(page, report);
    await checkTunnel(page, report);
    await page.close();
  },
  async flat(browser, report, errors) {
    const page = await openPage(browser, dir, errors, `renderWalk3D,${NAMES}`);
    await page.evaluate(() => {
      window.renderWalkForTest = () => window.probe().renderWalk3D();
    });
    await openTerrain(page);
    await checkEnds(page);
    await checkSpeeds(page, report);
    await checkKeys(page, report);
    await page.close();
  },
  async steep(browser, report, errors) {
    const page = await openPage(browser, dir, errors, NAMES);
    await checkSteepRoutes(page, report);
    await checkRisingGround(page, report);
    await checkFacing(page, report);
    await checkWindowStart(page, report);
    await page.close();
  },
  frame: checkFrame,
};

// `node walk3d.js <dir> flat` runs one part
runCase(
  chromium,
  async (browser, report, errors) => {
    // tests/run.js passes the path of three.js in the same place
    const part = PARTS[process.argv[3]];
    for (const check of part ? [part] : Object.values(PARTS)) await check(browser, report, errors);
  },
  SOFTWARE_GL,
);
