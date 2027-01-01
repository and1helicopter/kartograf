/* ================= Appearance: local rules, and who decides how one thing looks ================= */
// A rule gives other values to a part of the map: to the ground of a place, or to the objects, borders, names and signs
// in it. The order is the same everywhere: the own value of an object, then the rules from the top of the list, then the
// style of the world. The flat map and 3D ask the same functions, so they cannot disagree.

/**
 * @typedef {object} RuleScope
 * @property {'map'|'area'|'biome'|'mask'|'type'} kind
 * @property {string} [id] uid of an area, id of a mask or `list:type` of objects
 * @property {number} [biome]
 * @typedef {object} LookRule
 * @property {string} id
 * @property {string} name
 * @property {boolean} isOn
 * @property {RuleScope} scope
 * @property {object} when conditions: see RULE_RANGES, and `biomes`, `prop`
 * @property {number} soft 0–1: how gradual the edge is
 * @property {Record<string, any>} values by path
 * @property {{id: string, name: string, values: Record<string, any>}} [preset] a linked look; own values go over it
 */

const MAX_LOOK_RULES = 60;

/** Values of the ground that only a rule can give. They are tones over the colours of the biomes. */
const GROUND_RULE_FIELDS = [
  ['soil', 'ground.tint', 'color', 'Цвет почвы', null, '#8a7a4a'],
  ['soil', 'ground.tintShare', 'range', 'Сила цвета', [0, 1, 0.05], 0.6],
  ['soil', 'ground.tintSat', 'range', 'Насыщенность', [0, 2, 0.05], 1],
  ['soil', 'ground.tintLight', 'range', 'Яркость', [0.5, 1.5, 0.02], 1],
];
/** Conditions that are a range. `step` is the usual width of a soft edge in the units of the value. */
const RULE_RANGES = {
  height: {name: 'Высота, м', step: 250, least: -H_MAX, most: H_MAX},
  slope: {name: 'Уклон, °', step: 12, least: 0, most: 90},
  rain: {name: 'Влажность, мм в год', step: 250, least: 0, most: 10000},
  warmth: {name: 'Температура, °C', step: 4, least: -80, most: 80},
  water: {name: 'До воды, м', step: 400, least: 0, most: 1e6},
  zoom: {name: 'Масштаб 2D, %', step: 0, least: 0, most: 1e5},
};
const PROP_TESTS = {
  is: 'равно',
  has: 'содержит',
  more: 'больше',
  less: 'меньше',
};

/**
 * What one value of a local scope is made of.
 * @returns {{category: string, path: string, type: string, name: string, options: any, usual?: any}[]}
 */
const localFields = () => [
  ...GROUND_RULE_FIELDS.map(([category, path, type, name, options, usual]) => ({
    ...{category, path, type, name, options, usual},
  })),
  ...STYLE_FIELDS.filter(([, path]) => LOCAL_STYLE_PATHS.has(path)).map(
    ([, path, type, name, options]) => ({
      category: categoryOfPath(path).id,
      ...{path, type, name, options},
    }),
  ),
];
const LOCAL_STYLE_PATHS = new Set([
  ...['buildings.walls', 'buildings.roofs'],
  ...styleCategory('borders').paths,
  ...styleCategory('labels').paths,
  ...styleCategory('signs').paths,
]);

const lookRules = (doc = active) => doc?.appearance?.rules || [];
const valuesOfRule = ({preset, values}) => (preset ? {...preset.values, ...values} : values);
const ruleById = (id) => lookRules().find((rule) => rule.id === id) || null;

/** @returns {string} why a rule changes nothing; empty when it works */
function ruleTrouble({scope, values, preset}) {
  if (scope.kind === 'area' && !zones.some(({uid}) => uid === scope.id)) return 'Область удалена';
  if (scope.kind === 'mask' && !terrainMaskById(scope.id)) return 'Маска удалена';
  if (!Object.keys(values).length && !preset) return 'Ничего не меняет: задайте значения';
  return '';
}

/* ---------- conditions ---------- */

