/* ================= History links: what a step has changed, what depends on it, taking it out, merging ================= */
// Objects have no ids. A record is known by its content (JSON): a later step that starts from exactly what an earlier
// one has left depends on it. The ground is compared cell by cell, so two edits inside one tile stay independent.

/** What the records of a field are called; only these fields are lists. */
const RECORD_KINDS = {
  rivers: 'река',
  roads: 'дорога',
  pois: 'объект',
  cliffs: 'обрыв',
  canyons: 'каньон',
  plots: 'участок',
  zones: 'область',
  lakes: 'озеро',
  vegZones: 'растительность',
  towns: 'поселение',
  proposals: 'предложение',
  caves: 'пещера',
  atlas: 'знак схемы',
  folders: 'папка',
  sightSets: 'набор показа',
  guideGroups: 'группа построений',
  guides: 'построение',
  hierarchies: 'иерархия',
  terrainLayers: 'слой рельефа',
  terrainMasks: 'маска',
  biomeEdges: 'граница биомов',
  placed: 'размещённый объект',
  grovePresets: 'настройки рощи',
  components: 'серия объектов',
  arrays: 'массив объектов',
  pickSets: 'сохранённое выделение',
  accepted: 'намеренное пересечение',
};
/** The parts that are values under a key and not lists. */
const VALUE_KINDS = {
  vegBiome: 'растения биома',
  atlas: 'оформление схемы',
  appearance: 'оформление карты',
};

/**
 * @typedef {object} RecordOp one record or value that a step has added, removed or changed
 * @property {string} field
 * @property {string} key of a value; empty for a record of a list
 * @property {?string} from JSON before the step, null when it was not there
 * @property {?string} to JSON after the step, null when it is gone
 * @property {number} index where it stands or stood in its list
 */

/* ---------- records ---------- */

function recordsOf(field, value) {
  if (!RECORD_KINDS[field]) return [];
  const list = field === 'atlas' ? value?.marks : value;
  return (list || []).map((record) => JSON.stringify(record));
}

/** @returns {Map<string, string>} */
function valuesOf(field, value) {
  if (!VALUE_KINDS[field] || !value) return new Map();
  const entries = Object.entries(value).filter(([key]) => field !== 'atlas' || key !== 'marks');
  return new Map(entries.map(([key, one]) => [key, JSON.stringify(one)]));
}

const nameIn = (text) => JSON.parse(text).name || '';
/** The key of an operation that has only put the same records in another order. */
const ORDER_KEY = '#order';
const recordKey = ({field, key}, text) => `${field}:${key}:${text}`;

/**
 * Which of the new records an old one has become: the one with its id, or without ids the one at its place or with its
 * name.
 */
function successorTest(field, isSameLength, {text, index}) {
  if (ID_LISTS[field]) {
    const {id} = JSON.parse(text);
    return (one) => JSON.parse(one.text).id === id;
  }
  if (isSameLength) return (one) => one.index === index;
  const name = nameIn(text);
  return (one) => name && nameIn(one.text) === name;
}

/** The records that differ between two lists. */
function listOps(field, before, after) {
  const places = new Map();
  after.forEach((text, index) => {
    if (!places.has(text)) places.set(text, []);
    places.get(text).push(index);
  });
  const gone = [];
  before.forEach((text, index) => {
    if (places.get(text)?.shift() === undefined) gone.push({text, index});
  });
  const fresh = [...places].flatMap(([text, left]) => left.map((index) => ({text, index})));
  const isSameLength = before.length === after.length;
  const ops = gone.map(({text, index}) => {
    const at = fresh.findIndex(successorTest(field, isSameLength, {text, index}));
    const pair = at < 0 ? null : fresh.splice(at, 1)[0];
    return {field, key: '', from: text, to: pair?.text ?? null, index};
  });
  for (const {text, index} of fresh) ops.push({field, key: '', from: null, to: text, index});
  return ops;
}

