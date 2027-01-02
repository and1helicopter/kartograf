/* ================= Keyboard: fixed keys here, everything else through the key map ================= */
const REPEATING = ['undo', 'redo', 'zoomIn', 'zoomOut', 'brushSmaller', 'brushBigger'];
const isDialogOpen = () => !!document.querySelector('.modal:not([hidden])');

/** Whether a field is being typed in: it keeps every key but Ctrl+S, Ctrl+Shift+S, F1 and Esc of its dialog. */
function isTextField({tagName, type}) {
  if (tagName === 'SELECT' || tagName === 'TEXTAREA') return true;
  return tagName === 'INPUT' && !['checkbox', 'radio', 'range'].includes(type);
}

/**
 * A slider or a checkbox that merely holds the focus keeps only its own keys, so shortcuts work after it. After a click
 * of the mouse Space is the map's, as with the buttons.
 */
const isControlKey = (target, key) =>
  target.tagName === 'INPUT' &&
  (key === ' ' ? !isClicked(target) : /^(Arrow|Home|End|Page)/.test(key));

/* ---------- Escape: one step back for each press ---------- */

/** The sketch, the diagram and the caves let go of what is in hand; their tool stays. */
function escapeSpace() {
  if (space === 'sketch') {
    releaseSketch();
  } else if (space === 'atlas') {
    deselectMark();
    renderAtlasPanel();
  } else {
    endCaveEdit();
    syncStudio();
    drawCaves3D();
  }
  needsDraw = true;
}

function escapeTool() {
  if (
    pressTerritoryKey('Escape') ||
    pressWaterPlanKey('Escape') ||
    pressGroveKey('Escape') ||
    pressTownKey('Escape') ||
    giveUpFrame() ||
    pressContourKey('Escape') ||
    pressPointKey('Escape')
  )
    return;
  if (draft || regionDrag || stroke) {
    draft = null;
    regionDrag = null;
    needsDraw = true;
    syncLineActions();
  } else if (pickArmed) {
    pickArmed = false;
    renderToolBody();
  } else if (armedTool() === 'select' && isCheckShown() && propsTab === 'tool') returnFromCheck();
  else if (armedTool() === 'select') clearSelection();
  else runCommand('select');
}

function stepBack() {
  hideBlock();
  if (isDialogOpen()) closeTopModal();
  else if (isArranging) stopArranging();
  else if (travel) stopTravel();
  else if (dropPickedStyle()) return;
  else if (comparison) closeCompare();
  else if (returnToExport()) return;
  else if (isDrawingPaused()) resumeDrawing();
  else if (['sketch', 'atlas', 'caves'].includes(space)) escapeSpace();
  else escapeTool();
}

/* ---------- Enter, Space, Delete ---------- */

// Space is down, whoever has got the key: the map can take it over from a button (`releaseMenuButton`)
let isSpaceHeld = false;
window.addEventListener(
  'keydown',
  (e) => {
    if (e.key === ' ') isSpaceHeld = !(e.ctrlKey || e.metaKey || e.altKey);
  },
  true,
);
window.addEventListener('keyup', (e) => e.key === ' ' && (isSpaceHeld = false), true);

function finishWork() {
  if (
    isDrawingPaused() ||
    pressTerritoryKey('Enter') ||
    pressTownKey('Enter') ||
    pressGroveKey('Enter') ||
    pressWaterPlanKey('Enter') ||
    pressContourKey('Enter')
  )
    return;
  if (space === 'atlas' || space === 'caves') escapeSpace();
  else if (!(inSketch() && finishSketchCurve())) finishDraft();
}

function deleteSelected() {
  if (isProjectBusy()) {
    mayEdit();
    return;
  }
  if (
    pressTerritoryKey('Delete') ||
    pressTownKey('Delete') ||
    pressGroveKey('Delete') ||
    pressContourKey('Delete') ||
    pressPointKey('Delete')
  )
    return;
  if (space === 'atlas') dropMark();
  else if (space === 'caves') $('dropCave')?.click();
  else if (space === 'sketch') {
    if (skPicks.length) deleteSketchPicks();
    else $('skDel')?.click();
  } else if (guideInHand()) deleteGuide(pickedGuide);
  else if (['poi', 'select'].includes(armedTool())) deleteRefs(selectedRefs());
}

function holdSpace() {
  spaceDown = true;
  cv.style.cursor = 'grab';
}

/** @returns {boolean} whether the key is one of those that cannot be reassigned */
function pressFixedKey(e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  if (e.key === 'Enter')
    finishWork(); // a button that the keyboard has reached has kept it
  else if (e.key === ' ' && view !== '3d') holdSpace();
  else if (e.key === 'Delete' || e.key === 'Backspace') {
    if (!e.repeat) deleteSelected(); // a held key is one wish: what it has only shown is not deleted by it
  } else return false;
  e.preventDefault();
  return true;
}

/* ---------- the listener ---------- */

/** Saving (also «Сохранить как…») and the guide work from anywhere, a text field or a dialog included. */
function pressEverywhereKey(e, command) {
  const isSave = ['save', 'saveAs'].includes(command?.id) && (e.ctrlKey || e.metaKey);
  const isGuide = command?.id === 'toolGuide' && /^F\d/.test(e.key);
  if (!isSave && !isGuide) return false;
  e.preventDefault();
  const isAsked = isGuide && topQuestion(); // the guide would open below the question
  if (!e.repeat && !isAsked) runCommand(command.id, {keepsGroup: true});
  return true;
}

function pressCommandKey(e, command) {
  e.preventDefault();
  if (e.repeat && !REPEATING.includes(command.id)) return;
  const isMissing = ['undo', 'redo'].includes(command.id) && blockOf(command);
  if (!isMissing) runCommand(command.id);
}

window.addEventListener('keydown', (e) => {
  const command = commandForKey(e);
  if (pressEverywhereKey(e, command)) return;
  if (e.key === 'Escape') {
    // a field gives up its text first; in a dialog Esc closes the dialog even from a field
    if (isDialogOpen() || !isTextField(e.target)) stepBack();
    else e.target.blur();
    return;
  }
  if (isTextField(e.target) || isControlKey(e.target, e.key)) return;
  if (isDialogOpen() || isArranging) return;
  if (pressFixedKey(e)) return;
  if (command) pressCommandKey(e, command);
});
window.addEventListener('keyup', (e) => {
  if (e.key !== ' ') return;
  spaceDown = false;
  cv.style.cursor = toolCursor(hover);
});
