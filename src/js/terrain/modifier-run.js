/* ================= «Пересчёт операций»: terrain operations and masks that follow the map, calculated beside it ================= */
// The task works on copies and locks nothing. Any edit of the map makes its work useless: it stops by itself and begins
// again after the edit. Only a complete result of the map as it is now goes into the document, in one turn of the page.
// It joins the step of the edit that has asked for it, so one Ctrl+Z takes both back.

const RECALC_DELAY = 400; // ms after the last edit
const RECALC_NAME = 'Пересчёт операций';
/**
 * @typedef {object} RecalcJob
 * @property {object} doc
 * @property {Task} task
 * @property {boolean} isAsked by the button: the result is a step of its own
 * @property {object} input see `recalcInput`
 * @property {Step} step the newest one when it began
 * @property {{N: number, terrainLayers: TerrainLayer[], terrainMasks: TerrainMask[], terrainTiles: Map}} staged the lists
 *   and the tiles that will take the place of the ones of the document
 * @property {Float32Array} surface the heights with the layers that have been done so far
 * @property {boolean} hasChanged whether anything lower has become different
 * @property {boolean} isOutdated the map has changed meanwhile
 */
/** @type {{timer: number, job: ?RecalcJob, refused: ?object}} `refused`: the input that was cancelled or has failed */
const recalc = {timer: 0, job: null, refused: null};

/* ---------- what has to be calculated ---------- */

/** A short number of an outline: a mask that follows an area is old when the outline is another one. */
function areaPrint(uid) {
  const area = zones.find((zone) => zone.uid === uid);
  if (!area) return '';
  let hash = 5381;
  for (const letter of JSON.stringify([area.pts, area.holes || []]))
    hash = (Math.imul(hash, 33) ^ letter.charCodeAt(0)) >>> 0;
  return hash.toString(36);
}
/** Whether a mask follows the map now: the area of its rules may have been deleted, or a locked layer uses it. */
const canMaskFollow = ({isAuto, rules}) =>
  !!isAuto && (!rules.area || zones.some(({uid}) => uid === rules.area));
const isMaskStale = (mask) =>
  canMaskFollow(mask) &&
  (!!mask.isStale || (!!mask.rules.area && areaPrint(mask.rules.area) !== mask.print));
const isMaskLocked = (doc, {id}) =>
  doc.terrainLayers.some((layer) => layer.isLocked && usesMask(layer, id));
const mayOpRun = (layer, op) => !op.isHidden && !op.isFrozen && !layer.isHidden && !layer.isLocked;

/** Whether «Пересчитать» has anything to do on the open map. */
function needsRecalc(doc = active) {
  return (
    doc.terrainLayers.some((layer) =>
      opsOf(layer).some((op) => op.isStale && mayOpRun(layer, op)),
    ) || doc.terrainMasks.some((mask) => isMaskStale(mask) && !isMaskLocked(doc, mask))
  );
}
/** What a calculation is made from: the lists are replaced at every change, the heights grow `editVer`. */
const recalcInput = () => ({
  doc: active,
  layers: active.terrainLayers,
  masks: active.terrainMasks,
  version: editVer,
});
const isSameInput = (one, other) =>
  !!one && !!other && Object.keys(one).every((key) => one[key] === other[key]);

/* ---------- when it runs ---------- */

/** After every edit. A step that is settled means an undo or an opened map: nothing starts there by itself. */
function recalcSoon() {
  clearTimeout(recalc.timer);
  recalc.timer = setTimeout(runRecalcWhenDue, RECALC_DELAY);
}
function runRecalcWhenDue() {
  if (!active || isProjectClosed) return;
  watchRecalcInput();
  if (!newestStep().snapshot || !needsRecalc()) return;
  if (isSameInput(recalc.refused, recalcInput())) return;
  // a press, a task with the heights or the end of the last calculation: looks again a little later
  if (recalc.job || isGestureOpen() || heightsBlock()) recalcSoon();
  else runRecalc(false);
}
/** «Пересчитать». */
function askRecalc() {
  if (recalc.job || !mayChangeTerrain()) return;
  takeOpenEdits();
  if (needsRecalc()) runRecalc(true);
  else toast('Все операции уже рассчитаны');
}
/** Stops the work when the map is no longer the one that it was begun for. */
function watchRecalcInput() {
  const {job} = recalc;
  if (!job || job.isOutdated) return;
  if (isSameInput(job.input, recalcInput()) && !heightsBlock()) return;
  job.isOutdated = true;
  job.task.stop();
}

