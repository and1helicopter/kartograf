/* ================= Terrain operations in layers: adding, changing, ordering, hiding, freezing and applying for good ================= */
// A change of an operation only writes its record and says what has become old. The heights follow when «Пересчёт
// операций» has finished; until then the map keeps the last complete result.

const opsOf = (layer) => layer.mods || [];
/** Every id under which a layer keeps tiles. */
const layerOwners = (layer) => [layer.id, ...opsOf(layer).map(({id}) => id)];
const layerPlaces = (doc, layer) => [
  ...new Set(layerOwners(layer).flatMap((owner) => tilePlaces(doc, owner))),
];
const dropLayerTiles = (doc, layer) => layerOwners(layer).forEach((owner) => dropTiles(doc, owner));
/** What the shown operations of a layer add to a tile. @returns {Float32Array[]} */
const risesOf = (doc, layer, index) =>
  opsOf(layer)
    .filter(({isHidden}) => !isHidden)
    .map(({id}) => doc.terrainTiles.get(terrainKey(id, index)))
    .filter(Boolean);
const usesMask = (layer, id) => layer.mask === id || opsOf(layer).some(({mask}) => mask === id);

/* ---------- what becomes old ---------- */

/**
 * The lowest layer of heights that a mask limits. A mask that follows the map is made from the ground under that layer,
 * so it never depends on itself. @returns {number} its place in the list; Infinity when no heights use the mask
 */
function lowestUserOf(doc, {id}) {
  const at = doc.terrainLayers.findIndex((layer) => layer.kind === 'height' && usesMask(layer, id));
  return at < 0 ? Infinity : at;
}
/**
 * Marks everything that is calculated from the heights at a place and above it.
 * @param {object} doc
 * @param {{at?: number, mod?: number}} [from] `at`: a place in the list of layers; `mod`: the first operation of that
 *   layer that is concerned, Infinity when only the layers above are
 */
function markStale(doc, {at = 0, mod: first = 0} = {}) {
  const layers = doc.terrainLayers.map((layer, k) => {
    if (k < at || !layer.mods) return layer;
    const isMet = (op, i) => !op.isStale && (k > at || i >= first);
    if (!layer.mods.some(isMet)) return layer;
    return {
      ...layer,
      mods: layer.mods.map((op, i) => (isMet(op, i) ? {...op, isStale: true} : op)),
    };
  });
  if (layers.some((layer, k) => layer !== doc.terrainLayers[k])) doc.terrainLayers = layers;
  const isMaskMet = (mask) => mask.isAuto && !mask.isStale && lowestUserOf(doc, mask) >= at;
  if (doc.terrainMasks.some(isMaskMet))
    doc.terrainMasks = doc.terrainMasks.map((mask) =>
      isMaskMet(mask) ? {...mask, isStale: true} : mask,
    );
}
/** From where a changed mask makes the results old. @returns {?{at: number, mod: number}} null when nothing uses it */
function staleFromMask(doc, mask) {
  const at = lowestUserOf(doc, mask);
  if (at === Infinity) return null;
  const first = opsOf(doc.terrainLayers[at]).findIndex((op) => op.mask === mask.id);
  return {at, mod: first < 0 ? Infinity : first};
}

/* ---------- changing the row of operations ---------- */

/** @returns {?TerrainLayer} the layer of an operation as it is now */
const layerOfOp = (id) =>
  active.terrainLayers.find((layer) => opsOf(layer).some((op) => op.id === id)) || null;
const opById = (id) => opsOf(layerOfOp(id) || {}).find((op) => op.id === id) || null;

