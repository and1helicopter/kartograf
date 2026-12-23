// The ground of the 3D view: the same heights as the export, no gaps between its chunks, everything
// that stands on it at its height, a true scale bar, and an untouched map afterwards.
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {openPage, openTerrain, runCase, SOFTWARE_GL} = require('../relief-page');
const dir = process.argv[2];

const NAMES = `T3,CHUNKS,SURF,built,orbit,applyOrbit,surfaceAt,chunkHeight,chunkRight,chunkBottom,
  pois,towns,rayDistance,rayInMetres,terrainHit3D`;
const SUMMIT = [244, 207];
const PORT = 'Миравель';

// helpers that live in the page
function installView() {
  window.lookAt = async ([x, y], r, phi = 1.1, theta = 0.65) => {
    const {N, built, orbit, applyOrbit, surfaceAt} = window.probe();
    Object.assign(orbit, {
      tx: (x / N - 0.5) * 1000,
      tz: (y / N - 0.5) * 1000,
      ty: (surfaceAt(x, y) - built.baseH) * built.upm,
      r,
      phi,
      theta,
    });
    applyOrbit();
    await window.__kartograf.whenRefined();
  };
}

// AC-1: 200 vertices of the finest chunks in one tile of the export
async function compareWithExport(name) {
  const {CHUNKS, SURF, N, surfaceAt, pois} = window.probe(),
    port = pois.find((p) => p.name === name),
    last = SURF.G - 1,
    out = window.exported,
    size = out.tileRes - 1,
    place = port ? [port.x, port.y] : [244, 207];
  await window.lookAt(place, 12);
  const [tx, tz] = place.map((v) => Math.floor(((v / N) * last) / size));
  const points = [];
  for (const node of CHUNKS.shown) {
    if (node.step !== 1 || node.source !== SURF.levels + 1) continue;
    for (let j = 1; j < 64; j += 3)
      for (let i = 1; i < 64; i += 3) {
        const gx = node.x + i,
          gy = node.y + j,
          at = (j + 1) * 67 + i + 1;
        // beside a coarser chunk the border follows that one
        if (node.pure && node.pure[at] !== node.grid[at]) continue;
        if (Math.floor(gx / size) === tx && Math.floor(gy / size) === tz) points.push([gx, gy]);
      }
  }
  const tile = await out.tile(tx, tz),
    step = (out.hi - out.lo) / 65535,
    every = Math.max(1, Math.floor(points.length / 200));
  const chosen = points.filter((_, k) => k % every === 0).slice(0, 200);
  const off = chosen.map(([gx, gy]) => {
    const png = out.lo + tile[(gy - tz * size) * out.tileRes + gx - tx * size] * step;
    return Math.abs(surfaceAt((gx / last) * N, (gy / last) * N) - png);
  });
  return {points: off.length, worst: Math.max(...off), allowed: step / 2 + 0.01};
}

