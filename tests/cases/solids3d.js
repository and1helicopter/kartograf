// What is built is solid in walk mode: the crosshair measures to it, houses and walls stop the
// walker, a bridge carries them. A change of the map builds only what it touches, and no look of the
// view complains in the console.
const assert = require('node:assert/strict');
const path = require('node:path');
const ui = require('../ui');
const {chromium} = require('playwright');
const {openPage, openTerrain, runCase, SOFTWARE_GL} = require('../relief-page');
const dir = process.argv[2];

const NAMES = `T3,WALK,built,orbit,applyOrbit,towns,toMapPx,fromMapPx,bridgeLines,groundAtM,toShown,
  startWalk,placeWalker,leaveWalk,lookFromWalk3D,aimDistance,rayInMetres,pointInPoly,obstacleDistance,
  RELIEF,CHUNKS,ROADS,BUDGET,build3D,makeLake,rebuildLakes,placePois3D,lakeLevels3D,walkLine,v3,
  settleTowns3D,init3D,lakes,hasNaturalGround3D,rayDistance,groundSwitches,applyStyle,styleDocOf,STYLE,lin,
  rayToTriangles,placeOnDeck,surfaceAt`;
// lifts the ground without a new surface; gives back a function that ends it
const LIFT = `liftGround: (metres) => {
  const real = surfaceAt;
  surfaceAt = (x, y) => real(x, y) + metres;
  return () => { surfaceAt = real; };
}`;
const TOWN = [250.5, 288.6];

const lookAt = async ([[x, y], r, phi]) => {
  const {N, built, orbit, applyOrbit, T3, groundAtM, fromMapPx} = window.probe(),
    height = groundAtM(fromMapPx(x), fromMapPx(y));
  Object.assign(orbit, {
    tx: (x / N - 0.5) * 1000,
    tz: (y / N - 0.5) * 1000,
    ty: (height - built.baseH) * built.upm,
    r,
    phi,
    theta: 0.6,
  });
  applyOrbit();
  await window.__kartograf.whenRefined();
  // houses follow the finer ground a few at a time
  for (let k = 0; k < 200 && !T3.towns.every(({stamp}) => stamp); k++)
    await new Promise((resolve) => setTimeout(resolve, 100));
};

function installWalker() {
  const page = window.probe();
  window.metresOf = (point) => point.map(page.fromMapPx);
  window.headingOf = ([x, z]) => (Math.atan2(x, -z) * 180) / Math.PI;
  window.riverTown = () => page.towns.find((t) => t.streets.some((street) => street.bridge));
  window.walkFrom = (from, way) => {
    page.startWalk(...from.map(page.toMapPx));
    Object.assign(page.WALK, {yaw: window.headingOf(way), pitch: 0});
    page.lookFromWalk3D();
  };
  window.go = (seconds, ...codes) => window.__kartograf.walk().step(seconds, codes);
}

/** Over the first bridge of the town from both banks, and through under it. */
function crossBridge() {
  const {WALK, bridgeLines, groundAtM, toShown} = window.probe(),
    line = bridgeLines(window.riverTown())[0].pts.map(window.metresOf),
    [a, b] = [line[0], line.at(-1)],
    length = Math.hypot(b[0] - a[0], b[1] - a[1]),
    along = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  const over = [
    [a, along],
    [b, along.map((v) => -v)],
  ].map(([from, way]) => {
    window.walkFrom([from[0] - way[0] * 3, from[1] - way[1] * 3], way);
    let highest = 0,
      crossed = 0;
    for (let k = 0; k < 30 && crossed < length + 1; k++) {
      window.go((length + 6) / 150, 'KeyW');
      highest = Math.max(highest, WALK.y - toShown(groundAtM(WALK.x, WALK.z)));
      crossed = (WALK.x - from[0]) * way[0] + (WALK.z - from[1]) * way[1];
    }
    return {highest, isOver: crossed >= length};
  });
  // from a side, on the ground, straight under the middle
  const middle = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
    side = [-along[1], along[0]],
    from = [middle[0] + side[0] * 12, middle[1] + side[1] * 12];
  window.walkFrom(
    from,
    side.map((v) => -v),
  );
  WALK.isFlying = false;
  WALK.y = toShown(groundAtM(...from));
  window.go(5, 'KeyW');
  const under = (WALK.x - middle[0]) * side[0] + (WALK.z - middle[1]) * side[1];
  return {length, over, under};
}

