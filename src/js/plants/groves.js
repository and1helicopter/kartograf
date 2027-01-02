/* ================= Groves: a zone of plants with rules, edits by hand and other contents ================= */
// Everything here is optional in a record of `vegZones`. A zone without `placement` and `edits` gives exactly the plants
// that it gave before. The plants themselves are never written down: only what a person has changed among them.

/**
 * @typedef {object} GroveRules `placement` of a zone; lengths in metres
 * @property {number} [seed] another one gives other plants
 * @property {number} [spacing] least distance between trees
 * @property {number} [clump] 0: even, 1: in tight groups
 * @property {number} [setback] free strip along the outline
 * @property {number} [fade] width over which the density grows from the outline inwards
 * @property {number} [heightFrom] @property {number} [heightTo] above the sea
 * @property {number} [slopeTo] degrees
 * @property {number} [turn] @property {number} [turnSpread] degrees
 * @property {number[][][]} [exclude] outlines where nothing grows
 * @property {{model?: string, component?: string, perHa: number, spread: number}} [fill] stones or a series among the plants
 *
 * @typedef {{x: number, y: number, key?: string, seed?: number}} GroveHole a plant that is taken away
 * @typedef {{x: number, y: number, turn: number, size: number, kind: number|'fill'}} GrovePlant one put by hand
 * @typedef {{removed: GroveHole[], added: GrovePlant[], glades: number[][][]}} GroveEdits
 */

const GROVE_NUMBERS = {
  seed: {least: 0, most: 1e6, usual: 0},
  spacing: {least: 0, most: 40, usual: 0, name: 'Между деревьями не ближе, м'},
  clump: {least: 0, most: 1, usual: null, name: 'Группами, %', factor: 100},
  setback: {least: 0, most: 500, usual: 0, name: 'Отступ от границы, м'},
  fade: {least: 0, most: 1000, usual: 0, name: 'Редеет к краю на, м'},
  heightFrom: {least: -H_MAX, most: H_MAX, usual: null, name: 'Не ниже над морем, м'},
  heightTo: {least: -H_MAX, most: H_MAX, usual: null, name: 'Не выше над морем, м'},
  slopeTo: {least: 1, most: 89, usual: null, name: 'Склон не круче, °'},
  turn: {least: 0, most: 360, usual: 0, name: 'Поворот, °'},
  turnSpread: {least: 0, most: 180, usual: 180, name: 'Разброс поворота, °'},
};
const MAX_GROVE_EDITS = 5000;
const MAX_GROVE_RINGS = 200;
const MOST_FILLED = 400; // stones or instances of a series in one zone
const HOLE_REACH_M = 1.5;
const GROVE_PLANTS = 15; // kinds with their variants

const isGrovePlace = (at) => isPlainRecord(at) && Number.isFinite(at.x) && Number.isFinite(at.y);
const readRings = (raw) => (Array.isArray(raw) ? raw.filter(isRing).slice(0, MAX_GROVE_RINGS) : []);

/** @returns {?object} the good fields of `placement` */
function readGroveRules(raw) {
  if (!isPlainRecord(raw)) return null;
  const rules = {};
  for (const [key, {least, most}] of Object.entries(GROVE_NUMBERS))
    if (isNumberIn(raw[key], least, most)) rules[key] = raw[key];
  const exclude = readRings(raw.exclude);
  if (exclude.length) rules.exclude = exclude;
  const {fill} = raw;
  if (isPlainRecord(fill) && isNumberIn(fill.perHa, 0, 400)) {
    const isKnown = Object.hasOwn(MODELS, fill.model) || isStructureId(fill.component);
    if (isKnown)
      rules.fill = {...fill, spread: isNumberIn(fill.spread, 0, 0.9) ? fill.spread : 0.3};
  }
  return rules;
}
/** @returns {GroveEdits} */
function readGroveEdits(raw) {
  const {removed, added, glades} = isPlainRecord(raw) ? raw : {};
  const list = (value, isGood) =>
    Array.isArray(value) ? value.filter(isGood).slice(0, MAX_GROVE_EDITS) : [];
  const isPlant = (one) =>
    isGrovePlace(one) &&
    Number.isFinite(one.turn) &&
    isNumberIn(one.size, 0.05, 20) &&
    (one.kind === 'fill' ||
      (Number.isInteger(one.kind) && one.kind >= 0 && one.kind < GROVE_PLANTS));
  return {
    removed: list(removed, isGrovePlace),
    added: list(added, isPlant),
    glades: readRings(glades),
  };
}

const noEdits = {removed: [], added: [], glades: []};
const groveCache = new WeakMap(); // zone → its plan; the fields are replaced by every edit, so they can be compared
/**
 * What a zone asks for besides its density, null when there is nothing.
 * @returns {?{zone: object, rules: GroveRules, edits: GroveEdits, keys: Set<string>, seed: number}}
 */
