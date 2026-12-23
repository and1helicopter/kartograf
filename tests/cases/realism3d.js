// What stands on the ground in 3D: how many trees grow and where they do not, grass by biome, streets,
// houses and bridges that touch the ground, and a scale bar that is true wherever one looks.
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {openPage, openTerrain, runCase, SOFTWARE_GL} = require('../relief-page');
const dir = process.argv[2];

const NAMES = `T3,built,orbit,applyOrbit,surfaceAt,towns,roads,view,vExag,toMapPx,fromMapPx,
  growPlot,gatherObstacles,BUILT_UP,obstacleDistance,PLOT_M,PLANT_NUMBERS,PLANT_KINDS,PLANT_VARIANTS,
  SHRUB_KIND,vegOfBiome,vegBiome,vegCache,groundTilt,grassAt,bioUpdate,biome,bridgeLines,standAt,
  toShown,groundAtM,BORES,boreAt,resolvedBiome,BIOMES,updateScale3D,segmentDistance,pointInPoly,drawCaves3D`;
// open woods of three kinds, without rock, water or towns
const WOODS = [
  [320, 260],
  [220, 260],
  [280, 280],
  [240, 300],
  [340, 360],
];
const RADIUS_M = 100;
// through woods, the starter map has no roads
const ROAD = {
  pts: [
    [318, 258],
    [320, 260],
    [323, 261],
  ],
  width: 8,
};
const TUNNEL = {
  name: 'Narrow',
  radius: 6,
  points: [
    {x: 462.6, y: 408.2, depth: 0},
    {x: 464.2, y: 408, depth: 45},
    {x: 466.5, y: 408.4, depth: 0},
  ],
};

function installPlants() {
  const page = window.probe();
  /** All plants of a plot as objects, in metres of the map. */
  window.plantsOf = (i, j) => {
    const out = [],
      list = [];
    for (const _ of page.growPlot({i, j, most: 1}, out)) void _;
    for (let k = 0; k < out.length; k += page.PLANT_NUMBERS) {
      const [east, y, south, , size, kind] = out.slice(k, k + page.PLANT_NUMBERS),
        species = Math.floor(kind / page.PLANT_VARIANTS);
      list.push({
        x: east + i * page.PLOT_M,
        y,
        z: south + j * page.PLOT_M,
        species,
        height: size * page.PLANT_KINDS[species].height,
        isTree: species !== page.SHRUB_KIND,
      });
    }
    return list;
  };
  /** Plants within some metres of a place of the map. */
  window.plantsNear = ([px, py], radius) => {
    const [x, z] = [px, py].map(page.fromMapPx),
      [i0, i1, j0, j1] = [x - radius, x + radius, z - radius, z + radius].map((v) =>
        Math.floor(v / page.PLOT_M),
      );
    const list = [];
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) list.push(...window.plantsOf(i, j));
    return list.filter((plant) => Math.hypot(plant.x - x, plant.z - z) < radius);
  };
}

// AC-28
function measureWoods([places, radius]) {
  const page = window.probe(),
    {N} = page;
  page.gatherObstacles();
  const sum = {found: 0, wanted: 0, species: [0, 0, 0, 0], shares: [0, 0, 0, 0]},
    heights = [],
    each = [];
  for (const place of places) {
    const trees = window.plantsNear(place, radius).filter((plant) => plant.isTree),
      number = page.resolvedBiome(Math.floor(place[1]) * N + Math.floor(place[0])),
      {perHa, share} = page.vegOfBiome(page.BIOMES[number].id),
      wanted = (perHa * Math.PI * radius * radius) / 1e4,
      total = share.reduce((all, part) => all + part, 0);
    each.push([page.BIOMES[number].id, trees.length, Math.round(wanted)]);
    sum.found += trees.length;
    sum.wanted += wanted;
    share.forEach((part, k) => {
      sum.shares[k] += (part / total) * wanted;
    });
    for (const {species, height} of trees) {
      sum.species[species]++;
      heights.push(height);
    }
  }
  const [once, again] = [0, 1].map(() => JSON.stringify(window.plantsNear(places[0], radius)));
  return {
    ...sum,
    each,
    lowest: Math.min(...heights),
    highest: Math.max(...heights),
    isSame: once === again && once.length > 100,
  };
}

