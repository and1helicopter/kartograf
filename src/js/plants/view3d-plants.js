/* ================= Plants in 3D: what is drawn around the camera ================= */
// Plots around the camera are grown in slices, the nearest first, and each becomes one mesh of
// quads. The trees within PLANT_NEAR_M are drawn once more with all their twigs.
const PLANT_SLICE_MS = 4; // of growing per frame
const PLANT_HIGHEST_M = 2400; // camera over the ground, above which no tree is drawn
const PLANT_REGATHER_M = 4; // of movement, after which the near trees are chosen again
const PLANT_NEAR_MOST = 900; // plants of one kind nearby
const PLANT_CHECK_MS = 250; // between two looks at which plots are needed

const PLANTS = {
  group: null, // holds the plots and the near plants
  near: null,
  plots: new Map(), // key → {i, j, isFull, stamp, data, mesh, job}
  queue: [], // plots to grow, the most urgent last
  isStale: true, // the map has changed: all has to grow again
  vegetation: '', // what grew when the plots were made
  checkedAt: 0,
  gathered: null, // {x, y, z, serial} of the near plants
  serial: 0,
};

let growing = null; // {task, rows, out}: a plot that is not done yet

const hasPlants3D = () => !!CHUNKS.root && hasNaturalGround3D();

/** The map or what stands on it has changed. */
function plantsChanged3D() {
  PLANTS.isStale = true;
}

function openPlants3D(THREE) {
  if (PLANTS.group) return;
  plantModels3D(THREE);
  PLANTS.group = new THREE.Group();
  PLANTS.near = new THREE.Group();
  PLANTS.group.add(PLANTS.near);
  const {shapes, near, shadow} = plantModels;
  for (const {geometry} of shapes) {
    const mesh = new THREE.Mesh(plantInstances(THREE, geometry, 0), near);
    mesh.userData = {shape: geometry, places: new Float32Array(PLANT_NEAR_MOST * PLANT_NUMBERS)};
    mesh.customDepthMaterial = shadow;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    PLANTS.near.add(mesh);
  }
  openGrass3D(THREE);
  T3.scene.add(PLANTS.group);
}

function closePlants3D() {
  if (!PLANTS.group) return;
  groundSwitches.uWood.value.set(-2, -1);
  T3.scene.remove(PLANTS.group);
  closeGrass3D();
  for (const plot of PLANTS.plots.values()) dropPlot(plot);
  for (const mesh of PLANTS.near.children) dropInstances(mesh.geometry);
  Object.assign(PLANTS, {group: null, near: null, queue: [], gathered: null, isStale: true});
  PLANTS.plots.clear();
  growing = null;
}

/** The shape of a plant with room for the places of many. */
function plantInstances(THREE, shape, count, data = new Float32Array(0)) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex(shape.index);
  for (const [name, attribute] of Object.entries(shape.attributes))
    geometry.setAttribute(name, attribute);
  const places = new THREE.InstancedInterleavedBuffer(data, PLANT_NUMBERS, 1);
  geometry.setAttribute('place', new THREE.InterleavedBufferAttribute(places, 4, 0));
  geometry.setAttribute('form', new THREE.InterleavedBufferAttribute(places, 4, 4));
  geometry.instanceCount = count;
  return geometry;
}

/** Frees the places of plants; the shape is shared and has to stay on the graphics card. */
function dropInstances(geometry) {
  geometry.setIndex(null);
  for (const name of Object.keys(geometry.attributes))
    if (!/^(place|form)/.test(name)) geometry.deleteAttribute(name);
  geometry.dispose();
}

function dropPlot(plot) {
  if (!plot.mesh) return;
  PLANTS.group.remove(plot.mesh);
  dropInstances(plot.mesh.geometry);
  plot.mesh = null;
}

/** Tells the shapes of the ground under a plot apart. */
function plotStamp(i, j) {
  let stamp = '';
  for (const v of [0.02, 0.5, 0.98])
    for (const u of [0.02, 0.5, 0.98]) {
      const gx = clamp(toMapPx((i + u) * PLOT_M) / N, 0, 1) * (SURF.G - 1),
        gy = clamp(toMapPx((j + v) * PLOT_M) / N, 0, 1) * (SURF.G - 1);
      stamp += `${chunkAt(gx, gy).serial} `;
    }
  return stamp;
}

const cameraInMetres = () => {
  const {x, y, z} = T3.camera.position;
  return {x: x / built.upm, y: y / built.upm, z: z / built.upm};
};

