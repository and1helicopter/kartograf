/* ================= Selection ================= */
// «Выбор» is the tool every map opens with. A click takes the settlement or the object under the pointer and shows its
// settings; a drag moves the map. It never changes the document and never moves the camera on a click.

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
  const {poi, town} = objectAt(mx, my);
  const object = pois[poi];
  // the tab decides which kinds of objects the panel offers and which of them the map dims
  if (object) setTab(isStructPoi(object) ? 'struct' : 'nature');
  else if (town) setTab('struct');
  selectedPoi = poi;
  editingTown = town;
  renderRail();
  renderToolBody();
  needsDraw = true;
  const isSelected = object || town;
  if (!isSelected || narrowPanel.matches) return; // on a phone the panel would cover the map
  panelOpen(true);
  $('toolTitle').scrollIntoView({block: 'nearest'});
}

function clearSelection() {
  selectedPoi = -1;
  editingTown = null;
  renderToolBody();
  needsDraw = true;
}

/** The cursor of the current tool over the map; `at` is the pointer in map pixels, if it is there. */
function toolCursor(at) {
  if (tool === 'hand') return 'grab';
  if (tool === 'poi' || tool === 'erase') return 'pointer';
  if (tool !== 'select') return 'crosshair';
  if (!at) return 'grab';
  const {poi, town} = objectAt(...at);
  return poi >= 0 || town ? 'pointer' : 'grab';
}

/** Panel of «Выбор»: the settings of what is selected, or how to select. */
function selectionPanel(parts, binds, add, esc) {
  if (selectedTown()) townPanel(parts, binds, add, esc);
  else if (pois[selectedPoi]) poiSettings(parts, binds, add, esc);
}

function selectionTitle() {
  if (selectedTown()) return 'Поселение';
  return pois[selectedPoi] ? 'Объект' : 'Выбор';
}

/**
 * Every opened map starts with «Выбор» and a drawn sketch with the hand, so the first click cannot change either.
 * An empty sketch has nothing to spoil and starts with drawing.
 */
function resetTool() {
  editingTown = null;
  if (v3.edit) setEdit3D(false);
  const isDrawn = sketch && [sketch.land, sketch.marks, sketch.lines].some((part) => part?.length);
  lastTool.sketch = isDrawn ? 'hand' : 'sk_land';
  tool = inSketch() ? lastTool.sketch : 'select';
}

$('selectBtn').onclick = () => setTool('select');
