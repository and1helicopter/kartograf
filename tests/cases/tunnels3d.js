// Tunnels: the shape of a bore, no hole in the ground beside it, daylight and lamp inside, the
// view through the ground, and the cut ground of the GLB.
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');
const {openPage, runCase, SOFTWARE_GL} = require('../relief-page');
const dir = process.argv[2];
const NAMES = [
  'T3,CHUNKS,BUDGET,BORES,built,init3D,orbit,applyOrbit,surfaceAt,visitChunks,vExag,isRefined3D',
  'drawCaves3D,boreLamp,boreOf,boreRoute,boreTube,boreAt,boreMesh,boreGround,boreStamp',
  'boreOf,boreMesh,openPieces,cutGround,heightGrid,bakeBores,buildGLB,meshHeight',
].join();

const route = (name, radius, ...stations) => ({
  name,
  radius,
  points: stations.map(([x, y, depth]) => ({x, y, depth})),
});
const ROUTES = [
  route('Wide', 120, [462, 405, 0], [477, 404, 600], [495, 404, 0]),
  route('Narrow', 6, [462.6, 408.2, 0], [464.2, 408, 45], [466.5, 408.4, 0]),
  route('Hall', 60, [470, 398, 200]),
];

/** The mesh of every route: closed, without folds, near its stations. */
function checkShapes() {
  const {active, boreOf, boreRoute, boreTube} = window.probe();
  return active.caves.map((cave) => {
    const {points, ...rest} = boreRoute(cave),
      bore = boreOf({points, ...rest}),
      {position, index} = boreTube(bore);
    const edges = new Map();
    for (let i = 0; i < index.length; i += 3)
      for (let k = 0; k < 3; k++) {
        const a = index[i + k],
          b = index[i + ((k + 1) % 3)],
          key = Math.min(a, b) * 1e6 + Math.max(a, b);
        edges.set(key, (edges.get(key) || 0) + 1);
      }
    const sides = (position.length / 3 - 2) / bore.rings.length;
    let folds = 0;
    for (let k = 1; k < bore.rings.length; k++)
      for (let j = 0; j < sides; j++) {
        const at = (k * sides + j) * 3,
          {dir} = bore.rings[k];
        const ahead = dir.reduce(
          (sum, d, axis) => sum + d * (position[at + axis] - position[at - sides * 3 + axis]),
          0,
        );
        if (ahead < -1e-3 * cave.radius) folds++;
      }
    const drift = points.map((p) =>
      Math.min(...bore.rings.map(({at}) => Math.hypot(...at.map((v, axis) => v - p[axis])))),
    );
    return {
      rings: bore.rings.length,
      openEdges: [...edges.values()].filter((count) => count !== 2).length,
      folds,
      drift: Math.max(...drift) / cave.radius,
    };
  });
}

const openView = async () => {
  const {BUDGET, init3D} = window.probe();
  init3D(window.THREE);
  BUDGET.isSoftware = false; // the natural look, in a small picture
  document.querySelector('#v3d').click();
  await new Promise((resolve) => setTimeout(resolve, 300));
};

/** Refines the ground around the first or the last station of a route. */
const comeTo = async ([i, isLast]) => {
  const {active, orbit, applyOrbit, N, surfaceAt} = window.probe(),
    {points, radius} = active.caves[i],
    {x, y} = points.at(isLast ? -1 : 0),
    {upm, baseH} = window.probe().built;
  const height = surfaceAt((x * N) / 1000, (y * N) / 1000);
  Object.assign(orbit, {tx: x - 500, tz: y - 500, ty: (height - baseH) * upm});
  Object.assign(orbit, {r: 9 * radius * upm, phi: 1.1, theta: -1.57});
  applyOrbit();
  await window.__kartograf.whenRefined();
};

