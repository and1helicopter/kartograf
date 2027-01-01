/* ================= Link of a region: heights and biomes of the grid laid over the cells of a map ================= */
// A cell of the grid is many cells of a region. A difference is spread over them softly and never the surface itself.

const FEATHER_CELLS = 2; // of the grid, around what is carried: only onto cells that nobody has changed
const FEATHER_SHARE = 0.5; // of the neighbours' shift, for each cell further out

/* ---------- the heights ---------- */

/**
 * How much the ground of one map has to move in each cell, metres. With a link only what has changed since then goes
 * over: the maps may have been different on purpose. Without one it is the very difference that the dialog has shown.
 */
function shiftsToward(move, {moves}, {ground, samePlaces}, was) {
  const sinceThen = (side, cell) => ground[side].heights[cell] - was[side][cell] / 2;
  const sign = move === MOVES.toRegion ? -1 : 1;
  const shifts = new Float32Array(moves.length);
  for (let cell = 0; cell < shifts.length; cell++) {
    if (moves[cell] !== move) continue;
    const rise = was
      ? sinceThen('region', cell) - sinceThen('world', cell)
      : samePlaces.rises[cell];
    shifts[cell] = sign * rise;
  }
  return shifts;
}

/** Lets the shift fade out around its cells, over ground that is free. @param {(cell: number) => boolean} isFree */
function featherShifts(shifts, {cols, rows}, isFree) {
  const isShifted = Uint8Array.from(shifts, (shift) => Number(shift !== 0));
  for (let ring = 0; ring < FEATHER_CELLS; ring++) {
    const edge = [];
    for (let cell = 0; cell < shifts.length; cell++) {
      if (isShifted[cell] || !isFree(cell)) continue;
      const [col, row] = [cell % cols, Math.floor(cell / cols)];
      let [sum, count] = [0, 0];
      for (let y = Math.max(0, row - 1); y <= Math.min(rows - 1, row + 1); y++)
        for (let x = Math.max(0, col - 1); x <= Math.min(cols - 1, col + 1); x++)
          if (isShifted[y * cols + x]) {
            sum += shifts[y * cols + x];
            count++;
          }
      if (count) edge.push([cell, (sum / count) * FEATHER_SHARE]);
    }
    for (const [cell, shift] of edge) {
      shifts[cell] = shift;
      isShifted[cell] = 1;
    }
  }
}

/** The world goes on beyond the frame, so what is sent there fades towards it; not at the edge of the world itself. */
function fadeAtFrame(shifts, {x, y, cols, rows, step}, {N: size}) {
  const isOpen = [x > 0, y > 0, x + cols * step < size, y + rows * step < size];
  for (let cell = 0; cell < shifts.length; cell++) {
    const [col, row] = [cell % cols, Math.floor(cell / cols)];
    const depths = [col, row, cols - 1 - col, rows - 1 - row].filter((_, k) => isOpen[k]);
    const depth = Math.min(FEATHER_CELLS, ...depths);
    shifts[cell] *= (depth + 1) / (FEATHER_CELLS + 1);
  }
}

/** Where the middle of a cell of a document lies on the grid; whole numbers are the middles of the cells there. */
function gridPlacer({kind, N: size}, grid, rect, axis) {
  const middleOf = kind === 'region' ? regionMiddles({rect, N: size}, axis) : (k) => k + 0.5;
  return (k) => (middleOf(k) - grid[axis]) / grid.step - 0.5;
}

/** @returns {Uint8Array} 1 for the cells whose ground differs and is not to be changed by this move */
const keptCells = (states, moves, move) =>
  Uint8Array.from(states, (state, cell) => Number(!!state && moves[cell] !== move));

/**
 * The grid holds only whole cells of the world. The world stays as it is beyond them; the region goes on to the edge of
 * its frame, so a part of a cell there follows the nearest cell of the grid.
 */
const isBesideGrid = ({kind}, at, count) => kind !== 'region' && (at < -0.5 || at >= count - 0.5);

/**
 * Lays the shifts of the grid evenly over the heights of a document. Beside a cell that keeps its ground the shift fades
 * out on its own side of the border: a change that waits is not touched, and no step is made at its edge.
 * @param {Uint8Array} options.kept see `keptCells`
 * @returns {Float32Array}
 */
