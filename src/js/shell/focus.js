/* ================= Focus: Tab leaves only the map, F6 goes round the regions ================= */
let isBare = false; // everything but the map is hidden; not remembered over a reload
let bareEdge = ''; // the edge whose hidden part is shown for the pointer
const EDGE_PEEK = 6; // px from an edge of the window that bring its part back

/** What stands at an edge, from the edge of the window to the map, with the choice that keeps it on the screen. */
function partsAt(edge) {
  const strips = [...$(EDGES[edge]).children].map((box) => [
    box,
    box === STRIPS.groups.box ? 'groups' : 'tools',
  ]);
  if (edge === 'top') return [[$('header'), 'header'], ...strips];
  if (edge === 'bottom') return [[$('statusBar'), 'status'], ...strips.reverse()];
  const [tabs, side] = edge === 'left' ? ['tabsLeft', 'sideLeft'] : ['tabsRight', 'sideRight'];
  if (edge === 'right') strips.reverse();
  return [...strips, [$(tabs), 'panels'], [$(side), 'panels']];
}

/**
 * Brings the hidden parts of an edge back over the map. The kept ones hold their room in the page, so the map does not
 * move; those that have a hidden part before them are only drawn further in.
 */
function placeBareEdge() {
  for (const box of studio.querySelectorAll('.bareover, .barepush'))
    box.classList.remove('bareover', 'barepush');
  if (!isBare || !bareEdge) return;
  const isLevel = bareEdge === 'top' || bareEdge === 'bottom';
  const stage = $('stage').getBoundingClientRect();
  studio.style.setProperty('--bare-top', `${stage.top}px`);
  studio.style.setProperty('--bare-bottom', `${window.innerHeight - stage.bottom}px`);
  let shown = 0; // px that the parts take so far
  let held = 0; // px of them that the page has kept free
  for (const [box, part] of partsAt(bareEdge)) {
    const isKept = frameLayout.options.bareKeeps.includes(part);
    box.style.setProperty('--bare-at', `${isKept ? shown - held : shown}px`);
    box.classList.add(isKept ? 'barepush' : 'bareover');
    const {width, height} = box.getBoundingClientRect();
    const size = isLevel ? height : width;
    shown += size;
    if (isKept) held += size;
  }
  studio.style.setProperty('--bare-inner', `${shown - held}px`);
}

function syncBare() {
  studio.classList.toggle('bare', isBare);
  studio.dataset.peek = isBare ? bareEdge : '';
  const {bareKeeps} = frameLayout.options;
  for (const part of Object.keys(BARE_PARTS))
    studio.classList.toggle(`keep-${part}`, bareKeeps.includes(part));
  placeBareEdge();
}

function setBare(isOn) {
  isBare = isOn;
  bareEdge = '';
  if (isOn) {
    peekPanel = '';
    focusMap();
  }
  syncBare();
  fitStrips();
}

/** The parts that stand at an edge of the window: what the pointer brings back there. */
function edgeAt({clientX: x, clientY: y}) {
  if (y <= EDGE_PEEK) return 'top';
  if (y >= window.innerHeight - EDGE_PEEK) return 'bottom';
  if (x <= EDGE_PEEK) return 'left';
  return x >= window.innerWidth - EDGE_PEEK ? 'right' : '';
}

window.addEventListener('pointermove', (e) => {
  if (!isBare || e.buttons) return;
  const isHeld =
    bareEdge && e.target.closest?.('.header, .strip, .panel, .side, .edgetabs, .status, .popover');
  const next = isHeld || openPopover ? bareEdge : edgeAt(e);
  if (next === bareEdge) return;
  bareEdge = next;
  syncBare();
  fitStrips();
});

/* ---------- how the focus has come to a control ---------- */

// `:focus-visible` cannot tell it: the browser sets it for any control as soon as a key goes down. So it is noted when
// the focus arrives, or when a control that has it is pressed again. No note: the keyboard has reached it.
const focusNotes = new WeakMap(); // control → 'click', or 'return' when a closed dialog or menu gave the focus back
// the button of a menu that was worked with the keyboard: it keeps its keys until the mouse is used again
let menuButtonInUse = null;
let isPointerPress = false; // from the press of the pointer to the end of its click
let pointerAt = null; // where the pointer was last seen in the window
let awayFrom = null; // what had the focus when the window lost it

/** Whether the mouse chose the control: Enter and Space then belong to the map. */
const isClicked = (control) => focusNotes.has(control);
/** Whether Enter and Space belong to the map while the control has the focus. */
const isMapInWork = (control) =>
  control === document.body || control.matches(MAP_SURFACES) || isClicked(control);

/** The mouse is in use again: the button gives Enter and Space back to the map, a Space that is held included. */
function releaseMenuButton() {
  if (!menuButtonInUse) return;
  focusNotes.set(menuButtonInUse, 'return');
  menuButtonInUse = null;
  if (isSpaceHeld && view !== '3d' && !isDialogOpen()) holdSpace();
}

/** Whether the pointer has really moved: the browser also sends the event when the page changes under it. */
function hasPointerMoved({clientX: x, clientY: y}) {
  const last = pointerAt;
  pointerAt = {x, y};
  return !!last && (last.x !== x || last.y !== y);
}