/** @returns {RecordOp[]} between two JSON texts of one field */
function fieldOps(field, before, after) {
  if (before === after) return [];
  const [old, now] = [before, after].map((text) => (text ? JSON.parse(text) : null));
  const [records, nowRecords] = [recordsOf(field, old), recordsOf(field, now)];
  const ops = listOps(field, records, nowRecords);
  const [order, nowOrder] = [records, nowRecords].map((list) => JSON.stringify(list));
  if (!ops.length && order !== nowOrder)
    ops.push({field, key: ORDER_KEY, from: order, to: nowOrder, index: 0});
  const [oldValues, values] = [valuesOf(field, old), valuesOf(field, now)];
  for (const key of new Set([...oldValues.keys(), ...values.keys()])) {
    const [from, to] = [oldValues.get(key) ?? null, values.get(key) ?? null];
    if (from !== to) ops.push({field, key, from, to, index: 0});
  }
  return ops;
}

const opsBetween = (before, after) =>
  HISTORY_FIELDS.flatMap((field) => fieldOps(field, before[field], after[field]));
const turnedBack = ({from, to, ...rest}) => ({...rest, from: to, to: from});

function applyToList(records, {from, to, index}) {
  const at = from === null ? -1 : records.indexOf(from);
  if (from !== null && at < 0) return; // it has been changed without a step: nothing to take over
  if (from === null) records.splice(Math.min(index, records.length), 0, to);
  else if (to === null) records.splice(at, 1);
  else records[at] = to;
}

/** Puts the records that an order names into it; the others keep their places. */
function putInOrder(records, order) {
  const wanted = JSON.parse(order).filter((text) => records.includes(text));
  const isWanted = new Set(wanted);
  records.forEach((text, k) => {
    if (isWanted.has(text) && wanted.length) records[k] = wanted.shift();
  });
}

/** Makes the changes in the lists and values of a document. */
function applyOps(doc, ops) {
  for (const field of new Set(ops.map((op) => op.field))) {
    // an index is a place in the finished list: records come back from the first to the last, after the others have gone
    const isNew = (op) => !op.key && op.from === null;
    const own = ops
      .filter((op) => op.field === field)
      .sort((a, b) => isNew(a) - isNew(b) || (isNew(a) ? a.index - b.index : 0));
    const records = recordsOf(field, doc[field]);
    for (const op of own) {
      if (!op.key) applyToList(records, op);
      else if (op.key === ORDER_KEY) putInOrder(records, op.to);
      else if (op.to === null) delete doc[field][op.key];
      else doc[field][op.key] = JSON.parse(op.to);
    }
    if (!own.some((op) => !op.key || op.key === ORDER_KEY)) continue;
    const list = records.map((text) => JSON.parse(text));
    if (field === 'atlas') doc.atlas.marks = list;
    else doc[field] = list;
  }
}

/* ---------- what a step is called ---------- */

/** The patch and the operations of a step; the newest step is compared with the map as it is now. */
function contentOf(doc, step) {
  if (!step.snapshot) return {patch: step.patch, ops: step.ops || []};
  if (step.live?.edits !== editsMade) {
    const patch = patchFrom(step.snapshot, doc);
    step.live = {edits: editsMade, patch, ops: opsBetween(step.snapshot.objects, fieldTexts(doc))};
  }
  return step.live;
}

function kindOfOp({field, key}) {
  if (key === ORDER_KEY) return 'порядок объектов';
  return (key ? VALUE_KINDS : RECORD_KINDS)[field];
}
function actionOf({from, to}) {
  if (from === null) return 'Добавлено:';
  return to === null ? 'Удалено:' : 'Изменено:';
}
/** A layer or a mask that has only become older than the ground under it: it says nothing of what was done. */
function isOnlyStaleMark({field, key, from, to}) {
  if (key || !from || !to || !['terrainLayers', 'terrainMasks'].includes(field)) return false;
  const [before, after] = [from, to].map((text) => text.replaceAll(',"isStale":true', ''));
  return before === after;
}
const userNameIn = ({key, from, to}) => (key ? '' : nameIn(to ?? from));

