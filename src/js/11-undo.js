/* ================= Undo ================= */
const undoStack = [], redoStack = [];
function snapshot(){ return {elev: elev.slice(), biome: biome.slice(), v: JSON.stringify({rivers, roads, pois, cliffs, canyons, plots, zones, towns, proposals, sketch})}; }
function restore(s){ elev = s.elev; biome = s.biome; const v = JSON.parse(s.v); rivers = v.rivers; roads = v.roads; pois = v.pois; cliffs = v.cliffs; canyons = v.canyons || []; plots = v.plots; zones = v.zones || []; towns = v.towns || []; proposals = v.proposals || []; sketch = v.sketch || null; saveActive(); selectedPoi = -1; markDirty(0, 0, N, N); skCache.land = null; skCache.coast = null; skCache.plan = null; syncSketchUI(); scheduleSave(); }
function pushUndo(){ undoStack.push(snapshot()); const cap = N > 2048 ? 3 : N > 1024 ? 5 : N > 512 ? 12 : 30; while (undoStack.length > cap) undoStack.shift(); redoStack.length = 0; updUndo(); }
function undo(){ if (inSketch()) { skUndoStep(-1); return; } if (!undoStack.length) return; redoStack.push(snapshot()); restore(undoStack.pop()); updUndo(); }
function redo(){ if (inSketch()) { skUndoStep(1); return; } if (!redoStack.length) return; undoStack.push(snapshot()); restore(redoStack.pop()); updUndo(); }
function updUndo(){ const sk = inSketch(); $('undoBtn').disabled = sk ? !skUndoStack.length : !undoStack.length; $('redoBtn').disabled = sk ? !skRedoStack.length : !redoStack.length; }

