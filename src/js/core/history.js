/* ================= History: the steps of a document as patches in a tree ================= */
// A step holds only what it changed, from the side the map is not on: a step that is on the map holds the values from
// before it, a step that was taken back holds the values after it. Going over a step swaps the two, so one copy is
// enough for both directions. The newest step keeps the whole map from before it until the next one starts: the
// touch-up of an edit reads it, and a change made without a step of its own joins the step before it.

const TILE_SIDE = 64; // cells
const TILE_CELLS = TILE_SIDE * TILE_SIDE;
const MAX_AUTO_BRANCHES = 20;
const MEGABYTE = 1048576;
/** What a step remembers besides the heights and the biomes. */
const HISTORY_FIELDS = [
  ...['atlas', 'caves', 'rivers', 'roads', 'pois', 'cliffs', 'canyons', 'plots', 'zones', 'lakes'],
  ...['vegZones', 'vegBiome', 'towns', 'proposals', 'folders', 'sightSets', 'guideGroups'],
  ...['guides', 'hierarchies', 'terrainLayers', 'terrainMasks', 'biomeEdges'],
  'genBaseline',
  ...['placed', 'components', 'arrays', 'pickSets', 'accepted', 'grovePresets'],
  'appearance',
];

/**
 * @typedef {object} Tile the side of one tile that is not on the map
 * @property {?Float32Array} elev null when the step left the heights of the tile alone
 * @property {?Uint8Array} biome
 * @property {Uint8Array} mask one bit for each cell that the step changed
 *
 * @typedef {object} Patch
 * @property {Map<number, Tile>} tiles
 * @property {Object<string, string>} objects the JSON of every changed field
 * @property {?object} style
 * @property {Map<string, ?(Float32Array|Uint8Array)>} terrain tiles of the terrain layers; null for one that was absent
 *
 * @typedef {object} Step
 * @property {number} id
 * @property {?Step} parent null for the beginning
 * @property {number} at when it was made
 * @property {string} tool the tool in hand
 * @property {string} name given by an operation on the whole map; empty: named after what has changed
 * @property {?object} snapshot the map before the step, while it is the newest one
 * @property {?object[]} of the rest of the name, in pieces
 * @property {?Patch} patch
 * @property {?RecordOp[]} ops what `patch.objects` means for single objects
 * @property {?Branch} displaced the continuation that this step has put aside, until the step is settled
 * @property {number[]} excludes ids of the steps that it takes out
 * @property {Provenance[]} continues records that a merge has brought back after the open way had deleted them
 * @property {?Trimmed} trimmed what the limits took away when it began, until the step is settled
 *
 * @typedef {object} Provenance plain data, like the rest of a step
 * @property {string} field
 * @property {string} key of a value; empty for a record of a list
 * @property {string} to the record as the merge has put it on the map, JSON
 * @property {number[]} steps ids of the steps since the fork that had changed and deleted it
 *
 * @typedef {object} Trimmed
 * @property {Branch[]} branches all branches from before, in their order
 * @property {Set<Branch>} gone the ones that were dropped
 * @property {{step: Step, parent: Step, patch: Patch}[]} steps that became the beginning, one after another
 *
 * @typedef {object} Branch
 * @property {number} id
 * @property {string} name empty for a continuation kept automatically
 * @property {boolean} [isMain] it has the name that the page gives to the first branch
 * @property {Step} tip
 * @property {number} at when it was put aside: the automatic ones go in this order
 */

/** @type {WeakMap<object, object>} a dropped document takes its history with it */
const histories = new WeakMap();

function newHistory() {
  const root = {id: 0, parent: null, at: Date.now(), tool: '', name: '', excludes: []};
  const main = {id: 1, name: 'Основная', isMain: true, tip: root, at: Date.now()};
  return {root, at: root, open: main, branches: [main], nextId: 2, texts: null};
}

function historyOf(doc = active) {
  if (!histories.has(doc)) histories.set(doc, newHistory());
  return histories.get(doc);
}
const forgetHistory = (doc) => histories.delete(doc);

/* ---------- limits ---------- */

const HISTORY_KEY = 'kartograf.history';
const HISTORY_MEMORY = [128, 256, 512, 1024]; // MB
const MAX_STEP_LIMIT = 1000;

/** @returns {{memory: number, steps: number}} `steps` is 0 when only the memory limits the history */
function readHistoryLimits() {
  let raw = null;
  try {
    raw = JSON.parse(localStorage.getItem(HISTORY_KEY));
  } catch {
    // storage is optional, and a broken text means the usual limits
  }
  const steps = Number.isInteger(raw?.steps) ? clamp(raw.steps, 0, MAX_STEP_LIMIT) : 0;
  return {memory: HISTORY_MEMORY.includes(raw?.memory) ? raw.memory : 256, steps};
}
const historyLimits = readHistoryLimits();

