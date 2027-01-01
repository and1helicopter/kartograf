/* ================= Generation in a document: recipes, rules, known variants and the baseline of what was generated ================= */
// `doc.generation` is a setting of the document: recipes, rules of acceptance, protected areas and what the variants were
// made of. The grids of a variant are heavy and live in memory only. `doc.genBaseline` goes through the history with the
// map: it tells which ground and which records are still as the generator has left them.

const GEN_CATEGORIES = [
  {id: 'relief', name: 'Рельеф', isGround: true},
  {id: 'biomes', name: 'Биомы', isGround: true},
  {id: 'rivers', name: 'Реки', list: 'rivers'},
  {id: 'places', name: 'Места', list: 'pois'},
  {id: 'roads', name: 'Дороги', list: 'roads'},
  {id: 'zones', name: 'Области', list: 'zones'},
  {id: 'plots', name: 'Участки', list: 'plots'}, // only from the older proposals of the document
];
const genCategory = (id) => GEN_CATEGORIES.find((category) => category.id === id);

/** What is named in the plan and has no algorithm: it is said openly instead of being imitated. */
const NO_ALGORITHM = 'Алгоритма пока нет: нужна отдельная модель данных';
const PLANNED_STAGES = [
  ...['Геология', 'Ресурсы и месторождения', 'Климат', 'Подземелья'].map((name) => ({
    name,
    reason: NO_ALGORITHM,
  })),
  ...['Цивилизации', 'Политика', 'История'].map((name) => ({name, reason: NO_ALGORITHM})),
  {
    name: 'Сеть поселений и дорог',
    reason: 'Пока на карту идут только те города и дороги, что есть в эскизе',
  },
];

/**
 * @typedef {object} GenParam a setting of a stage; without a value of its own it follows the sketch
 * @property {string} id
 * @property {string} name
 * @property {number} min
 * @property {number} max
 * @property {number} step
 * @property {number} usual
 * @property {string} [from] field of `sketch.opt`
 *
 * @typedef {object} GenKind
 * @property {string} name
 * @property {'plan'|'ground'|''} takes
 * @property {'plan'|'ground'|''} gives
 * @property {string} [category] of GEN_CATEGORIES
 * @property {number} most how many of them a recipe may hold
 * @property {GenParam[]} params
 */
const SHARE = {min: 0, max: 1, step: 0.05};
/** @type {Record<string, GenKind>} */
const GEN_KINDS = {
  sketch: {
    ...{name: 'Эскиз', takes: '', gives: 'plan', most: 1},
    params: [{id: 'rough', name: 'Изрезанность берега', ...SHARE, usual: 0.5, from: 'rough'}],
  },
  map: {...{name: 'Нынешний рельеф', takes: '', gives: 'ground', most: 1}, params: []},
  relief: {
    ...{name: 'Рельеф', takes: 'plan', gives: 'ground', category: 'relief', most: 1},
    params: [
      {id: 'hMul', name: 'Высота гор', min: 0.4, max: 2.5, step: 0.05, usual: 1, from: 'hMul'},
      {id: 'foot', name: 'Ширина гор', ...SHARE, usual: 0.55, from: 'foot'},
      {id: 'valleys', name: 'Днища долин', ...SHARE, usual: 0.6, from: 'valleys'},
    ],
  },
  erosion: {
    ...{name: 'Эрозия', takes: 'ground', gives: 'ground', category: 'relief', most: 3},
    params: [{id: 'strength', name: 'Сила', ...SHARE, min: 0.05, usual: 0.5}],
  },
  soften: {
    ...{name: 'Сглаживание', takes: 'ground', gives: 'ground', category: 'relief', most: 3},
    params: [{id: 'strength', name: 'Сила', ...SHARE, min: 0.05, usual: 0.3}],
  },
  rivers: {
    ...{name: 'Реки', takes: 'ground', gives: 'ground', category: 'rivers', most: 1},
    params: [{id: 'density', name: 'Густота рек', ...SHARE, usual: 0.5, from: 'rivers'}],
  },
  biomes: {...{name: 'Биомы', takes: 'ground', gives: '', category: 'biomes', most: 1}, params: []},
  places: {...{name: 'Места', takes: 'ground', gives: '', category: 'places', most: 1}, params: []},
  roads: {...{name: 'Дороги', takes: 'plan', gives: '', category: 'roads', most: 1}, params: []},
  zones: {...{name: 'Области', takes: 'plan', gives: '', category: 'zones', most: 1}, params: []},
};
const GEN_MODES = {run: 'Считать', skip: 'Пропустить', keep: 'Закрепить'};