/** Plants around the town, its river and the slopes: how many stand where none may. */
function measureClearings() {
  const page = window.probe(),
    town = page.towns.find((one) => one.streets.some((street) => street.bridge)),
    [cx, cz] = [town.x, town.y].map(page.fromMapPx);
  const result = {plants: 0, onObstacle: 0, inWater: 0, tooSteep: 0, offGround: 0};
  for (let j = -3; j <= 3; j++)
    for (let i = -3; i <= 3; i++) {
      const [a, b] = [Math.floor(cx / page.PLOT_M) + i, Math.floor(cz / page.PLOT_M) + j],
        obstacles = page.BUILT_UP.plots.get(`${a},${b}`) || [];
      for (const {x, y, z, isTree} of window.plantsOf(a, b)) {
        const ground = page.surfaceAt(page.toMapPx(x), page.toMapPx(z));
        result.plants++;
        if (obstacles.some((one) => page.obstacleDistance(one, x, z) < (isTree ? 1 : 0.3)))
          result.onObstacle++;
        if (ground <= 0) result.inWater++;
        if (page.groundTilt(x, z, ground) > 45) result.tooSteep++;
        if (Math.abs(ground - y) > 0.01) result.offGround++;
      }
    }
  return result;
}

/** The same against the map itself, not against the list that places the plants. A road is added. */
function measureBuiltUp(road) {
  const page = window.probe(),
    {towns, roads, fromMapPx, PLOT_M, segmentDistance, pointInPoly} = page,
    metres = (pts) => pts.map((p) => p.map(fromMapPx));
  roads.push(road);
  page.gatherObstacles();
  const lines = [road, ...towns.flatMap(({streets}) => streets)].map(({pts, width}) => ({
    pts: metres(pts),
    half: width / 2,
  }));
  const walls = towns.flatMap((town) => town.walls).map(({pts}) => ({pts: metres(pts), half: 1})),
    houses = towns.flatMap((town) => town.buildings).map(({pts}) => metres(pts));
  const isOnLine = ({pts, half}, x, z) =>
    pts.slice(1).some((end, k) => segmentDistance(pts[k], end, x, z) < half);
  const result = {plants: 0, onLine: 0, inHouse: 0};
  /** What has a corner or a middle of a side close to a plot. */
  const isNear = (pts, [x, z]) =>
    pts.some(([px, pz], k) => {
      const [qx, qz] = pts[k + 1] || [px, pz],
        reach = 1.5 * PLOT_M + Math.hypot(qx - px, qz - pz) / 2;
      return Math.hypot((px + qx) / 2 - x, (pz + qz) / 2 - z) < reach;
    });
  const spots = [towns[0], ...road.pts.map(([x, y]) => ({x, y}))];
  for (const {x: px, y: py} of spots)
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const cell = [px, py].map((v) => Math.floor(fromMapPx(v) / PLOT_M));
        const middle = [(cell[0] + i + 0.5) * PLOT_M, (cell[1] + j + 0.5) * PLOT_M],
          nearLines = [...lines, ...walls].filter(({pts}) => isNear(pts, middle)),
          nearHouses = houses.filter((outline) => isNear(outline, middle));
        for (const {x, z} of window.plantsOf(cell[0] + i, cell[1] + j)) {
          result.plants++;
          if (nearLines.some((line) => isOnLine(line, x, z))) result.onLine++;
          if (nearHouses.some((outline) => pointInPoly(x, z, outline))) result.inHouse++;
        }
      }
  roads.pop();
  page.gatherObstacles();
  return result;
}

/** A biome without vegetation has none in 3D either. */
function clearBiome(place) {
  const page = window.probe(),
    {id} = page.BIOMES[page.resolvedBiome(Math.floor(place[1]) * page.N + Math.floor(place[0]))];
  page.vegBiome[id] = {...page.vegOfBiome(id), perHa: 0, bush: 0};
  page.vegCache.clear();
  const left = window.plantsNear(place, 60).length;
  delete page.vegBiome[id];
  page.vegCache.clear();
  return {left, before: window.plantsNear(place, 60).length};
}

// AC-29
function measureGrass([px, py]) {
  const page = window.probe(),
    {N, biome} = page,
    before = biome.slice(),
    cover = {};
  for (const id of ['meadow', 'steppe', 'desert']) {
    const number = page.BIOMES.findIndex((one) => one.id === id);
    for (let y = py - 4; y <= py + 4; y++) biome.fill(number, y * N + px - 4, y * N + px + 5);
    page.bioUpdate(0, 0, N, N);
    let sum = 0;
    for (let k = 0; k < 400; k++) {
      const x = page.fromMapPx(px) + (k % 20) * 4,
        z = page.fromMapPx(py) + Math.floor(k / 20) * 4;
      sum += page.grassAt(x, z, page.surfaceAt(page.toMapPx(x), page.toMapPx(z)), [])[0] / 400;
    }
    cover[id] = +sum.toFixed(3);
  }
  biome.set(before);
  page.bioUpdate(0, 0, N, N);
  return cover;
}