function groveOf(zone) {
  const {placement, edits} = zone;
  if (!placement && !edits) return null;
  const known = groveCache.get(zone);
  if (known?.placement === placement && known.raw === edits) return known.plan;
  const rules = readGroveRules(placement) || {};
  const plan = {zone, rules, edits: edits ? readGroveEdits(edits) : noEdits, seed: rules.seed || 0};
  plan.keys = new Set(
    plan.edits.removed.filter((hole) => (hole.seed || 0) === plan.seed).map(({key}) => key),
  );
  groveCache.set(zone, {placement, raw: edits, plan});
  return plan;
}

const plantKey = ({column, row, layer, isShrub}) =>
  `${column}.${row}.${layer}${isShrub ? 's' : ''}`;
const seedSalt = (seed) => (seed ? 1000 + (seed % 1e6) * 7 : 0);

/** How thick the plants stand at a place, times the density of the zone. @param {number[]} at metres */
function groveThickness({rules, zone, edits}, [x, z], patch) {
  const [mx, my] = [toMapPx(x), toMapPx(z)];
  const isIn = (ring) => pointInPoly(mx, my, ring);
  if (edits.glades.some(isIn) || rules.exclude?.some(isIn)) return 0;
  const {setback = 0, fade = 0, clump} = rules;
  let share = clump === undefined ? null : Math.max(0, 1 + clump * 5 * (patch - 0.5));
  if (setback || fade) {
    const edge = distToPolyEdge(mx, my, zone.pts) * mppNow();
    if (edge < setback) return 0;
    if (fade) share = (share ?? usualClumps(patch)) * smooth(clamp((edge - setback) / fade, 0, 1));
  }
  return share ?? usualClumps(patch);
}
const usualClumps = (patch) => 2 - CLUMPS_MOST + 2 * (CLUMPS_MOST - 1) * patch;

/** Whether the height and the slope of the ground suit the rules. */
function isGroveGround({rules}, height, slopeAt) {
  const {heightFrom, heightTo, slopeTo} = rules;
  const above = height - seaLevel();
  if (heightFrom !== undefined && above < heightFrom) return false;
  if (heightTo !== undefined && above > heightTo) return false;
  return slopeTo === undefined || slopeAt() <= slopeTo;
}
function isPlantRemoved({edits, keys, seed}, spot) {
  if (!edits.removed.length) return false;
  if (keys.has(plantKey(spot))) return true;
  const [mx, my] = [toMapPx(spot.x), toMapPx(spot.z)];
  const reach = HOLE_REACH_M / mppNow();
  return edits.removed.some(
    (hole) =>
      (!hole.key || (hole.seed || 0) !== seed) && Math.hypot(hole.x - mx, hole.y - my) < reach,
  );
}

/** A tree gives way to a stronger one that stands nearer than the least distance. */
function isCrowdedOut(grove, {x, z, column, row, layer, isShrub}, perHa) {
  const {spacing = 0} = grove.rules;
  if (!spacing || isShrub) return false;
  const salt = seedSalt(grove.seed);
  const strength = (c, r, l) => cellDice(c, r, l * 10 + salt + 7)[0];
  const own = strength(column, row, layer);
  const reach = Math.ceil(spacing / TREE_CELL_M) + 1;
  const layers = treeLayers();
  const wanted = (perHa * TREE_CELL_M ** 2) / 1e4;
  for (let r = row - reach; r <= row + reach; r++)
    for (let c = column - reach; c <= column + reach; c++)
      for (let l = 0; l < layers; l++) {
        if (r === row && c === column && l === layer) continue;
        const [a, b] = cellDice(c, r, l * 10);
        const away = Math.hypot((c + a) * TREE_CELL_M - x, (r + b) * TREE_CELL_M - z);
        if (away >= spacing || strength(c, r, l) <= own) continue;
        if (cellDice(c, r, l * 10 + 1 + salt)[1] < wanted * CLUMPS_MOST - l) return true;
      }
  return false;
}

/** Plants put by hand that stand in a plot of the 3D view. @param {(plant: number[], one: object) => void} put */
function addedPlants({x0, z0, side, heightAt, zones}, put) {
  for (const zone of zones) {
    const grove = groveOf(zone);
    for (const one of grove?.edits.added || []) {
      if (one.kind === 'fill') continue;
      const [x, z] = [fromMapPx(one.x), fromMapPx(one.y)];
      if (x < x0 || z < z0 || x >= x0 + side || z >= z0 + side) continue;
      put([x, heightAt(one.x, one.y), z, (one.turn * Math.PI) / 180, one.size, one.kind, 0, 0.5], {
        zone,
        added: one,
      });
    }
  }
}

/* ---------- stones and series among the plants ---------- */

