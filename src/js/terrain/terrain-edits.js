/* ================= Terrain layers: what a person does with them, each as one step of undo ================= */
// The guards come first: a view for looking only, a task that has the heights, a stroke that has not ended. The choice of
// the active layer is no edit: it is stored with the map but makes no step.

/** Whether the layers can be changed now; says why when they cannot. */
function mayChangeTerrain() {
  if (stroke || !mayEdit()) return false;
  const block = heightsBlock();
  if (block) showBlock(null, block);
  return !block;
}

/** The map is another one: draws it in both views and keeps it. */
function terrainChanged(places) {
  if (places.length) {
    redrawTiles(places);
    if (isSceneShown()) build3D(true);
    need3D = true;
  }
  absorbedVersion = editVer;
  updUndo();
  renderToolBody();
  scheduleSave();
  renderTerrainSoon();
}

/**
 * Runs a change of the lists or the tiles as one step.
 * @param {(doc: object) => object} work gives `composeTerrain` what to do, and in `staleFrom` what `markStale` has to mark
 */
function changeTerrain(work, name = '') {
  pushUndo(name ? {name} : undefined);
  const scope = work(active) || {};
  if (scope.staleFrom) markStale(active, scope.staleFrom);
  terrainChanged(composeTerrain(active, scope));
}

function setActiveTerrain(key, id) {
  if (active.terrainActive[key] === id) return;
  active.terrainActive = {...active.terrainActive, [key]: id};
  hideBlock();
  renderToolBody();
  needsDraw = true;
  scheduleSave(false);
  renderTerrainSoon();
}

const newTerrainId = () => Math.random().toString(36).slice(2, 12);
/** «Слой высот 3»: a number that no other name has. */
function freeTerrainName(base, list) {
  const names = new Set(list.map(({name}) => name));
  let number = list.length + 1;
  while (names.has(`${base} ${number}`)) number++;
  return `${base} ${number}`;
}
const replaceIn = (list, old, next) => list.map((one) => (one === old ? next : one));
/** A record that is absent from the map by now is not changed: an undo may have taken it away under an open menu. */
function isLivingLayer(layer) {
  takeOpenEdits(); // an edit that is taken only now may replace the record
  return active.terrainLayers.includes(layer);
}
/** Whether one more layer fits; says why when it does not. */
function hasLayerRoom() {
  if (active.terrainLayers.length < MAX_TERRAIN_LAYERS) return true;
  showBlock(null, {reason: `Слоёв рельефа не больше ${MAX_TERRAIN_LAYERS}`});
  return false;
}

/* ---------- layers ---------- */

const LAYER_BASE_NAMES = {height: 'Слой высот', biome: 'Слой биомов'};
function addTerrainLayer(kind) {
  if (!mayChangeTerrain() || !hasLayerRoom()) return null;
  const layer = {
    id: newTerrainId(),
    name: freeTerrainName(tr(LAYER_BASE_NAMES[kind]), layersOfKind(kind)),
    ...{kind, mode: kind === 'height' ? 'add' : 'replace', opacity: 1},
  };
  changeTerrain((doc) => {
    doc.terrainLayers = [...doc.terrainLayers, layer];
    return {kinds: []};
  });
  setActiveTerrain(kind, layer.id);
  return layer;
}

const isOnlyLook = (changes) =>
  Object.keys(changes).every((key) => ['name', 'isLocked'].includes(key));
/** @param {TerrainLayer} layer @param {Partial<TerrainLayer>} changes an empty value takes a field away */
function changeTerrainLayer(layer, changes) {
  if (!isLivingLayer(layer) || !mayChangeTerrain()) return;
  if (layer.isLocked && !('isLocked' in changes)) {
    showBlock(null, lockedLayerBlock(layer));
    return;
  }
  const next = {...layer, ...changes};
  for (const key of ['mask', 'isHidden', 'isLocked']) if (!next[key]) delete next[key];
  changeTerrain((doc) => {
    doc.terrainLayers = replaceIn(doc.terrainLayers, layer, next);
    if (isOnlyLook(changes)) return {kinds: []};
    const at = doc.terrainLayers.indexOf(next);
    return {
      ...{kinds: [layer.kind], places: layerPlaces(doc, layer)},
      staleFrom: layer.kind === 'height' && {at, mod: 'mode' in changes ? 0 : Infinity},
    };
  });
  hideBlock();
}
const lockedLayerBlock = (layer) => ({
  reason: `Слой рельефа «${layer.name}» заблокирован`,
  fixLabel: 'Снять блокировку',
  fix: () => changeTerrainLayer(layer, {isLocked: false}),
});

