/* ================= Recipe: the order of its operations, what may be connected with what, and running it ================= */
// The ground goes through one chain of operations: each changes the heights that the one before it has left. Biomes and
// places read the ground at the place of the chain where they are connected. Roads and areas read only the sketch.

const stageById = ({ops}, id) => ops.find((op) => op.id === id) || null;
const opName = ({kind}) => GEN_KINDS[kind].name;
const isGroundOp = ({kind}) => GEN_KINDS[kind].gives === 'ground';

/** Whether an operation comes back to itself through the inputs. */
function hasRecipeLoop(recipe) {
  return recipe.ops.some((op) => {
    const seen = new Set();
    for (let at = op; at; at = stageById(recipe, at.input)) {
      if (seen.has(at.id)) return true;
      seen.add(at.id);
    }
    return false;
  });
}

/** @returns {string} why the result of one operation cannot go into another; empty when it can */
function connectBlock(recipe, from, to) {
  if (from === to) return 'Узел нельзя соединить с самим собой';
  const [{gives}, {takes, name}] = [GEN_KINDS[from.kind], GEN_KINDS[to.kind]];
  if (!takes) return `У узла «${tr(name)}» нет входа`;
  if (!gives) return `Узел «${tr(opName(from))}» ничего не передаёт дальше`;
  if (gives !== takes)
    return takes === 'plan'
      ? `Узел «${tr(name)}» читает эскиз, а не рельеф`
      : `Узлу «${tr(name)}» нужен рельеф, а не эскиз`;
  for (let at = from; at; at = stageById(recipe, at.input))
    if (at === to) return 'Получилось бы кольцо: результат узла вернулся бы в него самого';
  const other = recipe.ops.find((op) => op !== to && op.input === from.id && isGroundOp(op));
  if (gives === 'ground' && isGroundOp(to) && other)
    return `Рельеф идёт одной цепочкой, и после узла «${tr(opName(from))}» уже стоит «${tr(opName(other))}»`;
  return '';
}

/** @returns {GenOp[]} in the order of their work; operations without an input are left out */
function orderedOps(recipe) {
  const order = [];
  const visit = (op) => {
    order.push(op);
    const next = recipe.ops.filter(({input}) => input === op.id);
    // what only reads the ground reads it before the next operation changes it
    for (const one of next.filter((op2) => !isGroundOp(op2))) visit(one);
    for (const one of next.filter(isGroundOp)) visit(one);
  };
  for (const op of recipe.ops) if (!GEN_KINDS[op.kind].takes) visit(op);
  return order;
}
const looseOps = (recipe) => {
  const reached = new Set(orderedOps(recipe));
  return recipe.ops.filter((op) => !reached.has(op));
};

/** @returns {string} why a recipe cannot be counted; empty when it can */
function recipeBlock(recipe, doc = active) {
  const [loose] = looseOps(recipe);
  if (loose) return `Узел «${tr(opName(loose))}» ни к чему не подключён`;
  const ends = recipe.ops.filter(
    (op) => isGroundOp(op) && !recipe.ops.some((next) => next.input === op.id && isGroundOp(next)),
  );
  if (ends.length > 1) return 'В рецепте две отдельные цепочки рельефа: оставьте одну';
  const works = recipe.ops.filter(({kind, mode}) => GEN_KINDS[kind].category && mode === 'run');
  if (!works.length) return 'Все этапы пропущены или закреплены: считать нечего';
  const kept = recipe.ops.filter(({mode}) => mode === 'keep');
  const variant = shownVariant(doc);
  if (kept.length && !variant) return 'Закрепить можно этап показанного варианта, а его пока нет';
  if (kept.length && variant.n !== doc.N)
    return 'Закреплённый этап посчитан для другой сетки карты: посчитайте его заново';
  const missing = kept.find(({kind}) => !variant.done.has(GEN_KINDS[kind].category));
  if (missing) return `В показанном варианте нет этапа «${tr(opName(missing))}»: закрепить нечего`;
  return '';
}

/* ---------- changes of a recipe ---------- */

const changedOp = (recipe, id, changes) =>
  recipe.ops.map((op) => (op.id === id ? {...op, ...changes} : op));