async function runRecalc(isAsked) {
  saveActive();
  absorbTerrain(active);
  absorbedVersion = editVer;
  const {terrainLayers, terrainMasks, terrainTiles} = active;
  const job = {
    ...{doc: active, isAsked, input: recalcInput(), step: newestStep()},
    task: startTask({name: RECALC_NAME, locks: 'nothing', canStop: true}),
    staged: {N, terrainLayers, terrainMasks, terrainTiles: new Map(terrainTiles)},
    ...{surface: null, hasChanged: false, isOutdated: false},
  };
  recalc.job = job;
  renderTerrainSoon();
  let isKept = false;
  try {
    await taskPause();
    isKept = (await calculateTerrain(job)) && (await commitRecalc(job));
    if (!isKept && !job.isOutdated) toast('Пересчёт остановлен. Карта осталась как была');
  } catch (error) {
    console.warn(error);
    toast(`${tr('Операции не рассчитаны, карта осталась как была')}: ${error.message}`);
  } finally {
    job.task.end();
    recalc.job = null;
    if (!isKept) recalc.refused = job.isOutdated ? null : job.input;
    renderTerrainSoon();
  }
  if (isKept || job.isOutdated) recalcSoon(); // an outline may have moved, or an edit has stopped the work
}

/* ---------- the calculation ---------- */

/** The ground under all layers of heights. */
function groundHeights({staged}) {
  const ground = elev.slice();
  for (const index of tilePlaces(staged, GROUND_OWNERS.height)) {
    const tile = staged.terrainTiles.get(terrainKey(GROUND_OWNERS.height, index));
    swapTile(ground, N, tileCorner(index, N), tile);
  }
  return ground;
}
function replaceStaged(job, list, next) {
  job.staged[list] = job.staged[list].map((one) => (one.id === next.id ? next : one));
}
/** Keeps an old tile when the new one is equal, so that nothing above it is calculated for nothing. */
function putStagedTile(job, key, tile) {
  const {terrainTiles: tiles} = job.staged;
  const old = tiles.get(key);
  if (!tile && !old) return;
  if (tile && old && tile.every((value, cell) => value === old[cell])) return;
  if (tile) tiles.set(key, tile);
  else tiles.delete(key);
  job.hasChanged = true;
}

/** From the ground upwards. @returns {Promise<boolean>} false: stopped */
async function calculateTerrain(job) {
  if (!isRecalcGoing(job)) return false;
  job.surface = groundHeights(job);
  const {terrainLayers: layers} = job.staged;
  const count = layers.reduce((sum, layer) => sum + opsOf(layer).length, 0);
  Object.assign(job, {done: 0, total: count + job.staged.terrainMasks.length || 1});
  for (let at = 0; at < layers.length; at++) {
    if (layers[at].kind !== 'height') continue;
    if (!(await followMasks(job, at))) return false;
    if (!(await calculateLayer(job, layers[at]))) return false;
    if (layers[at].isHidden) continue;
    const layer = terrainLayerById(layers[at].id, job.staged);
    for (const index of layerPlaces(job.staged, layer)) {
      const corner = tileCorner(index, N);
      const values = copyTile(job.surface, N, corner);
      layOver(job.staged, layer, index, values);
      swapTile(job.surface, N, corner, values);
    }
  }
  return followMasks(job, Infinity);
}
/** Asked after every wait, before anything is taken from the open map: another one may have been opened meanwhile. */
function isRecalcGoing({task}) {
  watchRecalcInput();
  return !task.isStopped;
}
/** Tells the progress and notices a change of the map. */
const showRecalc = (job, stage) => (share) => {
  job.task.show(stage, (job.done + share) / job.total);
  watchRecalcInput();
};

/** Makes the masks whose lowest layer is at a place from the surface under it. */
async function followMasks(job, at) {
  for (const mask of job.staged.terrainMasks) {
    if (lowestUserOf(job.staged, mask) !== at) continue;
    const isDue = canMaskFollow(mask) && (isMaskStale(mask) || job.hasChanged);
    if (isDue && isMaskLocked(job.staged, mask))
      replaceStaged(job, 'terrainMasks', {...mask, isStale: true});
    else if (isDue && !(await followMask(job, mask))) return false;
    job.done++;
  }
  return true;
}
async function followMask(job, mask) {
  const {surface, task} = job;
  const print = mask.rules.area ? areaPrint(mask.rules.area) : '';
  const values = maskOfArea(mask.rules);
  const isDone = await overRows(
    {task, n: N, show: showRecalc(job, 'Маски по правилам')},
    (from, to) => keepRuleRows(values, mask.rules, surface, from, to),
  );
  if (!isDone || !isRecalcGoing(job)) return false;
  const {isStale, print: old, ...fields} = mask;
  replaceStaged(job, 'terrainMasks', {...fields, fill: 0, ...(print && {print})});
  for (let index = 0; index < tilesPerSide(N) ** 2; index++) {
    const corner = tileCorner(index, N);
    const tile = isTileFilled(values, N, corner, 0) ? null : copyTile(values, N, corner);
    putStagedTile(job, terrainKey(mask.id, index), tile);
  }
  return true;
}