window.addEventListener(
  'pointermove',
  (e) => {
    if (hasPointerMoved(e) && e.target.closest?.(MAP_SURFACES)) releaseMenuButton();
  },
  true,
);
window.addEventListener(
  'pointerdown',
  ({target, clientX: x, clientY: y}) => {
    pointerAt = {x, y};
    releaseMenuButton();
    if (openPopover) openPopover.isNavigated = false; // the last input wins
    isPointerPress = true;
    const at = document.activeElement;
    if (at !== document.body && (at.contains(target) || target.closest?.('label')?.control === at))
      focusNotes.set(at, 'click');
  },
  true,
);
// what the click itself does with the focus still belongs to it
const endPointerPress = () => setTimeout(() => (isPointerPress = false));
window.addEventListener('click', endPointerPress, true);
window.addEventListener('contextmenu', endPointerPress, true); // the right button sends no click
window.addEventListener('keydown', () => (isPointerPress = false), true);
window.addEventListener('blur', ({target}) => {
  if (target === window) awayFrom = document.activeElement;
});
window.addEventListener(
  'focusin',
  ({target}) => {
    const isBack = target === awayFrom; // the browser gives the focus back with the window: nothing new
    awayFrom = null;
    // a menu or a dialog only borrows the focus of the button
    const isInFrame = !target.closest?.('.popover, .modal');
    if (isInFrame && target !== menuButtonInUse) menuButtonInUse = null;
    if (isPointerPress) focusNotes.set(target, 'click');
    else if (!isBack) {
      focusNotes.delete(target);
      if (openPopover?.panel.contains(target)) openPopover.isNavigated = true;
    }
  },
  true,
);

/**
 * Gives the focus back to what had it before a dialog or a menu. An auto-hidden panel comes out with its control and
 * stays while the focus is there; when the control cannot be shown any more, the panel goes back and the map gets the
 * focus.
 * @param {?HTMLElement} control
 * @param {{isFromDialog?: boolean, isNavigated?: boolean}} [how] `isNavigated`: the control is the button of a menu
 *   that the keyboard has moved through
 */
function returnFocus(control, {isFromDialog = false, isNavigated = false} = {}) {
  if (!control || control === document.body) return;
  const wasClicked = isClicked(control);
  const panel = control.closest('.panel.peek');
  const isBehind = !!panel?.hidden;
  if (isBehind) showPeek(panel.id);
  const place = control.offsetParent ? control : mapSurface();
  place?.focus({preventScroll: true});
  if (place !== control) {
    if (panel) hidePeek();
    return;
  }
  if (isNavigated) {
    focusNotes.delete(control);
    menuButtonInUse = control;
    return;
  }
  // the panel would hide under a control that only a click holds, and a dialog may close before the panel has hidden
  const isHeldByDialog = !!panel && isFromDialog && isClicked(control);
  // the next Tab goes on from here, but Space still moves the map of a person who works with the mouse
  if (isHeldByDialog || (wasClicked && (isBehind || !isPointerPress)))
    focusNotes.set(control, 'return');
}

/**
 * Moves the focus to the control that stands in for another one, which a command of a menu has rebuilt or hidden: it
 * answers to the same keys.
 * @param {HTMLElement} control
 * @param {HTMLElement} from had the focus before the command
 */
function passFocus(control, from) {
  const isFromMap = isMapInWork(from);
  const isMenuButton = from === menuButtonInUse;
  control.focus({preventScroll: true});
  if (document.activeElement !== control) return;
  if (isMenuButton) menuButtonInUse = control;
  else if (isFromMap && !isClicked(control)) focusNotes.set(control, 'return');
}

/* ---------- Tab ---------- */

/** Whether Tab belongs to the map: the focus is there, or a mouse click has left it on a button. */
function isTabForMap({target}) {
  if (openPopover || isTextField(target)) return false;
  if (isBare) return true;
  if (target === document.body || target.matches(MAP_SURFACES)) return true;
  return focusNotes.get(target) === 'click';
}

/* ---------- F6 ---------- */

/** The canvas of the active view; it may stand in another window. */
function mapSurface() {
  if (space === 'atlas') return $('atlasCanvas');
  return view === '3d' ? $('view3d') : cv;
}
const focusMap = () => mapSurface().focus({preventScroll: true});

/** The regions in their order; the panels one by one. */
function focusRegions() {
  const regions = [
    'header',
    'groupStrip',
    'toolStrip',
    'structure',
    'areas',
    'props',
    'aids',
    'looks',
    'compare',
    'history',
    'generation',
    'nodes',
    'appearance',
    'resources',
  ].map($);
  const edgeTabs = [...document.querySelectorAll('.edgetab')];
  const bars = isPairShown() ? Object.values(PANE_BARS) : [];
  const parts = [...regions, ...edgeTabs, ...bars, $('statusBar'), mapSurface()];
  return parts.filter((part) => part?.offsetParent && part.ownerDocument === document);
}

function goToRegion(step) {
  if (isBare) setBare(false);
  const regions = focusRegions();
  const at = regions.findIndex((region) => region.contains(document.activeElement));
  const next =
    regions[(at + step + regions.length + (at < 0 && step < 0 ? 1 : 0)) % regions.length];
  const isPlain = next.matches(`${MAP_SURFACES}, .edgetab`);
  const first = isPlain
    ? next
    : next.querySelector('button:not([hidden], :disabled), input, select');
  (first?.offsetParent ? first : next).focus({preventScroll: true});
}

window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || isDialogOpen()) return;
  if (e.key === 'F6') {
    e.preventDefault();
    closePopover();
    goToRegion(e.shiftKey ? -1 : 1);
  } else if (e.key === 'Tab' && !e.shiftKey && !isArranging && isTabForMap(e)) {
    e.preventDefault();
    if (!e.repeat) setBare(!isBare);
  }
});
