/* ================= Saved history: which steps go with a project and how they are written ================= */
// A project carries the last steps of every document, its named branches and its versions. The browser keeps them as they
// are, with exact heights; a file holds them as text in the optional key `history`, in half metres like its ground. The
// history of the session is only read here: nothing in it is settled, moved or shortened.
const SAVED_HISTORY = 1; // the version of the key `history`
const MAX_FILE_HISTORY = 64 * MEGABYTE; // bytes of the whole key in a file; reading counts no more than is written
const MAX_BROWSER_STEPS = 64 * MEGABYTE; // of ordinary steps in one record; named branches are stored whatever they take
const byteLength = (text) => new Blob([text]).size;

/** Heights in the half metres of a project file. */
function halvesOf(heights) {
  const halves = new Int16Array(heights.length);
  for (let i = 0; i < halves.length; i++)
    halves[i] = clamp(Math.round(heights[i] * 2), -32768, 32767);
  return halves;
}
const bytesOf = ({buffer, byteOffset, byteLength}) =>
  new Uint8Array(buffer, byteOffset, byteLength);

/** How the numbers of a step are kept. */
const FILE_FORM = {
  heights: (tile) => b64(bytesOf(halvesOf(tile))),
  bytes: b64,
  terrain: (tiles) => packTerrainTiles(tiles),
};
const BROWSER_FORM = {
  heights: (tile) => tile,
  bytes: (tile) => tile,
  terrain: (tiles) => new Map(tiles),
};

/** The patch of a step with everything that belongs to it by now; `settleStep` would do the same for good. */
function wholePatch(step, doc) {
  const patch = patchOf(step, doc);
  const history = historyOf(doc);
  if (step.snapshot || step !== history.at || !history.texts) return patch;
  const texts = fieldTexts(doc);
  const late = HISTORY_FIELDS.filter((field) => texts[field] !== history.texts[field]);
  const earlier = Object.fromEntries(late.map((field) => [field, history.texts[field]]));
  return {...patch, objects: {...earlier, ...patch.objects}};
}

const clipText = (text, length = MAX_STEP_NAME) => String(text ?? '').slice(0, length);
const clipPieces = (pieces) =>
  pieces.slice(0, MAX_NAME_PIECES).map(({text, isUser}) => {
    const own = {text: clipText(text)};
    return isUser ? {...own, isUser: true} : own;
  });

function packStep(step, doc, form) {
  const {id, parent, at, tool: made, name, of, excludes, continues} = step;
  const {tiles, terrain, objects, style} = wholePatch(step, doc);
  const packed = {id, parent: parent.id, at, tool: clipText(made, MAX_TOOL_NAME)};
  packed.objects = {...objects};
  packed.tiles = [...tiles].map(([index, tile]) => [
    index,
    tile.elev && form.heights(tile.elev),
    tile.biome && form.bytes(tile.biome),
    form.bytes(tile.mask),
  ]);
  if (terrain.size) packed.terrain = form.terrain(terrain);
  if (name) packed.name = clipText(name);
  if (of) packed.of = clipPieces(of);
  if (excludes.length) packed.excludes = excludes;
  if (continues.length) packed.continues = continues;
  if (style) packed.style = style;
  return packed;
}

/* ---------- which steps ---------- */

/**
 * @typedef {object} TakenBranch
 * @property {number} id
 * @property {string} name
 * @property {boolean} isMain
 * @property {number} at
 * @property {number} tip id of its last step
 * @property {number} fork how deep it leaves the open way
 * @property {Step[]} own the steps after that
 */

/**
 * The history of a document as it is now. The session goes on while a file is being packed: it may move along the
 * history, trim it or drop a branch, and nothing of that reaches what has been taken.
 */
function takeHistory(doc) {
  const {root, at, open, branches} = historyOf(doc);
  const way = stepsTo(open.tip);
  const about = ({id, name, isMain, at: since}) => ({id, name, isMain: !!isMain, at: since});
  const others = branches
    .filter((branch) => branch !== open)
    .map((branch) => {
      const fork = stepDepth(commonStep(open.tip, branch.tip));
      const own = stepsTo(branch.tip).slice(fork);
      return {...about(branch), tip: branch.tip.id, fork, own};
    });
  return {
    ...{doc, id: doc.id, size: doc.N, root: {id: root.id, at: root.at}, way, others},
    ...{open: about(open), at: at.id, here: stepDepth(at), count: savingOptions.steps},
  };
}