/** @returns {?TerrainLayer} the layer when its operations may be changed now; says why when they may not */
function layerForOps(id) {
  takeOpenEdits();
  const layer = terrainLayerById(id);
  if (!layer || layer.kind !== 'height' || !mayChangeTerrain()) return null;
  if (!layer.isLocked) return layer;
  showBlock(null, lockedLayerBlock(layer));
  return null;
}
/**
 * Puts another row of operations into a layer as one step.
 * @param {TerrainLayer} layer
 * @param {TerrainOp[]} mods
 * @param {{first: number, name?: string}} options `first`: the first operation that has to be calculated again
 */
function setLayerOps(layer, mods, {first, name = ''}) {
  const {mods: old = [], ...fields} = layer;
  const next = mods.length ? {...fields, mods} : fields;
  changeTerrain((doc) => {
    const places = layerPlaces(doc, layer);
    for (const {id} of old) if (!mods.some((op) => op.id === id)) dropTiles(doc, id);
    doc.terrainLayers = replaceIn(doc.terrainLayers, layer, next);
    return {
      ...{kinds: ['height'], places},
      staleFrom: {at: doc.terrainLayers.indexOf(next), mod: first},
    };
  }, name);
  hideBlock();
}

function hasOpRoom(layer, count = 1) {
  if (opsOf(layer).length + count <= MAX_LAYER_OPS) return hasMaskRoom();
  showBlock(null, {reason: `Операций в слое не больше ${MAX_LAYER_OPS}`});
  return false;
}
/** @param {{op: string, params: object, strength: number}[]} settings @returns {string} id of the first new one */
function addLayerOps(layerId, settings) {
  const layer = layerForOps(layerId);
  if (!layer || !settings.length || !hasOpRoom(layer, settings.length)) return '';
  const fresh = settings.map(({op, params, strength}) => ({
    ...{id: newTerrainId(), op, params: {...params}, strength},
    isStale: true,
  }));
  setLayerOps(layer, [...opsOf(layer), ...fresh], {first: opsOf(layer).length});
  return fresh[0].id;
}
const addLayerOp = (layerId, op) =>
  addLayerOps(layerId, [{op, params: usualParams(op), strength: 1}]);

/** @param {string} id @param {Partial<TerrainOp>} changes an empty value takes a field away */
function changeLayerOp(id, changes) {
  const layer = layerForOps(layerOfOp(id)?.id);
  const old = opById(id);
  if (!layer || !old) return;
  const isCalculated = ['params', 'strength', 'mask'].some((key) => key in changes);
  const next = {...old, ...changes, ...(isCalculated && {isStale: true})};
  for (const key of ['mask', 'isHidden', 'isFrozen', 'isStale']) if (!next[key]) delete next[key];
  const at = layer.mods.indexOf(old);
  // freezing changes no height; a hidden operation no longer lies under the ones after it
  const first = isCalculated ? at : 'isHidden' in changes ? at + 1 : null;
  const mods = replaceIn(layer.mods, old, next);
  if (first !== null) setLayerOps(layer, mods, {first});
  else
    changeTerrain((doc) => {
      doc.terrainLayers = replaceIn(doc.terrainLayers, layer, {...layer, mods});
      return {kinds: []};
    });
}
/** @param {1|-1} step 1: later */
function moveLayerOp(id, step) {
  const layer = layerForOps(layerOfOp(id)?.id);
  if (!layer) return;
  const at = layer.mods.findIndex((op) => op.id === id);
  const other = layer.mods[at + step];
  if (!other) return;
  const mods = [...layer.mods];
  [mods[at], mods[at + step]] = [other, mods[at]];
  setLayerOps(layer, mods, {first: Math.min(at, at + step)});
}
function deleteLayerOp(id) {
  const layer = layerForOps(layerOfOp(id)?.id);
  if (!layer) return;
  const at = layer.mods.findIndex((op) => op.id === id);
  setLayerOps(
    layer,
    layer.mods.filter((op) => op.id !== id),
    {first: at},
  );
  toast('Операция удалена. Вернуть — Ctrl+Z');
}

