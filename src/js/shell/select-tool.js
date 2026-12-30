/* ================= Selection ================= */
// «Выбор» is the tool every map opens with. A click takes the settlement or the object under the pointer and shows it
// in «Свойства»; a drag moves the map. It never changes the document and never moves the camera on a click.

// How far the pointer may slip, in screen pixels, before a press counts as a drag.
const CLICK_SLOP = 4;

const selectedTown = () => (towns.includes(editingTown) ? editingTown : null);

/** What a click of «Выбор» takes: the index of an object (-1 for none) and a settlement; a city marker gives both. */
function objectAt(mx, my) {
  const poi = hitPoi(mx, my, true);
  const object = pois[poi];
  const areTownsShown = showStruct && $('townsOn').checked;
  if (!areTownsShown || (object && !townMarker(object))) return {poi, town: null};
  const town = townAt(object?.x ?? mx, object?.y ?? my);
  return {poi, town: town || null};
}

function selectAt(mx, my) {
  if (eroding || genBusy) return;
  takeSubject(objectAt(mx, my));
}

/** Selects what a click or the menu has found. @param {{poi: number, town: ?object}} found */
function takeSubject({poi, town}) {
  const object = pois[poi];
  // the tab decides which kinds of objects the panel offers and which of them the map dims
  if (object) setTab(isStructPoi(object) ? 'struct' : 'nature');
  else if (town) setTab('struct');
  selectedPoi = poi;
  editingTown = town;
  propsTab = 'selection';
  syncRibbon();
  renderToolBody();
  needsDraw = true;
}

function clearSelection() {
  selectedPoi = -1;
  editingTown = null;
  renderToolBody();
  needsDraw = true;
}

/** The cursor of the current tool over the map; `at` is the pointer in map pixels, if it is there. */
function toolCursor(at) {
  if (isDrawingPaused()) return 'grab';
  if (isHome() && space !== 'map') return isToolReady('map') ? 'crosshair' : 'default';
  if (tool === 'hand') return 'grab';
  if (tool === 'poi' || tool === 'erase') return 'pointer';
  if (tool !== 'select') return 'crosshair';
  if (!at) return 'grab';
  const {poi, town} = objectAt(...at);
  return poi >= 0 || town ? 'pointer' : 'grab';
}

/**
 * Every opened map starts with «Выбор» and a drawn sketch with the hand, so the first click cannot change either.
 * An empty sketch has nothing to spoil and starts with drawing.
 */
function resetTool() {
  editingTown = null;
  isPaused = false;
  areProposalsOpen = false;
  propsTab = 'tool';
  v3.edit = false;
  const isDrawn = sketch && [sketch.land, sketch.marks, sketch.lines].some((part) => part?.length);
  lastTool.sketch = isDrawn ? 'hand' : 'sk_land';
  tool = inSketch() ? lastTool.sketch : 'select';
}