/** Decides which plots are needed and which of them have to grow. */
function visitPlots() {
  const {x, y, z} = cameraInMetres(),
    reach = PLANT_FADE[1] * plantSwitches.uReach.value;
  const above = y - toShown(groundAtM(x, z)),
    isLow = above < PLANT_HIGHEST_M,
    needed = new Set();
  PLANTS.queue = [];
  const grow = (i, j, distance) => {
    const key = plotKey(i, j),
      isFull = distance < PLANT_THIN[1] * plantSwitches.uReach.value;
    needed.add(key);
    const plot = PLANTS.plots.get(key) || {i, j, isFull: false, stamp: '', mesh: null, data: null};
    PLANTS.plots.set(key, plot);
    const stamp = plotStamp(i, j);
    if (plot.stamp === stamp && plot.isFull >= isFull) return;
    PLANTS.queue.push({plot, isFull, wants: stamp, score: distance + (plot.data ? 300 : 0)});
  };
  const half = Math.ceil((meta.km * 500) / PLOT_M);
  if (isLow)
    for (let j = Math.floor((z - reach) / PLOT_M); j * PLOT_M < z + reach; j++)
      for (let i = Math.floor((x - reach) / PLOT_M); i * PLOT_M < x + reach; i++) {
        if (Math.min(i, j) < -half || Math.max(i, j) >= half) continue;
        const middle = Math.hypot((i + 0.5) * PLOT_M - x, (j + 0.5) * PLOT_M - z),
          distance = Math.hypot(Math.max(0, middle - PLOT_M * 0.71), above);
        if (distance < reach) grow(i, j, distance);
      }
  for (const [key, plot] of PLANTS.plots) {
    if (needed.has(key)) continue;
    dropPlot(plot);
    PLANTS.plots.delete(key);
  }
  PLANTS.queue.sort((a, b) => b.score - a.score);
}

const RANK_AT = 6; // number of the rank among those of a plant

/** The plants with the lowest ranks first: the farther a plot, the fewer of them are drawn. */
function sortedByRank(plants) {
  const count = plants.length / PLANT_NUMBERS,
    order = Array.from({length: count}, (_, k) => k * PLANT_NUMBERS),
    data = new Float32Array(plants.length);
  order.sort((a, b) => plants[a + RANK_AT] - plants[b + RANK_AT]);
  order.forEach((from, k) => {
    for (let n = 0; n < PLANT_NUMBERS; n++) data[k * PLANT_NUMBERS + n] = plants[from + n];
  });
  return data;
}