/** The middle of the first bridge in metres. */
function middleOfBridge() {
  const line = window.probe().bridgeLines(window.riverTown())[0].pts.map(window.metresOf),
    [a, b] = [line[0], line.at(-1)];
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

/** Where a point of a bridge is on the screen. */
function aimAtBridge([x, z]) {
  const {T3, built, toShown, groundAtM, rayDistance} = window.probe();
  T3.camera.updateMatrixWorld();
  const down = {origin: [x, 1e4, z], way: [0, -1, 0]},
    deck = 1e4 - rayDistance(down),
    {upm} = built;
  const at = new window.THREE.Vector3(x, deck, z).multiplyScalar(upm).project(T3.camera),
    {left, top, width, height} = document.querySelector('#view3d').getBoundingClientRect();
  return {
    x: left + ((at.x + 1) / 2) * width,
    y: top + ((1 - at.y) / 2) * height,
    deck,
    bed: toShown(groundAtM(x, z)),
  };
}

/**
 * The ground under somebody on a bridge rises above the deck, and the bridge follows some frames
 * later; then the vertical scale of the view changes. How far the feet are from the deck each time.
 */
function moveBridge(rise) {
  const {WALK, T3, placeOnDeck, settleTowns3D, liftGround} = window.probe(),
    field = document.querySelector('#setVscale');
  const buildAnew = () => {
    for (const block of T3.towns) block.stamp = '';
    settleTowns3D(1e5);
  };
  const compare = () => {
    window.go(1 / 60);
    const level = placeOnDeck(WALK.x, WALK.z)?.level;
    return {off: WALK.y - level, level};
  };
  const stretch = (value) => {
    field.value = value;
    field.onchange({target: field});
    return compare();
  };
  const putBack = liftGround(rise);
  window.go(0.2);
  buildAnew();
  const risen = compare();
  putBack();
  buildAnew();
  return {risen, fallen: compare(), stretched: stretch(2), 'as before': stretch(1)};
}

/** A click on a bridge starts on its deck. */
async function checkBridgeStart(page, report) {
  await page.evaluate(() => window.probe().leaveWalk());
  const middle = await page.evaluate(middleOfBridge),
    pixel = await page.evaluate((at) => at.map(window.probe().toMapPx), middle);
  await page.evaluate(lookAt, [pixel, 1.2, 0.7]); // from above and from a side
  const aim = await page.evaluate(aimAtBridge, middle);
  await ui.runCommand(page, 'walk');
  await page.mouse.click(aim.x, aim.y);
  await page.waitForFunction(() => window.probe().WALK.isOn);
  const feet = await page.evaluate(() => {
    window.go(0.5);
    return window.probe().WALK.y;
  });
  report.bridgeStart = {...aim, feet};
  assert.ok(aim.deck > aim.bed + 1, 'no bridge under the pointer');
  assert.ok(
    Math.abs(feet - aim.deck) < 0.6,
    `on the bridge at ${aim.deck} m the feet are at ${feet}`,
  );
  report.bridgeMoves = await page.evaluate(moveBridge, aim.deck - aim.bed + 3);
  for (const [change, {off, level}] of Object.entries(report.bridgeMoves))
    assert.ok(Math.abs(off) < 0.1, `${change}: ${off} m off the deck at ${level} m`);
  await page.evaluate(() => window.probe().leaveWalk());
}

/** Roofs and streets while the colours of one style are being edited: all towns follow each time. */
async function repaintTowns() {
  const {applyStyle, styleDocOf, STYLE, T3, lin} = window.probe();
  const count = async (roofs, road) => {
    const style = structuredClone(styleDocOf(STYLE));
    Object.assign(style, {id: 'custom-test', buildings: {...STYLE.buildings, roofs}});
    style.palette = {...STYLE.palette, road};
    applyStyle(style, {noSave: true});
    const {T3: view} = window.probe();
    for (let k = 0; k < 300 && !view.towns.every(({stamp}) => stamp); k++)
      await new Promise((resolve) => setTimeout(resolve, 100));
    const paving = lin(window.THREE, road).lerp(lin(window.THREE, '#eed4a9'), 0.55).toArray(),
      roof = lin(window.THREE, roofs).toArray();
    const found = {roofs: 0, streets: 0};
    for (const {mesh} of T3.towns) {
      const colours = mesh?.geometry.attributes.color.array || [];
      const has = (k, wanted) => wanted.every((v, c) => Math.abs(colours[k + c] - v) < 0.004);
      for (let k = 0; k < colours.length; k += 9) {
        if (has(k, roof)) found.roofs++;
        if (has(k, paving)) found.streets++;
      }
    }
    return found;
  };
  return [await count('#ff2020', '#a08060'), await count('#20ff20', '#4060c0')];
}

/** Windows of the map look: how many there are, and how many are hidden in their wall. */
function findWindows() {
  const {T3, built, rayToTriangles} = window.probe(),
    GLASS = [0.043, 0.08, 0.1];
  let count = 0,
    hidden = 0;
  for (const {mesh} of T3.towns)
    for (const solid of mesh?.userData.solids || []) {
      const {position, color} = mesh.geometry.attributes;
      for (let k = solid.first; k < solid.last; k += 6) {
        if (!GLASS.every((v, c) => Math.abs(color.array[k * 3 + c] - v) < 1e-3)) continue;
        const [a, b, c] = [0, 1, 2].map((n) =>
          new window.THREE.Vector3()
            .fromBufferAttribute(position, k + n)
            .add(mesh.position)
            .divideScalar(built.upm),
        );
        const out = b.clone().sub(a).cross(c.clone().sub(a)).normalize(),
          middle = a.clone().add(c).multiplyScalar(0.5),
          ray = {origin: middle.clone().add(out).toArray(), way: out.clone().negate().toArray()};
        count++;
        if (rayToTriangles(ray, solid) < 0.99) hidden++; // the wall comes first
      }
    }
  return {count, hidden};
}

/** Houses: a start inside one ends beside it, its wall stops the walker, the crosshair sees it. */
function meetHouses() {
  const {WALK, pointInPoly, aimDistance, rayInMetres} = window.probe();
  return window
    .riverTown()
    .buildings.filter((_, k) => k % 9 === 0)
    .map(({pts}) => {
      const outline = pts.map(window.metresOf),
        middle = [0, 1].map((axis) => outline.reduce((sum, p) => sum + p[axis], 0) / pts.length);
      window.walkFrom(middle, [0, -1]);
      const startsInside = pointInPoly(WALK.x, WALK.z, outline);
      WALK.yaw = window.headingOf([middle[0] - WALK.x, middle[1] - WALK.z]);
      window.probe().lookFromWalk3D();
      const aim = aimDistance(rayInMetres(0, 0));
      window.go(3, 'KeyW');
      return {startsInside, aim, getsInside: pointInPoly(WALK.x, WALK.z, outline)};
    });
}

/** The town wall from both sides: distance under the crosshair, running and flying against it. */
function meetWall() {
  const {WALK, placeWalker, aimDistance, rayInMetres, groundAtM} = window.probe(),
    [a, b] = window.riverTown().walls[0].pts.map(window.metresOf),
    length = Math.hypot(b[0] - a[0], b[1] - a[1]),
    across = [-(b[1] - a[1]) / length, (b[0] - a[0]) / length],
    middle = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  return [1, -1].map((side) => {
    const from = middle.map((v, k) => v + across[k] * 8 * side),
      away = () => ((WALK.x - middle[0]) * across[0] + (WALK.z - middle[1]) * across[1]) * side;
    window.walkFrom(
      from,
      across.map((v) => -v * side),
    );
    const aim = aimDistance(rayInMetres(0, 0));
    window.go(3, 'KeyW', 'ShiftLeft');
    const run = away();
    placeWalker(...from);
    Object.assign(WALK, {isFlying: true, flySpeed: 700});
    window.go(1, 'KeyW', 'ShiftLeft');
    const flown = away();
    WALK.flySpeed = 120;
    return {aim, run, flown, slope: groundAtM(...from) - groundAtM(...middle)};
  });
}

/** A stroke beside the town: which blocks of it are built anew, and what the ground takes over. */
async function strokeBeside([x, y]) {
  const {T3, elev, N, pushUndo, markDirty, build3D, RELIEF} = window.probe(),
    meshes = new Set(T3.towns.map(({mesh}) => mesh));
  pushUndo();
  for (let j = y - 2; j <= y + 2; j++) for (let i = x - 2; i <= x + 2; i++) elev[j * N + i] += 3;
  markDirty(x - 2, y - 2, x + 3, y + 3);
  build3D(true);
  const changed = RELIEF.changed && {...RELIEF.changed, side: RELIEF.side};
  const kept = window.probe().T3.towns.filter(({mesh}) => mesh && meshes.has(mesh)).length;
  await window.__kartograf.whenRefined();
  for (let k = 0; k < 100 && RELIEF.changed; k++)
    await new Promise((done) => setTimeout(done, 100));
  return {changed, kept, count: meshes.size, isCaughtUp: !RELIEF.changed};
}

/** What the ground knows about a small round lake: its level, and how far the outline is. */
function digLake([cx, cy]) {
  const page = window.probe(),
    {N, elev, lakes} = page;
  for (let y = cy - 9; y <= cy + 9; y++) elev.fill(200, y * N + cx - 9, y * N + cx + 10);
  page.markDirty(cx - 9, cy - 9, cx + 10, cy + 10);
  const pts = Array.from({length: 16}, (_, k) => [
    cx + 4 * Math.cos((k * Math.PI) / 8),
    cy + 4 * Math.sin((k * Math.PI) / 8),
  ]);
  page.makeLake(pts, {});
  page.rebuildLakes();
  page.build3D(true);
  const {data, width} = page.lakeLevels3D(window.THREE).image,
    read = (dx) => [...data.slice((cy * width + cx + dx) * 2, (cy * width + cx + dx) * 2 + 2)];
  return {
    level: window.probe().lakes.at(-1).level,
    count: lakes.length,
    in: read(0),
    out: read(20),
  };
}

/** Streets as a file may hold them: a bridge of no length, the last point given twice. */
function oddStreets() {
  const {towns, placePois3D, walkLine} = window.probe(),
    street = {pts: [[300, 330], [300, 330]], width: 4, bridge: true}; // prettier-ignore
  towns.push({x: 300, y: 330, buildings: [], streets: [street], walls: []});
  placePois3D();
  towns.pop();
  placePois3D();
  return [...walkLine([[0, 0], [40, 0], [40, 0]], 24)].map(({at}) => at[0]); // prettier-ignore
}

/** The rich look, which a software renderer does not get by itself. */
const openRichly = async () => {
  const {BUDGET, init3D} = window.probe();
  init3D(window.THREE);
  BUDGET.isSoftware = false;
  document.querySelector('#v3d').click();
  await new Promise((resolve) => setTimeout(resolve, 300));
};

async function openAt(browser, errors, size) {
  const page = await openPage(browser, dir, errors, `${LIFT},${NAMES}`);
  await page.setViewportSize(size);
  return page;
}

async function checkRichLook(browser, report, errors) {
  const page = await openAt(browser, errors, {width: 560, height: 360});
  await page.evaluate(openRichly);
  await page.evaluate(lookAt, [TOWN, 3, 0.8]);
  assert.ok(await page.evaluate(() => window.probe().hasNaturalGround3D()), 'not the rich look');
  await page.screenshot({path: path.join(dir, 'solids3d-town.png')});
  await page.evaluate(lookAt, [[320, 260], 1.2, 1.2]);
  await page.screenshot({path: path.join(dir, 'solids3d-forest.png')});

  report.richStroke = await page.evaluate(strokeBeside, [320, 260]);
  const {changed, isCaughtUp} = report.richStroke;
  assert.ok(changed, 'the ground does not know what has changed');
  const part = (changed.right - changed.left) * (changed.bottom - changed.top);
  assert.ok(
    part > 0 && part < 0.01 * changed.side ** 2,
    'the stroke changes the light of too much',
  );
  assert.ok(isCaughtUp, 'the ground keeps the plain light after a stroke');

  report.lake = await page.evaluate(digLake, [330, 330]);
  const {level, in: middle, out} = report.lake;
  assert.ok(Math.abs(middle[0] - level) < 0.01 && middle[1] > 0, 'no lake in its middle');
  assert.ok(out[0] < -1e4 && out[1] < 0, 'a lake on dry land');
  await page.evaluate(lookAt, [[330, 330], 14, 0.8]);
  await ui.openLayers(page);
  await page.uncheck('#v3Water');
  await ui.closeStructure(page);
  assert.equal(
    await page.evaluate(() => window.probe().groundSwitches.uHasWater.value),
    0,
    'the ground still shows water',
  );
  await page.selectOption('#v3Look', 'map');
  await page.evaluate(lookAt, [TOWN, 3, 0.8]);
  await page.screenshot({path: path.join(dir, 'solids3d-map-look.png')});
  report.windows = await page.evaluate(findWindows);
  assert.ok(report.windows.count > 100 && !report.windows.hidden, 'windows lie inside the walls');
  await page.close();
}

async function checkSolids(browser, report, errors) {
  const page = await openAt(browser, errors, {width: 800, height: 500});
  await openTerrain(page);
  await page.evaluate(lookAt, [TOWN, 5, 0.8]);
  await page.evaluate(installWalker);

  report.bridge = await page.evaluate(crossBridge);
  for (const {highest, isOver} of report.bridge.over)
    assert.ok(isOver && highest > 1, 'the bridge does not carry the walker');
  assert.ok(report.bridge.under < -3, 'nobody gets through under the bridge');

  await checkBridgeStart(page, report);

  report.houses = await page.evaluate(meetHouses);
  assert.ok(report.houses.length > 10);
  for (const {startsInside, getsInside, aim} of report.houses) {
    assert.ok(!startsInside, 'the walk starts inside a house');
    assert.ok(!getsInside, 'the walker gets into a house');
    assert.ok(aim < 5, `the crosshair looks through a house: ${aim} m`);
  }
  report.wall = await page.evaluate(meetWall);
  for (const {aim, run, flown} of report.wall) {
    assert.ok(aim > 3 && aim < 9, `the crosshair says ${aim} m to a wall 8 m away`);
    assert.ok(run > 0.5 && flown > 0.5, 'the town wall lets the walker through');
  }
  await page.evaluate(() => window.probe().leaveWalk());

  await page.evaluate(lookAt, [TOWN, 5, 0.8]);
  report.stroke = await page.evaluate(strokeBeside, [300, 330]);
  const {kept, count} = report.stroke;
  assert.ok(kept === count, `${count - kept} of ${count} blocks built anew for a stroke elsewhere`);

  await page.selectOption('#v3Look', 'map'); // there the colours are those of the style itself
  report.paint = await page.evaluate(repaintTowns);
  for (const {roofs, streets} of report.paint)
    assert.ok(roofs > 50 && streets > 50, 'the towns keep an old colour of the style');

  report.odd = await page.evaluate(oddStreets);
  assert.equal(report.odd.at(-1), 40, 'the end of a street with a repeated point is missing');
  await page.close();
}

const PARTS = {solids: checkSolids, rich: checkRichLook};
// `node solids3d.js <dir> rich` runs one part
runCase(
  chromium,
  async (browser, report, errors) => {
    const part = PARTS[process.argv[3]];
    for (const check of part ? [part] : Object.values(PARTS)) await check(browser, report, errors);
  },
  SOFTWARE_GL,
);