/** @returns {?TerrainLayer} the next layer of the same kind, upwards or downwards */
function layerBeside(layer, step) {
  const own = layersOfKind(layer.kind);
  return own[own.indexOf(layer) + step] || null;
}
function moveTerrainLayer(layer, step) {
  const other = layerBeside(layer, step);
  if (!isLivingLayer(layer) || !other || !mayChangeTerrain()) return;
  const locked = [layer, other].find(({isLocked}) => isLocked);
  if (locked) {
    showBlock(null, lockedLayerBlock(locked));
    return;
  }
  changeTerrain((doc) => {
    doc.terrainLayers = doc.terrainLayers.map((one) =>
      one === layer ? other : one === other ? layer : one,
    );
    const at = Math.min(...[layer, other].map((one) => doc.terrainLayers.indexOf(one)));
    return {
      ...{kinds: [layer.kind], places: layerPlaces(doc, layer)},
      staleFrom: layer.kind === 'height' && {at},
    };
  });
}

/** The copy stays out of the map at first: two equal layers of added heights would double a mountain. */
function duplicateTerrainLayer(layer) {
  if (!isLivingLayer(layer) || !mayChangeTerrain() || !hasLayerRoom()) return;
  const {isLocked, mods: old, ...fields} = layer;
  const mods = opsOf(layer).map((op) => ({...op, id: newTerrainId()}));
  const name = `${layer.name.slice(0, MAX_STRUCTURE_NAME - 8)} (${tr('копия')})`;
  const copy = {
    ...{...fields, id: newTerrainId(), name, isHidden: true},
    ...(mods.length && {mods}),
  };
  changeTerrain((doc) => {
    const at = doc.terrainLayers.indexOf(layer) + 1;
    doc.terrainLayers = doc.terrainLayers.toSpliced(at, 0, copy);
    const owners = layerOwners(copy);
    layerOwners(layer).forEach((owner, k) => {
      for (const index of tilePlaces(doc, owner))
        doc.terrainTiles.set(
          terrainKey(owners[k], index),
          doc.terrainTiles.get(terrainKey(owner, index)),
        );
    });
    return {kinds: []};
  });
  toast('Копия слоя готова. Она пока не входит в карту: включите её кнопкой с горой');
}

function dropTiles(doc, owner) {
  for (const index of tilePlaces(doc, owner)) doc.terrainTiles.delete(terrainKey(owner, index));
}

function deleteTerrainLayer(layer) {
  if (!isLivingLayer(layer) || !mayChangeTerrain()) return;
  if (layer.isLocked) {
    showBlock(null, lockedLayerBlock(layer));
    return;
  }
  changeTerrain((doc) => {
    const places = layerPlaces(doc, layer);
    const at = doc.terrainLayers.indexOf(layer);
    dropLayerTiles(doc, layer);
    doc.terrainLayers = doc.terrainLayers.filter((one) => one !== layer);
    return {kinds: [layer.kind], places, staleFrom: layer.kind === 'height' && {at}};
  });
  if (active.terrainActive[layer.kind] === layer.id) setActiveTerrain(layer.kind, '');
  toast('Слой рельефа удалён. Вернуть — Ctrl+Z');
}
function clearTerrainLayer(layer) {
  if (!isLivingLayer(layer) || !mayChangeTerrain()) return;
  if (layer.isLocked) {
    showBlock(null, lockedLayerBlock(layer));
    return;
  }
  changeTerrain((doc) => {
    const places = layerPlaces(doc, layer);
    dropLayerTiles(doc, layer);
    const at = doc.terrainLayers.indexOf(layer);
    return {kinds: [layer.kind], places, staleFrom: layer.kind === 'height' && {at}};
  }, 'Слой рельефа очищен');
}

/* ---------- merging ---------- */

const isAdding = ({kind, mode}) =>
  kind === 'height' && ['add', 'subtract', OPS_MODE].includes(mode);
/** @returns {string} why a layer cannot be joined with what is under it; empty when it can */
function mergeBlock(layer) {
  const below = layerBeside(layer, -1);
  if (layer.isHidden) return 'Слой не входит в карту. Сначала верните его';
  if (layer.isLocked || below?.isLocked) return 'Один из слоёв заблокирован';
  if (below?.isHidden) return 'Слой ниже не входит в карту';
  const layers = below ? [below, layer] : [layer];
  if (layers.some((one) => opsOf(one).some(({isHidden}) => isHidden)))
    return 'В слоях есть операции, которые не входят в карту. Верните их или удалите';
  return layers.map(unfinishedOps).find(Boolean) || '';
}