/**
 * The name of a step in pieces, because the names given by people are never translated.
 * @returns {{text: string, isUser?: boolean}[]}
 */
function stepLabel(doc, step) {
  if (step.name) return [{text: step.name}, ...(step.of || [])];
  const {patch, ops: all} = contentOf(doc, step);
  const ops = all.filter((op) => !isOnlyStaleMark(op));
  if (!ops.length) {
    const t = toolById(step.tool);
    return [{text: t && !patch?.style ? toolLabel(t) : 'Правка карты'}];
  }
  // what was drawn says more than what followed from it
  const main = ops.find((op) => op.from === null) || ops.find((op) => op.to === null) || ops[0];
  const alike = ops.filter(
    (op) => kindOfOp(op) === kindOfOp(main) && actionOf(op) === actionOf(main),
  );
  const pieces = [{text: actionOf(main)}, {text: kindOfOp(main)}];
  const name = userNameIn(main);
  if (alike.length > 1) pieces.push({text: `×${alike.length}`});
  else if (name) pieces.push({text: name, isUser: true});
  return pieces;
}
const labelText = (pieces) => pieces.map(({text, isUser}) => (isUser ? text : tr(text))).join(' ');

/* ---------- taking a step out ---------- */

/** Joins the cells of a patch to a set of cells: `cells` is a Map from a tile to its bits. */
function addCells(cells, {tiles}) {
  for (const [index, {mask}] of tiles) {
    const bits = cells.get(index) || new Uint8Array(mask.length);
    for (let k = 0; k < mask.length; k++) bits[k] |= mask[k];
    cells.set(index, bits);
  }
}
function touchesCells(cells, {tiles}) {
  for (const [index, {mask}] of tiles) {
    const bits = cells.get(index);
    if (bits && bits.some((byte, k) => byte & mask[k])) return true;
  }
  return false;
}
function hasCell(cells, n, x, y) {
  if (!(x >= 0 && y >= 0 && x < n && y < n)) return false;
  const [cx, cy] = [Math.floor(x), Math.floor(y)];
  const tile = Math.floor(cy / TILE_SIDE) * tilesPerSide(n) + Math.floor(cx / TILE_SIDE);
  const cell = (cy % TILE_SIDE) * TILE_SIDE + (cx % TILE_SIDE);
  return !!((cells.get(tile)?.[cell >> 3] ?? 0) & (1 << (cell & 7)));
}

/** The points of a record on the map, in cells. */
function recordPoints({field, key}, text, n) {
  if (key || field === 'atlas' || !text) return [];
  const read = (record) => {
    if (record.item) return read(record.item);
    if (field === 'caves') return record.points.map(({x, y}) => [(x * n) / 1000, (y * n) / 1000]);
    if (record.buildings?.length) return record.buildings.flatMap(({pts}) => pts || []);
    if (record.course || record.pts) return record.course || record.pts;
    return Number.isFinite(record.x) ? [[record.x, record.y]] : [];
  };
  return read(JSON.parse(text));
}

/** Whether a drawn record stands on the cells: its points and the places between them. */
function standsOn(cells, op, n) {
  const points = recordPoints(op, op.to, n);
  return points.some(([x, y], k) => {
    const [toX, toY] = points[k + 1] || [x, y];
    const parts = Math.max(1, Math.ceil(Math.hypot(toX - x, toY - y)));
    for (let part = 0; part < parts; part++)
      if (hasCell(cells, n, x + ((toX - x) * part) / parts, y + ((toY - y) * part) / parts))
        return true;
    return false;
  });
}