const isNamedByPerson = ({name, isMain}) => !!name && !isMain;

/**
 * The part of a history that is kept: a window of the open way, from `start` to `end`, and the branches with a name,
 * «Основная» among them: only the continuations that nobody has named stay behind. The
 * window can be cut down to `least` and `endLeast` without losing the open state or a named branch.
 * @param {object} taken see `takeHistory`
 * @param {Set<object>} without named branches that a person has agreed to leave out
 */
function planKept(taken, without) {
  const {way, others, open, here, count} = taken;
  const named = others.filter((branch) => branch.name && !without.has(branch));
  const forks = named.map(({fork}) => fork);
  // the steps that only the open branch has: a branch with a name is kept whole
  const isOpenKept = isNamedByPerson(open) && !without.has(open);
  if (isOpenKept) forks.push(Math.max(0, ...others.map(({fork}) => fork)));
  if ((!count || !way.length) && !forks.length) return null;
  const least = Math.min(here, ...forks);
  const start = Math.max(0, Math.min(way.length - count, least));
  return {
    ...{taken, named, start, least, isProtected: named.length > 0 || isOpenKept},
    end: way.length,
    endLeast: isOpenKept ? way.length : Math.max(here, ...forks),
  };
}

/** Parents always come before their children. */
const keptSteps = ({taken, start, end, named}) => [
  ...new Set([...taken.way.slice(start, end), ...named.flatMap(({own}) => own)]),
];

/** What a kept part says besides its steps. */
function describeKept({taken, start, end, named}) {
  const {root: first, way, open, size, at} = taken;
  const root = way[start - 1] || first;
  const branches = [{...open, tip: (way[end - 1] || first).id}, ...named];
  return {
    ...{size, root: {id: root.id, at: root.at}, open: open.id, at},
    branches: branches.map(({id, name, isMain, tip, at: since}) => ({
      ...{id, name: clipText(name, MAX_BRANCH_NAME), isMain, tip, at: since},
    })),
  };
}

/** The oldest step that may go: first behind the open state, then the newest one ahead of it. */
function cutOneStep(parts) {
  const cuts = parts.flatMap((part) => {
    const {way} = part.taken;
    if (part.start < part.least) return [{part, step: way[part.start], isBehind: true}];
    return part.end > part.endLeast ? [{part, step: way[part.end - 1], isBehind: false}] : [];
  });
  const behind = cuts.filter(({isBehind}) => isBehind);
  const list = behind.length ? behind : cuts;
  if (!list.length) return null;
  const {part, step, isBehind} = list.reduce((a, b) => (b.step.at < a.step.at ? b : a));
  if (isBehind) part.start++;
  else part.end--;
  return step;
}

/**
 * Chooses the steps of all documents that go into a limit. Ordinary steps go first, the oldest before the others.
 * @param {object[]} histories see `takeHistory`
 * @param {{sizes: Map<Step, number>, limit: number, without?: Set<object>, sizeOfPart?: (part: object) => number}} options
 *   `sizeOfPart`: what a document takes besides its steps
 * @returns {{parts: object[], size: number, dropped: number, isFitting: boolean}}
 */
function keepWithin(histories, {sizes, limit, without = new Set(), sizeOfPart = () => 0}) {
  const parts = histories.map((taken) => planKept(taken, without)).filter(Boolean);
  let size = 0;
  for (const part of parts) {
    size += sizeOfPart(part);
    for (const step of keptSteps(part)) size += sizes.get(step);
  }
  let dropped = 0;
  while (size > limit) {
    const step = cutOneStep(parts);
    if (!step) break;
    size -= sizes.get(step);
    dropped++;
  }
  return {parts, size, dropped, isFitting: size <= limit};
}

/** Every step that any choice could keep. */
const stepsToPack = (histories) =>
  histories.flatMap((taken) => {
    const part = planKept(taken, new Set());
    return part ? keptSteps(part).map((step) => [step, taken.doc]) : [];
  });

/* ---------- for the browser ---------- */

/** @type {WeakMap<object, () => {history: ?object, historyBytes: number}>} the smallest form of a taken history */
const smallHistories = new WeakMap();
/** The same history with named branches only; without them there is nothing that has to stay. */
const leastHistory = (history) => smallHistories.get(history)();