/** How much a value lies in a range, 0–1, with edges of a width. */
function shareInRange(value, [from, to], edge) {
  if (!edge) return value >= from && value <= to ? 1 : 0;
  const inFrom = smooth(clamp((value - from) / edge + 0.5, 0, 1));
  const inTo = smooth(clamp((to - value) / edge + 0.5, 0, 1));
  return inFrom * inTo;
}

const WATER_SIDE = 512;
let waterAway = {key: '', side: 0, distance: null};
/** Metres to the nearest sea, lake or river, on a coarse grid. */
function waterDistance() {
  const key = [active.id, N, editVer, seaLevel(), rivers.length, lakes.length].join(':');
  if (waterAway.key === key || (stroke && waterAway.distance)) return waterAway;
  const side = Math.min(WATER_SIDE, N);
  const k = N / side;
  const wet = new Uint8Array(side * side);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const i = Math.floor((y + 0.5) * k) * N + Math.floor((x + 0.5) * k);
      const level = lakeLvl?.[i];
      if (elev[i] < seaLevel() || (level === level && elev[i] < level)) wet[y * side + x] = 1;
    }
  for (const river of rivers) {
    const line = river.course || river.pts;
    for (let n = 1; n < line.length; n++) {
      const [[ax, ay], [bx, by]] = [line[n - 1], line[n]];
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / k));
      for (let s = 0; s <= steps; s++) {
        const x = Math.floor(lerp(ax, bx, s / steps) / k);
        const y = Math.floor(lerp(ay, by, s / steps) / k);
        if (x >= 0 && y >= 0 && x < side && y < side) wet[y * side + x] = 1;
      }
    }
  }
  const distance = distanceField(wet, side).map((cells) => Math.min(1e6, cells * k * mppNow()));
  waterAway = {key, side, distance};
  return waterAway;
}
function waterDistanceAt(x, y) {
  const {distance, side} = waterDistance();
  const at = (v) => clamp(Math.floor((v * side) / N), 0, side - 1);
  return distance[at(y) * side + at(x)];
}

/** What the conditions of a rule are compared with, by the key of RULE_RANGES. */
const RULE_VALUES = {
  height: (x, y) => elev[y * N + x] - seaLevel(),
  slope: (x, y) => maskSlopeAt(elev, x, y, mppNow()),
  rain: (x, y) => climateAt(y * N + x)[2],
  warmth: (x, y) => climateAt(y * N + x)[0],
  water: waterDistanceAt,
};

/* ---------- the ground ---------- */

const GROUND_RULE_PATHS = GROUND_RULE_FIELDS.map(([, path]) => path);
const isGroundRule = (rule) => {
  const values = valuesOfRule(rule);
  return GROUND_RULE_PATHS.some((path) => path in values);
};
/** Rules that colour the ground, the strongest last. */
const groundRules = () =>
  lookRules()
    .filter((rule) => rule.isOn && rule.scope.kind !== 'type' && isGroundRule(rule))
    .filter((rule) => !ruleTrouble(rule))
    .reverse();

/** Cells that a soft edge reaches beyond the edge itself. */
const softCells = ({soft}) => Math.round(soft * Math.max(2, N / 40));
/** How far a change of the ground can change the colours around it. */
const groundRuleReach = () =>
  lookRules().length ? arrayMax([0, ...groundRules().map(softCells)]) : 0;

/** @type {WeakMap<object, {pts: object, holes: object, n: number, cells: Uint8Array}>} */
const areaCells = new WeakMap();
/** The picture of an area in cells of the map, kept while its outline stays. */
function cellsOfArea(area) {
  const {pts, holes} = area;
  const known = areaCells.get(area);
  const points = JSON.stringify([pts, holes]);
  if (known?.points === points && known.n === N) return known.cells;
  const cells = rasterMaskArea(area);
  areaCells.set(area, {points, n: N, cells});
  return cells;
}

/** Where the scope of a rule lies, without an edge. @returns {?(i: number, x: number, y: number) => number} null: everywhere */
function scopeTest({scope}) {
  if (scope.kind === 'area') {
    const cells = cellsOfArea(zones.find(({uid}) => uid === scope.id));
    return (i) => cells[i] / 255;
  }
  if (scope.kind === 'biome') return (i) => (resolvedBiome(i) === scope.biome ? 1 : 0);
  return null;
}

