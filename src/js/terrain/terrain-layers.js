/* ================= Terrain layers: putting the finished map together and giving every edit to its layer ================= */
// Every tool goes on writing into `elev` and `biome`. After an edit the cells that differ from the last known result are
// found, the difference goes into the active layer (or into the ground under all layers), and the tile is put together
// again. So no tool has to know of layers, nothing is counted twice, and a mask limits every tool in the same way.
// What the map was before is known from the newest step of the history, so there is no second copy of the map.

/** Owners of the tiles of the ground under all layers. They exist only where some layer has a tile. */
const GROUND_OWNERS = {height: 'base-height', biome: 'base-biome'};
const GROUND_FIELDS = {height: 'elev', biome: 'biome'};
const TERRAIN_KINDS = ['height', 'biome'];
const UNSEEN_METRES = 0.5; // a smaller loss under a mask or another layer is not worth a word

const terrainKey = (owner, index) => `${owner}:${index}`;
const ownerOfKey = (key) => key.slice(0, key.indexOf(':'));
const indexOfKey = (key) => +key.slice(key.indexOf(':') + 1);

const hasTerrainLayers = (doc = active) => !!doc?.terrainLayers.length;
const layersOfKind = (kind, doc = active) =>
  doc.terrainLayers.filter((layer) => layer.kind === kind);
const terrainLayerById = (id, doc = active) =>
  doc.terrainLayers.find((layer) => layer.id === id) || null;
const terrainMaskById = (id, doc = active) =>
  (id && doc.terrainMasks.find((mask) => mask.id === id)) || null;
/** The layer that takes the edits of its kind; null for the ground. One that an undo has taken away is the ground too. */
const activeTerrainLayer = (kind, doc = active) => {
  const layer = terrainLayerById(doc.terrainActive[kind], doc);
  return layer?.kind === kind && !isOpsLayer(layer) ? layer : null;
};

/** @returns {number[]} the places of the tiles that an owner has */
const tilePlaces = (doc, owner) =>
  [...doc.terrainTiles.keys()].filter((key) => ownerOfKey(key) === owner).map(indexOfKey);
const emptyTile = (kind) =>
  kind === 'height'
    ? new Float32Array(TILE_CELLS).fill(NaN)
    : new Uint8Array(TILE_CELLS).fill(NO_BIOME);
const isLayerCellEmpty = (value) => value !== value || value === NO_BIOME;

/** @returns {number} bytes of the tiles; layers that share a tile hold it once */
function terrainBytes(doc) {
  let bytes = 0;
  for (const tile of new Set(doc.terrainTiles.values())) bytes += tile.byteLength;
  return bytes;
}

/* ---------- putting a tile together ---------- */

/** How strongly a layer acts in every cell of a tile, 0..1. */
function layerStrengths(doc, {opacity, mask: id}, index) {
  const strengths = new Float32Array(TILE_CELLS).fill(opacity);
  const mask = terrainMaskById(id, doc);
  if (!mask) return strengths;
  const tile = doc.terrainTiles.get(terrainKey(mask.id, index));
  for (let cell = 0; cell < TILE_CELLS; cell++)
    strengths[cell] *= (tile ? tile[cell] : mask.fill) / 255;
  return strengths;
}

/** A fixed number for a cell, above 0 and below 1: a layer of half strength takes the same half of the cells each time. */
function cellThreshold(x, y) {
  let hash = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263);
  hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
  return (((hash ^ (hash >>> 16)) & 255) + 0.5) / 256;
}

/**
 * Heights of a layer with what its operations have added. They act only where the layer has drawn something; a layer of
 * operations has drawn nothing and acts everywhere.
 */
function layHeightsOver(doc, layer, index, values) {
  const content = isOpsLayer(layer) ? null : doc.terrainTiles.get(terrainKey(layer.id, index));
  const rises = risesOf(doc, layer, index);
  if (!content && !(isOpsLayer(layer) && rises.length)) return;
  const strengths = layerStrengths(doc, layer, index);
  const mix = HEIGHT_MODES[layer.mode]?.mix;
  for (let cell = 0; cell < TILE_CELLS; cell++) {
    const value = content ? content[cell] : 0;
    if (value !== value || !strengths[cell]) continue;
    const under = values[cell];
    let change = content ? mix(under, value) - under : 0;
    for (let k = 0; k < rises.length; k++) change += rises[k][cell];
    values[cell] = clamp(under + strengths[cell] * change, -H_MAX, H_MAX);
  }
}

