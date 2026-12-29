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
    cv.focus({preventScroll: true});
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
let isPointerPress = false; // from the press of the pointer to the end of its click
let awayFrom = null; // what had the focus when the window lost it

/** Whether the mouse chose the control: Enter and Space then belong to the map. */
const isClicked = (control) => focusNotes.has(control);

window.addEventListener(
  'pointerdown',
  ({target}) => {
    isPointerPress = true;
    const at = document.activeElement;
    if (at !== document.body && (at.contains(target) || target.closest?.('label')?.control === at))
      focusNotes.set(at, 'click');
  },
  true,
);
// what the click itself does with the focus still belongs to it
window.addEventListener('click', () => setTimeout(() => (isPointerPress = false)), true);
window.addEventListener('keydown', () => (isPointerPress = false), true);
window.addEventListener('blur', ({target}) => {
  if (target === window) awayFrom = document.activeElement;
});
window.addEventListener(
  'focusin',
  ({target}) => {
    const isBack = target === awayFrom; // the browser gives the focus back with the window: nothing new
    awayFrom = null;
    if (isPointerPress) focusNotes.set(target, 'click');
    else if (!isBack) focusNotes.delete(target);
  },
  true,
);

/**
 * Gives the focus back to what had it before a dialog or a menu. An auto-hidden panel comes out with its control and
 * stays while the focus is there; when the control cannot be shown any more, the map gets the focus.
 */
function returnFocus(control) {
  if (!control || control === document.body) return;
  const wasClicked = isClicked(control);
  const panel = control.closest('.panel.peek');
  const isBehind = !!panel?.hidden;
  if (isBehind) showPeek(panel.id);
  const place = control.offsetParent ? control : mapSurface();
  place?.focus({preventScroll: true});
  // the next Tab goes on from here, but Space still moves the map of a person who works with the mouse
  if (place === control && wasClicked && (isBehind || !isPointerPress))
    focusNotes.set(control, 'return');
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

/** The canvas of the open view. */
const mapSurface = () => [$('atlasCanvas'), $('view3d'), cv].find((part) => part.offsetParent);

/** The regions in their order; the panels one by one. */
function focusRegions() {
  const regions = ['header', 'groupStrip', 'toolStrip', 'structure', 'props'].map($);
  const edgeTabs = [...document.querySelectorAll('.edgetab')];
  return [...regions, ...edgeTabs, $('statusBar'), mapSurface()].filter(
    (part) => part?.offsetParent,
  );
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