/**
 * How much a rule acts on every cell of a rectangle.
 * @param {LookRule} rule @param {number[]} box x0, y0, x1, y1
 * @returns {Float32Array} 0–1
 */
function ruleWeights(rule, [x0, y0, x1, y1]) {
  const width = x1 - x0;
  const weights = new Float32Array(width * (y1 - y0)).fill(1);
  const test = scopeTest(rule);
  if (test) putScope(weights, rule, [x0, y0, x1, y1], test);
  if (rule.scope.kind === 'mask') {
    const mask = terrainMaskById(rule.scope.id);
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++)
        weights[(y - y0) * width + x - x0] = maskValueAt(mask, x, y) / 255;
  }
  const {when, soft} = rule;
  const ranges = Object.keys(RULE_VALUES).filter((key) => when[key]);
  if (!ranges.length && !when.biomes) return weights;
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const at = (y - y0) * width + x - x0;
      if (!weights[at]) continue;
      if (when.biomes && !when.biomes.includes(resolvedBiome(y * N + x))) weights[at] = 0;
      for (const key of ranges)
        weights[at] *= shareInRange(
          RULE_VALUES[key](x, y),
          when[key],
          soft * RULE_RANGES[key].step,
        );
    }
  return weights;
}
/** Draws a scope with its soft edge: the edge needs the cells around the rectangle too. */
function putScope(weights, rule, [x0, y0, x1, y1], test) {
  const radius = softCells(rule);
  const [left, top] = [Math.max(0, x0 - radius * 2), Math.max(0, y0 - radius * 2)];
  const width = Math.min(N, x1 + radius * 2) - left;
  const height = Math.min(N, y1 + radius * 2) - top;
  let cells = new Float32Array(width * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) cells[y * width + x] = test((y + top) * N + x + left);
  if (radius) cells = boxBlurWH(boxBlurWH(cells, width, height, radius), width, height, radius);
  for (let y = y0; y < y1; y++) {
    const from = (y - top) * width + x0 - left;
    weights.set(cells.subarray(from, from + x1 - x0), (y - y0) * (x1 - x0));
  }
}
function maskValueAt(mask, x, y) {
  const index = Math.floor(y / TILE_SIDE) * tilesPerSide(N) + Math.floor(x / TILE_SIDE);
  const tile = active.terrainTiles.get(terrainKey(mask.id, index));
  return tile ? tile[(y % TILE_SIDE) * TILE_SIDE + (x % TILE_SIDE)] : mask.fill;
}

/**
 * Lays the rules over the colours of the ground. Called with the same colours by the flat map, by 3D and by the picture
 * of the map.
 * @param {Float32Array} cover four numbers for each cell, see `biomeBlendRect`: changed in place
 * @param {number[]} box @param {{isOverHeights?: boolean}} [options] the map paints heights over plain colours: a rule
 * has to show there as much as a painted biome
 */
function tintGround(cover, box, {isOverHeights = false} = {}) {
  const rules = groundRules();
  const width = box[2] - box[0];
  for (const rule of rules) {
    const weights = ruleWeights(rule, box);
    const values = valuesOfRule(rule);
    const tint = values['ground.tint'] ? hex(values['ground.tint']) : null;
    const share = tint ? (values['ground.tintShare'] ?? 0.6) : 0;
    const colourful = values['ground.tintSat'] ?? 1;
    const light = values['ground.tintLight'] ?? 1;
    for (let at = 0; at < weights.length; at++) {
      const weight = weights[at];
      if (weight < 0.004) continue;
      const o = at * 4;
      if (cover[o] + cover[o + 1] + cover[o + 2] === 0) {
        const i = (box[1] + Math.floor(at / width)) * N + box[0] + (at % width);
        cover.set((isOverHeights ? BIOME_RGB : NAT_RGB)[resolvedBiome(i)] || NAT_RGB[7], o);
      }
      const grey = cover[o] * 0.3 + cover[o + 1] * 0.59 + cover[o + 2] * 0.11;
      for (let c = 0; c < 3; c++) {
        let value = grey + (cover[o + c] - grey) * lerp(1, colourful, weight);
        if (tint) value = lerp(value, tint[c], share * weight);
        cover[o + c] = clamp(value * lerp(1, light, weight), 1, 255);
      }
      if (isOverHeights) cover[o + 3] = Math.max(cover[o + 3], weight);
    }
  }
}