// AC-8 and AC-14 for one place of the camera
async function inspectStep([place, r, theta]) {
  await window.lookAt(place, r, 1.1, theta);
  const {T3, CHUNKS, SURF, built, chunkHeight, chunkRight, chunkBottom} = window.probe(),
    THREE = window.THREE,
    {camera, renderer} = T3,
    canvas = renderer.domElement;
  T3.scene.background = new THREE.Color('#ff00ff');
  renderer.render(T3.scene, camera);
  const copy = document.createElement('canvas');
  copy.width = canvas.width;
  copy.height = canvas.height;
  const g = copy.getContext('2d');
  g.drawImage(canvas, 0, 0);
  const {data} = g.getImageData(0, 0, copy.width, copy.height);
  let holes = 0;
  for (let i = 0; i < copy.width; i++) {
    let run = 0,
      isInside = false;
    for (let j = 0; j < copy.height; j++) {
      const at = 4 * (j * copy.width + i);
      if (data[at] > 250 && data[at + 1] < 5 && data[at + 2] > 250) run += isInside ? 1 : 0;
      else {
        holes += run;
        run = 0;
        isInside = true;
      }
    }
  }
  const last = SURF.G - 1,
    unit = 1000 / last,
    pixels = canvas.height / (2 * Math.tan((camera.fov * Math.PI) / 360)),
    chunks = [...CHUNKS.shown],
    point = new THREE.Vector3();
  let crack = 0;
  const compare = (a, b, gx, gy) => {
    if (gx < b.x || gy < b.y || gx > chunkRight(b) || gy > chunkBottom(b)) return;
    const height = chunkHeight(a, gx, gy);
    point.set(gx * unit - 500, (height - built.baseH) * built.upm, gy * unit - 500);
    const gap = Math.abs(height - chunkHeight(b, gx, gy)) * built.upm;
    crack = Math.max(crack, (gap * pixels) / point.distanceTo(camera.position));
  };
  for (const a of chunks)
    for (const b of chunks) {
      if (a === b) continue;
      for (let k = 0; k <= 64; k++) {
        if (chunkRight(a) === b.x) compare(a, b, b.x, Math.min(a.y + k * a.step, last));
        if (chunkBottom(a) === b.y) compare(a, b, Math.min(a.x + k * a.step, last), b.y);
      }
    }
  const text = document.querySelector('#scale3dText').textContent,
    metres = parseFloat(text) * (text.includes('км') ? 1000 : 1);
  // the bar measures at the surface in the middle of the picture
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion),
    distance = window.probe().rayDistance(window.probe().rayInMetres(0, 0));
  const start = camera.position.clone().addScaledVector(forward, distance * built.upm),
    right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion),
    end = start.clone().addScaledVector(right, metres * built.upm);
  const width = (Math.abs(end.project(camera).x - start.project(camera).x) * canvas.width) / 2;
  const bar = document.querySelector('#scale3dBar').getBoundingClientRect().width;
  return {
    r: Math.round(r),
    holes,
    crack: +crack.toFixed(3),
    chunks: chunks.length,
    bar: +((bar * renderer.getPixelRatio()) / width).toFixed(4),
  };
}

// AC-10: heights in the scene against surfaceAt; metres
async function measureObjects() {
  const {T3, CHUNKS, N, built, surfaceAt, towns} = window.probe(),
    {upm, baseH} = built;
  const metres = (y) => y / upm + baseH,
    mapAt = (v) => (v / 1000 + 0.5) * N;
  const spread = (list, n = 50) =>
    list.filter((_, k) => k % Math.max(1, Math.floor(list.length / n)) === 0).slice(0, n);
  const town = towns.find((t) => t.streets.some((s) => s.bridge)),
    bridge = town.streets.find((s) => s.bridge).pts[0];
  await window.lookAt(bridge, 7, 0.82);
  const result = {};

  const point = new window.THREE.Vector3(),
    water = [];
  for (const {mesh} of CHUNKS.shown)
    for (const river of mesh.children.filter((child) => child.userData.isRiver)) {
      river.updateWorldMatrix(true, false);
      const position = river.geometry.attributes.position;
      for (let k = 0; k < position.count; k += 7) {
        point.fromBufferAttribute(position, k).applyMatrix4(river.matrixWorld);
        water.push([mapAt(point.x), mapAt(point.z), metres(point.y)]);
      }
    }
  const gaps = (list) => spread(list).map(([x, y, h]) => +(h - surfaceAt(x, y)).toFixed(3));
  result.rivers = gaps(water);

  const corners = [];
  for (const {mesh} of T3.towns) {
    if (!mesh) continue;
    const position = mesh.geometry.attributes.position;
    for (let k = 0; k < position.count; k++)
      corners.push([
        mapAt(position.getX(k) + mesh.position.x),
        mapAt(position.getZ(k) + mesh.position.z),
        metres(position.getY(k)),
      ]);
  }
  const lowest = new Map(),
    keyOf = (x, y) => `${x.toFixed(2)}:${y.toFixed(2)}`;
  for (const [x, y, h] of corners) {
    const key = keyOf(x, y);
    lowest.set(key, Math.min(lowest.get(key) ?? Infinity, h));
  }
  // the foundation ends at or below the lowest ground along the outline of the house
  const houses = towns.flatMap((t) => t.buildings);
  result.houses = spread(houses).map(({pts}) => {
    let ground = Infinity;
    pts.forEach(([x, y], k) => {
      const [x2, y2] = pts[(k + 1) % pts.length];
      for (let t = 0; t < 1; t += 0.1)
        ground = Math.min(ground, surfaceAt(x + (x2 - x) * t, y + (y2 - y) * t));
    });
    const base = lowest.get(keyOf(...pts[0]));
    return base === undefined ? null : +(base - ground).toFixed(3);
  });

  // the middle of a street: its surface is the lowest thing over that point
  const streets = towns.flatMap((t) => t.streets.filter((s) => !s.bridge && s.pts.length > 1));
  const down = new window.THREE.Raycaster();
  result.streets = spread(streets).map(({pts: [a, b]}) => {
    const x = a[0] + (b[0] - a[0]) * 0.43,
      y = a[1] + (b[1] - a[1]) * 0.43;
    const from = new window.THREE.Vector3((x / N - 0.5) * 1000, 500, (y / N - 0.5) * 1000);
    down.set(from, new window.THREE.Vector3(0, -1, 0));
    const hits = down.intersectObjects(T3.towns.map(({mesh}) => mesh).filter(Boolean));
    return hits.length
      ? +(metres(hits.at(-1).point.y) - Math.max(0, surfaceAt(x, y))).toFixed(3)
      : null;
  });

  result.pins = T3.poiGroup.children
    .filter((sprite) => sprite.userData.pin)
    .map(({userData: {pin}}) => {
      const x = mapAt(pin.position.x),
        y = mapAt(pin.position.z);
      return +(metres(pin.position.y - 8) - Math.max(0, surfaceAt(x, y))).toFixed(3);
    });
  return result;
}

