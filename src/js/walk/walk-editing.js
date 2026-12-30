/* ================= Editing in the middle of a walk ================= */
// A walk only looks. «Правка на месте» stops the walker where they are, gives the pointer, the keys and the ribbon back
// to the editor and keeps the camera at the eyes; the way back is Esc or the button over the view.

/** Whether the walker stands still and the tools work from where they are. */
const isWalkEditing = () => WALK.isOn && WALKING.isEditing;

/** Navigation has the mouse and the keys: neither editing nor a view from above. */
const isWalkMoving = () => WALK.isOn && !WALKING.isEditing;

function startWalkEditing() {
  if (!isWalkMoving()) return;
  freePointer();
  WALK.keys.clear();
  Object.assign(WALK, {speedX: 0, speedY: 0, speedZ: 0});
  Object.assign(WALKING, {drag: null, facing: null});
  WALKING.isEditing = true;
  syncWalkEditing();
}

/** An unfinished line of the 2D map waits there; nothing is finished on the way back. */
function endWalkEditing() {
  if (!isWalkEditing()) return;
  stopPress();
  closePopover();
  if (!activateView('scene')) return;
  WALKING.isEditing = false;
  Object.assign(WALKING, {last: performance.now(), hudAt: 0});
  clearHover3D();
  syncWalkEditing();
  focusMap();
  lockPointer();
}

function syncWalkEditing() {
  const isEditing = isWalkEditing();
  $('paneScene').classList.toggle('walking', isWalkMoving());
  studio.classList.toggle('walking', isWalkMoving());
  $('walkHud').classList.toggle('editing', isEditing);
  setHidden($('walkEditBar'), !isEditing);
  hideBlock();
  syncStudio();
}

/** Something is in hand that Esc has to let go of before the walk goes on. */
const hasWorkInHand = () =>
  isDialogOpen() ||
  !!openPopover ||
  isArranging ||
  isDrawingPaused() ||
  !!(draft || regionDrag || stroke) ||
  armedTool() !== 'select' ||
  Object.values(selection()).some(Boolean);

/** @returns {boolean} whether the key has been used */
function pressWalkEditingKey(event) {
  if (event.key !== 'Escape' || isTyping(event) || hasWorkInHand()) return false;
  event.preventDefault();
  event.stopImmediatePropagation();
  endWalkEditing();
  return true;
}

$('walkEditDone').onclick = endWalkEditing;

addCommands([
  {
    id: 'walkEdit',
    name: 'Правка на месте',
    desc: 'Остановиться во время прогулки и править карту с этого места. Esc — идти дальше.',
    spaces: HOME_SPACES,
    keepsPause: true,
    run: () => (isWalkEditing() ? endWalkEditing() : startWalkEditing()),
    isOn: isWalkEditing,
    block: () => (WALK.isOn ? null : {reason: 'Сначала спуститесь на карту'}),
  },
]);