function installEyes() {
  const {T3, boreAt, boreGround} = window.probe(),
    {THREE} = window,
    [W, H] = [160, 100];
  const target = new THREE.WebGLRenderTarget(W, H),
    pixels = new Uint8Array(W * H * 4);
  const toWorld = ([x, y, z]) => {
    const {built, vExag} = window.probe();
    return new THREE.Vector3(x * built.upm, (y - built.baseH) * built.upm * vExag(), z * built.upm);
  };
  window.solidOf = (i) => {
    const {active, BORES} = window.probe(),
      {points, radius} = active.caves[i];
    return BORES.solids.get(JSON.stringify([points, radius]));
  };
  /** Draws what an eye sees (metres), magenta where nothing is. */
  window.lookFrom = (eye, aim) => {
    const {camera, renderer, scene} = T3,
      hidden = [T3.sky, T3.water, T3.ocean, ...(T3.lakeMeshes || [])].filter((o) => o?.visible);
    for (const object of hidden) object.visible = false;
    camera.near = 0.002;
    camera.aspect = W / H;
    camera.position.copy(toWorld(eye));
    camera.lookAt(toWorld(aim));
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    window.probe().visitChunks();
    const {background} = scene;
    scene.background = null;
    renderer.setClearColor(0xff00ff, 1);
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, 0, 0, W, H, pixels);
    renderer.setRenderTarget(null);
    scene.background = background;
    for (const object of hidden) object.visible = true;
    return pixels;
  };
  const isMagenta = (k) =>
    k >= 0 && k < W * H && pixels[k * 4] > 250 && pixels[k * 4 + 1] < 5 && pixels[k * 4 + 2] > 250;
  /** Magenta pixels, and those of them whose ray meets rock near the portal. */
  window.countHoles = (eye, aim, bore, portal) => {
    window.lookFrom(eye, aim);
    const {radius} = bore,
      reach = 12 * radius,
      {camera} = T3,
      {vExag} = window.probe();
    const near = {
      radius,
      rings: bore.rings.filter(({at}) => Math.hypot(...at.map((v, a) => v - portal[a])) < reach),
    };
    let sky = 0,
      holes = 0;
    for (let k = 0; k < W * H; k++) {
      if (!isMagenta(k)) continue;
      sky++;
      const isInner = [k - 1, k + 1, k - W, k + W].every(isMagenta);
      if (isInner && k % 23) continue;
      const ray = new THREE.Vector3(
        (((k % W) + 0.5) / W) * 2 - 1,
        ((Math.floor(k / W) + 0.5) / H) * 2 - 1,
        0.5,
      )
        .unproject(camera)
        .sub(camera.position);
      ray.y /= vExag();
      ray.normalize();
      // the shown ground may differ a little from its best heights: one shallow sample is no rock
      const steps = (Math.hypot(...eye.map((v, a) => v - portal[a])) + 4 * radius) / (radius / 6);
      let inRock = 0;
      for (let n = 1; n < steps && inRock < 3; n++) {
        const [x, y, z] = eye.map((v, a) => v + (ray.toArray()[a] * n * radius) / 6);
        const isRock = boreGround(x, z) - y > 0.2 * radius && !(boreAt(near, x, y, z)?.edge < 1.15);
        inRock = isRock ? inRock + 1 : 0;
      }
      if (inRock === 3) holes++;
    }
    return {sky, holes};
  };
  window.brightness = (eye, aim) => {
    window.lookFrom(eye, aim);
    let sum = 0,
      count = 0;
    for (let k = 0; k < W * H; k++) {
      if (isMagenta(k)) continue;
      sum += 0.2126 * pixels[k * 4] + 0.7152 * pixels[k * 4 + 1] + 0.0722 * pixels[k * 4 + 2];
      count++;
    }
    return sum / count;
  };
}