/* ---------- one object ---------- */

/** @type {{key: any[], of: Map<object, {values: object, from: Record<string, LookRule|'own'>}>}} */
let knownLooks = {key: [], of: new Map()};
const hasZoomRules = () => lookRules().some(({when}) => when.zoom);

/** Values of an object that differ from the style, and who has given each of them. */
function localLook(list, record) {
  const rules = lookRules();
  if (!rules.length && !record.ownLook) return NO_LOOK;
  const key = [active, rules, editVer, hasZoomRules() ? cam.zoom : 0];
  if (key.some((one, k) => one !== knownLooks.key[k])) knownLooks = {key, of: new Map()};
  const known = knownLooks.of.get(record);
  if (known && known.own === record.ownLook) return known;
  const look = {values: {}, from: {}, own: record.ownLook};
  for (let k = rules.length - 1; k >= 0; k--)
    if (isRuleOver(rules[k], list, record))
      for (const [path, value] of Object.entries(valuesOfRule(rules[k]))) {
        look.values[path] = value;
        look.from[path] = rules[k];
      }
  for (const [path, value] of Object.entries(record.ownLook || {})) {
    look.values[path] = value;
    look.from[path] = 'own';
  }
  knownLooks.of.set(record, look);
  return look;
}
const NO_LOOK = {values: {}, from: {}};

/** The value of a style for one object. @param {?Ref} ref null: what the style says */
function lookValue(ref, path) {
  const own = ref && localLook(ref.list, ref.record).values[path];
  return own ?? getPath(STYLE, path);
}

/** Where an object is asked whether it lies in the scope of a rule. */
function placeOfRecord(list, record) {
  if (Number.isFinite(record.x)) return [record.x, record.y];
  const points = recordOutline(list, record);
  const [x, y] = isClosedList(list)
    ? [0, 1].map((axis) => points.reduce((sum, point) => sum + point[axis], 0) / points.length)
    : points[Math.floor(points.length / 2)];
  return [x, y];
}
function isRuleOver(rule, list, record) {
  if (!rule.isOn || ruleTrouble(rule)) return false;
  const {scope, when} = rule;
  if (scope.kind === 'type' && !isOfType(scope.id, list, record)) return false;
  if (when.prop && !keepsProp(when.prop, record)) return false;
  if (when.zoom && !shareInRange(cam.zoom * 100, when.zoom, 0)) return false;
  if (scope.kind === 'map' || scope.kind === 'type')
    if (!when.biomes && !Object.keys(RULE_VALUES).some((key) => when[key])) return true;
  const place = placeOfRecord(list, record);
  if (!place.every(Number.isFinite)) return false;
  // an area is in its own scope even when its middle is not
  const isItself = scope.kind === 'area' && record.uid === scope.id;
  const [x, y] = place.map((v) => clamp(Math.floor(v), 0, N - 1));
  return isItself || ruleWeights({...rule, soft: 0}, [x, y, x + 1, y + 1])[0] >= 0.5;
}
const isOfType = (id, list, record) => {
  const [ofList, type] = id.split(':');
  return list === ofList && (!type || record.type === type);
};
function keepsProp({key, test, value}, record) {
  const has = record[key];
  if (has === undefined || has === null) return false;
  if (test === 'more') return +has > +value;
  if (test === 'less') return +has < +value;
  const [one, other] = [String(has), String(value)].map((text) => text.toLowerCase());
  return test === 'has' ? one.includes(other) : one === other;
}

/* ---------- drawing with the style of one object ---------- */