/** Puts a layer over the values of a tile, in place. */
function layOver(doc, layer, index, values) {
  if (layer.kind === 'height') {
    layHeightsOver(doc, layer, index, values);
    return;
  }
  const content = doc.terrainTiles.get(terrainKey(layer.id, index));
  if (!content) return;
  const strengths = layerStrengths(doc, layer, index);
  const [x0, y0] = tileCorner(index, doc.N);
  for (let cell = 0; cell < TILE_CELLS; cell++) {
    if (content[cell] === NO_BIOME) continue;
    const [x, y] = [x0 + (cell % TILE_SIDE), y0 + Math.floor(cell / TILE_SIDE)];
    if (strengths[cell] > cellThreshold(x, y)) values[cell] = content[cell];
  }
}

/**
 * The ground of a tile with the layers on it.
 * @param {?TerrainLayer} [until] only the layers under this one
 * @returns {Float32Array|Uint8Array|null} null where no layer has a tile
 */
function composedTile(doc, kind, index, until = null) {
  const ground = doc.terrainTiles.get(terrainKey(GROUND_OWNERS[kind], index));
  if (!ground) return null;
  const values = ground.slice();
  for (const layer of layersOfKind(kind, doc)) {
    if (layer === until) break;
    if (!layer.isHidden) layOver(doc, layer, index, values);
  }
  return values;
}

/* ---------- what is known of the map already ---------- */

/** The values of a tile after the last edit that the layers have taken; the newest step has the ones from before it. */
const knownTile = (doc, step, kind, index) =>
  step.known?.get(terrainKey(kind, index)) ||
  copyTile(step.snapshot[GROUND_FIELDS[kind]], doc.N, tileCorner(index, doc.N));

/** Writes a finished tile into the map; it is no edit that a layer has to take. */
function putFinishedTile(doc, kind, index, values) {
  const corner = tileCorner(index, doc.N);
  swapTile(doc[GROUND_FIELDS[kind]], doc.N, corner, values);
  const {at: step} = historyOf(doc);
  if (!step.snapshot) return;
  step.known ||= new Map();
  step.known.set(terrainKey(kind, index), values);
}

/** The places where the map has changed since the layers have seen it. */
function changedPlaces(doc, step, kind) {
  const values = doc[GROUND_FIELDS[kind]];
  const before = step.snapshot[GROUND_FIELDS[kind]];
  const places = [];
  for (let index = 0; index < tilesPerSide(doc.N) ** 2; index++) {
    const corner = tileCorner(index, doc.N);
    const known = step.known?.get(terrainKey(kind, index));
    const isChanged = known
      ? copyTile(values, doc.N, corner).some((value, cell) => value !== known[cell])
      : changedCells(before, values, doc.N, corner);
    if (isChanged) places.push(index);
  }
  return places;
}

/* ---------- an edit goes into its layer ---------- */

/** @returns {?Block} why an edit of this kind cannot go into the active layer */
function terrainLayerBlock(kind, doc = active) {
  const layer = activeTerrainLayer(kind, doc);
  if (!layer) return null;
  const fixOf = (fixLabel, changes) => ({fixLabel, fix: () => changeTerrainLayer(layer, changes)});
  if (layer.isLocked)
    return {
      reason: `Слой рельефа «${layer.name}» заблокирован`,
      ...fixOf('Снять блокировку', {isLocked: false}),
    };
  if (layer.isHidden)
    return {
      reason: `Слой рельефа «${layer.name}» не входит в карту: правка была бы не видна`,
      ...fixOf('Вернуть в карту', {isHidden: false}),
    };
  return terrainMemoryBlock(doc);
}
/** @returns {?Block} when the tiles have taken what a document may hold */
function terrainMemoryBlock(doc = active) {
  if (terrainBytes(doc) < TERRAIN_MEMORY_LIMIT) return null;
  return {
    reason: 'Слои рельефа заняли всю отведённую память. Объедините их или рисуйте на основе',
    fixLabel: 'Открыть «Рельеф»',
    fix: () => openStructure('terrainPane'),
  };
}