/** 24 looks at a portal from around it and 8 from inside towards it. */
function lookAround([i, isLast]) {
  const {boreGround} = window.probe(),
    {bore} = window.solidOf(i),
    {radius, marks} = bore;
  const rings = isLast ? [...bore.rings].reverse() : bore.rings,
    mark = isLast ? marks.at(-1) : marks[0],
    first = rings.findIndex(({s}) => (isLast ? s <= mark : s >= mark)),
    portal = rings[first].at;
  const sum = {sky: 0, holes: 0, looks: 0, inside: []};
  const count = (eye, aim) => {
    const {sky, holes} = window.countHoles(eye, aim, bore, portal);
    sum.sky += sky;
    sum.holes += holes;
    sum.looks++;
    return sky;
  };
  for (let k = 0; k < 24; k++) {
    const turn = (k / 12) * 2 * Math.PI,
      far = k < 12 ? 4 * radius : 7 * radius,
      x = portal[0] + far * Math.cos(turn),
      z = portal[2] + far * Math.sin(turn);
    const y = Math.max(portal[1] + (k < 12 ? 1 : 4) * radius, boreGround(x, z) + 0.6 * radius);
    count([x, y, z], portal);
  }
  for (let k = 1; k <= 8; k++) {
    const {at} = rings.find(({s}) => Math.abs(s - mark) >= k * 0.8 * radius && s !== mark);
    sum.inside.push(count(at, portal));
  }
  return sum;
}

/** Mean brightness outside, inside by distance from the mouth in radii, and deep in with a lamp. */
function measureLight(i) {
  const {bore, shape} = window.solidOf(i),
    {boreLamp, boreGround} = window.probe(),
    {rings, radius} = bore;
  const roofed = rings.find(({at, r}) => boreGround(at[0], at[2]) - at[1] > r),
    out = rings.find(({s}) => s >= roofed.s - 4 * radius);
  const outside = window.brightness(
    [out.at[0], Math.max(out.at[1], boreGround(out.at[0], out.at[2])) + radius, out.at[2]],
    roofed.at,
  );
  const look = (distance) => {
    const {at, side} = rings.find(({s}) => s >= roofed.s + distance * radius);
    return [at, at.map((v, axis) => v + side[axis])];
  };
  const inside = [0, 1, 2, 4, 6, 8].map((distance) => window.brightness(...look(distance)));
  const [walker, wall] = look(8);
  boreLamp.value.set(...walker, 3);
  const lit = window.brightness(walker, wall);
  boreLamp.value.w = 0;
  return {outside, inside, lit, openings: shape.openings.length};
}

function seeThrough() {
  const box = document.querySelector('#xray');
  box.checked = true;
  box.onchange();
  const {T3, active, drawCaves3D} = window.probe();
  drawCaves3D();
  const kinds = T3.caverns.children.map(({type, geometry, userData}) => [
    type,
    geometry?.type,
    !!userData.isKept,
  ]);
  return {routes: active.caves.length, kinds};
}