/** @type {WeakMap<object, Map<string, object>>} a style → what it becomes with local values */
const localStyles = new WeakMap();
/** The style with the local values of an object in it. The very same style when it has none. */
function styleFor(list, record) {
  const {values} = localLook(list, record);
  const own = Object.entries(values).filter(([path]) => path.startsWith('buildings.'));
  if (!own.length) return STYLE;
  if (!localStyles.has(STYLE)) localStyles.set(STYLE, new Map());
  const known = localStyles.get(STYLE);
  const key = JSON.stringify(own);
  if (!known.has(key)) {
    const style = deepCopy(STYLE);
    for (const [path, value] of own) setPath(style, path, value);
    known.set(key, style);
  }
  return known.get(key);
}
/** Does some work with another style in the place of the one of the world. */
function withStyle(style, work) {
  if (style === STYLE) return work();
  const world = STYLE;
  STYLE = style;
  try {
    return work();
  } finally {
    STYLE = world;
  }
}

/* ---------- changing ---------- */

/** One step of the history with other fields of the appearance of the open map. @returns {boolean} */
function commitLook(changes, name) {
  if (!mayEdit()) return false;
  pushUndo({name});
  setAppearance(changes);
  localLookChanged();
  saveActive();
  scheduleSave();
  return true;
}
/** Everything that is drawn by the rules follows them. */
function localLookChanged() {
  knownLooks.key = [];
  repaintBase(0, 0, N, N);
  if (isSceneShown() && T3 && built) build3D(true);
  appearanceChanged();
}
/** A mask has changed: the ground under a rule with it has other colours. */
function followMaskLook(id, box = [0, 0, N, N]) {
  if (isMaskInLook(id)) repaintBase(...box);
}
const isMaskInLook = (id) =>
  groundRules().some(({scope}) => scope.kind === 'mask' && scope.id === id);

const sameScope = (one, other) =>
  ['kind', 'id', 'biome'].every((key) => (one[key] ?? '') === (other[key] ?? ''));
/** The rule that the inspector writes the values of a scope into: one without conditions. */
const ruleOfScope = (scope) =>
  lookRules().find((rule) => sameScope(rule.scope, scope) && !Object.keys(rule.when).length);

/** @returns {?LookRule} */
function addLookRule(scope, values = {}, name = scopeName(scope)) {
  if (lookRules().length >= MAX_LOOK_RULES) {
    showBlock(null, {reason: `Правил не больше ${MAX_LOOK_RULES}`});
    return null;
  }
  const rule = {id: newStructureId(), name, isOn: true, scope, when: {}, soft: 0.2, values};
  return commitLook({rules: [rule, ...lookRules()]}, 'Новое правило') ? rule : null;
}
function changeLookRule(id, changes, name = 'Правило оформления') {
  const rules = lookRules().map((rule) => (rule.id === id ? {...rule, ...changes} : rule));
  return commitLook({rules}, name);
}
/** Values of a scope; `undefined` gives a value back to the style. */
function setScopeValues(scope, values) {
  const rule = ruleOfScope(scope);
  if (!rule) return !!addLookRule(scope, withoutUnset(values));
  return changeLookRule(rule.id, {values: withoutUnset({...rule.values, ...values})});
}
const withoutUnset = (values) =>
  Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));
function moveLookRule(id, by) {
  const rules = [...lookRules()];
  const from = rules.findIndex((rule) => rule.id === id);
  const to = clamp(from + by, 0, rules.length - 1);
  if (from === to) return;
  rules.splice(to, 0, ...rules.splice(from, 1));
  commitLook({rules}, 'Порядок правил');
}
function dropLookRule(id) {
  commitLook({rules: lookRules().filter((rule) => rule.id !== id)}, 'Удалить правило');
}

/** Own values of objects: they go with the objects into copies and regions. */
function setOwnLook(refs, values) {
  return changeRefs(refs, {
    action: 'style',
    label: 'Оформление',
    done: 'Оформлено',
    isHarmless: true,
    apply: (free) => {
      for (const {record} of free) {
        record.ownLook = withoutUnset({...record.ownLook, ...values});
        if (!Object.keys(record.ownLook).length) delete record.ownLook;
      }
      const isOfNames = Object.keys(values).every((path) => /^(labels|signs)\./.test(path));
      if (!isOfNames) localLookChanged();
      else {
        knownLooks.key = []; // the ground and the buildings stay as they are
        namesChanged();
      }
    },
  });
}