/** Copies of what the record needs: the map may be edited before the database has taken it. */
function browserHistory() {
  const histories = projectDocs().map(takeHistory);
  const [packed, sizes] = [new Map(), new Map()];
  for (const [step, doc] of stepsToPack(histories)) {
    packed.set(step, packStep(step, doc, BROWSER_FORM));
    sizes.set(step, patchBytes(wholePatch(step, doc)));
  }
  const make = (limit, isWorth) => {
    const {parts, size} = keepWithin(histories, {sizes, limit});
    const kept = parts.filter(isWorth);
    if (!kept.length) return {history: null, historyBytes: 0};
    const docsKept = kept.map((part) => [
      part.taken.id,
      {...describeKept(part), steps: keptSteps(part).map((step) => packed.get(step))},
    ]);
    return {history: {v: SAVED_HISTORY, docs: Object.fromEntries(docsKept)}, historyBytes: size};
  };
  // what has to stay takes nothing from the ordinary steps of the other documents
  const {size: heldBytes} = keepWithin(histories, {sizes, limit: 0});
  const usual = make(heldBytes + MAX_BROWSER_STEPS, () => true);
  if (usual.history)
    smallHistories.set(usual.history, () => make(0, ({isProtected}) => isProtected));
  return usual;
}

/* ---------- for a file ---------- */

const HISTORY_FRAME = 64; // bytes of `,"history":{"v":1,"docs":{},"versions":[]}`
const PART_FRAME = 128; // of the rest of a document, and of ids that grow longer when its beginning is cut

const headOfPart = (part) =>
  `${JSON.stringify(part.taken.id)}:${JSON.stringify(describeKept(part)).slice(0, -1)}`;

/** Named branches with the size of what only they have. */
function namedBranchSizes(parts, {sizes, without}) {
  const sizeOf = (steps) => steps.reduce((sum, step) => sum + (sizes.get(step) || 0), 0);
  return parts.flatMap(({taken: {open, way}, named, start, end}) => {
    const all = named.map((branch) => ({branch, name: branch.name, size: sizeOf(branch.own)}));
    if (isNamedByPerson(open) && !without.has(open))
      all.push({branch: open, name: open.name, size: sizeOf(way.slice(start, end))});
    return all;
  });
}

/**
 * Takes the histories and the list of versions at this moment; what it gives back packs them for a file. Named branches
 * and versions that cannot fit are left out only there, the biggest first, and are named, so that the person is asked
 * before anything is written.
 * @returns {() => Promise<{text: string, dropped: number, leftOut: string[]}>} an empty text: there is no history to keep
 */
function takeFileHistory() {
  const histories = projectDocs().map(takeHistory);
  const [texts, sizes] = [new Map(), new Map()];
  for (const [step, doc] of stepsToPack(histories)) {
    texts.set(step, JSON.stringify(packStep(step, doc, FILE_FORM)));
    sizes.set(step, byteLength(texts.get(step)) + 1);
  }
  const packVersions = takeVersionTexts();
  return async () => {
    const {versions, leftOut} = await packVersions(MAX_FILE_HISTORY - HISTORY_FRAME);
    return joinHistory({histories, texts, sizes, versions, leftOut});
  };
}

/** @param {{versions: {name: string, text: string, size: number}[], leftOut: string[]}} options */
function joinHistory({histories, texts, sizes, versions, leftOut}) {
  const without = new Set();
  let left = versions;
  for (;;) {
    const {parts, dropped, isFitting} = keepWithin(histories, {
      limit: MAX_FILE_HISTORY - HISTORY_FRAME - left.reduce((sum, {size}) => sum + size, 0),
      sizeOfPart: (part) => byteLength(headOfPart(part)) + PART_FRAME,
      ...{sizes, without},
    });
    const all = [...namedBranchSizes(parts, {sizes, without}), ...left];
    if (isFitting || !all.length) {
      const textOfPart = (part) =>
        `${headOfPart(part)},"steps":[${keptSteps(part)
          .map((step) => texts.get(step))
          .join()}]}`;
      const docTexts = isFitting ? parts.map(textOfPart) : [];
      const isEmpty = !docTexts.length && !left.length;
      const lists = `"docs":{${docTexts.join()}},"versions":[${left.map(({text}) => text).join()}]`;
      return {text: isEmpty ? '' : `{"v":${SAVED_HISTORY},${lists}}`, dropped, leftOut};
    }
    const biggest = all.reduce((a, b) => (b.size > a.size ? b : a));
    leftOut.push(biggest.name);
    if (biggest.branch) without.add(biggest.branch);
    else left = left.filter((version) => version !== biggest);
  }
}