function setHistoryLimits(changes) {
  Object.assign(historyLimits, changes);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(historyLimits));
  } catch {
    // storage is optional: the limits then last until the page closes
  }
}

/** The depth that is kept whatever the limits say. */
const leastDepth = (n) => (n > 2048 ? 3 : n > 1024 ? 5 : n > 512 ? 12 : 30);

/* ---------- the tree ---------- */

/** The steps from the beginning to a step, without the beginning itself. */
function stepsTo(step) {
  const steps = [];
  for (let at = step; at.parent; at = at.parent) steps.push(at);
  return steps.reverse();
}
const stepDepth = (step) => stepsTo(step).length;

/** Whether the way to `tip` passes a step. */
function isOnWay(tip, step) {
  for (let at = tip; at; at = at.parent) if (at === step) return true;
  return false;
}

function commonStep(one, other) {
  const seen = new Set([one]);
  for (let at = one; at.parent; at = at.parent) seen.add(at.parent);
  let at = other;
  while (!seen.has(at)) at = at.parent;
  return at;
}

/** The step that «Повторить» makes, along the open branch. */
function nextStep(history) {
  let step = history.open.tip;
  if (step === history.at) return null;
  while (step.parent !== history.at) step = step.parent;
  return step;
}

const branchWith = (history, step) =>
  [history.open, ...history.branches].find(({tip}) => isOnWay(tip, step));

/* ---------- reading the map ---------- */

/** The JSON of every field of a document that a step can change. */
function fieldTexts(doc) {
  return Object.fromEntries(HISTORY_FIELDS.map((field) => [field, JSON.stringify(doc[field])]));
}

function snapshotOf(doc, hasStyle) {
  return {
    elev: doc.elev.slice(),
    biome: doc.biome.slice(),
    terrainTiles: new Map(doc.terrainTiles), // the tiles themselves are never changed in place
    objects: fieldTexts(doc),
    style: hasStyle ? styleDocOf(STYLE) : null,
  };
}

/** The bits of the cells of a tile whose values differ, or null. The edge of an odd grid cuts its tiles. */
function changedCells(before, after, n, [x0, y0]) {
  const x1 = Math.min(n, x0 + TILE_SIDE);
  const y1 = Math.min(n, y0 + TILE_SIDE);
  let mask = null;
  for (let y = y0; y < y1; y++)
    for (let i = y * n + x0, cell = (y - y0) * TILE_SIDE; i < y * n + x1; i++, cell++) {
      if (before[i] === after[i]) continue;
      mask ||= new Uint8Array(TILE_CELLS / 8);
      mask[cell >> 3] |= 1 << (cell & 7);
    }
  return mask;
}

function copyTile(source, n, [x0, y0]) {
  const tile = new source.constructor(TILE_CELLS);
  const width = Math.min(TILE_SIDE, n - x0);
  for (let y = 0; y < Math.min(TILE_SIDE, n - y0); y++) {
    const row = (y0 + y) * n + x0;
    tile.set(source.subarray(row, row + width), y * TILE_SIDE);
  }
  return tile;
}

function swapTile(target, n, [x0, y0], tile) {
  const now = copyTile(target, n, [x0, y0]);
  const width = Math.min(TILE_SIDE, n - x0);
  for (let y = 0; y < Math.min(TILE_SIDE, n - y0); y++)
    target.set(tile.subarray(y * TILE_SIDE, y * TILE_SIDE + width), (y0 + y) * n + x0);
  return now;
}

const tilesPerSide = (n) => Math.ceil(n / TILE_SIDE);
/** The north-western cell of a tile. */
const tileCorner = (index, n) => {
  const side = tilesPerSide(n);
  return [(index % side) * TILE_SIDE, Math.floor(index / side) * TILE_SIDE];
};

/** What differs between a snapshot and the document now, as the patch of a step that is on the map. */
function patchFrom(snapshot, doc) {
  const {N: n} = doc;
  const tiles = new Map();
  for (let index = 0; index < tilesPerSide(n) ** 2; index++) {
    const corner = tileCorner(index, n);
    const heights = changedCells(snapshot.elev, doc.elev, n, corner);
    const biomes = changedCells(snapshot.biome, doc.biome, n, corner);
    if (!heights && !biomes) continue;
    const mask = heights || biomes;
    if (heights && biomes) for (let k = 0; k < mask.length; k++) mask[k] |= biomes[k];
    tiles.set(index, {
      elev: heights && copyTile(snapshot.elev, n, corner),
      biome: biomes && copyTile(snapshot.biome, n, corner),
      mask,
    });
  }
  const now = fieldTexts(doc);
  const changed = HISTORY_FIELDS.filter((field) => now[field] !== snapshot.objects[field]);
  const objects = Object.fromEntries(changed.map((field) => [field, snapshot.objects[field]]));
  const terrain = terrainPatch(snapshot.terrainTiles, doc.terrainTiles);
  return {tiles, terrain, objects, style: snapshot.style};
}

