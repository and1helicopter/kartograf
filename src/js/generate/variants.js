/* ================= Variants: results of a recipe in memory, one of them shown, and how they are counted ================= */
// A variant never touches the map, the sketch or the history. Its grids are not saved: after the project is opened again
// its recipe and seed are still there, and the variant is counted anew.

const VARIANT_MEMORY = 220 * 1024 * 1024; // bytes of the grids of one map
const MAX_VARIANTS = 6; // with grids
const VARIANT_SLICE = 45; // ms of work before the page may answer
const PREVIEW_PAUSE = 700; // ms between the pictures of an unfinished relief

/**
 * @typedef {object} Variant
 * @property {string} id the same as of its note in `doc.generation.variants`
 * @property {number} n cells of the side
 * @property {number} km
 * @property {number} sea level of the sea when it was counted; `H` is counted from it
 * @property {?Float32Array} H null when no stage has touched the relief
 * @property {?Uint8Array} B
 * @property {object[]} rivers
 * @property {object[]} pois
 * @property {object[]} roads
 * @property {object[]} zones
 * @property {Map<object, string>} origins record → id of the element of the sketch
 * @property {Set<string>} done categories that it has
 * @property {string} mapPrint the map that it was counted for
 * @property {string} area what part of the map it is for, see `GEN_PLACES`
 *
 * @typedef {object} GenSession what is open in «Генерация» of one map; it is not saved
 * @property {Variant[]} variants
 * @property {string} shown id of a variant
 * @property {Record<string, string>} sources category → id of the variant it is taken from, when not the shown one
 * @property {Record<string, 'yes'|'no'>} categories decisions
 * @property {Map<string, 'yes'|'no'>} items decisions by the key of an item
 * @property {Record<string, boolean>} allow categories whose protection is lifted for this proposal
 * @property {object[]} transfers proposals made of elements of the sketch, see `proposeFromSketch`
 * @property {?GenReview} review
 * @property {number} seed
 * @property {string} area
 * @property {number} soft share of the side of the map over which an area fades out
 */
/** @type {WeakMap<object, GenSession>} */
const genSessions = new WeakMap();
/** @returns {GenSession} */
function genSession(doc = active) {
  if (!genSessions.has(doc))
    genSessions.set(doc, {
      ...{variants: [], shown: '', sources: {}, categories: {}, items: new Map(), allow: {}},
      ...{transfers: [], review: null, seed: 0, area: 'all', soft: 0.05, frame: null},
    });
  return genSessions.get(doc);
}
const variantById = (id, doc = active) =>
  genSession(doc).variants.find((variant) => variant.id === id) || null;
const shownVariant = (doc = active) => variantById(genSession(doc).shown, doc);
/** The variant that a category is taken from. */
const sourceOf = (category, doc = active) =>
  variantById(genSession(doc).sources[category], doc) || shownVariant(doc);
const variantNote = (id, doc = active) =>
  generationOf(doc).variants.find((note) => note.id === id) || null;

const genTask = (doc = active) =>
  runningTasks.find((task) => task.doc === doc && task.isGeneration) || null;

/* ---------- the state of the map ---------- */

let knownPrint = {key: '', print: ''};
/** Everything that a proposal is compared with. The same map gives the same text, so an undone edit does no harm. */
function mapPrint(doc = active) {
  if (doc === active) saveActive();
  const key = `${doc.id}:${doc.N}:${editsMade}:${historyOf(doc).at.id}`;
  if (knownPrint.key === key && knownPrint.doc === doc) return knownPrint.print;
  const {elev: heights, biome: biomes} = doc;
  let print = 2166136261;
  for (let i = 0; i < heights.length; i++)
    print = Math.imul(print ^ Math.round(heights[i] * 20) ^ (biomes[i] << 24), 16777619);
  const lists = ['rivers', 'roads', 'pois', 'zones', 'plots', 'proposals'];
  const records = textHash(JSON.stringify(lists.map((list) => doc[list])));
  knownPrint = {key, doc, print: `${doc.N}:${doc.km}:${seaLevel()}:${print >>> 0}:${records}`};
  return knownPrint.print;
}