/** @returns {string} */
function scopeName({kind, id, biome}) {
  if (kind === 'area') return zones.find(({uid}) => uid === id)?.name || tr('Область');
  if (kind === 'biome') return tr(BIOMES[biome]?.name || 'Биом');
  if (kind === 'mask') return terrainMaskById(id)?.name || tr('Маска');
  if (kind === 'type') return typeScopeName(id);
  return tr('Вся карта');
}
function typeScopeName(id) {
  const [list, type] = id.split(':');
  return tr(type ? recordType(list, {type}) : OBJECT_KINDS[list]?.many || 'Тип объектов');
}

/* ---------- reading ---------- */

/** @returns {Record<string, any>} the values that a local scope can have, each of its own type */
function readLocalValues(raw) {
  const known = new Map(localFields().map((field) => [field.path, field]));
  const good = Object.entries(isPlainRecord(raw) ? raw : {}).filter(([path, value]) => {
    const field = known.get(path);
    if (!field) return false;
    if (field.type === 'colourOrNone' && value === '') return true;
    if (field.type.startsWith('colo')) return /^#[0-9a-f]{6}$/i.test(value);
    if (field.type === 'range')
      return value >= field.options[0] && value <= field.options[1] && typeof value === 'number';
    const options = typeof field.options === 'function' ? field.options() : field.options;
    return options.some(([id]) => id === value);
  });
  return Object.fromEntries(good);
}
const cutText = (raw, most) => (typeof raw === 'string' ? raw.slice(0, most) : '');
/** @returns {?LookRule} */
function readLookRule(raw) {
  if (!isPlainRecord(raw) || !isPlainRecord(raw.scope) || typeof raw.id !== 'string') return null;
  const {kind, id, biome} = raw.scope;
  if (!['map', 'area', 'biome', 'mask', 'type'].includes(kind)) return null;
  if (kind === 'biome' && !BIOMES[biome]) return null;
  if (['area', 'mask', 'type'].includes(kind) && typeof id !== 'string') return null;
  const when = {};
  const given = isPlainRecord(raw.when) ? raw.when : {};
  for (const key of Object.keys(RULE_RANGES))
    if (isRange(given[key])) when[key] = given[key].map(Number);
  if (Array.isArray(given.biomes)) when.biomes = given.biomes.filter((one) => BIOMES[one]);
  const {prop} = given;
  if (isPlainRecord(prop) && PROP_TESTS[prop.test] && typeof prop.key === 'string')
    when.prop = {
      key: prop.key.slice(0, 40),
      test: prop.test,
      value: String(prop.value ?? '').slice(0, 80),
    };
  const rule = {
    ...{id: raw.id, name: cutText(raw.name, 80), isOn: raw.isOn !== false},
    scope: {kind, ...(typeof id === 'string' && {id}), ...(kind === 'biome' && {biome})},
    ...{when, soft: clamp(Number(raw.soft) || 0, 0, 1), values: readLocalValues(raw.values)},
  };
  if (isPlainRecord(raw.preset) && typeof raw.preset.id === 'string')
    rule.preset = {
      ...{id: raw.preset.id, name: cutText(raw.preset.name, 80)},
      version: raw.preset.version > 0 ? raw.preset.version : 1,
      values: readLocalValues(raw.preset.values),
    };
  return rule;
}
/** The own look, writing and sign of every object of a document that is being opened. */
function readOwnLooks(doc) {
  for (const list of OBJECT_LISTS)
    for (const record of doc[list] || []) {
      if (!record) continue;
      const look = readLocalValues(record.ownLook);
      if (Object.keys(look).length) record.ownLook = look;
      else delete record.ownLook;
      const naming = readNaming(record.naming);
      if (naming) record.naming = naming;
      else delete record.naming;
      if (!isSignId(record.ownSign)) delete record.ownSign;
    }
}