/** Adds the difference of a tile to a layer, or to the ground. @returns {number} how many cells do not show it */
function takeEditIn(doc, {kind, index, known, layer}) {
  const {terrainTiles: tiles} = doc;
  const groundKey = terrainKey(GROUND_OWNERS[kind], index);
  const now = copyTile(doc[GROUND_FIELDS[kind]], doc.N, tileCorner(index, doc.N));
  if (!tiles.has(groundKey)) {
    if (!layer) {
      putFinishedTile(doc, kind, index, now); // no layer here: the map itself is the ground
      return 0;
    }
    tiles.set(groundKey, known.slice());
  }
  const owner = layer ? terrainKey(layer.id, index) : groundKey;
  const own = (tiles.get(owner) || emptyTile(kind)).slice();
  const under = layer && kind === 'height' ? composedTile(doc, kind, index, layer) : null;
  const mode = layer && HEIGHT_MODES[layer.mode];
  for (let cell = 0; cell < TILE_CELLS; cell++) {
    if (now[cell] === known[cell]) continue;
    if (kind === 'biome') {
      own[cell] = now[cell];
      continue;
    }
    const rise = now[cell] - known[cell];
    if (!layer) {
      own[cell] += rise;
      continue;
    }
    const full = own[cell] !== own[cell] ? under[cell] : mode.mix(under[cell], own[cell]);
    const value = mode.valueFor(under[cell], full + rise);
    own[cell] = clamp(value, -MAX_LAYER_METRES, MAX_LAYER_METRES);
  }
  tiles.set(owner, own);
  const finished = composedTile(doc, kind, index);
  putFinishedTile(doc, kind, index, finished);
  const limit = kind === 'height' ? UNSEEN_METRES : 0;
  let unseen = 0;
  for (let cell = 0; cell < TILE_CELLS; cell++)
    if (now[cell] !== known[cell] && Math.abs(finished[cell] - now[cell]) > limit) unseen++;
  return unseen;
}

/**
 * Gives everything that has been drawn since the last call to the active layers. Safe to call at any time: what has been
 * taken is known and is not taken again. A stroke that is still going on waits for its end.
 * @returns {boolean} whether anything was there
 */
function absorbTerrain(doc) {
  if (!hasTerrainLayers(doc) || (stroke && doc === active)) return false;
  const {at: step} = historyOf(doc);
  if (!step.snapshot) return false;
  let isAny = false;
  for (const kind of TERRAIN_KINDS) {
    const places = changedPlaces(doc, step, kind);
    if (!places.length) continue;
    isAny = true;
    const target = step.isOnGround ? null : activeTerrainLayer(kind, doc);
    // a tool that has no guard of its own, or what an edit of heights does to biomes: nothing of it may be lost
    const isShut = !!target && (target.isLocked || target.isHidden);
    const layer = isShut ? null : target;
    let unseen = 0;
    for (const index of places) {
      const known = knownTile(doc, step, kind, index);
      unseen += takeEditIn(doc, {kind, index, known, layer});
    }
    if (kind === 'height') markStale(doc, {at: layer ? doc.terrainLayers.indexOf(layer) : 0});
    if (doc !== active) continue;
    redrawTiles(places);
    if (isShut) toast(`Слой рельефа «${target.name}» закрыт, поэтому правка легла на основу`);
    else if (unseen) tellUnseen();
  }
  return isAny;
}

let toldUnseenAt = 0;
const UNSEEN_PAUSE = 20000; // ms: the same words at every stroke would only be in the way
function tellUnseen() {
  if (Date.now() - toldUnseenAt < UNSEEN_PAUSE) return;
  toldUnseenAt = Date.now();
  toast('Часть правки не видна: её ограничивает маска, непрозрачность или слой выше');
}