/** A layer of operations stands over the others and never takes the edits of the brushes. @returns {string} its id */
function addOpsLayer(settings = [], name = '') {
  if (!mayChangeTerrain() || !hasLayerRoom()) return '';
  const base = freeTerrainName(
    tr('Операции'),
    active.terrainLayers.filter((layer) => isOpsLayer(layer)),
  );
  const fresh = settings.map((one) => ({
    ...structuredClone(one),
    id: newTerrainId(),
    isStale: true,
  }));
  const layer = {
    ...{id: newTerrainId(), name: name || base, kind: 'height', mode: OPS_MODE, opacity: 1},
    ...(fresh.length && {mods: fresh}),
  };
  changeTerrain((doc) => {
    doc.terrainLayers = [...doc.terrainLayers, layer];
    return {kinds: []};
  });
  return layer.id;
}

/* ---------- applying for good ---------- */

const isOpWaiting = (op) => !!op.isStale && !op.isFrozen;
/** @returns {string} why the results of a layer cannot become drawn heights yet; empty when they can */
function unfinishedOps(layer) {
  if (opsOf(layer).some((op) => !op.isHidden && isOpWaiting(op)))
    return 'Сначала пересчитайте операции слоя';
  return '';
}
/** @returns {string} why an operation and the ones before it cannot be applied for good */
function applyOpBlock(id) {
  const layer = layerOfOp(id);
  if (!layer) return 'Операции уже нет';
  if (layer.isLocked) return 'Слой заблокирован';
  const upTo = layer.mods.slice(0, layer.mods.findIndex((op) => op.id === id) + 1);
  if (upTo.at(-1).isHidden) return 'Операция не входит в карту. Сначала верните её';
  if (upTo.some((op) => !op.isHidden && isOpWaiting(op)))
    return 'Сначала пересчитайте операции слоя';
  const isCrowded = active.terrainLayers.length >= MAX_TERRAIN_LAYERS;
  if (isOpsLayer(layer) && isCrowded && upTo.length < layer.mods.length)
    return `Слоёв рельефа не больше ${MAX_TERRAIN_LAYERS}`;
  return '';
}

/** The sum of operations as the content of a layer that adds heights; empty where they have done nothing. */
function sumOfRises(doc, ops, index) {
  const rises = ops.map(({id}) => doc.terrainTiles.get(terrainKey(id, index))).filter(Boolean);
  const sum = emptyTile('height');
  for (const rise of rises)
    for (let cell = 0; cell < TILE_CELLS; cell++)
      if (rise[cell]) sum[cell] = (sum[cell] === sum[cell] ? sum[cell] : 0) + rise[cell];
  return sum;
}
/** What a layer has to hold so that it gives the same heights without these operations. */
function bakedContent(doc, layer, ops, index) {
  const content = doc.terrainTiles.get(terrainKey(layer.id, index)).slice();
  const rises = ops.map(({id}) => doc.terrainTiles.get(terrainKey(id, index))).filter(Boolean);
  const under = composedTile(doc, 'height', index, layer);
  const {mix} = HEIGHT_MODES[layer.mode];
  const {valueFor} = HEIGHT_MODES[bakedMode(layer)];
  for (let cell = 0; cell < TILE_CELLS; cell++) {
    if (content[cell] !== content[cell]) continue;
    let result = mix(under[cell], content[cell]);
    for (const rise of rises) result += rise[cell];
    content[cell] = clamp(valueFor(under[cell], result), -MAX_LAYER_METRES, MAX_LAYER_METRES);
  }
  return content;
}
/** «Larger» and «smaller» cannot hold a height on the other side of the ground. */
const bakedMode = ({mode}) => (['max', 'min'].includes(mode) ? 'replace' : mode);

