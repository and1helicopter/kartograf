/* ================= Plants in 3D: where they stand ================= */
// The map is divided into square plots. What grows in a plot depends only on its number and on the
// map, so a tree is the same one whenever somebody comes back. Metres from the middle of the map.
const PLOT_M = 256;
const TREE_CELL_M = 5; // one candidate per cell: 400 a hectare; denser woods get more per cell
const SHRUB_CELL_M = 8;
const SHRUBS_PER_HA = 420; // where the value of the map is 1
const PLANT_NUMBERS = 8; // east, up, south (from the corner of the plot), turn, size, kind, rank, tint
const TREE_LINE_TILT = [31, 43]; // degrees between which the ground gets too steep for trees
const TREE_MIN_M = 4.2;

/** Two well mixed numbers 0..1 for a cell. */
function cellDice(x, y, salt) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(salt, 2147483647);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  h = Math.imul(h ^ (h >>> 13), 3266489917);
  h ^= h >>> 16;
  const other = Math.imul(h ^ (h >>> 11), 1597334677);
  return [(h >>> 0) / 4294967296, ((other ^ (other >>> 14)) >>> 0) / 4294967296];
}

/** Soft patches 0..1 with a mean of a half, `size` metres wide. */
function patchiness(x, z, size, salt) {
  const u = x / size,
    v = z / size,
    i = Math.floor(u),
    j = Math.floor(v),
    a = smooth(u - i),
    b = smooth(v - j);
  const at = (di, dj) => cellDice(i + di, j + dj, salt)[0];
  return lerp(lerp(at(0, 0), at(1, 0), a), lerp(at(0, 1), at(1, 1), a), b);
}

const toMapPx = (metres) => (metres / (meta.km * 1000) + 0.5) * N;
const fromMapPx = (px) => (px / N - 0.5) * meta.km * 1000;

const vegetationOfZone = (zone) => ({sMin: 0.75, sMax: 1.15, ...zone, zone});
/** What the map wants to grow at a place: its zone, or the biome with a frayed border. */
function vegetationAt(x, z, zones = vegZones) {
  const px = toMapPx(x),
    py = toMapPx(z);
  const zone = zones.findLast(({pts}) => pointInPoly(px, py, pts));
  if (zone) return vegetationOfZone(zone);
  const fray = Math.min(1.1, 60 / mppNow());
  const i = clamp(Math.floor(px + (patchiness(x, z, 37, 5) - 0.5) * 2 * fray), 0, N - 1),
    j = clamp(Math.floor(py + (patchiness(x, z, 41, 6) - 0.5) * 2 * fray), 0, N - 1);
  const at = j * N + i;
  return vegOfBiomeNumber(resolvedBiome(at));
}

const vegCache = new Map(); // biome number → its vegetation, emptied with the plots
function vegOfBiomeNumber(number) {
  if (!vegCache.has(number)) vegCache.set(number, vegOfBiome(BIOMES[number]?.id));
  return vegCache.get(number);
}

/* ---------- where nothing grows ---------- */

// Lines with a half width and closed outlines, all in metres, sorted into plots
const BUILT_UP = {plots: new Map()};
const plotKey = (i, j) => `${i},${j}`;

function noteObstacle(points, reach, obstacle, {plots: into} = BUILT_UP) {
  const xs = points.map((p) => p[0]),
    zs = points.map((p) => p[1]);
  const range = (list) => [
    Math.floor((Math.min(...list) - reach) / PLOT_M),
    Math.floor((Math.max(...list) + reach) / PLOT_M),
  ];
  const [i0, i1] = range(xs),
    [j0, j1] = range(zs);
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const key = plotKey(i, j);
      if (!into.has(key)) into.set(key, []);
      into.get(key).push(obstacle);
    }
}

const TREE_ROOM = {road: 3.5, street: 2.5, river: 5, wall: 9, house: 5, placed: 2}; // metres kept clear
const CLEARING_M = 45; // around houses the wood thins out

const shownObstacles = () => ({
  ...{rivers, roads, towns},
  ...{placed: active.placed, plots: shownRecords('plots', 'scene')},
});
/**
 * Collects what keeps plants away, once per state of the map.
 * @param {Record<string, object[]>} [lists] what stands on the map; the export has lists of its own
 * @param {{plots: Map<string, object[]>}} [into] gets the obstacles of every plot
 */
