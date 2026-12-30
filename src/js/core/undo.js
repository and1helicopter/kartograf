/* ================= Undo ================= */
const undoStack = [],
  redoStack = [];
// the history of a document that is not open: the world and every region keep their own, and a dropped document takes its history with it
const undoKeep = new WeakMap();
// Sketch strokes have their own undo stack. World edits must never rewind a newer sketch.
function snapshot(withStyle = false) {
  return {
    style: withStyle ? styleDocOf(STYLE) : undefined,
    elev: elev.slice(),
    biome: biome.slice(),
    v: JSON.stringify({
      atlas: active.atlas,
      caves: active.caves,
      rivers,
      roads,
      pois,
      cliffs,
      canyons,
      plots,
      zones,
      lakes,
      vegZones,
      vegBiome,
      towns,
      proposals,
    }),
  };
}
/** The object of the new list that stands for the selected one; none when objects have come or gone. */
const sameIndex = (index, before, after) => (before.length === after.length ? index : -1);
function restore(s) {
  const [oldTowns, oldPois] = [towns, pois];
  elev = s.elev;
  biome = s.biome;
  const v = JSON.parse(s.v);
  active.atlas = v.atlas;
  active.caves = v.caves;
  rivers = v.rivers;
  roads = v.roads;
  pois = v.pois;
  cliffs = v.cliffs;
  canyons = v.canyons || [];
  plots = v.plots;
  zones = v.zones || [];
  towns = v.towns || [];
  proposals = v.proposals || [];
  lakes = v.lakes || [];
  rebuildLakes();
  vegZones = v.vegZones || [];
  vegBiome = v.vegBiome || {};
  if (s.style) applyStyle(s.style);
  saveActive();
  selectedPoi = sameIndex(selectedPoi, oldPois, pois);
  editingTown = towns[sameIndex(oldTowns.indexOf(editingTown), oldTowns, towns)] || null;
  followParkedSelection(oldPois, oldTowns);
  markDirty(0, 0, N, N);
  skCache.land = null;
  skCache.coast = null;
  skCache.plan = null;
  syncSketchUI();
  if (isSceneShown()) build3D(true);
  scheduleSave();
}
function pushUndo(withStyle = false) {
  undoStack.push(snapshot(withStyle));
  const cap = N > 2048 ? 3 : N > 1024 ? 5 : N > 512 ? 12 : 30;
  while (undoStack.length > cap) undoStack.shift();
  redoStack.length = 0;
  updUndo();
}
function undo() {
  if (inSketch()) {
    skUndoStep(-1);
    return;
  }
  if (!undoStack.length) return;
  redoStack.push(snapshot(!!undoStack.at(-1).style));
  restore(undoStack.pop());
  updUndo();
}
function redo() {
  if (inSketch()) {
    skUndoStep(1);
    return;
  }
  if (!redoStack.length) return;
  undoStack.push(snapshot(!!redoStack.at(-1).style));
  restore(redoStack.pop());
  updUndo();
}
function updUndo() {
  const sk = inSketch();
  syncLastEdit();
  const canUndo = (sk ? skUndoStack : undoStack).length > 0;
  const canRedo = (sk ? skRedoStack : redoStack).length > 0;
  const isSame = $('undoBtn').disabled === !canUndo && $('redoBtn').disabled === !canRedo;
  $('undoBtn').disabled = !canUndo;
  $('redoBtn').disabled = !canRedo;
  if (!isSame) syncRibbon(); // a pin of «Отменить» follows its button
}