/** The steps on the open way that are taken out by a later one which is itself still in force. */
function excludedSteps(history) {
  const gone = new Set();
  for (let step = history.at; step.parent; step = step.parent)
    if (!gone.has(step.id)) for (const id of step.excludes) gone.add(id);
  return gone;
}

/** What the members of an exclusion have left behind, for the steps after them. */
const newTrail = () => ({ids: new Set(), cells: new Map(), records: new Set(), hasStyle: false});
function leaveTrail(trail, step, {patch, ops}) {
  trail.ids.add(step.id);
  addCells(trail.cells, patch);
  trail.hasStyle ||= !!patch.style;
  for (const op of ops) if (op.to !== null) trail.records.add(recordKey(op, op.to));
}

/**
 * Whether a step goes on from what is on a trail. An exclusion or a merge can bring a record back from nothing: such a
 * step says itself what it belongs to, because an equal record may as well be a new one that somebody has drawn.
 */
const followsTrail = (trail, step, {patch, ops}) =>
  step.excludes.some((id) => trail.ids.has(id)) ||
  step.continues.some(({steps}) => steps.some((id) => trail.ids.has(id))) ||
  touchesCells(trail.cells, patch) ||
  (trail.hasStyle && !!patch.style) ||
  ops.some((op) => op.from !== null && trail.records.has(recordKey(op, op.from)));

/**
 * The steps of the open way that can only be taken out together. An earlier exclusion among them would bring back
 * everything that it has taken out, so all of that is taken out again.
 */
function linkedSteps(doc, step, chosen, gone) {
  const way = stepsTo(historyOf(doc).at);
  const members = new Set([step, ...chosen]);
  let size = 0;
  while (size !== members.size) {
    size = members.size;
    const trail = newTrail();
    for (const one of way) {
      const content = contentOf(doc, one);
      if (!members.has(one) && !followsTrail(trail, one, content)) continue;
      members.add(one);
      leaveTrail(trail, one, content);
      if (one === step || chosen.has(one) || gone.has(one.id)) continue;
      for (const back of way) if (one.excludes.includes(back.id)) members.add(back);
    }
  }
  return way.filter((one) => members.has(one));
}

/**
 * What goes together with a step: every later one on the same cells or records, directly or through another.
 * @param {object} doc
 * @param {Step} step
 * @param {Set<Step>} chosen steps that only stand on its ground and are taken out too
 * @returns {{members: Step[], linked: Step[], standing: Step[], cells: Map<number, Uint8Array>, ops: RecordOp[]}}
 *   `linked` are the members in force that nobody has chosen; `cells` and `ops` are what will change on the map
 */
function planExclusion(doc, step, chosen = new Set()) {
  const history = historyOf(doc);
  const gone = excludedSteps(history);
  const members = linkedSteps(doc, step, chosen, gone);
  const isAsked = (one) => one === step || chosen.has(one);
  const cells = new Map();
  const ops = [];
  for (const one of members) {
    // a linked exclusion and what it had taken out cancel each other
    if (gone.has(one.id) || (one.excludes.length && !isAsked(one))) continue;
    const content = contentOf(doc, one);
    addCells(cells, content.patch);
    ops.push(...content.ops);
  }
  const later = stepsTo(history.at).slice(stepDepth(step));
  const standing = later.filter((one) => {
    if (chosen.has(one)) return true;
    if (members.includes(one) || gone.has(one.id)) return false;
    return contentOf(doc, one).ops.some((op) => op.to !== null && standsOn(cells, op, doc.N));
  });
  const linked = members.filter((one) => !isAsked(one) && !gone.has(one.id));
  return {members, linked, standing, cells, ops};
}