/** Structure of the GLB with the routes, and its ground against their bores. */
async function readGlb() {
  const {buildGLB, bakeBores, heightGrid, boreAt, boreRoute, active, meta, meshHeight, N} =
      window.probe(),
    side = 257,
    heights = heightGrid(side),
    pixels = N / (meta.km * 1000);
  const ground = (x, z) => meshHeight(heights, side, x * pixels + N / 2, z * pixels + N / 2);
  const {bytes} = await buildGLB(side, 512),
    view = new DataView(bytes.buffer),
    jsonSize = view.getUint32(12, true);
  const gltf = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonSize))),
    data = 28 + jsonSize;
  const read = (k) => {
    const {componentType, bufferView} = gltf.accessors[k],
      {byteOffset, byteLength} = gltf.bufferViews[bufferView],
      part = bytes.buffer.slice(data + byteOffset, data + byteOffset + byteLength);
    return componentType === 5125 ? new Uint32Array(part) : new Float32Array(part);
  };
  const [{attributes, indices}] = gltf.meshes[0].primitives,
    position = read(attributes.POSITION),
    index = read(indices);
  const pieces = bakeBores(heights, side).flatMap((bore) => bore.pieces);
  let inside = 0;
  for (let i = 0; i < index.length; i += 3) {
    const centre = [0, 1, 2].map(
      (axis) =>
        (position[index[i] * 3 + axis] +
          position[index[i + 1] * 3 + axis] +
          position[index[i + 2] * 3 + axis]) /
        3,
    );
    for (const piece of pieces) {
      if (Math.hypot(...centre.map((v, a) => v - piece.centre[a])) > piece.reach) continue;
      if (boreAt(piece, ...centre)?.edge < 1) inside++;
    }
  }
  const routes = active.caves.map((cave, i) => {
    const node = gltf.nodes[gltf.scenes[0].nodes[i + 1]],
      {name, primitives} = gltf.meshes[node.mesh],
      {min, max} = gltf.accessors[primitives[0].attributes.POSITION];
    const [low, high] = [min, max].map((corner) => corner.map((v, a) => v + node.translation[a]));
    // all stations within the bounds, and no more around them than the extended mouths
    const {points} = boreRoute(cave, cave.radius, ground),
      slack = 9 * cave.radius;
    const isAxisWithin = (axis) => {
      const lowest = Math.min(...points.map((p) => p[axis])),
        highest = Math.max(...points.map((p) => p[axis]));
      return (
        Math.abs(low[axis] - lowest) < slack &&
        Math.abs(high[axis] - highest) < slack &&
        low[axis] < lowest + cave.radius &&
        high[axis] > highest - cave.radius
      );
    };
    return {
      name: node.name,
      mesh: name,
      hasChildren: !!node.children,
      triangles: gltf.accessors[primitives[0].indices].count / 3,
      isWithin: [0, 1, 2].every(isAxisWithin),
    };
  });
  const areViewsWhole = gltf.bufferViews.every(
    ({byteOffset, byteLength}) => byteOffset + byteLength <= gltf.buffers[0].byteLength,
  );
  return {inside, routes, alphaMode: gltf.materials[0].alphaMode, areViewsWhole};
}

/**
 * A long passage just under a slope, cut out of the ground of a GLB of 1025 points: how long it
 * takes, how many triangles it adds and for how long the page stands still.
 */
async function cutLongPassage(length) {
  const {boreOf, boreMesh, openPieces, cutGround} = window.probe(),
    side = 1025,
    width = 92000,
    ground = (x, z) => 500 + z * 0.02,
    radius = 30;
  const points = [
    [0, 500 - radius / 2, 0],
    [length, 500 - radius / 2, 0],
  ];
  const bore = boreOf({points, radius, mouths: [true, true], ground}),
    pieces = openPieces(bore, boreMesh(bore, ground));
  const pos = new Float32Array(side * side * 3),
    nor = new Float32Array(side * side * 3),
    idx = new Uint32Array((side - 1) * (side - 1) * 6),
    metres = (k) => (k * width) / (side - 1) - width / 2;
  let o = 0;
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const i = y * side + x;
      pos.set([metres(x), ground(metres(x), metres(y)), metres(y)], i * 3);
      nor[i * 3 + 1] = 1;
      if (x === side - 1 || y === side - 1) continue;
      idx.set([i, i + side, i + 1, i + 1, i + side, i + side + 1], o);
      o += 6;
    }
  let last = performance.now(),
    pause = 0;
  const beat = () => {
    const now = performance.now();
    pause = Math.max(pause, now - last);
    last = now;
  };
  const timer = setInterval(beat, 10),
    started = performance.now();
  const cut = await cutGround({pos, nor, uv: new Float32Array(side * side * 2), idx}, [{pieces}]);
  clearInterval(timer);
  beat();
  const ms = performance.now() - started;
  return {ms, pause, added: (cut.idx.length - idx.length) / 3};
}

async function openRoutes(browser, errors) {
  const page = await openPage(browser, dir, errors, NAMES);
  await page.setViewportSize({width: 640, height: 400});
  await page.evaluate((routes) => {
    window.probe().active.caves = routes;
  }, ROUTES);
  return page;
}

