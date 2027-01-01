/* ================= Saved history: reading it back, with every number checked ================= */
// The history comes from a file or from the browser. Whatever is wrong with it, the map itself opens: a damaged part is
// left out and the person is told.
const MAX_STEP_NAME = 200;
const MAX_TOOL_NAME = 60;
const MAX_NAME_PIECES = 10;
// what a step and a branch without any contents take in a file at least: a list of empty ones ends as well
const LEAST_STEP = 40;
const LEAST_BRANCH = 32;

/** @param {boolean} isGood @param {string} what goes to the console with the reason */
function mustBe(isGood, what) {
  if (!isGood) throw new Error(`The saved history is damaged: ${what}`);
}
const isId = (id) => Number.isSafeInteger(id) && id >= 0;
const isShortText = (text, length) => typeof text === 'string' && text.length <= length;
/** A name that is too long is cut: it is no reason to lose the history. */
function readText(text, length, what) {
  mustBe(typeof text === 'string', what);
  return text.slice(0, length);
}

/**
 * Counts what has been read, so that a huge section of a file is refused before it fills the memory. It counts less
 * than the section takes in the file, so whatever fitted when it was written fits now. A record of the browser has no
 * limit: it is stored in the memory's own form, and named branches are stored whatever they take.
 */
const newBudget = (isOfBrowser) => ({left: isOfBrowser ? Infinity : MAX_FILE_HISTORY});
function spend(budget, amount) {
  budget.left -= amount;
  mustBe(budget.left >= 0, 'it is bigger than the limit');
}

/* ---------- numbers ---------- */

/** Bytes from the text of a file, or as the browser has kept them. */
function readBytes(raw, length, budget) {
  const bytes = typeof raw === 'string' ? unb64(raw) : raw;
  mustBe(bytes instanceof Uint8Array && bytes.length === length, 'a row of bytes');
  spend(budget, raw.length);
  return bytes;
}
function readHalves(raw, length, budget) {
  if (raw instanceof Int16Array) {
    mustBe(raw.length === length, 'a row of heights');
    spend(budget, raw.byteLength);
    return raw;
  }
  const {buffer} = readBytes(raw, length * 2, budget);
  return new Int16Array(buffer);
}
function readHeights(raw, budget) {
  if (raw instanceof Float32Array) {
    mustBe(raw.length === TILE_CELLS && raw.every(Number.isFinite), 'the heights of a tile');
    spend(budget, raw.byteLength);
    return raw;
  }
  return Float32Array.from(readHalves(raw, TILE_CELLS, budget), (half) => half / 2);
}

function readTiles(raw, n, budget) {
  mustBe(Array.isArray(raw), 'the tiles');
  const tiles = new Map();
  for (const entry of raw) {
    mustBe(Array.isArray(entry), 'a tile');
    const [index, heights, biomes, mask] = entry;
    const isInside = isId(index) && index < tilesPerSide(n) ** 2;
    mustBe(isInside && !tiles.has(index) && !!(heights || biomes), 'the place of a tile');
    tiles.set(index, {
      elev: heights ? readHeights(heights, budget) : null,
      biome: biomes ? readBytes(biomes, TILE_CELLS, budget) : null,
      mask: readBytes(mask, TILE_CELLS / 8, budget),
    });
  }
  return tiles;
}

/* ---------- texts of objects ---------- */

const isPlainObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
/** The lists of a document hold objects; its other two fields are objects themselves. */
function isFieldGood(field, value) {
  if (field === 'vegBiome') return isPlainObject(value);
  if (field === 'appearance') return isPlainObject(value) && !!readAppearance(value);
  if (field === 'atlas') return isPlainObject(value) && (value.marks || []).every(isPlainObject);
  if (!Array.isArray(value) || !value.every(isPlainObject)) return false;
  if (!value.every(hasGoodHoles)) return false; // an undo would draw them
  return !ID_LISTS[field] || readIdRecords(field, value).length === value.length;
}
function readObjects(raw, budget) {
  const entries = Object.entries(asObject(raw));
  for (const [field, text] of entries) {
    mustBe(HISTORY_FIELDS.includes(field) && typeof text === 'string', 'a field of a step');
    spend(budget, text.length);
    mustBe(isFieldGood(field, JSON.parse(text)), `the field ${field}`);
  }
  return Object.fromEntries(entries);
}

function readPieces(raw) {
  if (raw === undefined || raw === null) return null;
  mustBe(Array.isArray(raw), 'the name of a step');
  return raw.slice(0, MAX_NAME_PIECES).map((piece) => {
    const text = readText(piece?.text, MAX_STEP_NAME, 'the name of a step');
    return piece.isUser === true ? {text, isUser: true} : {text};
  });
}

const readIds = (raw = []) => {
  mustBe(Array.isArray(raw) && raw.every(isId), 'the steps that a step names');
  return [...raw];
};
/** @returns {Provenance[]} */
function readContinues(raw = []) {
  mustBe(Array.isArray(raw), 'what a merge has brought back');
  return raw.map(({field, key, to, steps}) => {
    mustBe(HISTORY_FIELDS.includes(field) && typeof key === 'string', 'a record of a merge');
    mustBe(isPlainObject(JSON.parse(to)) || !!key, 'a record of a merge');
    return {field, key, to, steps: readIds(steps)};
  });
}

