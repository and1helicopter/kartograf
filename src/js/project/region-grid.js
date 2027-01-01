/* ================= Region and world on one grid: what both grounds are in the same large cells ================= */
// A region is finer than the world. Its heights are averaged and its biomes counted inside each cell of the world, so
// that only what the world can hold is compared. Nothing here changes a document, and the map that is open stays so.

const GRID_SLACK = 1e-6; // cells: a frame that runs along the border of a cell takes the whole cell in
const STEP_SLACK = 1e-12; // of a ratio: a larger one would add up over the whole side and leave a cell empty

/**
 * @typedef {object} RegionGrid the cells of the world that lie wholly inside the frame of a region
 * @property {number} x @property {number} y the first cell, counted in the cells of the world
 * @property {number} cols @property {number} rows
 * @property {number} step cells of the world along a side of one cell of the grid: 1, or more when the region is coarser
 *
 * @typedef {{heights: Float32Array, biomes: Uint8Array}} GridGround a biome of 0 means water
 */

/** @returns {?RegionGrid} null when the region has no frame that holds a cell */
function regionGrid(world, {rect, N: size}) {
  if (![rect?.x, rect?.y, rect?.size].every(Number.isFinite) || rect.size <= 0) return null;
  const step = Math.max(1, Math.ceil(rect.size / size - STEP_SLACK));
  const along = (from) => {
    const first = Math.max(0, Math.ceil(from - GRID_SLACK));
    const last = Math.min(world.N, Math.floor(from + rect.size + GRID_SLACK));
    return [first, Math.floor((last - first) / step)];
  };
  const [[x, cols], [y, rows]] = [along(rect.x), along(rect.y)];
  return cols > 0 && rows > 0 ? {x, y, cols, rows, step} : null;
}

/**
 * Where the middle of a cell of a region lies in the world, in its cells: 0 is the edge of the map and 0.5 the middle of
 * the first cell. A region takes its ground from there when it is made, so it has to be compared there as well.
 * @param {'x'|'y'} axis @returns {(k: number) => number}
 */
const regionMiddles =
  ({rect, N: size}, axis) =>
  (k) =>
    rect[axis] + ((k + 0.5) / size) * rect.size;

/**
 * Where the cells of a document lie on the grid.
 * @param {object} doc the world, or the region with this frame
 * @param {'x'|'y'} axis
 * @returns {Int32Array} the column or the row for each cell along a side; -1 outside
 */
function gridPlaces({kind, N: n}, grid, rect, axis) {
  const middleOf = kind === 'region' ? regionMiddles({rect, N: n}, axis) : (k) => k + 0.5;
  const [from, count] = axis === 'x' ? [grid.x, grid.cols] : [grid.y, grid.rows];
  return Int32Array.from({length: n}, (_, k) => {
    // the middles of a shifted frame may lie right on a border: rounding must not put two of them into one cell
    const place = Math.floor((middleOf(k) - from) / grid.step + GRID_SLACK);
    return place >= 0 && place < count ? place : -1;
  });
}

/** The biome that the climate gives to a cell, for a document that need not be open. */
function climateBiomeOf(doc) {
  const {N: n, elev: heights, latN, latS} = doc;
  const noise = fieldNoise(doc.seed);
  const scale = MOISTURE_SCALE / n;
  return (x, y) => {
    const height = heights[y * n + x] - seaLevel();
    const latitude = latN + ((latS - latN) * (y + 0.5)) / n;
    return classify(...climateOfPlace(latitude, height, moistureAt(noise, x, y, scale)), height);
  };
}

/** The cells of the grid that lie in a lake: the water hides the biome of the ground. */
function lakeCells(doc, grid, rect, heights) {
  const isCovered = new Uint8Array(heights.length);
  // from the cells of the document to those of the grid
  const scale = doc.kind === 'region' ? rect.size / doc.N : 1;
  const [left, top] = doc.kind === 'region' ? [rect.x, rect.y] : [0, 0];
  const placed = ([x, y]) => [
    (left + x * scale - grid.x) / grid.step,
    (top + y * scale - grid.y) / grid.step,
  ];
  for (const {pts, level} of doc.lakes) {
    const outline = pts.map(placed);
    const {x0, y0, x1, y1} = areaShape({pts: outline});
    for (let row = Math.max(0, Math.floor(y0)); row < Math.min(grid.rows, y1); row++)
      for (let col = Math.max(0, Math.floor(x0)); col < Math.min(grid.cols, x1); col++) {
        const cell = row * grid.cols + col;
        if (level > heights[cell] && pointInPoly(col + 0.5, row + 0.5, outline))
          isCovered[cell] = 1;
      }
  }
  return isCovered;
}

/** The biome that is counted most in a column. @param {Uint32Array} counts one for each biome, column after column */
function mostCounted(counts, col) {
  const own = counts.subarray(col * BIOMES.length, (col + 1) * BIOMES.length);
  return own.indexOf(own.reduce((a, b) => Math.max(a, b)));
}

/** @param {object} doc the world or the region @returns {GridGround} */
function groundOnGrid(doc, grid, rect) {
  const {N: n, elev: heights, biome: biomes} = doc;
  const [columns, rows] = ['x', 'y'].map((axis) => gridPlaces(doc, grid, rect, axis));
  const climateBiome = climateBiomeOf(doc);
  const means = new Float32Array(grid.cols * grid.rows);
  const most = new Uint8Array(means.length);
  // counted for one row of the grid at a time: the rows of the document come in their order
  const sums = new Float64Array(grid.cols);
  const counts = new Uint32Array(grid.cols);
  const kinds = new Uint32Array(grid.cols * BIOMES.length);
  const closeRow = (row) => {
    for (let col = 0; col < grid.cols; col++) {
      const cell = row * grid.cols + col;
      means[cell] = sums[col] / counts[col];
      if (means[cell] >= seaLevel()) most[cell] = mostCounted(kinds, col);
    }
    for (const counter of [sums, counts, kinds]) counter.fill(0);
  };
  const sea = seaLevel();
  let open = -1;
  for (let y = 0; y < n; y++) {
    if (rows[y] !== open && open >= 0) closeRow(open);
    open = rows[y];
    if (open < 0) continue;
    for (let x = 0; x < n; x++) {
      const col = columns[x];
      if (col < 0) continue;
      const i = y * n + x;
      sums[col] += heights[i];
      counts[col]++;
      // the sea takes no part: a cell that has more land than sea is known by its land
      if (heights[i] >= sea) kinds[col * BIOMES.length + (biomes[i] || climateBiome(x, y))]++;
    }
  }
  if (open >= 0) closeRow(open);
  const isCovered = lakeCells(doc, grid, rect, means);
  isCovered.forEach((isWater, cell) => {
    if (isWater) most[cell] = 0;
  });
  return {heights: means, biomes: most};
}