/** Makes an operation and the ones before it a part of what the layer has drawn. The map stays as it is. */
function applyLayerOp(id) {
  const layer = layerForOps(layerOfOp(id)?.id);
  if (!layer) return;
  const reason = applyOpBlock(id);
  if (reason) {
    showBlock(null, {reason});
    return;
  }
  const at = layer.mods.findIndex((op) => op.id === id);
  const applied = layer.mods.filter((op, k) => k <= at && !op.isHidden);
  const mods = layer.mods.filter((op) => !applied.includes(op));
  if (isOpsLayer(layer)) applyOpsLayer(layer, applied, mods);
  else applyInside(layer, applied, mods);
  toast('Операция применена навсегда: теперь это нарисованные высоты. Вернуть — Ctrl+Z');
}
const APPLIED_NAME = 'Операция применена навсегда';
function applyInside(layer, applied, mods) {
  const {mods: old, ...fields} = layer;
  const next = {...fields, mode: bakedMode(layer), ...(mods.length && {mods})};
  changeTerrain((doc) => {
    const places = layerPlaces(doc, layer);
    const baked = tilePlaces(doc, layer.id).map((index) => [
      index,
      bakedContent(doc, layer, applied, index),
    ]);
    for (const [index, content] of baked)
      doc.terrainTiles.set(terrainKey(layer.id, index), content);
    for (const op of applied) dropTiles(doc, op.id);
    doc.terrainLayers = replaceIn(doc.terrainLayers, layer, next);
    return {kinds: ['height'], places};
  }, APPLIED_NAME);
}
/** The sum becomes a layer that adds heights, under the operations that are left. */
function applyOpsLayer(layer, applied, mods) {
  const {mods: old, ...fields} = layer;
  const name = `${layer.name.slice(0, MAX_STRUCTURE_NAME - 14)} (${tr('применено')})`;
  const drawn = {...fields, mode: 'add', ...(mods.length && {id: newTerrainId(), name})};
  changeTerrain((doc) => {
    const places = layerPlaces(doc, layer);
    for (const index of new Set(applied.flatMap((op) => tilePlaces(doc, op.id))))
      doc.terrainTiles.set(terrainKey(drawn.id, index), sumOfRises(doc, applied, index));
    for (const op of applied) dropTiles(doc, op.id);
    const at = doc.terrainLayers.indexOf(layer);
    const left = mods.length ? [drawn, {...layer, mods}] : [drawn];
    doc.terrainLayers = doc.terrainLayers.toSpliced(at, 1, ...left);
    return {kinds: ['height'], places};
  }, APPLIED_NAME);
}

/* ---------- what depends on what ---------- */

/**
 * The layers of heights and the masks that follow the map, the lowest first, each with what it is made from.
 * @returns {{id: string, name: string, isMask: boolean, isWaiting: boolean, from: {name: string, isUser: boolean}[]}[]}
 */
function terrainDependencies(doc = active) {
  const ground = {name: 'Основа', isUser: false};
  const rows = [];
  const under = [ground];
  const nameOf = (id) => ({name: terrainMaskById(id, doc)?.name || '', isUser: true});
  const maskRows = (index) => {
    for (const mask of doc.terrainMasks)
      if (mask.isAuto && lowestUserOf(doc, mask) === index)
        rows.push({
          ...{id: mask.id, name: mask.name, isMask: true, isWaiting: isMaskStale(mask)},
          from: [...under],
        });
  };
  doc.terrainLayers.forEach((layer, index) => {
    if (layer.kind !== 'height') return;
    maskRows(index);
    const masks = [...new Set([layer.mask, ...opsOf(layer).map(({mask}) => mask)])].filter(Boolean);
    if (opsOf(layer).length || masks.length)
      rows.push({
        ...{id: layer.id, name: layer.name, isMask: false},
        isWaiting: opsOf(layer).some((op) => !op.isHidden && isOpWaiting(op)),
        from: [...(opsOf(layer).length ? under : []), ...masks.map(nameOf)],
      });
    if (!layer.isHidden) under.push({name: layer.name, isUser: true});
  });
  maskRows(Infinity);
  return rows;
}