/* ---------- the tree ---------- */

function readStep(raw, steps, n, budget) {
  const {id, parent, at, tool: made = '', name = '', of, excludes, continues, style} = raw;
  mustBe(isId(id) && !steps.has(id) && steps.has(parent), 'the order of the steps');
  mustBe(Number.isFinite(at), 'the time of a step');
  spend(budget, LEAST_STEP);
  mustBe(style === undefined || isPlainObject(style), 'the style of a step');
  return {
    ...{id, at, ops: null, snapshot: null, displaced: null, trimmed: null},
    tool: readText(made, MAX_TOOL_NAME, 'the tool of a step'),
    name: readText(name, MAX_STEP_NAME, 'the name of a step'),
    parent: steps.get(parent),
    of: readPieces(of),
    patch: {
      tiles: readTiles(raw.tiles, n, budget),
      terrain: readTerrainTiles(raw.terrain, n, (amount) => spend(budget, amount)),
      objects: readObjects(raw.objects, budget),
      style: style || null,
    },
    excludes: readIds(excludes),
    continues: readContinues(continues),
  };
}

function readBranch(raw, steps, ids) {
  const {id, name: rawName = '', isMain, tip, at} = asObject(raw);
  mustBe(isId(id) && !ids.has(id) && steps.has(tip) && Number.isFinite(at), 'a branch');
  const name = readText(rawName, MAX_BRANCH_NAME, 'the name of a branch');
  ids.add(id);
  const branch = {id, name: isMain === true ? 'Основная' : name.trim(), tip: steps.get(tip), at};
  return isMain === true ? {...branch, isMain} : branch;
}

/** The objects of the document at every step, from the open one outwards; they tell what each step has changed. */
function nameChanges(history, steps, texts) {
  const at = new Map([[history.at, texts]]);
  for (let step = history.at; step.parent; step = step.parent) {
    const before = {...at.get(step), ...step.patch.objects};
    step.ops = opsBetween(before, at.get(step));
    at.set(step.parent, before);
  }
  for (const step of steps.values()) {
    if (at.has(step)) continue;
    const before = at.get(step.parent); // parents come first
    const after = {...before, ...step.patch.objects};
    step.ops = opsBetween(before, after);
    at.set(step, after);
  }
}

/** @returns {object} the history of a document; throws when anything in it is wrong */
function readHistory(raw, doc, budget) {
  const {size, root: first, steps: list, branches: rawBranches, open, at} = asObject(raw);
  mustBe(size === doc.N, 'it is of another grid');
  mustBe(isId(first?.id) && Number.isFinite(first.at), 'the beginning');
  mustBe(Array.isArray(list) && Array.isArray(rawBranches), 'the steps');
  spend(budget, rawBranches.length * LEAST_BRANCH);
  const root = {id: first.id, parent: null, at: first.at, tool: '', name: '', excludes: []};
  const steps = new Map([[root.id, root]]);
  for (const rawStep of list) {
    const step = readStep(asObject(rawStep), steps, doc.N, budget);
    steps.set(step.id, step);
  }
  const ids = new Set(steps.keys());
  const branches = rawBranches.map((branch) => readBranch(branch, steps, ids));
  const history = {root, at: steps.get(at), open: branches.find(({id}) => id === open), branches};
  mustBe(!!history.open && isOnWay(history.open.tip, history.at), 'the open branch');
  for (const {excludes, continues} of steps.values()) {
    for (const id of excludes) ids.add(id); // a trimmed step may still be named: its id is never given again
    for (const {steps: named} of continues || []) for (const id of named) ids.add(id);
  }
  history.nextId = [...ids].reduce((a, b) => Math.max(a, b), 0) + 1;
  history.texts = fieldTexts(doc);
  nameChanges(history, steps, history.texts);
  return history;
}

/* ---------- after a project is open ---------- */

/**
 * Gives the open project its saved history and versions. The map is open already, so nothing here can stop it.
 * @param {{history: ?object, versions: ?object[], isOfBrowser: ?boolean}} project
 * @returns {string} what the person has to know; empty when everything has been read
 */
function installHistory({history, versions, isOfBrowser = false}) {
  const state = projectState();
  state.versions = readVersionList(versions);
  if (!history) return '';
  const problems = [];
  if (history.v === SAVED_HISTORY) {
    const budget = newBudget(isOfBrowser);
    for (const doc of projectDocs()) installDocHistory(history, {doc, budget, problems});
    installFileVersions(history.versions, {state, budget, problems});
  } else
    problems.push('Историю записала другая версия Картографа: она не открыта. Сама карта цела');
  updUndo();
  return problems.join(' ');
}

function installDocHistory({docs: saved}, {doc, budget, problems}) {
  const raw = Object.hasOwn(asObject(saved), doc.id) ? saved[doc.id] : null;
  if (!raw) return;
  const own = {...budget}; // a part that is not taken leaves its share to the others
  try {
    normalizeArtwork(doc); // an old atlas is completed before its history starts, as opening the document would do
    histories.set(doc, readHistory(raw, doc, own));
    Object.assign(budget, own);
  } catch (error) {
    console.warn(error);
    const text =
      'Часть истории проекта повреждена или не подходит к карте: она не открыта. Сама карта цела.';
    if (!problems.includes(text)) problems.push(text);
  }
}
