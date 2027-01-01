/* ================= Region and world at the same places: what differs while nobody knows their common past ================= */
// A region takes its ground from the world at the middles of its own cells. The mean of a cell of the world is the ground
// of another place, and on a slope the two are different although nobody has changed anything. So the world is read here
// where the region has been made from it. A link remembers the plain means: each map is compared with its own past then.

/**
 * @typedef {object} SamePlaces
 * @property {Float32Array} rises by how many metres the region is higher in each cell of the grid; less than 0 is lower
 * @property {SourceBiomes} biomes of both maps, see region-biomes.js
 */

/** Cells of a whole map under its lakes, as `lakeCells` has them for the grid. */
function cellsUnderLakes(doc) {
  const {N: n, elev: heights, kind, rect} = doc;
  const isRegionMap = kind === 'region';
  const own = {
    ...{x: isRegionMap ? rect.x : 0, y: isRegionMap ? rect.y : 0, cols: n, rows: n},
    step: isRegionMap ? rect.size / n : 1,
  };
  return lakeCells(doc, own, rect, heights);
}

/** @returns {(x: number, y: number) => number} the biome of the land in a cell of a map; 0 for water */
function landBiomeOf(doc) {
  const {N: n, elev: heights, biome: biomes} = doc;
  const isUnderLake = cellsUnderLakes(doc);
  const climateBiome = climateBiomeOf(doc);
  return (x, y) => {
    const i = y * n + x;
    if (heights[i] < seaLevel() || isUnderLake[i]) return 0;
    return biomes[i] || climateBiome(x, y);
  };
}

/**
 * The mean height that the region would have in each cell of the grid had nothing been added to the world.
 * @returns {Float64Array}
 */
function worldHeightsAtRegion({world, region, grid}) {
  const {rect, N: n} = region;
  const [columns, rows] = ['x', 'y'].map((axis) => gridPlaces(region, grid, rect, axis));
  const [xOf, yOf] = ['x', 'y'].map((axis) => regionMiddles(region, axis));
  const sums = new Float64Array(grid.cols * grid.rows);
  const counts = new Uint32Array(sums.length);
  for (let y = 0; y < n; y++) {
    if (rows[y] < 0) continue;
    const atY = yOf(y) - 0.5;
    for (let x = 0; x < n; x++) {
      if (columns[x] < 0) continue;
      const cell = rows[y] * grid.cols + columns[x];
      sums[cell] += clamp(sampleCubic(world.elev, world.N, xOf(x) - 0.5, atY), -H_MAX, H_MAX);
      counts[cell]++;
    }
  }
  return sums.map((sum, cell) => sum / counts[cell]);
}

/** Only reads. It takes about as long as making the region, so it is done for the dialog and never after an edit. */
function groundAtSamePlaces(survey) {
  const before = worldHeightsAtRegion(survey);
  const rises = survey.ground.region.heights.map((height, cell) => height - before[cell]);
  return {rises, biomes: biomesBySource(survey)};
}
