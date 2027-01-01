/* ================= Terrain layers and masks: their records, limits and how they are read ================= */
// A document keeps the finished heights and biomes in `elev` and `biome`. Beside them it may have layers: `terrainLayers`
// and `terrainMasks` are lists of short records, `terrainTiles` holds the numbers as tiles of 64 × 64 cells, only where
// something has been changed. A tile is never changed in place once a step of the history may know it: it is replaced.

/**
 * @typedef {'height'|'biome'} TerrainKind
 *
 * @typedef {object} TerrainLayer the first one of the list lies lowest
 * @property {string} id
 * @property {string} name
 * @property {TerrainKind} kind
 * @property {string} mode of HEIGHT_MODES, or OPS_MODE; «replace» for biomes
 * @property {number} opacity 0..1; for biomes the share of the cells that the layer takes
 * @property {string} [mask] id
 * @property {boolean} [isHidden] left out of the finished map
 * @property {boolean} [isLocked]
 * @property {TerrainOp[]} [mods] operations of a layer of heights, in the order they act
 *
 * @typedef {object} TerrainMask
 * @property {string} id
 * @property {string} name
 * @property {0|255} fill the value of every cell outside its tiles
 * @property {MaskRules} [rules] what it was calculated by the last time
 * @property {boolean} [isTouched] changed by hand after that
 * @property {boolean} [isAuto] made again after every edit under its layers; a mask without it is frozen
 * @property {boolean} [isStale] has to be made again
 * @property {string} [print] the outline of the area it was made from
 *
 * @typedef {object} MaskRules all of them hold together; one that is absent lets everything through
 * @property {number[]} [height] metres, from and to
 * @property {number[]} [slope] degrees, from and to
 * @property {number[]} [biomes] indexes of BIOMES
 * @property {string} [area] uid of an area
 */

const MAX_TERRAIN_LAYERS = 32;
const MAX_TERRAIN_MASKS = 32;
const MAX_LAYER_METRES = 16000; // what a height of a layer may hold; half metres of it fit 16 bits
const TERRAIN_MEMORY_LIMIT = 256 * 1048576; // bytes of all tiles of a document: an edit begins only below it
const NO_BIOME = 255; // a cell that a biome layer leaves alone; NaN is the same for heights

/**
 * How a height layer changes the ground under it at full strength, and which value of the layer gives a wanted result.
 * @type {Record<string, {name: string, mix: (under: number, value: number) => number, valueFor: (under: number, result: number) => number}>}
 */
const HEIGHT_MODES = {
  add: {name: 'Добавить', mix: (u, v) => u + v, valueFor: (u, result) => result - u},
  subtract: {name: 'Вычесть', mix: (u, v) => u - v, valueFor: (u, result) => u - result},
  replace: {name: 'Заменить', mix: (u, v) => v, valueFor: (u, result) => result},
  max: {name: 'Большее', mix: Math.max, valueFor: (u, result) => result},
  min: {name: 'Меньшее', mix: Math.min, valueFor: (u, result) => result},
  blend: {name: 'Смешать', mix: (u, v) => (u + v) / 2, valueFor: (u, result) => 2 * result - u},
};

/** «:» divides the owner of a tile from its place, and the ground under the layers is an owner too. */
const isTerrainId = (id) => typeof id === 'string' && /^[a-z0-9]{1,40}$/i.test(id);

/** @returns {?TerrainLayer} */
function readTerrainLayer(raw) {
  const {id, name, kind, mode, opacity, mask, isHidden, isLocked, mods: rawMods} = asObject(raw);
  if (!isTerrainId(id) || !isStructureWord(name) || !['height', 'biome'].includes(kind))
    return null;
  const isModeGood =
    kind === 'biome' ? mode === 'replace' : mode === OPS_MODE || Object.hasOwn(HEIGHT_MODES, mode);
  const mods = readLayerOps(rawMods);
  if (!isModeGood || !mods || (kind === 'biome' && mods.length)) return null;
  if (!(opacity >= 0 && opacity <= 1)) return null;
  return {
    ...{id, name, kind, mode, opacity},
    ...(isTerrainId(mask) && {mask}),
    ...(isHidden === true && {isHidden}),
    ...(isLocked === true && {isLocked}),
    ...(mods.length && {mods}),
  };
}

const isRange = (range) =>
  Array.isArray(range) &&
  range.length === 2 &&
  range.every(Number.isFinite) &&
  range[0] <= range[1];
/** @returns {?MaskRules} */
function readMaskRules(raw) {
  const {height, slope, biomes, area} = asObject(raw);
  const isBiome = (index) => Number.isInteger(index) && index >= 0 && index < BIOMES.length;
  const kinds = Array.isArray(biomes) ? [...new Set(biomes)].filter(isBiome) : [];
  const rules = {
    ...(isRange(height) && {height: [...height]}),
    ...(isRange(slope) && {slope: [...slope]}),
    ...(kinds.length && {biomes: kinds}),
    ...(isStructureId(area) && {area}),
  };
  return Object.keys(rules).length ? rules : null;
}
/** Biomes depend on the heights that the mask would change: a rule about them is never followed by itself. */
const mayRulesFollow = (rules) => !!rules && !rules.biomes;
/** @returns {?TerrainMask} */
function readTerrainMask(raw) {
  const {id, name, fill, rules: rawRules, isTouched, isAuto, isStale, print} = asObject(raw);
  if (!isTerrainId(id) || !isStructureWord(name) || ![0, 255].includes(fill)) return null;
  const rules = rawRules === undefined ? null : readMaskRules(rawRules);
  const follows = isAuto === true && isTouched !== true && mayRulesFollow(rules);
  const isPrint = typeof print === 'string' && print.length <= MAX_MASK_PRINT;
  return {
    ...{id, name, fill},
    ...(rules && {rules}),
    ...(isTouched === true && {isTouched}),
    ...(follows && {isAuto}),
    ...(follows && isStale === true && {isStale}),
    ...(follows && isPrint && {print}),
  };
}