/** The patch of a step on the way to the open map. The newest one is only read: its snapshot stays. */
const patchOf = (step, doc) => step.patch || patchFrom(step.snapshot, doc);

function patchBytes({tiles, terrain, objects}) {
  let bytes = terrainPatchBytes(terrain);
  for (const {elev: heights, biome: biomes, mask} of tiles.values())
    bytes += mask.length + (heights?.byteLength || 0) + (biomes?.byteLength || 0);
  for (const text of Object.values(objects)) bytes += text.length * 4; // and what is read out of it for the list
  return bytes;
}

/* ---------- making steps ---------- */

/** The newest step gives its snapshot up for a patch; edits without a step of their own join the last one. */
function settleStep(doc) {
  absorbTerrain(doc);
  const history = historyOf(doc);
  const step = history.at;
  const texts = fieldTexts(doc);
  if (step.snapshot) {
    step.patch = patchFrom(step.snapshot, doc);
    step.ops = opsBetween(step.snapshot.objects, texts);
    step.snapshot = null;
    step.live = null;
    step.known = null;
    step.displaced = null;
    step.trimmed = null;
  } else if (history.texts && step.patch) {
    const late = HISTORY_FIELDS.filter((field) => texts[field] !== history.texts[field]);
    for (const field of late) step.patch.objects[field] ??= history.texts[field];
    if (late.length) step.ops = opsBetween({...texts, ...step.patch.objects}, texts);
  }
  history.texts = texts;
}

/**
 * Starts a step: whatever changes in the document from now on belongs to it.
 * @param {object} doc
 * @param {object} [options]
 * @param {string} [options.name]
 * @param {object[]} [options.of] goes on after the name
 * @param {boolean} [options.hasStyle]
 * @param {number[]} [options.excludes]
 * @param {Provenance[]} [options.continues]
 * @param {boolean} [options.isOnGround] its heights and biomes belong to the ground under the terrain layers
 * @returns {Step}
 */
function startStep(doc, options = {}) {
  endStyleTrial(); // what is only tried on must not get into a step
  const {name = '', of = null, hasStyle = false} = options;
  const {excludes = [], continues = [], isOnGround = false} = options;
  settleStep(doc);
  const history = historyOf(doc);
  const step = {
    id: history.nextId++,
    parent: history.at,
    at: Date.now(),
    tool: armedTool() || space,
    name,
    of,
    snapshot: snapshotOf(doc, hasStyle),
    patch: null,
    displaced: null,
    trimmed: {branches: history.branches, gone: new Set(), steps: []},
    excludes,
    continues,
    isOnGround,
  };
  if (nextStep(history)) {
    step.displaced = {id: history.nextId++, name: '', tip: history.open.tip, at: Date.now()};
    history.branches = [...history.branches, step.displaced];
  }
  history.open.tip = history.at = step;
  trimHistory(doc);
  return step;
}

function swapPatch(doc, patch) {
  const {N: n} = doc;
  for (const [index, tile] of patch.tiles) {
    const corner = tileCorner(index, n);
    if (tile.elev) tile.elev = swapTile(doc.elev, n, corner, tile.elev);
    if (tile.biome) tile.biome = swapTile(doc.biome, n, corner, tile.biome);
  }
  swapTerrain(doc, patch.terrain);
  for (const [field, text] of Object.entries(patch.objects)) {
    patch.objects[field] = JSON.stringify(doc[field]);
    doc[field] = JSON.parse(text);
  }
  if (!patch.style) return;
  const {style} = patch;
  patch.style = styleDocOf(STYLE);
  applyStyle(style);
}

/** Brings the document to any step; the branch that the step stands on becomes the open one. */
function moveToStep(doc, target) {
  const history = historyOf(doc);
  const next = branchWith(history, target);
  if (next !== history.open) history.open.at = Date.now();
  history.open = next;
  settleStep(doc);
  const common = commonStep(history.at, target);
  for (let step = history.at; step !== common; step = step.parent) swapPatch(doc, step.patch);
  for (const step of stepsTo(target).slice(stepDepth(common))) swapPatch(doc, step.patch);
  history.at = target;
  history.texts = fieldTexts(doc);
}

/**
 * Takes the newest step back as if it had never been started: the continuation that it had put aside is open again.
 * @returns {boolean} false when it is settled already and only an ordinary undo can take it back
 */