function connectOps(recipe, from, to) {
  return changedOp(recipe, to.id, {input: from.id});
}
/** What stood behind the operation joins what stood before it, as far as they fit. */
function withoutOp(recipe, op) {
  return recipe.ops
    .filter((one) => one !== op)
    .map((one) => {
      if (one.input !== op.id) return one;
      const before = stageById(recipe, op.input);
      const fits = before && GEN_KINDS[before.kind].gives === GEN_KINDS[one.kind].takes;
      if (fits) return {...one, input: before.id};
      return withoutFields(one, 'input');
    });
}
function withNewOp(recipe, kind) {
  const {takes} = GEN_KINDS[kind];
  const op = {id: newStructureId(), kind, mode: 'run', params: {}, x: 420, y: 320};
  const grounds = orderedOps(recipe).filter(isGroundOp);
  const last = grounds.at(-1);
  // a change of the ground goes to the end of the chain, but before the rivers: their beds stay clean
  const rivers = grounds.find((one) => one.kind === 'rivers');
  if (takes === 'plan') op.input = recipe.ops.find((one) => one.kind === 'sketch')?.id;
  else if (takes === 'ground' && isGroundOp(op) && rivers && rivers.input) {
    op.input = rivers.input;
    return [...changedOp(recipe, rivers.id, {input: op.id}), op];
  } else if (takes === 'ground' && last) op.input = last.id;
  if (!op.input) delete op.input;
  return [...recipe.ops, op];
}
/** @returns {string} why one more operation of a kind cannot be added */
function addOpBlock(recipe, kind) {
  const count = recipe.ops.filter((op) => op.kind === kind).length;
  return count >= GEN_KINDS[kind].most ? 'Такой узел в рецепте уже есть' : '';
}

/** The neighbour in the chain of the ground that an operation can change places with. */
function swapPartner(recipe, op, step) {
  if (!isGroundOp(op) || GEN_KINDS[op.kind].takes !== 'ground') return null;
  const other =
    step < 0
      ? stageById(recipe, op.input)
      : recipe.ops.find((one) => one.input === op.id && isGroundOp(one));
  return other && GEN_KINDS[other.kind].takes === 'ground' ? other : null;
}
/** Two neighbours change places; what only reads the ground stays with the place and not with the operation. */
function swappedOps(recipe, op, step) {
  const other = swapPartner(recipe, op, step);
  const [first, second] = step < 0 ? [other, op] : [op, other];
  return recipe.ops.map((one) => {
    if (one === first) return {...one, input: second.id};
    if (one === second) return {...one, input: first.input};
    if (one.input === second.id) return {...one, input: first.id};
    if (one.input === first.id) return {...one, input: second.id};
    return one;
  });
}

/* ---------- running ---------- */

const GEN_STAGES = {
  relief: genRelief,
  erosion: genErosion,
  soften: genSoften,
  rivers: genRivers,
  biomes: genBiomes,
  places: genPlaces,
  roads: genRoads,
  zones: genZones,
};
/** Fields of a run that hold the records of a category. */
const RUN_LISTS = {rivers: 'rivers', places: 'pois', roads: 'roads', zones: 'zones'};

function opValues(op, sk) {
  return Object.fromEntries(
    GEN_KINDS[op.kind].params.map((param) => [param.id, paramValue(op, param, sk)]),
  );
}
/** A pinned stage takes what the shown variant has. */
function keepStage(run, {kind}, kept) {
  if (kind === 'relief') run.H = kept.H.slice();
  const field = RUN_LISTS[GEN_KINDS[kind].category];
  if (kind === 'biomes') run.B = kept.B?.slice() || null;
  if (!field) return;
  for (const record of kept[field]) {
    const copy = structuredClone(record);
    run[field].push(copy);
    if (kept.origins.has(record)) run.origins.set(copy, kept.origins.get(record));
    if (kind === 'rivers' && run.H) carveInRun(run, copy);
  }
}

/**
 * Goes through a recipe on copies.
 * @param {GenRecipe} recipe
 * @param {{sk: object, n: number, Nsk: number, S: number, seed: number, ground: Float32Array, kept: ?object}} given
 *   `ground`: the heights of the map from the sea level; `kept`: the variant that pinned stages are taken from
 * @returns {Generator<string|{text: string, share: number}, {run: GenRun, done: Set<string>}>}
 */
function* recipeGen(recipe, {ground, kept, ...given}) {
  const order = orderedOps(recipe);
  const values = Object.assign({}, ...order.map((op) => opValues(op, given.sk)));
  const run = newGenRun({...given, values});
  const done = new Set();
  for (const op of order) {
    const {category} = GEN_KINDS[op.kind];
    if (op.kind === 'map' || (op.kind === 'relief' && op.mode === 'skip')) run.H = ground.slice();
    if (!category || op.mode === 'skip') continue;
    if (op.mode === 'keep') keepStage(run, op, kept);
    else yield* GEN_STAGES[op.kind](run, opValues(op, given.sk));
    done.add(category);
    if (run.H) yield {text: opName(op), share: null, heights: run.H};
  }
  return {run, done};
}

let isGenerating = false; // the shared tools work on the ground of a run: nothing may be drawn or saved from it

/**
 * Lets a generator use the globals `N`, `elev` and `meta.km` for its own ground. They are put there only for the time of
 * one step and taken back before anything else can run, also after an error.
 */
function isolatedRun(generator, size) {
  const own = {n: size.n, heights: new Float32Array(0), km: size.km};
  return {
    next() {
      const live = {n: N, heights: elev, km: meta.km};
      [N, elev, meta.km] = [own.n, own.heights, own.km];
      isGenerating = true;
      try {
        return generator.next();
      } finally {
        own.heights = elev;
        [N, elev, meta.km] = [live.n, live.heights, live.km];
        isGenerating = false;
      }
    },
  };
}
