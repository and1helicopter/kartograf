/* ================= Export: the ground that the engine gets, for what has to stand on it ================= */
// The heightmap of the archive differs from the map of the editor: it has another step, rounded values and, in tiles, finer
// relief. An object that was seated on the map would float or sink in the game.

const KEPT_BLOCK = 64; // samples along a side

/**
 * Pieces of a fine height grid that is streamed row by row and is too big to be held whole.
 * Blocks are marked before the stream, filled during it and read after it.
 */
class KeptSamples {
  /** @param {number} side samples along a side of the whole grid */
  constructor(side) {
    this.side = side;
    /** @type {Map<number, Map<number, ?Uint16Array>>} row of blocks → column → heights */
    this.rows = new Map();
  }

  /** Marks the samples round a place in cells; one more on each side than its height needs. */
  mark(x, y) {
    const [fx, fy] = [x, y].map((v) => sampleOfCell(v, this.side));
    for (const row of [fy - 1, fy + 2].map((v) => this.blockOf(v)))
      for (const column of [fx - 1, fx + 2].map((v) => this.blockOf(v))) {
        if (!this.rows.has(row)) this.rows.set(row, new Map());
        if (!this.rows.get(row).has(column)) this.rows.get(row).set(column, null);
      }
  }
  blockOf(sample) {
    return Math.floor(clamp(sample, 0, this.side - 1) / KEPT_BLOCK);
  }

  /** @param {number} y @param {Uint16Array} samples one row of the whole grid */
  takeRow(y, samples) {
    const columns = this.rows.get(Math.floor(y / KEPT_BLOCK));
    if (!columns) return;
    for (const [column, known] of columns) {
      const block = known || new Uint16Array(KEPT_BLOCK * KEPT_BLOCK);
      const from = column * KEPT_BLOCK;
      block.set(samples.subarray(from, from + KEPT_BLOCK), (y % KEPT_BLOCK) * KEPT_BLOCK);
      columns.set(column, block);
    }
  }

  /** @returns {number} NaN where nothing was kept */
  at(x, y) {
    const block = this.rows.get(Math.floor(y / KEPT_BLOCK))?.get(Math.floor(x / KEPT_BLOCK));
    return block ? block[(y % KEPT_BLOCK) * KEPT_BLOCK + (x % KEPT_BLOCK)] : NaN;
  }
}

/** Where a place of the map lies between the samples of a square grid that covers the same metres. */
const sampleOfCell = (cell, side) => clamp((cell / N) * (side - 1), 0, side - 1);

/** The height between four samples. @param {(x: number, y: number) => number} sampleAt */
function betweenSamples(x, y, side, sampleAt) {
  const [fx, fy] = [x, y].map((v) => sampleOfCell(v, side));
  const [x0, y0] = [fx, fy].map(Math.floor);
  const [x1, y1] = [x0, y0].map((v) => Math.min(side - 1, v + 1));
  const north = lerp(sampleAt(x0, y0), sampleAt(x1, y0), fx - x0);
  const south = lerp(sampleAt(x0, y1), sampleAt(x1, y1), fx - x0);
  return lerp(north, south, fy - y0);
}

/**
 * The ground of the package in metres, from the very values that are written.
 * @param {{samples: Uint16Array, side: number, low: number, high: number, kept: ?KeptSamples}} ground
 *   `samples`: the heightmap, which with tiles is an overview; `kept`: the fine heights where they are needed
 * @returns {GlbGround}
 */
function exportedGroundAt({samples, side, low, high, kept}) {
  const inMetres = (value) => low + (value / 65535) * (high - low);
  return (x, y) => {
    const fine = kept ? betweenSamples(x, y, kept.side, (i, j) => kept.at(i, j)) : NaN;
    if (!Number.isNaN(fine)) return inMetres(fine);
    return inMetres(betweenSamples(x, y, side, (i, j) => samples[j * side + i]));
  };
}