function dropNewestStep(doc) {
  const history = historyOf(doc);
  const step = history.at;
  if (!step.snapshot) return false;
  swapPatch(doc, patchFrom(step.snapshot, doc));
  history.at = step.parent;
  history.open.tip = step.displaced?.tip || step.parent;
  history.branches = history.branches.filter((branch) => branch !== step.displaced);
  restoreTrimmed(history, step.trimmed);
  history.texts = fieldTexts(doc);
  return true;
}

/* ---------- memory ---------- */

/** Every step that a branch of the history still reaches. */
function allSteps(history) {
  const steps = new Set();
  for (const {tip} of history.branches) for (const step of stepsTo(tip)) steps.add(step);
  return steps;
}

function historyBytes(doc) {
  let bytes = 0;
  if (histories.has(doc))
    for (const {patch} of allSteps(historyOf(doc))) if (patch) bytes += patchBytes(patch);
  return bytes;
}

const projectDocs = () => [docs.world, ...docs.regions].filter(Boolean);
/** All documents share one limit. */
const projectHistoryBytes = () => projectDocs().reduce((sum, doc) => sum + historyBytes(doc), 0);

/** A branch that nobody has named: «Основная» got its name from the page. */
const isAutomatic = (history, branch) =>
  branch !== history.open && (!branch.name || !!branch.isMain);
/** The branches that leave the open way before a step: without that step they would lose their start. */
const branchesBefore = (history, step) => history.branches.filter(({tip}) => !isOnWay(tip, step));

/** The oldest step becomes the beginning, unless a branch leaves from the beginning. */
function dropOldestStep(history) {
  const [first] = stepsTo(history.at);
  if (!first || branchesBefore(history, first).length) return false;
  const {parent, patch} = first;
  history.at.trimmed.steps.push({step: first, parent, patch});
  Object.assign(first, {parent: null, patch: null, snapshot: null});
  history.root = first;
  return true;
}

function dropOldestBranch(history, branches) {
  const oldest = branches.reduce((one, other) => (other.at < one.at ? other : one));
  history.branches = history.branches.filter((branch) => branch !== oldest);
  history.at.trimmed.gone.add(oldest);
}

/** The step that made the history too long never was: what had to go for it comes back. */
function restoreTrimmed(history, {branches, gone, steps}) {
  for (const {step, parent, patch} of [...steps].reverse()) {
    Object.assign(step, {parent, patch});
    history.root = parent;
  }
  const isHere = new Set(history.branches); // the person may have deleted one meanwhile
  history.branches = branches.filter((branch) => isHere.has(branch) || gone.has(branch));
}

/** Whether there are more steps than the person wants, beyond the depth that is always kept. */
const isTooDeep = (doc) =>
  historyLimits.steps > 0 &&
  stepDepth(historyOf(doc).at) > Math.max(historyLimits.steps, leastDepth(doc.N));

/**
 * Keeps the history inside its limits after a step has begun: first go the branches that nobody has named, then the
 * oldest steps. Branches with a name stay with everything they need, and the usual depth of undo is never cut.
 */
function trimHistory(doc) {
  const history = historyOf(doc);
  const automatic = () => history.branches.filter((branch) => isAutomatic(history, branch));
  // what the newest step has just put aside is not lost in the same moment
  const spare = () => automatic().filter((branch) => branch !== history.at.displaced);
  while (automatic().length > MAX_AUTO_BRANCHES) dropOldestBranch(history, automatic());

  const isTooBig = () => projectHistoryBytes() > historyLimits.memory * MEGABYTE;
  while (isTooBig() && spare().length) dropOldestBranch(history, spare());
  const isTooLong = () =>
    stepDepth(history.at) > leastDepth(doc.N) && (isTooDeep(doc) || isTooBig());
  while (isTooLong()) {
    if (dropOldestStep(history)) continue;
    const holding = branchesBefore(history, stepsTo(history.at)[0]);
    const isHeld = holding.some((branch) => !spare().includes(branch));
    if (isHeld) return; // dropping the others would free nothing
    dropOldestBranch(history, holding);
  }
}

/**
 * Why the history of a document is bigger than its limits; null when it is not.
 * @returns {?{branches: Branch[]}} the named branches that hold it; none when it is the depth that is always kept
 */
function historyOverage(doc) {
  const history = historyOf(doc);
  const isTooBig = projectHistoryBytes() > historyLimits.memory * MEGABYTE;
  if (!isTooBig && !isTooDeep(doc)) return null;
  const [first] = stepsTo(history.at);
  const holding = isTooBig || !first ? history.branches : branchesBefore(history, first);
  const isNamed = (branch) => branch !== history.open && !isAutomatic(history, branch);
  return {branches: holding.filter(isNamed)};
}