function shiftedHeights(doc, {grid, rect, shifts, kept}) {
  const {N: size} = doc;
  const {cols, rows} = grid;
  const heights = doc.elev.slice();
  const [columnOf, rowOf] = ['x', 'y'].map((axis) => gridPlacer(doc, grid, rect, axis));
  for (let y = 0; y < size; y++) {
    const atY = rowOf(y);
    if (isBesideGrid(doc, atY, rows)) continue;
    const row = clamp(Math.floor(atY), 0, rows - 1);
    const [below, ty] = [Math.min(rows - 1, row + 1), clamp(atY - row, 0, 1)];
    for (let x = 0; x < size; x++) {
      const atX = columnOf(x);
      if (isBesideGrid(doc, atX, cols)) continue;
      const col = clamp(Math.floor(atX), 0, cols - 1);
      const [right, tx] = [Math.min(cols - 1, col + 1), clamp(atX - col, 0, 1)];
      const [a, b] = [row * cols + col, row * cols + right];
      const [c, d] = [below * cols + col, below * cols + right];
      const upper = shifts[a] * (1 - tx) + shifts[b] * tx;
      const lower = shifts[c] * (1 - tx) + shifts[d] * tx;
      // how close the nearest kept cell is: 1 in its middle, a half at its border, 0 a cell away
      const keptAt = Math.max(
        kept[a] * Math.min(1 - tx, 1 - ty),
        kept[b] * Math.min(tx, 1 - ty),
        kept[c] * Math.min(1 - tx, ty),
        kept[d] * Math.min(tx, ty),
      );
      const shift = (upper * (1 - ty) + lower * ty) * Math.max(0, 1 - 2 * keptAt);
      const i = y * size + x;
      if (shift) heights[i] = clamp(heights[i] + shift, -H_MAX, H_MAX);
    }
  }
  return heights;
}

/* ---------- the biomes ---------- */

const BIOME_EDGE_SHAKE = 0.5; // cells of the grid: a border in a region is ragged and not made of large steps

/**
 * For two maps with a common past; the others go by `biomesCarriedBySource`.
 * @param {Uint8Array} options.kept cells of the grid that the ragged border of a neighbour must not reach into
 * @returns {Uint8Array} the biomes of a document; only the prevailing one of a cell gives way, its small patches stay
 */
function carriedBiomes(doc, {move, moves, kept}, {grid, ground, region}) {
  const {N: size, elev: heights} = doc;
  const {cols, rows} = grid;
  const biomes = doc.biome.slice();
  const isRegion = move === MOVES.toRegion;
  const [from, to] = isRegion ? [ground.world, ground.region] : [ground.region, ground.world];
  const [columnOf, rowOf] = ['x', 'y'].map((axis) => gridPlacer(doc, grid, region.rect, axis));
  const climateBiome = climateBiomeOf(doc);
  const sea = seaLevel();
  const noise = makeNoise(doc.seed);
  const shake = (x, y, salt) =>
    isRegion ? (noise.fbm(x + salt, y + salt, 3) - 0.5) * 2 * BIOME_EDGE_SHAKE : 0;
  for (let y = 0; y < size; y++) {
    const atY = rowOf(y);
    if (isBesideGrid(doc, atY, rows)) continue;
    for (let x = 0; x < size; x++) {
      const atX = columnOf(x);
      if (isBesideGrid(doc, atX, cols)) continue;
      const i = y * size + x;
      if (heights[i] < sea) continue; // the sea has no biome
      const col = clamp(Math.round(atX + shake(atX, atY, 21)), 0, cols - 1);
      const row = clamp(Math.round(atY + shake(atX, atY, 47)), 0, rows - 1);
      const cell = row * cols + col;
      if (moves[cell] !== move || !from.biomes[cell]) continue;
      const own = clamp(Math.round(atY), 0, rows - 1) * cols + clamp(Math.round(atX), 0, cols - 1);
      if (kept[own]) continue;
      if ((biomes[i] || climateBiome(x, y)) === to.biomes[cell]) biomes[i] = from.biomes[cell];
    }
  }
  return biomes;
}
