/* ================= Undo: the way back over the steps of the open document ================= */
// Sketch strokes have their own undo stack. World edits must never rewind a newer sketch.

/** The step in progress or just made: the one whose map from before it is still whole. */
const newestStep = () => historyOf().at;
/** The open map from before the newest step. */
const mapBeforeStep = () => newestStep().snapshot;
/** Whether nothing has been made or taken back since a step. */
const isStillNewest = (step) => !!step?.snapshot && newestStep() === step;
const undoDepth = () => (active ? stepDepth(historyOf().at) : 0);
const stepAhead = () => active && nextStep(historyOf());

/** The cave or the mark that stands for the selected one after one edit; none when some have come or gone. */
const sameIndex = (index, before, after) => (before.length === after.length ? index : -1);

/**
 * The selected object after a longer way through the history: the very same one, or none. A place in the list may
 * belong to a neighbour by then.
 */
function sameRecord(index, before, after) {
  if (before === after || index < 0) return index;
  const text = JSON.stringify(before[index]);
  if (JSON.stringify(after[index]) === text) return index;
  return after.findIndex((item) => JSON.stringify(item) === text);
}

/**
 * Changes the open document through its history and shows it. The caves and the marks of the diagram are selected by
 * their places, so these selections follow too.
 * @param {(doc: object) => void} work
 * @param {(index: number, before: object[], after: object[]) => number} [follow] finds a selected object again
 */
function changeByHistory(work, follow = sameIndex) {
  endStyleTrial();
  const {caves, atlas} = active;
  const {marks} = atlas; // read before the work: an exclusion puts another list into the same `atlas`
  work(active);
  caveIndex = follow(caveIndex, caves, active.caves);
  markIndex = follow(markIndex, marks, active.atlas.marks);
  showRestored(follow);
}

/**
 * Puts what a change of the history has written into the open document on the screen.
 * @param {(index: number, before: object[], after: object[]) => number} follow finds a selected object again
 */
function showRestored(follow = sameIndex) {
  const followSelections = holdSelections();
  ({rivers, roads, pois, cliffs, canyons, plots, zones, lakes, vegZones, vegBiome} = active);
  ({towns, proposals} = active);
  refreshFlatStyle();
  appearanceChanged();
  rebuildLakes();
  followSelections(follow === sameIndex);
  markDirty(0, 0, N, N);
  skCache.land = null;
  skCache.coast = null;
  skCache.plan = null;
  syncSketchUI();
  if (isSceneShown()) build3D(true);
  syncLayers(); // the folders and what they hide may be other ones
  scheduleSave();
}

/**
 * Starts a step of the open document; the edit follows.
 * @param {object} [options] see `startStep`; `name` is for an operation on the whole map
 */
function pushUndo(options) {
  saveActive();
  const step = startStep(active, options);
  tellOverage();
  updUndo();
  return step;
}

/**
 * For a control that makes one step of undo for the whole time it is used. A task may finish meanwhile and put its own
 * step on top; what the person does after that needs a new one.
 * @param {?Step} step the one that the control has made before
 * @returns {Step} the one to remember
 */
const keepStep = (step) => (isStillNewest(step) ? step : pushUndo());

/**
 * For fields that make no step of their own: what is typed belongs to the newest step while that one is open. A step
 * that the map has come back to is settled, and other branches may leave from it, so it takes nothing more; neither
 * does the beginning. An operation on the whole map has a name and holds only what the operation has done.
 */
function ensureOpenStep() {
  const {name, snapshot} = newestStep();
  if (name || !snapshot) pushUndo();
}

/** A cancelled action leaves no step and no branch, and the way ahead is what it was. */
function cancelStep() {
  saveActive();
  if (newestStep().snapshot) changeByHistory(dropNewestStep);
  updUndo();
}

/** Steps that change the ground wait while a task has the heights; any step waits for the whole project. */
function mayCrossTo(step) {
  const isFree = !isProjectBusy() && (!heightsTask() || !crossesHeights(active, step));
  return isFree || areHeightsFree();
}

function goAlong(step) {
  if (!step || !mayCrossTo(step)) return;
  dropStroke();
  saveActive();
  // one edit leaves an object in its place; an operation on the whole map may have put another one there
  const {name} = step === newestStep().parent ? newestStep() : step;
  walkTo(step, name ? sameRecord : sameIndex);
}
/** Goes to any step of the open document. */
function goToStep(step) {
  if (step === newestStep() || !branchWith(historyOf(), step) || !mayCrossTo(step)) return;
  saveActive();
  walkTo(step, sameRecord);
}
/** Looking at another state is not an edit: whether the file has it is known from the steps, other edits stay unsaved. */
function walkTo(step, follow) {
  const [wasDirty, edits] = [fileDirty, editRevision];
  changeByHistory((doc) => moveToStep(doc, step), follow);
  fileDirty = wasDirty;
  editRevision = edits;
  setSaveState(saveState);
  updUndo();
}
function undo() {
  if (inSketch()) skUndoStep(-1);
  else goAlong(newestStep().parent);
}
function redo() {
  if (inSketch()) skUndoStep(1);
  else goAlong(stepAhead());
}
function updUndo() {
  const sk = inSketch();
  syncLastEdit();
  const canUndo = sk ? skUndoStack.length > 0 : undoDepth() > 0;
  const canRedo = sk ? skRedoStack.length > 0 : !!stepAhead();
  const isSame = $('undoBtn').disabled === !canUndo && $('redoBtn').disabled === !canRedo;
  $('undoBtn').disabled = !canUndo;
  $('redoBtn').disabled = !canRedo;
  if (!isSame) syncRibbon(); // a pin of «Отменить» follows its button
  renderHistorySoon();
  renderGeneration();
}