// AC-30; everything in metres over the ground that is shown
function measureTown() {
  const page = window.probe(),
    {T3, built, towns, standAt, fromMapPx} = page,
    {THREE} = window,
    {upm} = built;
  const caster = new THREE.Raycaster(),
    meshes = T3.towns.map(({mesh}) => mesh).filter(Boolean);
  const town = towns.find((one) => one.streets.some((street) => street.bridge));
  const over = (x, z) => {
    const ground = standAt(x, z);
    caster.set(
      new THREE.Vector3(x * upm, (ground + 400) * upm, z * upm),
      new THREE.Vector3(0, -1, 0),
    );
    // eaves hang over a street, and the sunk edges of its neighbours lie under it
    const gaps = caster
      .intersectObjects(meshes)
      .map(({point}) => +(point.y / upm - ground).toFixed(3))
      .filter((gap) => gap < 1);
    return gaps.length ? Math.max(...gaps) : null;
  };
  const streets = [];
  const paved = town.streets.filter((street) => !street.bridge && street.pts.length > 1);
  for (const {pts, width} of paved.filter((_, k) => k % 4 === 0))
    for (const [t, side] of [
      [0.13, 0],
      [0.37, 0.3],
      [0.71, -0.3],
    ]) {
      const [a, b] = pts.map((p) => p.map(fromMapPx)),
        length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      streets.push(
        over(
          a[0] + (b[0] - a[0]) * t - ((b[1] - a[1]) / length) * side * width,
          a[1] + (b[1] - a[1]) * t + ((b[0] - a[0]) / length) * side * width,
        ),
      );
    }

  // no light under a wall: a level ray just over the lowest ground of a house meets its plinth
  const gaps = town.buildings
    .filter((_, k) => k % 12 === 0)
    .map(({pts}) => {
      const outline = pts.map((p) => p.map(fromMapPx)),
        middle = [0, 1].map(
          (axis) => outline.reduce((sum, p) => sum + p[axis], 0) / outline.length,
        );
      return outline.filter((a, k) => {
        const b = outline[(k + 1) % outline.length],
          at = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
          far = Math.hypot(at[0] - middle[0], at[1] - middle[1]),
          way = [(middle[0] - at[0]) / far, (middle[1] - at[1]) / far];
        const from = new THREE.Vector3(at[0] - way[0], 0, at[1] - way[1]).multiplyScalar(upm);
        from.y = (standAt(...at) + 0.05) * upm;
        caster.set(from, new THREE.Vector3(way[0], 0, way[1]));
        const [hit] = caster.intersectObjects(meshes);
        return !hit || hit.distance / upm > 1.6;
      }).length;
    });

  const ends = page.bridgeLines(town).flatMap(({pts}) =>
    [
      [pts[0], pts[1]],
      [pts.at(-1), pts.at(-2)],
    ].map(([end, next]) => {
      const [x, z] = end.map(fromMapPx),
        [x2, z2] = next.map(fromMapPx),
        length = Math.hypot(x2 - x, z2 - z);
      return over(x + ((x2 - x) / length) * 0.05, z + ((z2 - z) / length) * 0.05);
    }),
  );
  return {streets, gaps, ends};
}

/** The distance the bar stands for, and what the middle of the picture shows there. */
function readBar() {
  const {T3, built, surfaceAt, vExag, toMapPx} = window.probe(),
    {camera, renderer} = T3;
  window.probe().updateScale3D();
  if (document.querySelector('#scale3d').hidden) return {isHidden: true};
  const text = document.querySelector('#scale3dText').textContent,
    metres = parseFloat(text) * (text.includes('км') ? 1000 : 1),
    width = parseFloat(document.querySelector('#scale3dBar').style.width);
  const height = renderer.domElement.height / renderer.getPixelRatio(),
    distance = (height * metres) / (2 * width * Math.tan((camera.fov * Math.PI) / 360));
  const way = new window.THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion),
    at = camera.position
      .clone()
      .multiplyScalar(1 / built.upm)
      .addScaledVector(way, distance);
  const altitude = at.y / vExag() + built.baseH,
    ground = Math.max(0, surfaceAt(toMapPx(at.x), toMapPx(at.z)));
  return {text, distance, over: altitude - ground, at: [at.x, altitude, at.z]};
}

const lookFrom = async ([[x, y], r, phi]) => {
  const {N, built, orbit, applyOrbit, surfaceAt} = window.probe();
  const ty = (surfaceAt(x, y) - built.baseH) * built.upm;
  Object.assign(orbit, {
    tx: (x / N - 0.5) * 1000,
    tz: (y / N - 0.5) * 1000,
    ty,
    r,
    phi,
    theta: 0.65,
  });
  applyOrbit();
  await window.__kartograf.whenRefined();
};

