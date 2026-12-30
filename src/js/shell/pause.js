/* ================= Pause: while a group is only being looked through, the map is safe ================= */
// Opening a group of tools holds the armed one. A press on the map then moves the camera and never edits: every surface
// (2D map, 3D view, sketch, diagram, caves) asks `isDrawingPaused` first. The tool, its settings and an unfinished line
// stay as they are.
let isPaused = false;
const isDrawingPaused = () => isPaused;

/** The place under the pointer for everything a tool draws there: nothing during a pause. */
const toolHover = () => (isPaused || !isToolReady('map') ? null : hover);

/** The tool in hand as the open view has it: in 3D the left button is the camera's until a brush is taken. */
function armedTool() {
  if (space === 'scene') return v3.edit ? tool : 'select';
  return space === 'map' || space === 'sketch' ? tool : '';
}

/** Whether a press on the map would change something. */
function canPause() {
  if (isWalkMoving() || WALK.isAiming) return false;
  return !['select', 'hand'].includes(armedTool());
}

function pauseDrawing() {
  if (isPaused || !canPause()) return;
  isPaused = true;
  showPause();
}

function endPause() {
  if (!isPaused) return;
  isPaused = false;
  showPause();
}

function showPause() {
  artLayer?.destroy(); // the marks of the diagram can be dragged only without a pause
  artLayer = null;
  cv.style.cursor = toolCursor(hover);
  needsDraw = true;
  syncRibbon();
}

/** Esc, or a second press on the open group: the same tool goes on, and its own group is shown. */
function resumeDrawing() {
  endPause();
  showGroup(homeGroup());
}