/* ---------- counting ---------- */

/** @returns {?Block} why nothing can be counted now */
function countBlock() {
  if (genTask())
    return {reason: 'Вариант уже считается', fixLabel: 'Показать задачи', fix: openTasks};
  const busy = projectBlock();
  if (busy) return busy;
  const recipe = openRecipe();
  const needsSketch = recipe.ops.some(
    ({kind, mode}) => mode === 'run' && ['relief', 'biomes', 'zones', 'roads'].includes(kind),
  );
  if (needsSketch && !hasSomethingToRead())
    return {
      reason: 'В эскизе пока нечего читать: обведите сушу или проведите хребет',
      fixLabel: 'Открыть эскиз',
      fix: () => switchSpace('sketch'),
    };
  const reason = recipeBlock(recipe);
  return reason ? {reason} : null;
}
function hasSomethingToRead() {
  if (isSketchEmpty(sketch)) return false;
  const {land, lines, marks} = sketchForGenerator();
  return land.some(({cut}) => !cut) || lines.length > 0 || marks.length > 0;
}

const nextVariantName = () => {
  const names = new Set(generationOf().variants.map(({name}) => name));
  let k = names.size + 1;
  while (names.has(`${tr('Вариант')} ${k}`)) k++;
  return `${tr('Вариант')} ${k}`;
};

/** Everything a run needs, copied before its first step: the map may be edited, and another one opened meanwhile. */
function runInput(seed) {
  const sea = seaLevel();
  for (const {element} of sketchRefs()) element.id ||= newStructureId(); // a record remembers its element
  const sk = sketchForGenerator(sketch || emptySketch());
  return {
    ...{sk, seed, n: N, Nsk: N, S: meta.km * 1000},
    ground: sea ? elev.map((height) => height - sea) : elev.slice(),
    kept: shownVariant(),
  };
}

/**
 * Counts a variant beside the map. Nothing waits for it, and the map changes only by «Применить».
 * @param {GenVariantNote} [known] a variant of the project whose grids are not in memory
 */
async function countVariant(known = null) {
  const block = countBlock();
  if (block) {
    showBlock(null, block);
    return;
  }
  saveActive();
  const doc = active;
  const session = genSession();
  const recipe = structuredClone(known?.recipe || openRecipe());
  const seed = known?.seed ?? genSeed();
  const input = runInput(seed);
  const given = {n: N, km: meta.km, sea: seaLevel(), mapPrint: mapPrint(), area: session.area};
  const places = {frame: session.frame, soft: session.soft};
  const name = known?.name || nextVariantName();
  const task = startTask({name: `Генерация: ${name}`, locks: 'nothing', canStop: true});
  task.isGeneration = true;
  renderGeneration();
  try {
    const generator = isolatedRun(recipeGen(recipe, input), given);
    const {run, done} = await runVariant(generator, task, given.n);
    if (!isDocOpen(doc)) return;
    const {H, B, rivers, pois, roads, zones, origins} = run;
    const id = known?.id || newStructureId();
    const variant = {...{id, ...given, ...places, H, B, rivers, pois, roads, zones, origins, done}};
    takeVariant(doc, variant, {
      id,
      name,
      seed,
      at: Date.now(),
      isFavourite: !!known?.isFavourite,
      recipe,
    });
  } catch (error) {
    if (error === GEN_STOP) toast('Расчёт остановлен. Карта и эскиз не изменились');
    else {
      console.error(error);
      toast(`Не получилось посчитать вариант: ${error?.message || error}`);
    }
  } finally {
    task.end();
    renderGeneration();
    syncRibbon();
  }
}