/** Puts the cells and records that a step has changed back to what they were before it. */
function takeStepOut(doc, {patch, ops}) {
  const {N: n} = doc;
  for (const [index, tile] of patch.tiles) {
    const [x0, y0] = tileCorner(index, n);
    for (let cell = 0; cell < TILE_CELLS; cell++) {
      if (!(tile.mask[cell >> 3] & (1 << (cell & 7)))) continue;
      const i = (y0 + Math.floor(cell / TILE_SIDE)) * n + x0 + (cell % TILE_SIDE);
      if (tile.elev) doc.elev[i] = tile.elev[cell];
      if (tile.biome) doc.biome[i] = tile.biome[cell];
    }
  }
  applyOps(doc, ops.map(turnedBack));
  if (patch.style) applyStyle(patch.style);
}

/* ---------- another branch beside the open map ---------- */

/** The map at any step without going there: only what differs from the document as it is now. */
function stateAt(doc, target) {
  const history = historyOf(doc);
  const state = {tiles: new Map(), objects: fieldTexts(doc), style: null};
  const cross = ({tiles, objects, style}) => {
    for (const [index, tile] of tiles) {
      const own = state.tiles.get(index) || {};
      state.tiles.set(index, {elev: tile.elev || own.elev, biome: tile.biome || own.biome});
    }
    Object.assign(state.objects, objects);
    state.style = style || state.style;
  };
  const common = commonStep(history.at, target);
  for (let step = history.at; step !== common; step = step.parent)
    cross(contentOf(doc, step).patch);
  for (const step of stepsTo(target).slice(stepDepth(common))) cross(step.patch);
  return state;
}

const layerTile = (doc, state, index, layer) =>
  state.tiles.get(index)?.[layer] || copyTile(doc[layer], doc.N, tileCorner(index, doc.N));

/** What a merge does with a value of a cell: `take` the branch alone has changed it, `ask` both sides have. */
const MERGED_LAYERS = [
  {layer: 'elev', take: 1, ask: 2},
  {layer: 'biome', take: 4, ask: 8},
];
const TAKEN = 1 | 4;
const ASKED = 2 | 8;
const HEIGHTS_MERGED = 1 | 2;
const DIFFERS = 16; // the two maps are not the same here now

/**
 * @returns {{flags: Uint8Array, all: number, base: object, theirs: object, count: number, taken: number}} `flags` for
 *   every cell of the map, `all` of them together, and how many cells differ and are taken without a question
 */
function compareGround(doc, tip) {
  const {N: n} = doc;
  const base = stateAt(doc, commonStep(historyOf(doc).at, tip));
  const theirs = stateAt(doc, tip);
  const flags = new Uint8Array(n * n);
  let all = 0;
  for (const index of new Set([...base.tiles.keys(), ...theirs.tiles.keys()])) {
    const [x0, y0] = tileCorner(index, n);
    const [width, height] = [Math.min(TILE_SIDE, n - x0), Math.min(TILE_SIDE, n - y0)];
    for (const {layer, take, ask} of MERGED_LAYERS) {
      const was = layerTile(doc, base, index, layer);
      const other = layerTile(doc, theirs, index, layer);
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
          const cell = y * TILE_SIDE + x;
          const i = (y0 + y) * n + x0 + x;
          const own = doc[layer][i];
          if (own === other[cell]) continue;
          flags[i] |= DIFFERS;
          if (other[cell] !== was[cell]) flags[i] |= own === was[cell] ? take : ask;
          all |= flags[i];
        }
    }
  }
  let [count, taken] = [0, 0];
  for (const flag of flags) {
    if (flag) count++;
    if (flag & TAKEN) taken++;
  }
  return {flags, all, base, theirs, count, taken};
}

/**
 * The cells that both sides have changed differently, as connected places. A place is one question; the changes right
 * beside it are not a part of it and stay as they are.
 */
