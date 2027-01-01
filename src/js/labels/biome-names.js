/* ================= Names of biomes, taken from the biomes of the map themselves ================= */
// A biome has no record of its own. The large connected stretches of one biome are found on a coarse grid once after an
// edit, never while a picture is drawn; each of them then behaves like a record with a place, a width and a name.

const BIOME_NAME_SIDE = 128; // cells of the coarse grid
const LEAST_BIOME_SHARE = 0.008; // of the map: a smaller stretch has no name
const MOST_BIOME_NAMES = 24;
const MOST_OF_ONE_BIOME = 3;

/**
 * @typedef {object} BiomeStretch
 * @property {number} biome index in BIOMES
 * @property {number} x @property {number} y the place deepest inside, in cells of the map
 * @property {number} width cells of the map to both sides of that place, where the name has to fit
 * @property {number} part its number on the coarse grid
 */
/** @type {{key: any[], stretches: BiomeStretch[], parts: ?Int32Array, side: number}} */
let knownStretches = {key: [], stretches: [], parts: null, side: 0};

function biomeStretches() {
  if (stroke && knownStretches.key[0] === active) return knownStretches; // after the stroke, not at every step of it
  const key = [active, N, editVer, seaLevel(), meta.latN, meta.latS, lakeLvl, lakes];
  if (key.every((one, k) => one === knownStretches.key[k])) return knownStretches;
  const side = Math.min(BIOME_NAME_SIDE, N);
  const kinds = new Uint8Array(side * side);
  const cellOf = (v) => Math.floor(((v + 0.5) * N) / side);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) kinds[y * side + x] = resolvedBiome(cellOf(y) * N + cellOf(x));
  const {parts, sizes} = connectedParts(kinds, side);
  knownStretches = {key, parts, side, stretches: stretchesOfParts({kinds, parts, sizes, side})};
  return knownStretches;
}

/** Numbers the connected stretches of equal cells. Water, which is 0, belongs to none and has the number -1. */
function connectedParts(kinds, side) {
  const parts = new Int32Array(kinds.length).fill(-1);
  const sizes = [];
  const waiting = [];
  for (let start = 0; start < kinds.length; start++) {
    if (!kinds[start] || parts[start] >= 0) continue;
    const part = sizes.length;
    let size = 0;
    parts[start] = part;
    waiting.push(start);
    const visit = (cell) => {
      if (parts[cell] >= 0 || kinds[cell] !== kinds[start]) return;
      parts[cell] = part;
      waiting.push(cell);
    };
    while (waiting.length) {
      const cell = waiting.pop();
      size++;
      const x = cell % side;
      if (x) visit(cell - 1);
      if (x < side - 1) visit(cell + 1);
      if (cell >= side) visit(cell - side);
      if (cell < kinds.length - side) visit(cell + side);
    }
    sizes.push(size);
  }
  return {parts, sizes};
}

/** The largest stretches, each with the place that lies farthest from its border. */
function stretchesOfParts({kinds, parts, sizes, side}) {
  const border = new Uint8Array(parts.length);
  const isOther = (cell, part) => parts[cell] !== part;
  for (let cell = 0; cell < parts.length; cell++) {
    const [x, y, part] = [cell % side, Math.floor(cell / side), parts[cell]];
    const isAtEdge = !x || !y || x === side - 1 || y === side - 1;
    border[cell] =
      isAtEdge || [cell - 1, cell + 1, cell - side, cell + side].some((one) => isOther(one, part));
  }
  const depth = distanceField(border, side);
  const deepest = sizes.map(() => -1);
  for (let cell = 0; cell < parts.length; cell++) {
    const part = parts[cell];
    if (part >= 0 && (deepest[part] < 0 || depth[cell] > depth[deepest[part]]))
      deepest[part] = cell;
  }
  const counts = {};
  const step = N / side;
  return sizes
    .map((size, part) => ({size, part, cell: deepest[part], biome: kinds[deepest[part]]}))
    .filter(({size}) => size >= parts.length * LEAST_BIOME_SHARE)
    .sort((a, b) => b.size - a.size)
    .filter(({biome: kind}) => (counts[kind] = (counts[kind] || 0) + 1) <= MOST_OF_ONE_BIOME)
    .slice(0, MOST_BIOME_NAMES)
    .map(({part, cell, biome: kind}) => {
      const [x, y] = [cell % side, Math.floor(cell / side)];
      let reach = 0;
      while (
        x - reach > 0 &&
        x + reach < side - 1 &&
        parts[cell - reach - 1] === part &&
        parts[cell + reach + 1] === part
      )
        reach++;
      const place = {x: (x + 0.5) * step, y: (y + 0.5) * step};
      return {biome: kind, part, ...place, width: (reach * 2 + 1) * step};
    });
}

const biomeName = ({biome: kind}) => tr(BIOMES[kind]?.name || '');

/** The stretches to name. One that a person has named with a text or an area of the same words keeps that name alone. */
function biomesToName() {
  const {stretches, parts, side} = biomeStretches();
  const words = new Map(stretches.map(({part, biome: kind}) => [part, biomeName({biome: kind})]));
  const named = new Set();
  const noteNamed = (list, record) => {
    const [x, y] = placeOfRecord(list, record).map((v) =>
      clamp(Math.floor((v * side) / N), 0, side - 1),
    );
    const part = parts[y * side + x];
    const isSame = record.name?.trim().toLowerCase() === words.get(part)?.toLowerCase();
    if (isSame || record.naming?.note?.value === 'biome') named.add(part);
  };
  for (const place of pois) if (place.type === 'label') noteNamed('pois', place);
  for (const zone of zones) if (zone.name) noteNamed('zones', zone);
  return stretches.filter(({part}) => !named.has(part));
}
