/* ================= Region and world: biomes by the cell of the world that each was taken from ================= */
// The borders of a new region are shaken, so a cell of it often has the biome of a neighbour of the world cell that it lies
// in. While the maps have no common past, a biome is therefore compared with the very cell that it came from, and carried
// to or from that cell. Nothing is concluded about a cell of the world from which the region has taken nothing, and a cell of
// the region stays when its source is not in the grid: beside the frame, or cut by it.

/**
 * @typedef {object} SourceBiomes
 * @property {Uint32Array} sources for each cell of the region the cell of the world that it was taken from, as an index
 * @property {Uint8Array} world for each world cell of the grid, see `sourceField`: its biome; 0 when nothing can be compared
 * @property {Uint8Array} region the prevailing biome of the places taken from it; 0 in the same cells
 */

/**
 * The cells of the world that the grid is made of, one by one: a cell of the grid holds several when `step` is more than 1.
 * @returns {{length: number, placeOf: Function, indexOf: Function, cellOf: Function}} `placeOf`: number of the world cell
 *   at a column and a row, -1 beside the grid; `indexOf`: back to an index of the world; `cellOf`: the cell of the grid
 */
function sourceField({x: left, y: top, cols, rows, step}, {N: worldSize}) {
  const [width, height] = [cols * step, rows * step];
  return {
    length: width * height,
    placeOf(x, y) {
      const isInside = x >= left && y >= top && x < left + width && y < top + height;
      return isInside ? (y - top) * width + (x - left) : -1;
    },
    indexOf: (place) => (Math.floor(place / width) + top) * worldSize + (place % width) + left,
    cellOf: (place) =>
      Math.floor(Math.floor(place / width) / step) * cols + Math.floor((place % width) / step),
  };
}

/** The places of a region put in order by what they were taken from. @param {Int32Array} places -1: left out */
function groupByPlace(places, length) {
  const starts = new Uint32Array(length + 1); // where the group of each place begins
  for (const place of places) if (place >= 0) starts[place + 1]++;
  for (let place = 0; place < length; place++) starts[place + 1] += starts[place];
  const members = new Uint32Array(starts[length]);
  const next = starts.slice();
  places.forEach((place, i) => {
    if (place >= 0) members[next[place]++] = i;
  });
  return {starts, members};
}

/** Only land counts on either map: the shore belongs to the heights and the lakes. @returns {SourceBiomes} */
function biomesBySource({world, region, grid}) {
  const {N: n} = region;
  const field = sourceField(grid, world);
  const sourceOf = biomeSourceOf(region, world);
  const [worldBiome, regionBiome] = [world, region].map(landBiomeOf);
  const sources = new Uint32Array(n * n);
  const places = new Int32Array(n * n).fill(-1);
  const own = new Uint8Array(n * n);
  for (let i = 0; i < sources.length; i++) {
    const x = i % n;
    const y = Math.floor(i / n);
    sources[i] = sourceOf(x, y);
    own[i] = regionBiome(x, y);
    if (own[i]) places[i] = field.placeOf(sources[i] % world.N, Math.floor(sources[i] / world.N));
  }
  const {starts, members} = groupByPlace(places, field.length);
  const result = {
    sources,
    world: new Uint8Array(field.length),
    region: new Uint8Array(field.length),
  };
  const counts = new Uint32Array(BIOMES.length);
  for (let place = 0; place < field.length; place++) {
    if (starts[place] === starts[place + 1]) continue; // nothing was taken from it
    const index = field.indexOf(place);
    const ours = worldBiome(index % world.N, Math.floor(index / world.N));
    if (!ours) continue;
    counts.fill(0);
    for (let k = starts[place]; k < starts[place + 1]; k++) counts[own[members[k]]]++;
    const most = mostCounted(counts, 0);
    result.world[place] = ours;
    result.region[place] = counts[ours] === counts[most] ? ours : most; // a half is no majority
  }
  return result;
}

/** What prevails among the compared cells in each cell of the grid; 0 where there are none. */
function prevailingInGrid(biomes, grid, field) {
  if (grid.step === 1) return biomes;
  const most = new Uint8Array(grid.cols * grid.rows);
  const highest = new Uint32Array(most.length);
  for (let biome = 1; biome < BIOMES.length; biome++) {
    const counts = new Uint32Array(most.length);
    biomes.forEach((one, place) => {
      if (one === biome) counts[field.cellOf(place)]++;
    });
    counts.forEach((count, cell) => {
      if (count <= highest[cell]) return;
      highest[cell] = count;
      most[cell] = biome;
    });
  }
  return most;
}

/**
 * Carries the differences that the dialog has shown, each to or from the cell of the world that it was found in.
 * @param {object} doc the map that changes
 * @returns {Uint8Array} its biomes
 */
function biomesCarriedBySource(doc, {move, moves}, comparison) {
  const {world, region, grid, samePlaces} = comparison;
  const {sources, world: ours, region: theirs} = samePlaces.biomes;
  const {places: differing} = comparison.kinds.find(({kind}) => kind === 'biomes');
  const field = sourceField(grid, world);
  const isCarried = (place) =>
    place >= 0 && !!differing[place] && moves[field.cellOf(place)] === move;
  const biomes = doc.biome.slice();
  if (move === MOVES.toWorld) {
    for (let place = 0; place < field.length; place++)
      if (isCarried(place)) biomes[field.indexOf(place)] = theirs[place];
    return biomes;
  }
  const regionBiome = landBiomeOf(region);
  for (let i = 0; i < sources.length; i++) {
    const x = sources[i] % world.N;
    const y = Math.floor(sources[i] / world.N);
    const place = field.placeOf(x, y);
    if (!isCarried(place)) continue;
    // only what prevails gives way, the small patches of the region stay
    if (regionBiome(i % region.N, Math.floor(i / region.N)) !== theirs[place]) continue;
    biomes[i] = ours[place];
  }
  return biomes;
}