/** The heights under the operations of a layer: what it has drawn at its full strength. */
function drawnHeights({surface, staged}, layer) {
  const heights = surface.slice();
  if (isOpsLayer(layer)) return heights;
  const whole = {...layer, opacity: 1, mask: '', mods: []};
  for (const index of tilePlaces(staged, layer.id)) {
    const corner = tileCorner(index, N);
    const values = copyTile(surface, N, corner);
    layOver(staged, whole, index, values);
    swapTile(heights, N, corner, values);
  }
  return heights;
}
async function calculateLayer(job, layer) {
  if (!opsOf(layer).length) return true;
  const heights = drawnHeights(job, layer);
  const mods = [];
  for (const op of layer.mods) {
    const isDue = op.isStale || job.hasChanged;
    let next = op;
    if (isDue && !mayOpRun(layer, op)) next = {...op, isStale: true};
    else if (isDue) {
      const {isStale, ...fields} = op;
      const result = heights.slice();
      const work = {task: job.task, heights: result, n: N, mpp: mppNow(), line: op.line};
      const show = showRecalc(job, TERRAIN_OPS[op.op].name);
      show(0);
      const isDone = await OP_RUNS[op.op]({...work, show}, op.params);
      if (!isDone || !isRecalcGoing(job)) return false;
      keepRise(job, {layer, op, before: heights, after: result});
      next = fields;
    }
    mods.push(next);
    if (!op.isHidden) addRise(job.staged, op, heights);
    job.done++;
  }
  replaceStaged(job, 'terrainLayers', {...layer, mods});
  return true;
}
function addRise({terrainTiles}, {id}, heights) {
  for (const index of tilePlaces({terrainTiles}, id)) {
    const corner = tileCorner(index, N);
    const rise = terrainTiles.get(terrainKey(id, index));
    const values = copyTile(heights, N, corner);
    for (let cell = 0; cell < TILE_CELLS; cell++) values[cell] += rise[cell];
    swapTile(heights, N, corner, values);
  }
}
/** What an operation has added, by its own strength and mask, as tiles. A layer that has drawn nothing there is left out. */
function keepRise(job, {layer, op, before, after}) {
  const {staged} = job;
  for (let index = 0; index < tilesPerSide(N) ** 2; index++) {
    const content = staged.terrainTiles.get(terrainKey(layer.id, index));
    const isOpen = isOpsLayer(layer) || !!content;
    const corner = tileCorner(index, N);
    const rise = isOpen ? copyTile(after, N, corner) : null;
    const isAny =
      isOpen &&
      limitRise(rise, copyTile(before, N, corner), content, {
        strengths: layerStrengths(staged, {opacity: op.strength, mask: op.mask}, index),
      });
    putStagedTile(job, terrainKey(op.id, index), isAny ? rise : null);
    const ground = terrainKey(GROUND_OWNERS.height, index);
    if (isAny && !staged.terrainTiles.has(ground))
      staged.terrainTiles.set(ground, copyTile(elev, N, corner)); // no layer here so far: the map is the ground
  }
}
/** Turns the heights after an operation into what it has added, in place. @returns {boolean} whether it is anything */
function limitRise(rise, before, content, {strengths}) {
  let isAny = false;
  for (let cell = 0; cell < TILE_CELLS; cell++) {
    const isEmpty = !!content && content[cell] !== content[cell];
    const change = isEmpty ? 0 : (rise[cell] - before[cell]) * strengths[cell];
    if (!Number.isFinite(change)) throw new Error(tr('операция дала неверную высоту'));
    rise[cell] = clamp(change, -MAX_LAYER_METRES, MAX_LAYER_METRES);
    isAny ||= rise[cell] !== 0;
  }
  return isAny;
}

/* ---------- the result ---------- */

/** Puts the finished result into the map, all of it in one turn. @returns {Promise<boolean>} */
async function commitRecalc(job) {
  const {doc, task, staged} = job;
  while (isGestureOpen() && !task.isStopped) await taskPause(50);
  if (!isRecalcGoing(job)) return false;
  const bytes = terrainBytes(staged);
  if (bytes > TERRAIN_MEMORY_LIMIT && bytes > terrainBytes(doc))
    throw new Error(tr('слоям не хватает отведённой памяти'));
  // an edit that changed no height may have made a step meanwhile: the result is no part of it
  if (job.isAsked || job.step !== newestStep() || !job.step.snapshot) pushUndo({name: RECALC_NAME});
  const before = doc.terrainTiles;
  const places = new Set();
  for (const key of new Set([...before.keys(), ...staged.terrainTiles.keys()]))
    if (before.get(key) !== staged.terrainTiles.get(key)) places.add(indexOfKey(key));
  const {terrainLayers, terrainMasks, terrainTiles} = staged;
  Object.assign(doc, {terrainLayers, terrainMasks, terrainTiles});
  masksMade.version++;
  terrainChanged(composeTerrain(doc, {places: [...places]}));
  return true;
}