function findPlaces(flags, n) {
  const placeOf = new Int32Array(n * n);
  const places = [null]; // 0 in `placeOf` is a cell of no place
  const queue = [];
  const enter = (i, id) => {
    if (!(flags[i] & ASKED) || placeOf[i]) return;
    placeOf[i] = id;
    queue.push(i);
  };
  for (let start = 0; start < flags.length; start++) {
    if (!(flags[start] & ASKED) || placeOf[start]) continue;
    const box = [n, n, 0, 0];
    const place = {box, cells: 0, side: ''};
    const id = places.push(place) - 1;
    enter(start, id);
    while (queue.length) {
      const i = queue.pop();
      const x = i % n;
      const y = (i - x) / n;
      box[0] = Math.min(box[0], x);
      box[1] = Math.min(box[1], y);
      box[2] = Math.max(box[2], x + 1);
      box[3] = Math.max(box[3], y + 1);
      place.cells++;
      if (x > 0) enter(i - 1, id);
      if (x < n - 1) enter(i + 1, id);
      if (y > 0) enter(i - n, id);
      if (y < n - 1) enter(i + n, id);
    }
  }
  return {placeOf, places};
}

/**
 * Follows one record along the open way since the fork, through its changes, its deletion and a return. Equal content
 * is not enough after a deletion: only an exclusion or a merge that names the deletion brings the same record back.
 * @param {{step: Step, ops: RecordOp[]}[]} way
 * @param {RecordOp} op of the branch; it starts from the record at the fork
 * @param {Set<RecordOp>} used what belongs to another record with the same content
 * @returns {{to: ?string, steps: number[]}} what it is now and the ids of the steps that have made it so
 */
function followRecord(way, {field, key, from}, used) {
  const steps = [];
  const texts = new Set([from]);
  let to = from;
  const isReturn = ({excludes, continues}, text) => {
    const isNamed = (id) => steps.includes(id);
    if (texts.has(text) && excludes.some(isNamed)) return true;
    return continues.some(
      (one) => one.field === field && one.key === key && one.to === text && one.steps.some(isNamed),
    );
  };
  for (const {step, ops} of way) {
    const own = ops.find((op) => {
      if (op.field !== field || op.key !== key || op.from !== to || used.has(op)) return false;
      return to !== null || isReturn(step, op.to);
    });
    if (!own) continue;
    used.add(own);
    steps.push(step.id);
    to = own.to;
    if (to !== null) texts.add(to);
  }
  return {to, steps};
}

/** The record of the map with the id of a new one of the branch: an earlier merge has brought it, and it was changed. */
function twinOf({field, to}, ours) {
  if (!ID_LISTS[field]) return null;
  const {id} = JSON.parse(to);
  const records = recordsOf(field, JSON.parse(ours[field] ?? 'null'));
  return records.find((text) => JSON.parse(text).id === id) || null;
}

/**
 * The changes of records since the fork. An overlap is a record that both sides have changed differently.
 * @param {object} base JSON texts of the fields at the fork
 * @param {object} theirs the same in the branch
 * @param {object} ours the same on the map
 * @param {{step: Step, ops: RecordOp[]}[]} way the open one since the fork
 * @returns {{auto: RecordOp[], shared: {op: RecordOp, base: string, ours: ?string, steps: number[], side: string}[]}}
 */
function planRecords(base, theirs, ours, way) {
  const id = (op) => recordKey(op, op.from);
  const isOldOne = ({key, from}) => key || from !== null;
  const own = opsBetween(base, ours);
  const ownChanges = new Map(own.filter(isOldOne).map((op) => [id(op), op]));
  const ownNew = new Set(own.filter((op) => !isOldOne(op)).map((op) => recordKey(op, op.to)));
  const isOnMap = ({field, key}, text) =>
    !key && recordsOf(field, JSON.parse(ours[field] ?? 'null')).includes(text);
  const used = new Set();
  /** What the open way has made of a record; the steps do not know of an edit made without one. */
  const fateOf = (op) => {
    const fate = followRecord(way, op, used);
    const isKnown = fate.steps.length && (op.key || fate.to === null || isOnMap(op, fate.to));
    if (isKnown) return fate;
    const late = isOnMap(op, op.from) ? null : ownChanges.get(id(op));
    return {to: late ? late.to : op.from, steps: fate.steps};
  };
  const auto = [];
  const shared = [];
  for (const op of opsBetween(base, theirs)) {
    if (!isOldOne(op)) {
      const twin = twinOf(op, ours);
      if (twin === op.to || ownNew.has(recordKey(op, op.to))) continue;
      if (twin)
        shared.push({op: {...op, from: twin}, base: op.to, ours: twin, steps: [], side: ''});
      else auto.push(op);
      continue;
    }
    const {to, steps} = fateOf(op);
    if (to === op.from) auto.push(op);
    else if (to !== op.to)
      shared.push({op: {...op, from: to}, base: op.from, ours: to, steps, side: ''});
  }
  return {auto, shared};
}

