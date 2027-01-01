/* ================= Terrain layers in files, versions and the history ================= */
// A file holds heights in half metres like its ground. The layers are opened only when they give the finished map that
// stands beside them: a damaged part never changes the map, the layers are then left out as a whole and the person is told.

const EMPTY_HALF = -32768; // a cell that a height layer leaves alone
const MAX_TILES_READ = 200000;

/** @returns {Array} the tiles for a file: [owner:place, 1 for heights, base64] */
const packTerrainTiles = (tiles) =>
  [...tiles].map(([key, tile]) => [key, tile ? terrainKindMark(tile) : 0, packTile(tile)]);
const terrainKindMark = (tile) => (tile instanceof Float32Array ? 1 : 0);

function packTile(tile) {
  if (!tile) return null;
  if (!(tile instanceof Float32Array)) return b64(tile);
  const halves = new Int16Array(TILE_CELLS);
  for (let cell = 0; cell < TILE_CELLS; cell++) {
    const value = tile[cell];
    halves[cell] = value !== value ? EMPTY_HALF : clamp(Math.round(value * 2), -32767, 32767);
  }
  return b64(bytesOf(halves));
}

/** @param {(amount: number) => void} spendOn counts what has been read */
function unpackTile(mark, raw, spendOn) {
  if (raw === null) return null;
  if (typeof raw !== 'string') {
    const isGood =
      (raw instanceof Float32Array || raw instanceof Uint8Array) && raw.length === TILE_CELLS;
    mustBe(isGood, 'a tile of a layer');
    spendOn(raw.byteLength);
    return raw;
  }
  spendOn(raw.length);
  const bytes = unb64(raw);
  mustBe(bytes.length === TILE_CELLS * (mark ? 2 : 1), 'a tile of a layer');
  if (!mark) return new Uint8Array(bytes);
  const halves = new Int16Array(new Uint8Array(bytes).buffer);
  return Float32Array.from(halves, (half) => (half === EMPTY_HALF ? NaN : half / 2));
}

/**
 * @param {Map|Array|undefined} raw as the browser keeps the tiles, or as a file does
 * @returns {Map<string, ?(Float32Array|Uint8Array)>} throws when anything is wrong
 */
function readTerrainTiles(raw, n, spendOn = () => {}) {
  const entries = raw instanceof Map ? [...raw].map(([key, tile]) => [key, 0, tile]) : (raw ?? []);
  mustBe(Array.isArray(entries) && entries.length <= MAX_TILES_READ, 'the tiles of the layers');
  const tiles = new Map();
  for (const entry of entries) {
    mustBe(Array.isArray(entry) && typeof entry[0] === 'string', 'a tile of a layer');
    const [key, mark, data] = entry;
    const isPlaced =
      /^[a-z0-9-]{1,40}:\d{1,5}$/i.test(key) && indexOfKey(key) < tilesPerSide(n) ** 2;
    mustBe(isPlaced && !tiles.has(key), 'the place of a tile of a layer');
    tiles.set(key, unpackTile(mark, data ?? null, spendOn));
  }
  return tiles;
}

/** What kind of numbers every owner of tiles has. @returns {Map<string, 'height'|'biome'|'rise'|'mask'>} */
const tileOwners = (doc) =>
  new Map([
    ...Object.entries(GROUND_OWNERS).map(([kind, owner]) => [owner, kind]),
    ...doc.terrainLayers.map(({id, kind}) => [id, kind]),
    ...doc.terrainLayers.flatMap((layer) => opsOf(layer).map(({id}) => [id, 'rise'])),
    ...doc.terrainMasks.map(({id}) => [id, 'mask']),
  ]);

const TILE_TESTS = {
  height: (tile) =>
    tile instanceof Float32Array &&
    tile.every((value) => value !== value || Math.abs(value) <= MAX_LAYER_METRES + 1),
  rise: (tile) =>
    tile instanceof Float32Array && tile.every((value) => Math.abs(value) <= MAX_LAYER_METRES + 1), // NaN is not below it
  biome: (tile) =>
    tile instanceof Uint8Array &&
    tile.every((value) => value < BIOMES.length || value === NO_BIOME),
  mask: (tile) => tile instanceof Uint8Array,
};

function checkTerrain(doc) {
  const owners = tileOwners(doc);
  const ops = doc.terrainLayers.flatMap(opsOf);
  const ids = [...doc.terrainLayers, ...doc.terrainMasks, ...ops].map(({id}) => id);
  mustBe(new Set(ids).size === ids.length, 'the ids of the layers');
  for (const {mask} of [...doc.terrainLayers, ...ops])
    mustBe(!mask || owners.get(mask) === 'mask', 'the mask of a layer');
  for (const [key, tile] of doc.terrainTiles) {
    const owner = ownerOfKey(key);
    mustBe(!!TILE_TESTS[owners.get(owner)]?.(tile), 'a tile of a layer');
    const kind = owners.get(owner) === 'rise' ? 'height' : owners.get(owner);
    if (kind === 'mask') continue;
    if (owner === GROUND_OWNERS[kind])
      mustBe(!tile.some(isLayerCellEmpty), 'the ground of a layer');
    else
      mustBe(doc.terrainTiles.has(terrainKey(GROUND_OWNERS[kind], indexOfKey(key))), 'no ground');
  }
}