function gatherObstacles(lists = shownObstacles(), into = BUILT_UP) {
  into.plots = new Map();
  const metres = (pts) => pts.map(([x, y]) => [fromMapPx(x), fromMapPx(y)]);
  const addLine = (pts, half, room, isTown) => {
    const line = metres(pts);
    for (let k = 1; k < line.length; k++) {
      const ends = [line[k - 1], line[k]];
      noteObstacle(ends, half + CLEARING_M, {ends, half, room, isTown}, into);
    }
  };
  for (const river of lists.rivers)
    for (let k = 1; k < river.pts.length; k++) {
      const widest = Math.max(widthAt(river, k - 1), widthAt(river, k));
      addLine(river.pts.slice(k - 1, k + 1), widest / 2, TREE_ROOM.river);
    }
  for (const road of lists.roads) addLine(road.pts, road.width / 2, TREE_ROOM.road);
  for (const town of lists.towns) {
    for (const street of town.streets)
      addLine(street.pts, street.width / 2, TREE_ROOM.street, true);
    for (const wall of town.walls)
      addLine(wall.closed ? [...wall.pts, wall.pts[0]] : wall.pts, 2, TREE_ROOM.wall, true);
    for (const {pts} of town.buildings) {
      const outline = metres(pts);
      const house = {outline, half: 0, room: TREE_ROOM.house, isTown: true};
      noteObstacle(outline, CLEARING_M, house, into);
    }
  }
  for (const record of lists.placed) {
    const outline = metres(placedOutline(record));
    noteObstacle(outline, TREE_ROOM.placed, {outline, half: 0, room: TREE_ROOM.placed}, into);
  }
  for (const {pts} of lists.plots) {
    const outline = metres(pts);
    noteObstacle(outline, 2, {outline, half: 0, room: 1.5}, into);
  }
}