async function runVariant(generator, task, n) {
  let pictureAt = 0;
  let sliceFrom = performance.now();
  for (;;) {
    const {value, done} = generator.next();
    if (done) return value;
    if (performance.now() - sliceFrom < VARIANT_SLICE && !value?.heights) continue;
    task.show(typeof value === 'string' ? value : value.text, value?.share ?? null);
    if (value?.heights && performance.now() - pictureAt > PREVIEW_PAUSE) {
      drawTaskPreview(task, value.heights, n);
      pictureAt = performance.now();
    }
    await taskPause();
    if (task.isStopped) throw GEN_STOP;
    sliceFrom = performance.now();
  }
}

/* ---------- keeping ---------- */

const variantBytes = ({H, B}) => (H?.byteLength || 0) + (B?.byteLength || 0);

function takeVariant(doc, variant, note) {
  const session = genSession(doc);
  session.variants = [...session.variants.filter(({id}) => id !== variant.id), variant];
  const notes = generationOf(doc).variants.filter(({id}) => id !== note.id);
  setGeneration({variants: trimNotes([...notes, note])}, doc);
  showVariant(variant.id, doc);
  trimVariants(doc);
  if (doc === active)
    toast(`${note.name}: ${tr('готов. Он показан на 2D-карте, карта не изменилась')}`);
}
/** The oldest notes go first; a favourite stays as long as anything else can go. */
function trimNotes(notes) {
  const kept = [...notes];
  while (kept.length > MAX_VARIANT_NOTES) {
    const k = kept.findIndex(({isFavourite}) => !isFavourite);
    kept.splice(Math.max(0, k), 1);
  }
  return kept;
}
/** Frees the grids of the oldest variants and says which ones have to be counted again. */
function trimVariants(doc) {
  const session = genSession(doc);
  const isUsed = ({id}) => id === session.shown || Object.values(session.sources).includes(id);
  const dropped = [];
  const isOver = () =>
    session.variants.length > MAX_VARIANTS ||
    session.variants.reduce((sum, one) => sum + variantBytes(one), 0) > VARIANT_MEMORY;
  while (isOver()) {
    const free = session.variants.filter((variant) => !isUsed(variant));
    const oldest = free.find(({id}) => !variantNote(id, doc)?.isFavourite) || free[0];
    if (!oldest) break; // what is on the screen stays
    session.variants = session.variants.filter((variant) => variant !== oldest);
    dropped.push(variantNote(oldest.id, doc)?.name || '');
  }
  if (dropped.length)
    toast(
      `${tr('Память для вариантов занята. Выгружены, их можно пересчитать')}: ${dropped.join(', ')}`,
    );
}

/** Another variant is looked at: the decisions on single items belonged to the earlier one. */
function showVariant(id, doc = active) {
  const session = genSession(doc);
  Object.assign(session, {shown: id, sources: {}, items: new Map(), review: null});
  reviewChanged();
}
function takeFromVariant(category, id) {
  const session = genSession();
  const sources = {...session.sources, [category]: id};
  if (id === session.shown) delete sources[category];
  Object.assign(session, {sources, review: null});
  reviewChanged();
}
function changeVariantNote(id, changes) {
  const variants = generationOf().variants.map((note) =>
    note.id === id ? {...note, ...changes} : note,
  );
  setGeneration({variants});
  renderGeneration();
}
async function renameVariant(note) {
  const name = await askName({
    ...{title: 'Название варианта', value: note.name, goText: 'Переименовать'},
    maxLength: MAX_STRUCTURE_NAME,
  });
  if (name?.trim()) changeVariantNote(note.id, {name: name.trim()});
}
function forgetVariant(id) {
  const session = genSession();
  session.variants = session.variants.filter((variant) => variant.id !== id);
  setGeneration({variants: generationOf().variants.filter((note) => note.id !== id)});
  if (session.shown === id) showVariant('');
  else {
    for (const [category, source] of Object.entries(session.sources))
      if (source === id) delete session.sources[category];
    session.review = null;
    reviewChanged();
  }
}

/** The seed of the next variant: what the person has typed, or the one of the sketch. */
const genSeed = () => genSession().seed || sketch?.opt?.seed || meta.seed;
function countAnotherVariant() {
  genSession().seed = 1 + Math.floor(Math.random() * 999998);
  countVariant();
}