function redrawTiles(places) {
  if (!places.length) return;
  const corners = places.map((index) => tileCorner(index, N));
  const [xs, ys] = [0, 1].map((axis) => corners.map((corner) => corner[axis]));
  markDirty(arrayMin(xs), arrayMin(ys), arrayMax(xs) + TILE_SIDE, arrayMax(ys) + TILE_SIDE);
}

/** For `scheduleSave`: the map may have been changed by anything. */
function takeOpenEdits() {
  renderTerrainSoon();
  recalcSoon();
  if (!hasTerrainLayers() || stroke || absorbedVersion === editVer) return;
  saveActive();
  absorbTerrain(active);
  absorbedVersion = editVer;
}
let absorbedVersion = -1; // `editVer` of the map that the layers have seen

/**
 * The finished map in accord with the layers, for a copy of the project. In the middle of a stroke it is the map from
 * before the stroke, or the saved layers would not give the saved map.
 * @returns {{elev: Float32Array, biome: Uint8Array}}
 */
function groundToSave(doc) {
  absorbTerrain(doc);
  const {elev: heights, biome: biomes} = doc;
  const {at: step} = historyOf(doc);
  if (!hasTerrainLayers(doc) || !stroke || doc !== active || !step.snapshot)
    return {elev: heights, biome: biomes};
  const ground = {elev: heights.slice(), biome: biomes.slice()};
  for (const kind of TERRAIN_KINDS)
    for (const index of changedPlaces(doc, step, kind)) {
      const values = knownTile(doc, step, kind, index);
      swapTile(ground[GROUND_FIELDS[kind]], doc.N, tileCorner(index, doc.N), values);
    }
  return ground;
}

/* ---------- after a change of the layers themselves ---------- */

/** Ground is kept apart only under a layer: where the last one has gone, the map is the ground again. */
function dropBareGround(doc, kind) {
  const owners = new Set(layersOfKind(kind, doc).flatMap(layerOwners));
  const covered = new Set();
  for (const key of doc.terrainTiles.keys())
    if (owners.has(ownerOfKey(key))) covered.add(indexOfKey(key));
  for (const index of tilePlaces(doc, GROUND_OWNERS[kind])) {
    if (covered.has(index)) continue;
    const key = terrainKey(GROUND_OWNERS[kind], index);
    putFinishedTile(doc, kind, index, doc.terrainTiles.get(key));
    doc.terrainTiles.delete(key);
  }
}

/**
 * Puts the finished map together again after a layer or a mask has changed.
 * @param {{kinds?: TerrainKind[], places?: ?number[]}} [options] `places`: the tiles that may differ, all without it
 */
function composeTerrain(doc, {kinds = TERRAIN_KINDS, places = null} = {}) {
  const touched = new Set();
  for (const kind of kinds) {
    const own = tilePlaces(doc, GROUND_OWNERS[kind]);
    for (const index of places ? own.filter((one) => places.includes(one)) : own) {
      putFinishedTile(doc, kind, index, composedTile(doc, kind, index));
      touched.add(index);
    }
    dropBareGround(doc, kind);
  }
  return [...touched];
}

/** The tiles for a copy of the project. A mask that is being painted is the one from before the stroke, like the map. */
function tilesToSave(doc) {
  const tiles = new Map(doc.terrainTiles);
  if (doc === active && stroke?.maskTiles) putStrokeTilesBack(tiles, stroke);
  return tiles;
}
function putStrokeTilesBack(tiles, {maskTiles, step}) {
  if (!step.snapshot) return;
  for (const key of maskTiles) {
    const before = step.snapshot.terrainTiles.get(key);
    if (before) tiles.set(key, before);
    else tiles.delete(key);
  }
}
/** A stroke that is dropped has not reached the layers: a half of it would contradict the map. */
const takeMaskStrokeBack = (dropped) => putStrokeTilesBack(active.terrainTiles, dropped);

/** Asked at the press of every brush, on the 2D map and in 3D. */
function mayPaintWith(brushTool) {
  if (brushTool === 'mask') return mayPaintMask();
  if (brushTool !== 'biome') return mayChangeHeights();
  const block = terrainLayerBlock('biome');
  if (block) showBlock(null, block);
  return !block;
}