/** The records that ours had deleted and the choice of theirs brings back. @returns {Provenance[]} */
const recordsBroughtBack = ({shared}) =>
  shared
    .filter(({ours, side}) => ours === null && side === 'theirs')
    .map(({op: {field, key, to}, steps}) => ({field, key, to, steps}));

/** What the open map would take from a branch. Nothing is changed. */
function planMerge(doc, branch) {
  const ground = compareGround(doc, branch.tip);
  const {placeOf, places} = findPlaces(ground.flags, doc.N);
  const {at} = historyOf(doc);
  const way = stepsTo(at)
    .slice(stepDepth(commonStep(at, branch.tip)))
    .map((step) => ({step, ops: contentOf(doc, step).ops}));
  const records = planRecords(ground.base.objects, ground.theirs.objects, fieldTexts(doc), way);
  return {branch, ground, placeOf, places, records, style: planStyle(doc, ground)};
}

/** The style counts as one value of the world: theirs is taken unless both sides have changed it. */
function planStyle(doc, {base, theirs}) {
  if (doc.kind !== 'world') return null;
  const [now, was, other] = [STYLE, base.style, theirs.style].map((style) =>
    JSON.stringify(styleResolve(style || STYLE)),
  );
  if (other === now || other === was) return null;
  return {style: theirs.style, isShared: now !== was, side: ''};
}

/** What a merge does with the records, as far as the sides have been chosen. @returns {RecordOp[]} */
const opsOfMerge = ({auto, shared}) => [
  ...auto,
  ...shared.filter(({side}) => side === 'theirs').map(({op}) => op),
];

function takeBranchIn(doc, {ground, placeOf, places, records, style}) {
  const {N: n} = doc;
  const {flags, theirs} = ground;
  for (const index of theirs.tiles.keys()) {
    const [x0, y0] = tileCorner(index, n);
    for (const {layer, take, ask} of MERGED_LAYERS) {
      const tile = layerTile(doc, theirs, index, layer);
      for (let y = y0; y < Math.min(n, y0 + TILE_SIDE); y++)
        for (let x = x0; x < Math.min(n, x0 + TILE_SIDE); x++) {
          const i = y * n + x;
          const isChosen = flags[i] & ask && places[placeOf[i]].side === 'theirs';
          if (flags[i] & take || isChosen) doc[layer][i] = tile[(y - y0) * TILE_SIDE + (x - x0)];
        }
    }
  }
  applyOps(doc, opsOfMerge(records));
  if (style && (!style.isShared || style.side === 'theirs')) applyStyle(style.style);
}

/* ---------- the ground while a task has it ---------- */

const hasHeights = ({tiles}) => [...tiles.values()].some(({elev: heights}) => heights);

/** Whether the way from the open map to a step changes any height. */
function crossesHeights(doc, target) {
  const {at} = historyOf(doc);
  const common = commonStep(at, target);
  const way = [at, target].flatMap((end) => stepsTo(end).slice(stepDepth(common)));
  return way.some((step) => hasHeights(contentOf(doc, step).patch));
}