function segmentDistance([x0, z0], [x1, z1], x, z) {
  const dx = x1 - x0,
    dz = z1 - z0,
    t = clamp(((x - x0) * dx + (z - z0) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(x0 + dx * t - x, z0 + dz * t - z);
}

/** Metres from an obstacle, negative on it. */
function obstacleDistance({ends, outline, half}, x, z) {
  if (ends) return segmentDistance(ends[0], ends[1], x, z) - half;
  let near = Infinity;
  for (let k = 0; k < outline.length; k++)
    near = Math.min(near, segmentDistance(outline[k], outline[(k + 1) % outline.length], x, z));
  return pointInPoly(x, z, outline) ? -near : near;
}

/** Share of plants that find room between buildings and lines: 0 on them, 1 in the open. */
function roomFor(obstacles, x, z, isShrub) {
  let share = 1;
  for (const obstacle of obstacles) {
    const away = obstacleDistance(obstacle, x, z),
      need = obstacle.room * (isShrub ? 0.4 : 1);
    if (away < need) return 0;
    if (obstacle.isTown && away < CLEARING_M)
      share = Math.min(share, 0.05 + 0.95 * smooth((away - need) / (CLEARING_M - need)));
  }
  return share;
}

/** Tilt of the displayed ground in degrees, over about the size of a crown. */
function groundTilt(x, z, height, heightAt = surfaceAt) {
  const reach = 4,
    px = reach / mppNow(),
    mx = toMapPx(x),
    my = toMapPx(z);
  const east = heightAt(mx + px, my) - height,
    south = heightAt(mx, my + px) - height;
  return (Math.atan(Math.hypot(east, south) / reach) * 180) / Math.PI;
}

/** Whether a tunnel opens at a place. */
function isAtPortal(bores, x, height, z) {
  for (const bore of bores) {
    const at = boreAt(bore, x, height, z);
    if (at && at.edge < 1.7) return true;
  }
  return false;
}

/** @param {?Float32Array} [levels] the water of the lakes, NaN outside them */
function isUnderWater(mx, my, height, levels = lakeLvl) {
  if (height < seaLevel() + 1.2) return true;
  const level = levels?.[Math.floor(my) * N + Math.floor(mx)];
  return level > height - 0.6;
}

function chooseSpecies(share, dice) {
  const total = share[0] + share[1] + share[2] + share[3];
  let rest = dice * total;
  for (let k = 0; k < 3; k++) {
    rest -= share[k];
    if (rest < 0) return k;
  }
  return 3;
}

const BEACH_M = 3.2; // sand and spray: nothing grows this low
const CLUMPS_MOST = 1.45; // times the mean density where plants stand closest
const SHRUB_SALT = 100;

/** Trees per cell that the thickest wood of the map needs. */
function treeLayers() {
  const numbers = BIOMES.map((biome) => vegOfBiome(biome.id).perHa),
    most = Math.max(...numbers, ...vegZones.map((zone) => zone.perHa));
  return clamp(Math.ceil((most * CLUMPS_MOST * TREE_CELL_M ** 2) / 1e4), 1, 4);
}

/**
 * @typedef {object} PlantWorld what the generator asks about the map
 * @property {(x: number, z: number) => object} vegetationAt as the function of that name
 * @property {(key: string) => object[]} obstaclesIn a plot
 * @property {(x: number, z: number, reach: number) => object[]} boresNear
 * @property {object[]} zones whose plants put by hand stand here
 * @property {?Float32Array} lakeLevels
 */
/** @type {PlantWorld} the open map as the editor shows it; everything is looked up anew, for work that goes on for many frames */
const OPEN_MAP_PLANTS = {
  vegetationAt: (x, z) => vegetationAt(x, z),
  obstaclesIn: (key) => BUILT_UP.plots.get(key) || [],
  boresNear: (x, z, reach) => nearBores(x, z, reach),
  get zones() {
    return vegZones;
  },
  get lakeLevels() {
    return lakeLvl;
  },
};

/**
 * One candidate for a plant.
 * @param {{x: number, z: number, column: number, row: number, layer: number, isShrub: boolean}} spot
 * @param {{most: number, obstacles: object[], bores: object[], heightAt: GroundAt, note: ?Function, world: PlantWorld}} plot see growPlot
 * @returns {number[]|null} east, height of the ground, south, turn, size, kind, rank, tint
 */
function growPlant(spot, {most, obstacles, bores, heightAt, note, world}) {
  const {x, z, column, row, layer, isShrub} = spot;
  let salt = layer * 10 + (isShrub ? SHRUB_SALT : 0);
  const [rank, usualLuck] = cellDice(column, row, salt + 1);
  if (rank >= most || Math.max(Math.abs(x), Math.abs(z)) >= meta.km * 500) return null;
  const veg = world.vegetationAt(x, z),
    grove = veg.zone ? groveOf(veg.zone) : null,
    perHa = isShrub ? veg.bush * SHRUBS_PER_HA : veg.perHa,
    side = isShrub ? SHRUB_CELL_M : TREE_CELL_M;
  const patch = patchiness(x, z, isShrub ? 19 : 33, 9);
  const clumps = grove ? groveThickness(grove, [x, z], patch) : usualClumps(patch);
  salt += seedSalt(grove?.seed);
  const luck = grove?.seed ? cellDice(column, row, salt + 1)[1] : usualLuck;
  if (luck >= ((perHa * side * side) / 1e4) * clumps - layer) return null;
  const mx = toMapPx(x),
    my = toMapPx(z),
    height = heightAt(mx, my);
  if (isUnderWater(mx, my, height, world.lakeLevels) || height < seaLevel() + BEACH_M) return null;
  const [sizeDice, footing] = cellDice(column, row, salt + 2),
    [turn, tint] = cellDice(column, row, salt + 3),
    [speciesDice, shapeDice] = cellDice(column, row, salt + 4);
  const [flat, steep] = TREE_LINE_TILT;
  if (flat + (steep - flat) * footing < groundTilt(x, z, height, heightAt)) return null;
  if (grove && !isGroveGround(grove, height, () => groundTilt(x, z, height, heightAt))) return null;
  if (cellDice(column, row, salt + 5)[0] >= roomFor(obstacles, x, z, isShrub)) return null;
  if (isAtPortal(bores, x, height, z)) return null;
  if (grove && (isPlantRemoved(grove, spot) || isCrowdedOut(grove, spot, perHa))) return null;
  const species = isShrub ? SHRUB_KIND : chooseSpecies(veg.share, speciesDice);
  const size = isShrub
    ? 0.6 + 0.9 * sizeDice
    : Math.max(lerp(veg.sMin, veg.sMax, sizeDice), TREE_MIN_M / PLANT_KINDS[species].height);
  const kind = species * PLANT_VARIANTS + Math.floor(shapeDice * PLANT_VARIANTS);
  const angle = grove ? (groveTurn(grove.rules, turn) * Math.PI) / 180 : turn * Math.PI * 2;
  const plant = [x, height, z, angle, size, kind, rank, tint];
  note?.(plant, {...spot, zone: veg.zone});
  return plant;
}

/**
 * The plants of one plot, PLANT_NUMBERS each, with places counted from its corner.
 * @param {{i: number, j: number, most: number, heightAt?: GroundAt, note?: Function, world?: PlantWorld}} plot most: only
 *   plants of a rank below this; `note` hears about every plant with its cell and its zone
 * @param {number[]} out they are added here
 * @returns {Generator} pauses after every row, for work in slices
 */
function* growPlot({i, j, most, heightAt = surfaceAt, note = null, world = OPEN_MAP_PLANTS}, out) {
  const x0 = i * PLOT_M,
    z0 = j * PLOT_M;
  const around = {
    ...{most, heightAt, note, world},
    obstacles: world.obstaclesIn(plotKey(i, j)),
    bores: world.boresNear(x0 + PLOT_M / 2, z0 + PLOT_M / 2, PLOT_M * 0.75),
  };
  for (const isShrub of [false, true]) {
    const side = isShrub ? SHRUB_CELL_M : TREE_CELL_M,
      layers = isShrub ? 1 : treeLayers();
    // the cells belong to the whole map, so that none is cut at the border of a plot
    for (let row = Math.ceil(z0 / side); row * side < z0 + PLOT_M; row++) {
      for (let column = Math.ceil(x0 / side); column * side < x0 + PLOT_M; column++)
        for (let layer = 0; layer < layers; layer++) {
          const [a, b] = cellDice(column, row, layer * 10 + (isShrub ? SHRUB_SALT : 0));
          const spot = {x: (column + a) * side, z: (row + b) * side, column, row, layer, isShrub};
          const plant = growPlant(spot, around);
          if (!plant) continue;
          plant[0] -= x0;
          plant[2] -= z0;
          out.push(...plant);
        }
      yield;
    }
  }
  addedPlants({x0, z0, side: PLOT_M, heightAt, zones: world.zones}, (plant, one) => {
    note?.(plant, one);
    out.push(plant[0] - x0, plant[1], plant[2] - z0, ...plant.slice(3));
  });
}