/** The layers have to give the map beside them; half metres of a file may differ by their rounding. */
function checkFinishedMap(doc) {
  const parts = layersOfKind('height', doc).flatMap(layerOwners);
  const tolerance = 0.25 * (parts.length + 2) + 0.01;
  for (const kind of TERRAIN_KINDS) {
    const limit = kind === 'height' ? tolerance : 0;
    for (const index of tilePlaces(doc, GROUND_OWNERS[kind])) {
      const corner = tileCorner(index, doc.N);
      const stored = copyTile(doc[GROUND_FIELDS[kind]], doc.N, corner);
      const finished = composedTile(doc, kind, index);
      const [width, height] = corner.map((at) => Math.min(TILE_SIDE, doc.N - at));
      const isSame = finished.every((value, cell) => {
        const isBeside = cell % TILE_SIDE >= width || cell >= height * TILE_SIDE;
        return isBeside || Math.abs(value - stored[cell]) <= limit;
      });
      mustBe(isSame, 'the layers do not give the finished map');
    }
  }
}

/** @type {WeakSet<object>} documents whose layers could not be opened; told once */
const lostTerrain = new WeakSet();

const bareTerrain = () => ({
  ...{terrainLayers: [], terrainMasks: [], terrainTiles: new Map()},
  terrainActive: {height: '', biome: '', mask: ''},
});

/**
 * The layers of a document that is being opened. All of them or none: the finished map stays in any case.
 * @param {object} doc its lists of layers and masks have been read already
 * @param {object} raw what it was made of
 */
function readTerrain(doc, {terrainTiles, terrainActive, terrainLayers, terrainMasks}) {
  const chosen = asObject(terrainActive);
  try {
    const isWhole =
      doc.terrainLayers.length === (terrainLayers?.length || 0) &&
      doc.terrainMasks.length === (terrainMasks?.length || 0);
    mustBe(isWhole, 'a record of a layer');
    doc.terrainTiles = readTerrainTiles(terrainTiles, doc.N);
    checkTerrain(doc);
    checkFinishedMap(doc);
    for (const kind of TERRAIN_KINDS)
      for (const index of tilePlaces(doc, GROUND_OWNERS[kind])) {
        const values = composedTile(doc, kind, index);
        swapTile(doc[GROUND_FIELDS[kind]], doc.N, tileCorner(index, doc.N), values);
      }
  } catch (error) {
    console.warn(error);
    Object.assign(doc, bareTerrain());
    lostTerrain.add(doc);
  }
  const pick = (key, list) => (list.some(({id}) => id === chosen[key]) ? chosen[key] : '');
  doc.terrainActive = {
    height: pick(
      'height',
      layersOfKind('height', doc).filter((layer) => !isOpsLayer(layer)),
    ),
    biome: pick('biome', layersOfKind('biome', doc)),
    mask: pick('mask', doc.terrainMasks),
  };
  return doc;
}

/** @returns {string} empty when the layers of every document have been opened */
function lostTerrainText() {
  const lost = projectDocs().filter((doc) => lostTerrain.delete(doc));
  return lost.length
    ? 'Слои рельефа повреждены и не открыты. Готовая карта на месте, все высоты и биомы целы'
    : '';
}

/* ---------- steps ---------- */

/** Every tile that differs between two moments, as it was before; null for one that was not there. */
function terrainPatch(before, now) {
  const patch = new Map();
  for (const [key, tile] of now)
    if (before.get(key) !== tile) patch.set(key, before.get(key) || null);
  for (const [key, tile] of before) if (!now.has(key)) patch.set(key, tile);
  return patch;
}
function swapTerrain(doc, patch) {
  for (const [key, tile] of patch) {
    patch.set(key, doc.terrainTiles.get(key) || null);
    if (tile) doc.terrainTiles.set(key, tile);
    else doc.terrainTiles.delete(key);
  }
}
const terrainPatchBytes = (patch) =>
  [...patch.values()].reduce((sum, tile) => sum + (tile?.byteLength || 0), 0);

/** Whether a step has changed the layers: its heights alone do not say what to put back. */
const touchesTerrain = ({patch, ops}) =>
  patch.terrain.size > 0 ||
  ops.some(({field}) => field === 'terrainLayers' || field === 'terrainMasks');

/** The keys of a document in a project file; a map without layers and masks says nothing of them. */
const terrainOfFile = (doc) =>
  doc.terrainLayers.length || doc.terrainMasks.length
    ? {
        terrainLayers: doc.terrainLayers,
        terrainMasks: doc.terrainMasks,
        terrainTiles: packTerrainTiles(tilesToSave(doc)),
        terrainActive: doc.terrainActive,
      }
    : {};