runCase(
  chromium,
  async (browser, report, errors) => {
    const page = await openPage(browser, dir, errors, NAMES);
    await page.evaluate(installView);
    const snapshot = () => [
      window.mapHash(),
      JSON.stringify(window.__kartograf.serializeProject().world),
    ];
    const before = await page.evaluate(snapshot);
    await openTerrain(page);
    report.info = await page.textContent('#v3Info');
    assert.match(report.info, /Вблизи шаг 8,2 м/);

    report.objects = await page.evaluate(measureObjects);
    const {rivers, houses, streets, pins} = report.objects;
    const isNear = (gap) => gap !== null && Math.abs(gap) <= 0.6;
    assert.ok(rivers.length >= 50 && rivers.every(isNear), 'rivers off the ground');
    assert.ok(streets.length >= 50 && streets.every(isNear), 'streets off the ground');
    assert.ok(pins.length > 5 && pins.every(isNear), 'pins off the ground');
    assert.ok(houses.length >= 50 && houses.every((gap) => gap !== null && gap <= 0.01));

    const {x, y, width, height} = await page.locator('#view3d').boundingBox(),
      pointer = [Math.round(x + width * 0.4), Math.round(y + height * 0.6)];
    await page.mouse.move(...pointer);
    await page.waitForTimeout(200);
    report.status = await page.evaluate((at) => {
      const {terrainHit3D, surfaceAt} = window.probe(),
        shown = surfaceAt(...terrainHit3D(...at));
      return [parseFloat(document.querySelector('#roH').textContent), shown];
    }, pointer);
    assert.ok(Math.abs(report.status[0] - report.status[1]) <= 0.6, 'status bar ' + report.status);

    // the sky shows under the sheet of the sea at the side of the block, and under the labels
    await page.evaluate(() => {
      document.querySelector('#v3Water').click();
      document.querySelector('#v3Labels').click();
    });
    // fewer steps than AC-8 names: this runs without a graphics card
    report.steps = [];
    const steps = 9;
    for (let k = 0; k < steps; k++) {
      const r = 1500 * (5 / 1500) ** (k / (steps - 1));
      report.steps.push(await page.evaluate(inspectStep, [SUMMIT, r, 0.65 + k * 0.13]));
    }
    for (const {r, holes, crack, bar} of report.steps) {
      assert.equal(holes, 0, `holes at r = ${r}`);
      assert.ok(crack <= 1, `neighbours ${crack} px apart at r = ${r}`);
      assert.ok(Math.abs(bar - 1) <= 0.03, `scale bar ${bar} at r = ${r}`);
    }

    await page.evaluate(async () => {
      window.exported = await window.hiResExport(1025, 11);
    });
    report.summit = await page.evaluate(compareWithExport, '');
    report.port = await page.evaluate(compareWithExport, PORT);
    for (const {points, worst, allowed} of [report.summit, report.port]) {
      assert.equal(points, 200);
      assert.ok(worst <= allowed, `3D is ${worst} m off the export`);
    }

    await page.click('#v2d');
    assert.deepEqual(await page.evaluate(snapshot), before, 'the map itself stays as it was');
  },
  SOFTWARE_GL,
);