/** What two height layers that only add, subtract or hold operations give together, whatever lies under them. */
function joinedRise(doc, layers, index) {
  const values = emptyTile('height');
  for (const layer of layers) {
    const own = isOpsLayer(layer)
      ? emptyTile('height').fill(0)
      : doc.terrainTiles.get(terrainKey(layer.id, index));
    if (!own) continue;
    const rises = risesOf(doc, layer, index);
    const strengths = layerStrengths(doc, layer, index);
    const sign = layer.mode === 'subtract' ? -1 : 1;
    for (let cell = 0; cell < TILE_CELLS; cell++) {
      if (own[cell] !== own[cell] || !strengths[cell]) continue;
      let change = sign * own[cell];
      for (let k = 0; k < rises.length; k++) change += rises[k][cell];
      if (isOpsLayer(layer) && !change) continue;
      const before = values[cell] === values[cell] ? values[cell] : 0;
      const rise = before + strengths[cell] * change;
      values[cell] = clamp(rise, -MAX_LAYER_METRES, MAX_LAYER_METRES);
    }
  }
  return values;
}
/** The result of two layers over the present ground, only where one of them acts. */
function joinedResult(doc, layers, index) {
  const [{kind}] = layers;
  const values = emptyTile(kind);
  if (kind === 'biome') {
    for (const layer of layers) layOver(doc, layer, index, values);
    return values;
  }
  const result = composedTile(doc, kind, index, layers[0]);
  for (const layer of layers) layOver(doc, layer, index, result);
  for (const layer of layers) {
    const own = isOpsLayer(layer)
      ? sumOfRises(doc, opsOf(layer), index)
      : doc.terrainTiles.get(terrainKey(layer.id, index));
    if (!own) continue;
    const strengths = layerStrengths(doc, layer, index);
    for (let cell = 0; cell < TILE_CELLS; cell++)
      if (own[cell] === own[cell] && strengths[cell]) values[cell] = result[cell];
  }
  return values;
}

/** Joins a layer with the one under it, or the lowest one with the ground. The map stays as it is. */
function mergeTerrainLayer(layer) {
  if (!isLivingLayer(layer) || !mayChangeTerrain()) return;
  const reason = mergeBlock(layer);
  if (reason) {
    showBlock(null, {reason});
    return;
  }
  const below = layerBeside(layer, -1);
  changeTerrain((doc) => {
    const places = [layer, ...(below ? [below] : [])].flatMap((one) => layerPlaces(doc, one));
    if (below) joinInto(doc, below, layer);
    else
      for (const index of layerPlaces(doc, layer)) {
        const key = terrainKey(GROUND_OWNERS[layer.kind], index);
        const values = doc.terrainTiles.get(key).slice();
        layOver(doc, layer, index, values);
        doc.terrainTiles.set(key, values);
      }
    dropLayerTiles(doc, layer);
    doc.terrainLayers = doc.terrainLayers.filter((one) => one !== layer);
    return {kinds: [layer.kind], places};
  });
  if (active.terrainActive[layer.kind] === layer.id) setActiveTerrain(layer.kind, below?.id || '');
  toast(below ? 'Слои объединены' : 'Слой влит в основу');
}
function joinInto(doc, below, layer) {
  const layers = [below, layer];
  const isRise = layers.every(isAdding);
  const places = new Set(layers.flatMap((one) => layerPlaces(doc, one)));
  const joined = new Map();
  for (const index of places)
    joined.set(index, (isRise ? joinedRise : joinedResult)(doc, layers, index));
  for (const [index, values] of joined) doc.terrainTiles.set(terrainKey(below.id, index), values);
  for (const {id} of opsOf(below)) dropTiles(doc, id); // they are a part of the joined heights now
  const {mask, mods, ...fields} = below;
  const next = {...fields, mode: isRise ? 'add' : 'replace', opacity: 1};
  doc.terrainLayers = replaceIn(doc.terrainLayers, below, next);
}

/* ---------- another grid ---------- */

/** «Сетка ×2» makes another map of cells: the layers go into the ground, and the person is asked first. */
async function mayDropTerrainLayers() {
  if (!active.terrainLayers.length && !active.terrainMasks.length) return true;
  return askBox(
    'Слои рельефа сольются с картой',
    'Новая сетка готовится из готовой карты. Слои и маски этой карты исчезнут, высоты и биомы останутся. Отменить это нельзя.',
    'Продолжить',
  );
}