const lookInside = (route) => {
  const page = window.probe(),
    {active, BORES, built, toShown} = page;
  active.caves = [route];
  page.drawCaves3D();
  const {bore} = BORES.solids.get(JSON.stringify([route.points, route.radius])),
    k = Math.floor(bore.rings.length / 3);
  // a look down at the floor a few metres ahead, whatever the slope of the tunnel
  const [eye, aim] = [bore.rings[k], bore.rings[k + 3]].map(({at: [x, y, z]}) => [
    x,
    toShown(y),
    z,
  ]);
  aim[1] = eye[1] - 0.7 * Math.hypot(aim[0] - eye[0], aim[2] - eye[2]);
  // the orbit never goes below the ground: the camera is placed by hand, as for a picture
  const {camera} = page.T3;
  camera.position.set(...eye.map((v) => v * built.upm));
  camera.lookAt(...aim.map((v) => v * built.upm));
  const bar = window.readBar();
  return {...bar, edge: bar.at && page.boreAt(bore, ...bar.at)?.edge};
};

runCase(
  chromium,
  async (browser, report, errors) => {
    const page = await openPage(browser, dir, errors, NAMES);
    await openTerrain(page);
    await page.evaluate(installPlants);

    report.woods = await page.evaluate(measureWoods, [WOODS, RADIUS_M]);
    const {found, wanted, species, shares, lowest, highest, isSame} = report.woods;
    assert.ok(Math.abs(found / wanted - 1) <= 0.2, `${found} trees instead of ${wanted}`);
    species.forEach((count, k) =>
      assert.ok(Math.abs(count / found - shares[k] / wanted) <= 0.1, `share of species ${k}`),
    );
    assert.ok(lowest >= 4 && highest <= 35, `trees of ${lowest} to ${highest} m`);
    assert.ok(isSame, 'the same place grows other plants the second time');

    report.clearings = await page.evaluate(measureClearings);
    const {plants, ...misplaced} = report.clearings;
    assert.ok(plants > 1000);
    assert.deepEqual(misplaced, {onObstacle: 0, inWater: 0, tooSteep: 0, offGround: 0});
    report.builtUp = await page.evaluate(measureBuiltUp, ROAD);
    const {plants: nearby, onLine, inHouse} = report.builtUp;
    assert.ok(nearby > 500);
    assert.deepEqual([onLine, inHouse], [0, 0], 'plants on a road, a street or in a house');
    report.cleared = await page.evaluate(clearBiome, WOODS[0]);
    assert.equal(report.cleared.left, 0);
    assert.ok(report.cleared.before > 50);

    report.grass = await page.evaluate(measureGrass, WOODS[1]);
    assert.ok(report.grass.meadow > 0.4 && report.grass.steppe > 0.4, 'no grass on open ground');
    assert.ok(report.grass.desert < 0.03, 'grass in the desert');

    const town = [250.4, 288.5];
    await page.evaluate(lookFrom, [town, 6, 0.8]);
    report.town = await page.evaluate(measureTown);
    const {streets, gaps, ends} = report.town;
    assert.ok(streets.length > 60);
    for (const gap of streets)
      assert.ok(gap !== null && gap >= -0.05 && gap < 0.6, `street ${gap}`);
    assert.ok(gaps.length > 20 && gaps.every((count) => count === 0), 'light under a house');
    assert.ok(ends.length >= 2);
    for (const gap of ends) assert.ok(gap !== null && Math.abs(gap) <= 0.3, `bridge end ${gap} m`);

    await page.evaluate(`window.readBar = ${readBar}`);
    report.bars = [];
    for (const pose of [
      [[256, 256], 900, 0.8],
      [[244, 207], 60, 1.0],
      [[298, 291], 1.5, 0.9],
    ]) {
      await page.evaluate(lookFrom, pose);
      report.bars.push(await page.evaluate(() => window.readBar()));
    }
    for (const {isHidden, distance, over, text} of report.bars) {
      assert.ok(!isHidden, 'no scale bar');
      assert.ok(Math.abs(over) <= Math.max(2, distance * 0.03), `bar ${text} is ${over} m off`);
    }
    // inside a tunnel the bar belongs to its floor, not to the mountain over it
    report.tunnel = await page.evaluate(lookInside, TUNNEL);
    const {isHidden, edge} = report.tunnel;
    assert.ok(!isHidden && edge > 0.85 && edge < 1.15, `the bar measures at ${edge} of the wall`);
  },
  SOFTWARE_GL,
);
