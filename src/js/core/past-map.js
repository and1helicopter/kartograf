/* ================= An earlier map beside the open one: a step of the history or a version, only to be looked at ================= */
// The earlier map is a document of its own. Its lists and heights are copies, so nothing that reads it can reach the
// history, and nobody travels there.

const HEIGHT_TOLERANCE = 0.5; // metres: files and versions keep heights in half metres

/** @param {Float32Array|Uint8Array} target @param {Float32Array|Uint8Array} tile it belongs to the history and stays */
function putTile(target, tile, n, [x0, y0]) {
  const width = Math.min(TILE_SIDE, n - x0);
  const height = Math.min(TILE_SIDE, n - y0);
  for (let y = 0; y < height; y++) {
    const from = y * TILE_SIDE;
    target.set(tile.subarray(from, from + width), (y0 + y) * n + x0);
  }
}

/** The map at a step of its own history, without going there. @returns {object} a document */
function docAtStep(doc, step) {
  const {tiles, objects, style} = stateAt(doc, step);
  const elevAt = doc.elev.slice();
  const biomeAt = doc.biome.slice();
  for (const [index, tile] of tiles) {
    const corner = tileCorner(index, doc.N);
    if (tile.elev) putTile(elevAt, tile.elev, doc.N, corner);
    if (tile.biome) putTile(biomeAt, tile.biome, doc.N, corner);
  }
  const fields = Object.entries(objects).map(([field, text]) => [
    field,
    text === undefined ? undefined : JSON.parse(text),
  ]);
  const past = {...doc, ...Object.fromEntries(fields), elev: elevAt, biome: biomeAt};
  return Object.assign(past, {hasOtherStyle: isOtherStyle(style)});
}

/** What a style says about the look; its name alone changes no picture. */
const styleLookText = (style) => JSON.stringify({...styleDiff(style), id: '', name: ''});
/** @param {?object} style as documents and steps keep it; without one the map has never had its own @returns {boolean} */
const isOtherStyle = (style) =>
  !!style && styleLookText(styleResolve(style)) !== styleLookText(committedStyle());

/** The spots of moisture that the climate of a map has from its seed: made aside, those of the open map stay. */
function moistureOf({N: n, seed}) {
  const noise = fieldNoise(seed);
  const scale = MOISTURE_SCALE / n;
  const spots = new Float32Array(n * n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) spots[y * n + x] = moistureAt(noise, x, y, scale);
  return spots;
}

/**
 * @typedef {object} MapDifference what the earlier map has against the open one
 * @property {number} higher @property {number} lower @property {number} biomes numbers of cells
 * @property {number} most the greatest difference of heights, metres
 * @property {HTMLCanvasElement} canvas the cells that differ, coloured
 * @property {RecordOp[]} ops what would turn the objects of the open map into the earlier ones
 */
const DIFFERENCE_COLOURS = {higher: '#e0572f', lower: '#2f6fe0', biomes: '#9a5fd0'};
const DIFFERENCE_ALPHA = 150; // of 255

/** @returns {MapDifference} */
function differenceFrom(doc, past) {
  const {N: n} = doc;
  const scale = Math.max(1, Math.ceil(n / MARKS_SIDE));
  const side = Math.ceil(n / scale);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  const image = new ImageData(side, side);
  const counts = {higher: 0, lower: 0, biomes: 0};
  const rgb = Object.fromEntries(
    Object.entries(DIFFERENCE_COLOURS).map(([kind, colour]) => [kind, hex(colour)]),
  );
  let most = 0;
  for (let i = 0; i < doc.elev.length; i++) {
    const rise = past.elev[i] - doc.elev[i];
    const isOther = past.biome[i] !== doc.biome[i];
    const isMoved = Math.abs(rise) > HEIGHT_TOLERANCE;
    if (!isMoved && !isOther) continue;
    if (isOther) counts.biomes++;
    let kind = 'biomes';
    if (isMoved) {
      kind = rise > 0 ? 'higher' : 'lower';
      counts[kind]++;
      most = Math.max(most, Math.abs(rise));
    }
    const o = 4 * (Math.floor(Math.floor(i / n) / scale) * side + Math.floor((i % n) / scale));
    image.data.set(rgb[kind], o);
    image.data[o + 3] = DIFFERENCE_ALPHA;
  }
  canvas.getContext('2d').putImageData(image, 0, 0);
  return {...counts, most, canvas, ops: opsBetween(fieldTexts(doc), fieldTexts(past))};
}

/* ---------- drawing it ---------- */

/**
 * Runs a synchronous drawing as if the earlier map were open, on another canvas. Everything is put back, whatever
 * happens; the drawing must change nothing but the canvas and the caches that are put aside here.
 * @param {{doc: object, moisture: ?Float32Array, lakeLevels: ?Float32Array, contours: Map, analyses: Map}} past
 *   `moisture`: null for the one of the open map
 */
function withPastMap(past, context, paint) {
  const {doc} = past;
  const kept = {elev, biome, rivers, roads, pois, cliffs, canyons, plots, zones, lakes, lakeLvl};
  const others = {vegZones, vegBiome, towns, bioIdx, moist, active, ctx, selectedPoi, hlObj};
  const caches = {ctCache, analysesMade, shownLakes};
  const {pictures} = madeAnalyses;
  const keptMeta = {...meta};
  try {
    ({elev, biome, rivers, roads, pois, cliffs, canyons, plots, zones, lakes} = doc);
    ({vegZones, vegBiome, towns} = doc);
    Object.assign(meta, {km: doc.km, latN: doc.latN, latS: doc.latS, seed: doc.seed});
    meta.blend = readBlend(doc.blend, doc.kind);
    lakeLvl = past.lakeLevels;
    bioIdx = past.biomes;
    moist = past.moisture || moist;
    ctCache = past.contours;
    madeAnalyses.pictures = past.analyses;
    active = doc;
    ctx = context;
    selectedPoi = -1;
    hlObj = null;
    return paint();
  } finally {
    ({elev, biome, rivers, roads, pois, cliffs, canyons, plots, zones, lakes, lakeLvl} = kept);
    ({vegZones, vegBiome, towns, bioIdx, moist, active, ctx, selectedPoi, hlObj} = others);
    ({ctCache, analysesMade, shownLakes} = caches);
    madeAnalyses.pictures = pictures;
    Object.assign(meta, keptMeta);
  }
}