const fillCache = new WeakMap();
/**
 * What fills a zone besides plants, as records like those of placed objects. They belong to the zone.
 * @param {?Float32Array} [levels] the water of the lakes that count; those of the open map are remembered
 */
function filledRecords(zone, levels = lakeLvl) {
  const grove = groveOf(zone);
  if (!grove) return [];
  const {fill} = grove.rules;
  const hasAdded = grove.edits.added.some(({kind}) => kind === 'fill');
  if (!fill || (!fill.perHa && !hasAdded)) return [];
  const series = fill.component ? componentById(fill.component) : null;
  if (fill.component && !series) return [];
  const key = JSON.stringify([
    zone.placement,
    zone.edits,
    zone.pts,
    editVer,
    mppNow(),
    series?.version,
  ]);
  const isOfMap = levels === lakeLvl;
  const known = fillCache.get(zone);
  if (isOfMap && known?.key === key) return known.records;
  const what = series
    ? {component: series.id, version: series.version}
    : {model: fill.model, size: MODELS[fill.model].size};
  const axis = series ? 'upright' : MODELS[fill.model].axis;
  const records = [...fillPlaces(grove, fill, levels), ...addedFill(grove)].map(
    ({spot, ...place}) => ({
      ...{...what, ...place, axis, isOnSurface: true, lift: 0, name: zone.name, zone, spot},
    }),
  );
  if (isOfMap) fillCache.set(zone, {key, records});
  return records;
}
const addedFill = ({edits}) =>
  edits.added
    .filter(({kind}) => kind === 'fill')
    .map((one) => ({x: one.x, y: one.y, turn: one.turn, scale: one.size, spot: {added: one}}));

function* fillCells(zone, side) {
  const {x0, y0, x1, y1} = townBounds(zone.pts);
  const cell = (px) => Math.floor(fromMapPx(px) / side);
  for (let row = cell(y0); row <= cell(y1); row++)
    for (let column = cell(x0); column <= cell(x1); column++) yield {column, row};
}
function fillPlaces(grove, {perHa, spread}, levels) {
  const {zone, rules, seed} = grove;
  if (!perHa) return [];
  const side = Math.max(3, Math.sqrt(1e4 / perHa), (rules.spacing || 0) * 1.4);
  const salt = 400 + seedSalt(seed);
  const places = [];
  for (const {column, row} of fillCells(zone, side)) {
    if (places.length >= MOST_FILLED) break;
    const [a, b] = cellDice(column, row, salt);
    const [turn, size] = cellDice(column, row, salt + 1);
    const [luck] = cellDice(column, row, salt + 2);
    const spot = {
      x: (column + 0.15 + a * 0.7) * side,
      z: (row + 0.15 + b * 0.7) * side,
      column,
      row,
    };
    Object.assign(spot, {layer: 9, isShrub: false});
    const [mx, my] = [toMapPx(spot.x), toMapPx(spot.z)];
    if (!isWithinMap(mx, my) || !isInArea(mx, my, zone)) continue;
    const thick = groveThickness(grove, [spot.x, spot.z], patchiness(spot.x, spot.z, 33, 9));
    if (luck >= thick || isPlantRemoved(grove, spot)) continue;
    const height = mapGroundAt(mx, my);
    if (isUnderWater(mx, my, height, levels)) continue;
    const slope = () => groundTilt(spot.x, spot.z, height, mapGroundAt);
    if (!isGroveGround(grove, height, slope)) continue;
    places.push({
      ...{x: mx, y: my, turn: groveTurn(rules, turn), scale: 1 + (size * 2 - 1) * spread, spot},
    });
  }
  return places;
}
const groveTurn = ({turn = 0, turnSpread = 180}, dice) => turn + (dice * 2 - 1) * turnSpread;
/** Everything that fills the zones of a view. */
const allFilled = (viewId) =>
  shownRecords('vegZones', viewId).flatMap((zone) => filledRecords(zone));

/* ---------- a zone on another map ---------- */

/** The places inside the rules and the edits go along with the outline; the cells of the generator are others there. */
function movedGrove(zone, move) {
  const rings = (list) => list.map((ring) => ring.map(move));
  const places = (list) =>
    list.map(({key: _, seed: __, ...one}) => {
      const [x, y] = move([one.x, one.y]);
      return {...one, x, y};
    });
  const next = {...zone};
  if (zone.placement?.exclude)
    next.placement = {...zone.placement, exclude: rings(readRings(zone.placement.exclude))};
  if (zone.edits) {
    const {removed, added, glades} = readGroveEdits(zone.edits);
    next.edits = {removed: places(removed), added: places(added), glades: rings(glades)};
  }
  return next;
}
const groveEditCount = (zone) => {
  const {removed, added, glades} = groveOf(zone)?.edits || noEdits;
  return removed.length + added.length + glades.length;
};