/** How many plants of a sorted plot have a rank below a share. */
function countBelow(data, share) {
  let low = 0,
    high = data.length / PLANT_NUMBERS;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (data[middle * PLANT_NUMBERS + RANK_AT] < share) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** Leaves out the plants that the shader would drop for their distance, see `kept` there. */
function thinPlots() {
  const {position} = T3.camera,
    reach = plantSwitches.uReach.value;
  for (const {mesh, data} of PLANTS.plots.values()) {
    if (!mesh) continue;
    const {center, radius} = mesh.geometry.boundingSphere,
      middle = center.clone().add(mesh.position).distanceTo(position);
    mesh.userData.range = [middle - radius, middle + radius].map((v) => v / built.upm);
    const away = Math.max(0, mesh.userData.range[0] - PLANT_REGATHER_M) / reach,
      thinned = smooth((away - PLANT_THIN[0]) / (PLANT_THIN[1] - PLANT_THIN[0])),
      faded = smooth((away - PLANT_FADE[0]) / (PLANT_FADE[1] - PLANT_FADE[0]));
    mesh.geometry.instanceCount = countBelow(
      data,
      lerp(1.05, PLANT_FAR_SHARE, thinned) * (1 - faded),
    );
  }
}

/** Hides the plots that lie outside one of the two depth ranges of the walk mode. */
function showPlotsBetween(from, to) {
  for (const {mesh} of PLANTS.plots.values()) {
    if (!mesh) continue;
    const [nearest, farthest] = mesh.userData.range || [0, Infinity];
    // depth is less than distance at the edges of the picture
    mesh.visible = nearest < to * 1.6 + PLANT_REGATHER_M && farthest > from - PLANT_REGATHER_M;
  }
}

function plantPlot({plot, isFull, wants}, data) {
  const {THREE} = T3;
  dropPlot(plot);
  Object.assign(plot, {data, isFull, stamp: wants});
  PLANTS.serial++;
  const count = data.length / PLANT_NUMBERS;
  if (!count) return;
  const geometry = plantInstances(THREE, plantModels.quad, count, data),
    {upm} = built;
  let low = Infinity,
    high = -Infinity;
  for (let k = 1; k < data.length; k += PLANT_NUMBERS) {
    if (data[k] < low) low = data[k];
    if (data[k] > high) high = data[k];
  }
  const half = PLOT_M / 2;
  geometry.boundingSphere = new THREE.Sphere(
    new THREE.Vector3(half * upm, ((toShown(low) + toShown(high)) / 2 + 12) * upm, half * upm),
    (Math.hypot(half, half, (toShown(high) - toShown(low)) / 2) + 20) * upm,
  );
  plot.mesh = new THREE.Mesh(geometry, plantModels.far);
  plot.mesh.position.set(plot.i * PLOT_M * upm, 0, plot.j * PLOT_M * upm);
  PLANTS.group.add(plot.mesh);
  need3D = true;
}

function growPlants(until) {
  while (performance.now() < until) {
    if (!growing) {
      const task = PLANTS.queue.pop();
      if (!task) return;
      const {i, j} = task.plot,
        out = [];
      growing = {task, out, rows: growPlot({i, j, most: task.isFull ? 1 : PLANT_FAR_SHARE}, out)};
    }
    if (!growing.rows.next().done) continue;
    const {task, out} = growing;
    growing = null;
    if (PLANTS.plots.get(plotKey(task.plot.i, task.plot.j)) === task.plot)
      plantPlot(task, sortedByRank(out));
  }
}

/** Chooses the plants that are drawn with all their twigs. */
function gatherNearPlants() {
  const {x, y, z} = cameraInMetres(),
    {gathered, near, serial} = PLANTS,
    uReach = plantSwitches.uReach.value;
  if (
    gathered?.serial === serial &&
    gathered.uReach === uReach &&
    Math.hypot(gathered.x - x, gathered.y - y, gathered.z - z) < PLANT_REGATHER_M
  )
    return;
  PLANTS.gathered = {x, y, z, serial, uReach};
  thinPlots();
  const reach = plantSwitches.uNear.value.y + PLANT_REGATHER_M,
    counts = near.children.map(() => 0),
    {upm} = built;
  for (const {i, j, data} of PLANTS.plots.values()) {
    const dx = i * PLOT_M - x,
      dz = j * PLOT_M - z;
    if (!data || dx > reach || dz > reach || dx < -reach - PLOT_M || dz < -reach - PLOT_M) continue;
    for (let k = 0; k < data.length; k += PLANT_NUMBERS) {
      const east = data[k] + dx,
        south = data[k + 2] + dz;
      if (east * east + south * south > reach * reach) continue;
      if (Math.abs(toShown(data[k + 1]) - y) > reach) continue;
      const kind = data[k + 5],
        array = near.children[kind].userData.places,
        to = counts[kind];
      if (to >= PLANT_NEAR_MOST) continue;
      counts[kind]++;
      for (let n = 0; n < PLANT_NUMBERS; n++) array[to * PLANT_NUMBERS + n] = data[k + n];
      array[to * PLANT_NUMBERS] = east;
      array[to * PLANT_NUMBERS + 2] = south;
    }
  }
  near.position.set(x * upm, 0, z * upm);
  near.children.forEach((mesh, kind) => {
    const {shape, places} = mesh.userData,
      count = counts[kind];
    // Always a new buffer: when an old one is written again, even one that has not been drawn for
    // several frames, the driver stands still for 200 to 500 ms, and the picture with it.
    dropInstances(mesh.geometry);
    mesh.geometry = plantInstances(T3.THREE, shape, count, places.slice(0, count * PLANT_NUMBERS));
    mesh.visible = count > 0;
  });
  need3D = true;
}

/** One step of the plants, called for every frame of the 3D view. */
function stepPlants3D(now) {
  if (!hasPlants3D()) {
    closePlants3D();
    return;
  }
  if (PLANTS.group && plantModels.family !== plantShapeId()) closePlants3D();
  if (!PLANTS.group) {
    if (!REFINE.hasWhole) return; // the ground first
    openPlants3D(T3.THREE);
  }
  plantModels.near.uniforms.uBase.value = built.baseH;
  if (now - PLANTS.checkedAt > PLANT_CHECK_MS) {
    PLANTS.checkedAt = now;
    const vegetation = JSON.stringify([vegBiome, vegZones]);
    if (PLANTS.isStale || vegetation !== PLANTS.vegetation) {
      Object.assign(PLANTS, {vegetation, isStale: false});
      vegCache.clear();
      gatherObstacles();
      for (const plot of PLANTS.plots.values()) plot.stamp = '';
      growing = null;
    }
    visitPlots();
  }
  const {uReach} = plantSwitches;
  groundSwitches.uWood.value.set(PLANT_THIN[0] * 0.8, PLANT_THIN[1]).multiplyScalar(uReach.value);
  growPlants(performance.now() + PLANT_SLICE_MS);
  gatherNearPlants();
  stepGrass3D();
}

/** State of the plants for the tests. */
function plantsInfo() {
  let count = 0;
  for (const {data} of PLANTS.plots.values()) count += (data?.length || 0) / PLANT_NUMBERS;
  const near = PLANTS.near?.children.map(({geometry}) => geometry.instanceCount) || [];
  return {
    isDone: !!PLANTS.group && !PLANTS.isStale && !PLANTS.queue.length && !growing,
    plots: PLANTS.plots.size,
    count,
    near,
  };
}