async function checkGlb(browser, report, errors) {
  const page = await openRoutes(browser, errors);
  report.glb = await page.evaluate(readGlb);
  assert.equal(report.glb.inside, 0, 'ground of the GLB lies inside a bore');
  assert.equal(report.glb.alphaMode, undefined);
  assert.ok(report.glb.areViewsWhole);
  assert.deepEqual(
    report.glb.routes.map(({name, mesh, hasChildren}) => [name, mesh, hasChildren]),
    [
      ['Wide', 'passage', false],
      ['Narrow', 'passage', false],
      ['Hall', 'chamber', false],
    ],
  );
  for (const {isWithin, name} of report.glb.routes)
    assert.ok(isWithin, `bounds of ${name} do not match the route`);

  report.long = await page.evaluate(cutLongPassage, 5000);
  const {ms, pause, added} = report.long;
  assert.ok(ms < 15000, `the cut of a passage of 5 km takes ${ms} ms`);
  assert.ok(added > 0 && added < 150000, `${added} more triangles for a passage of 5 km`);
  assert.ok(pause < 1500, `the page stands still for ${pause} ms`);
  await page.close();
}

async function checkShapesAndLight(browser, report, errors) {
  const page = await openRoutes(browser, errors);
  await page.evaluate(openView);
  await page.evaluate(comeTo, [1, false]);
  report.shapes = await page.evaluate(checkShapes);
  for (const {openEdges, folds, drift} of report.shapes) {
    assert.equal(openEdges, 0, 'the tube has open edges');
    assert.equal(folds, 0, 'sections of the tube cross');
    assert.ok(drift < 0.35, 'the path misses a station');
  }
  await page.evaluate(installEyes);
  report.light = await page.evaluate(measureLight, 1);
  const {outside, inside, lit} = report.light;
  for (let k = 1; k < inside.length; k++)
    assert.ok(inside[k] <= inside[k - 1] + 0.3, 'it does not get darker further in');
  assert.ok(inside.at(-1) < 0.1 * outside, 'daylight reaches too far');
  assert.ok(lit > 0.25 * outside, 'the lamp is too weak');

  report.xray = await page.evaluate(seeThrough);
  const tubes = report.xray.kinds.filter(([, , isKept]) => isKept);
  assert.equal(tubes.length, report.xray.routes, 'not one tube per route');
  assert.ok(!report.xray.kinds.some(([, geometry]) => /Sphere|Cylinder/.test(geometry)));
  await page.screenshot({path: path.join(dir, 'tunnels3d.png')});
  await page.close();
}

/** Both portals of a route from around and from inside. */
async function checkPortals(browser, report, errors, {name, route, change}) {
  const page = await openRoutes(browser, errors);
  await page.evaluate(openView);
  await page.evaluate(comeTo, [route, false]);
  await page.evaluate(installEyes);
  if (change) await page.evaluate(change);
  report.looks ||= {};
  for (const isLast of [false, true]) {
    await page.evaluate(comeTo, [route, isLast]);
    const looks = await page.evaluate(lookAround, [route, isLast]);
    report.looks[isLast ? `${name}, end` : name] = looks;
    assert.equal(looks.looks, 32);
    // a lone pixel of 16,000 at the edge of a cut comes from sampling, a gap shows as several
    assert.ok(looks.holes <= 1, `sky through the rock: ${name}, last portal: ${isLast}`);
    if (name !== 'wide') assert.ok(Math.max(...looks.inside) > 0, `no way out: ${name}`);
  }
  await page.close();
}

const changeRoute = () => {
  const {active, drawCaves3D} = window.probe();
  active.caves[1].points[0].x -= 0.3;
  active.caves[1].radius = 9;
  drawCaves3D();
};

const portals = (what) => (browser, report, errors) => checkPortals(browser, report, errors, what);
const PARTS = {
  glb: checkGlb,
  shapes: checkShapesAndLight,
  narrow: portals({name: 'narrow', route: 1}),
  wide: portals({name: 'wide', route: 0}),
  changed: portals({name: 'changed', route: 1, change: changeRoute}),
};

// `node tunnels3d.js <dir> narrow` runs one part
runCase(
  chromium,
  async (browser, report, errors) => {
    const part = PARTS[process.argv[3]];
    for (const check of part ? [part] : Object.values(PARTS)) await check(browser, report, errors);
  },
  SOFTWARE_GL,
);
