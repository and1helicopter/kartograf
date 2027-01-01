/* ================= Selection ================= */
// «Выбор» is the tool every map opens with. A click takes the object under the pointer and shows it in «Свойства»; a drag
// moves the map, or draws a frame when «Рамка» is on. It never changes the document and never moves the camera on a click.

// How far the pointer may slip, in screen pixels, before a press counts as a drag.
const CLICK_SLOP = 4;

const selectedTown = () => (towns.includes(editingTown) ? editingTown : null);

/** @type {?{x: number, y: number, id: string}} the last click of «Выбор»: a place of the view, in screen pixels */
let lastPick = null;

/** A click takes the upper object; the next clicks at the same place go down through the others. */
function objectAtClick(found, screenAt) {
  const isRepeated =
    lastPick?.view === space &&
    Math.hypot(lastPick.x - screenAt[0], lastPick.y - screenAt[1]) <= CLICK_SLOP;
  lastPick = {view: space, x: screenAt[0], y: screenAt[1]};
  const refs = selectedRefs();
  const at = refs.length === 1 ? found.findIndex((ref) => isSameRef(ref, refs[0])) : -1;
  return isRepeated && at >= 0 ? found[(at + 1) % found.length] : found[0];
}

/** What a click does with the objects it has found. @param {{mode?: string, screenAt: number[]}} press */
function selectAmong(found, {mode = '', screenAt}) {
  if (isProjectBusy()) return;
  if (mode) {
    if (found.length) changeSelection([found[0]], mode);
    return;
  }
  pointedPlace = null;
  takeSubject(objectAtClick(found, screenAt) || null);
}

/**
 * @param {number} mx @param {number} my in map pixels
 * @param {{mode?: string, screenAt?: number[], found?: Ref[]}} [press] `found`: when more than the place itself tells
 *   what is there
 */
function selectAt(mx, my, {mode, screenAt = [mx, my].map((v) => v * cam.zoom), found} = {}) {
  const refs = found || refsAt(mx, my);
  // a guideline lies over the areas and the other outlines of the ground, and under the objects
  const isGroundOnly = refs.every(({list}) => CLOSED_LISTS.includes(list));
  const guide = !mode && isGroundOnly && guideAt([mx, my]);
  if (guide) {
    pickGuide(guide.id);
    return;
  }
  // the name and the border of a region lie over the areas and the other outlines of the ground
  const region = !mode && !isProjectBusy() && regionFrameAt(mx, my);
  if (region && isGroundOnly) pointAtPlace(region);
  else selectAmong(refs, {mode, screenAt});
}

/** Selects what a click or the menu has found; nothing lets the selection go. @param {?Ref} ref */
function takeSubject(ref) {
  propsTab = 'selection';
  selectRefs(ref ? [ref] : []);
}

function clearSelection() {
  putSelection([]);
  endLooseReveals();
  lastPick = null;
  renderToolBody();
  needsDraw = true;
}

/** The cursor of the current tool over the map; `at` is the pointer in map pixels, if it is there. */
function toolCursor(at) {
  if (isDrawingPaused()) return 'grab';
  if (isHome() && space !== 'map') return isToolReady('map') ? 'crosshair' : 'default';
  if (tool === 'hand') return 'grab';
  if (tool !== 'select' && at && isInSurroundings(...at)) return 'not-allowed';
  if (tool === 'poi' || tool === 'erase') return 'pointer';
  if (tool !== 'select') return 'crosshair';
  if (!at) return 'grab';
  return refsAt(...at).length ? 'pointer' : 'grab';
}

/**
 * Every opened map starts with «Выбор» and a drawn sketch with the hand, so the first click cannot change either.
 * An empty sketch has nothing to spoil and starts with drawing.
 */
function resetTool() {
  putSelection([]);
  isPaused = false;
  areProposalsOpen = false;
  propsTab = 'tool';
  v3.edit = false;
  const isDrawn = sketch && [sketch.land, sketch.marks, sketch.lines].some((part) => part?.length);
  lastTool.sketch = isDrawn ? 'sk_select' : 'sk_land';
  tool = inSketch() ? lastTool.sketch : 'select';
}