/**
 * @typedef {object} GenOp one stage of a recipe; the list and the nodes show the same ones
 * @property {string} id
 * @property {string} kind of GEN_KINDS
 * @property {'run'|'skip'|'keep'} mode
 * @property {string} [input] id of the operation whose result it takes
 * @property {Record<string, number>} params
 * @property {number} x place of the node
 * @property {number} y
 *
 * @typedef {{id: string, name: string, ops: GenOp[]}} GenRecipe
 * @typedef {{id: string, category: string, type: string, isOn: boolean}} GenRule `type` empty: every type
 * @typedef {{id: string, name: string, seed: number, at: number, isFavourite: boolean, recipe: GenRecipe}} GenVariantNote
 *
 * @typedef {object} Generation
 * @property {GenRecipe[]} recipes
 * @property {string} recipe id of the open one
 * @property {GenRule[]} rules
 * @property {GenVariantNote[]} variants
 * @property {string[]} shields uids of areas that no proposal touches
 */
const MAX_RECIPES = 30;
const MAX_RULES = 60;
const MAX_VARIANT_NOTES = 40;
const MAX_SHIELDS = 200;
const MAX_OPS = 20;
const NODE_SPACE = 4000; // px of the sheet with the nodes

/** @returns {GenRecipe} */
function usualRecipe(name = tr('Основной')) {
  const ids = Object.fromEntries(
    ['sketch', 'relief', 'erosion', 'rivers', 'biomes', 'places', 'roads', 'zones'].map((kind) => [
      kind,
      newStructureId(),
    ]),
  );
  const op = (kind, input, x, y, mode = 'run') => ({
    ...{id: ids[kind], kind, mode, params: {}, x, y},
    ...(input && {input: ids[input]}),
  });
  return {
    id: newStructureId(),
    name,
    ops: [
      op('sketch', '', 20, 140),
      op('relief', 'sketch', 220, 60),
      op('erosion', 'relief', 420, 60, 'skip'), // the relief is grown by rivers already; rain over it is a choice
      op('rivers', 'erosion', 620, 60),
      op('biomes', 'rivers', 820, 20),
      op('places', 'rivers', 820, 130),
      op('roads', 'sketch', 220, 200),
      op('zones', 'sketch', 220, 310),
    ],
  };
}

/** The generation of the open document; made in memory and put into the document by its first change. */
const shownGenerations = new WeakMap();
/** @returns {Generation} */
function generationOf(doc = active) {
  if (doc.generation) return doc.generation;
  if (!shownGenerations.has(doc)) {
    const recipe = usualRecipe();
    shownGenerations.set(doc, {
      ...{recipes: [recipe], recipe: recipe.id, rules: [], variants: [], shields: []},
    });
  }
  return shownGenerations.get(doc);
}
/** Replaces parts of the settings; the value in a document is never changed in place. */
function setGeneration(changes, doc = active) {
  doc.generation = {...generationOf(doc), ...changes};
  scheduleSave(false);
}
const openRecipe = (doc = active) => {
  const {recipes, recipe} = generationOf(doc);
  return recipes.find(({id}) => id === recipe) || recipes[0];
};
function changeRecipe(ops) {
  const {id} = openRecipe();
  const recipes = generationOf().recipes.map((one) => (one.id === id ? {...one, ops} : one));
  setGeneration({recipes});
}

/** The value of a parameter: its own, or the one of the sketch. */
function paramValue(op, param, sk = sketch) {
  const own = op?.params[param.id];
  const followed = param.from && sk?.opt?.[param.from];
  return own ?? (Number.isFinite(followed) ? followed : param.usual);
}

/* ---------- reading ---------- */

function readGenOp(raw) {
  const {id, kind, mode, input, params, x, y} = asObject(raw);
  if (!isStructureId(id) || !Object.hasOwn(GEN_KINDS, kind)) return null;
  const values = {};
  for (const param of GEN_KINDS[kind].params) {
    const value = asObject(params)[param.id];
    if (Number.isFinite(value)) values[param.id] = clamp(value, param.min, param.max);
  }
  const place = (value) => (Number.isFinite(value) ? clamp(Math.round(value), 0, NODE_SPACE) : 20);
  return {
    ...{id, kind, mode: Object.hasOwn(GEN_MODES, mode) ? mode : 'run', params: values},
    ...{x: place(x), y: place(y)},
    ...(isStructureId(input) && {input}),
  };
}
/** @returns {?GenRecipe} null for one that could not be counted */
function readGenRecipe(raw) {
  const {id, name, ops} = asObject(raw);
  if (!isStructureId(id) || !isStructureWord(name) || !Array.isArray(ops)) return null;
  const good = ops.slice(0, MAX_OPS).map(readGenOp).filter(Boolean);
  const ids = new Set(good.map((op) => op.id));
  if (ids.size !== good.length || !good.some(({kind}) => kind === 'sketch')) return null;
  for (const op of good) if (op.input && !ids.has(op.input)) delete op.input;
  const recipe = {id, name, ops: good};
  return hasRecipeLoop(recipe) ? null : recipe;
}
function readGenRule(raw) {
  const {id, category, type, isOn} = asObject(raw);
  if (!isStructureId(id) || !genCategory(category) || typeof type !== 'string') return null;
  return {id, category, type: type.slice(0, 40), isOn: isOn === true};
}
function readVariantNote(raw) {
  const {id, name, seed, at, isFavourite} = asObject(raw);
  const recipe = readGenRecipe(asObject(raw).recipe);
  if (!isStructureId(id) || !isStructureWord(name) || !recipe || !Number.isFinite(seed))
    return null;
  const time = Number.isFinite(at) ? at : 0;
  return {id, name, seed, at: time, isFavourite: isFavourite === true, recipe};
}
/** @returns {?Generation} null when nothing in it can be used */
function readGeneration(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const listOf = (list, read, most) =>
    (Array.isArray(list) ? list : []).slice(0, most).map(read).filter(Boolean);
  const recipes = listOf(raw.recipes, readGenRecipe, MAX_RECIPES);
  if (!recipes.length) return null;
  return {
    recipes,
    recipe: recipes.some(({id}) => id === raw.recipe) ? raw.recipe : recipes[0].id,
    rules: listOf(raw.rules, readGenRule, MAX_RULES),
    variants: listOf(raw.variants, readVariantNote, MAX_VARIANT_NOTES),
    shields: listOf(raw.shields, (id) => (isStructureId(id) ? id : null), MAX_SHIELDS),
  };
}

