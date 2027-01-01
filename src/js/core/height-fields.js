/* ================= Heights of a world: the catalogue, the six favourites and named sets, and how they are read ================= */
// Everything lies in the document of the world, so the regions share it. A world that has changed nothing stores nothing.

const HEIGHT_CARDS = 6;
const MAX_HEIGHTS = 200;
const MAX_HEIGHT_SETS = 60;
const DEFAULT_PINS = ['sea', 'shore', 'plain', 'hills', 'mount', 'peak'];

/**
 * @typedef {object} HeightItem
 * @property {string} id
 * @property {string} name
 * @property {'abs'|'sea'} kind metres of the map, or metres from the sea level of the project
 * @property {number} value
 * @property {boolean} [isBuiltIn]
 *
 * @typedef {{items: HeightItem[], pinned: string[]}} WorldHeights `pinned` always has six different ids
 * @typedef {{id: string, name: string, items: HeightItem[], pinned: string[]}} HeightSet
 */

/** @type {HeightItem[]} */
const BASE_HEIGHTS = TERRAIN.map(({id, name, h}) => ({
  ...{id, name, kind: 'abs', value: h},
  isBuiltIn: true,
}));
BASE_HEIGHTS.splice(3, 0, {id: 'shore', name: 'Берег', kind: 'sea', value: 0, isBuiltIn: true});
const baseHeight = (id) => BASE_HEIGHTS.find((item) => item.id === id);
/** @type {WorldHeights} */
const USUAL_HEIGHTS = {items: BASE_HEIGHTS, pinned: DEFAULT_PINS};

/** @returns {?HeightItem} */
function readHeightItem(raw) {
  const {id, name, kind, value} = asObject(raw);
  const isGood =
    isStructureId(id) &&
    isStructureWord(name) &&
    ['abs', 'sea'].includes(kind) &&
    Number.isFinite(value);
  if (!isGood) return null;
  const isBuiltIn = !!baseHeight(id);
  return {
    ...{id, name, kind, value: clamp(value, -H_MAX, H_MAX)},
    ...(isBuiltIn && {isBuiltIn}),
  };
}

/** The favourites that can be used, filled up to six. */
function readPins(raw, items) {
  const isKnown = (id) => items.some((item) => item.id === id);
  const given = Array.isArray(raw) ? raw.filter(isKnown) : [];
  return [...new Set([...given, ...DEFAULT_PINS])].slice(0, HEIGHT_CARDS);
}

/** @returns {?WorldHeights} null when there is nothing to use; a built-in height that is missing comes back */
function readWorldHeights(raw) {
  const {items: rawItems, pinned} = asObject(raw);
  if (!Array.isArray(rawItems)) return null;
  const byId = new Map(BASE_HEIGHTS.map((item) => [item.id, item]));
  for (const item of rawItems.slice(0, MAX_HEIGHTS).map(readHeightItem).filter(Boolean))
    byId.set(item.id, item);
  const items = [...byId.values()];
  return {items, pinned: readPins(pinned, items)};
}
/** @returns {?HeightSet} */
function readHeightSet(raw) {
  const {id, name} = asObject(raw);
  const heights = readWorldHeights(raw);
  return heights && isStructureId(id) && isStructureWord(name) ? {id, name, ...heights} : null;
}