/* ---------- the baseline ---------- */

const BASE_BLOCKS = 64; // blocks of the side: an edit anywhere in a block makes the whole block manual

/**
 * @typedef {object} GenBaseline
 * @property {string} id
 * @property {number} n cells of the side it was made for
 * @property {string} ground base64 of Uint16: a print of the heights of every block, 0: not from the generator
 * @property {string} biomes the same for the biomes
 * @property {Record<string, Record<string, string>>} records list → uid → print
 */

const recordPrint = (record) => textHash(JSON.stringify(objectFields(record)));

/** Prints of the blocks of a grid. Heights are compared in half metres, as files keep them. */
function blockPrints(cells, n, isHeights) {
  const prints = new Uint32Array(BASE_BLOCKS * BASE_BLOCKS).fill(2166136261);
  for (let y = 0; y < n; y++) {
    const row = Math.floor((y * BASE_BLOCKS) / n) * BASE_BLOCKS;
    for (let x = 0; x < n; x++) {
      const block = row + Math.floor((x * BASE_BLOCKS) / n);
      const value = isHeights ? Math.round(cells[y * n + x] * 2) : cells[y * n + x];
      prints[block] = Math.imul(prints[block] ^ value, 16777619);
    }
  }
  return Uint16Array.from(prints, (print) => (print ^ (print >>> 16)) & 0xffff || 1);
}
const packPrints = (prints) => b64(new Uint8Array(prints.buffer));
function unpackPrints(text) {
  const empty = new Uint16Array(BASE_BLOCKS * BASE_BLOCKS);
  try {
    const bytes = unb64(text);
    return bytes.length === empty.byteLength ? new Uint16Array(bytes.buffer) : empty;
  } catch {
    return empty; // a text that is not base64 protects everything
  }
}

/** It is a list of one, so that the history of the document can carry it as any other list. @returns {?GenBaseline} */
function baselineOf(doc = active) {
  const [baseline] = doc.genBaseline || [];
  return baseline?.n === doc.N ? baseline : null;
}
function readBaselines(raw) {
  if (!Array.isArray(raw)) return null;
  if (!raw.length) return [];
  const {id, n, ground, biomes, records} = asObject(raw[0]);
  const isText = (text) => typeof text === 'string' && text.length <= BASE_BLOCKS * BASE_BLOCKS * 4;
  if (!isStructureId(id) || !Number.isInteger(n) || !isText(ground) || !isText(biomes)) return null;
  const clean = {};
  for (const {list} of GEN_CATEGORIES) {
    const prints = Object.entries(asObject(asObject(records)[list]));
    const good = prints.filter(([uid, print]) => isStructureId(uid) && isShortText(print, 40));
    if (good.length) clean[list] = Object.fromEntries(good);
  }
  return [{id, n, ground, biomes, records: clean}];
}
/** A map that was made empty for a sketch has nothing of anybody: the first proposal may fill it. */
const baselineOfBlank = ({N: n, elev: heights, biome: biomes}) => [
  {
    ...{id: newStructureId(), n, records: {}},
    ground: packPrints(blockPrints(heights, n, true)),
    biomes: packPrints(blockPrints(biomes, n, false)),
  },
];

/** Where the map is still as the generator has left it: one flag for a block. */
function untouchedBlocks(doc, kind) {
  const baseline = baselineOf(doc);
  const flags = new Uint8Array(BASE_BLOCKS * BASE_BLOCKS);
  if (!baseline) return flags;
  const known = unpackPrints(kind === 'relief' ? baseline.ground : baseline.biomes);
  const now =
    kind === 'relief' ? blockPrints(doc.elev, doc.N, true) : blockPrints(doc.biome, doc.N, false);
  for (let k = 0; k < flags.length; k++) flags[k] = known[k] && known[k] === now[k] ? 1 : 0;
  return flags;
}
const isRecordUntouched = (baseline, list, record) =>
  !!record.uid && baseline?.records[list]?.[record.uid] === recordPrint(record);
