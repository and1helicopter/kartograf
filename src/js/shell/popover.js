/* ================= Popovers: menus and the search ================= */
// One is open at a time. The press that closes a popover ends there: on the map it neither draws nor selects.
const MAP_SURFACES = '#view, #view3d, #atlasCanvas';
const POPOVER_ITEMS = 'button, input, select, a[href]';
// {panel, button, from, isColumn, isNavigated, onClose}; `from` had the focus before, `isNavigated`: a key has moved the
// focus inside
let openPopover = null;
const popoverHomes = new WeakMap(); // panel → its place in the page, while it is out in the window of a detached view
let isPressSwallowed = false;

const isPopoverOpen = (panel) => openPopover?.panel === panel;
const popoverItems = () =>
  [...openPopover.panel.querySelectorAll(POPOVER_ITEMS)].filter(
    (item) => !item.disabled && item.offsetParent,
  );

/**
 * Opens a panel for the button that names it.
 * @param {HTMLElement} panel
 * @param {HTMLElement} button gets `aria-expanded` and the focus back
 * @param {{focus?: HTMLElement, at?: number[], isColumn?: boolean, onClose?: () => void}} [options] `at` is a point of
 *   the window for a right click; a column leaves the left and right arrows to its owner
 */
function showPopover(panel, button, {focus, at, isColumn = false, onClose} = {}) {
  const from = openPopover ? button : button.ownerDocument.activeElement; // not an item of the menu before this one
  // a menu that takes the place of another goes on with whoever has worked that one
  const isNavigated = !!openPopover?.isNavigated;
  if (openPopover && isClicked(openPopover.from)) focusNotes.set(button, 'click');
  closePopover();
  bringPopover(panel, button);
  openPopover = {panel, button, from, isColumn, onClose};
  panel.hidden = false;
  button.setAttribute('aria-expanded', 'true');
  placePopover(panel, button, at);
  (focus || popoverItems()[0])?.focus();
  openPopover.isNavigated = isNavigated; // the first focus is not a move of the person
}

/** A menu opens in the window of its button. */
function bringPopover(panel, button) {
  if (panel.ownerDocument === button.ownerDocument) return;
  if (!popoverHomes.has(panel)) popoverHomes.set(panel, panel.parentElement);
  const isBack = button.ownerDocument === document;
  (isBack ? popoverHomes.get(panel) : button.closest('.awayroot')).append(panel);
}

function closePopover(isFocusReturned = false) {
  if (!openPopover) return;
  const {panel, button, from, isNavigated, onClose} = openPopover;
  openPopover = null;
  panel.hidden = true;
  popoverHomes.get(panel)?.append(panel);
  button.setAttribute('aria-expanded', 'false');
  onClose?.();
  if (!isFocusReturned) return;
  // opened with a key from the map, or after a click that has left the map in work, it leaves its button alone
  const control = isMapInWork(from) ? from : button;
  returnFocus(control, {isNavigated: isNavigated && control === button});
}

const POPOVER_GAP = 4;

/** A popover stands below its button, or above it where there is more room, and never leaves the window. */
function placePopover(panel, button, at) {
  const point = at && {left: at[0], top: at[1], bottom: at[1]};
  const box = point || button.getBoundingClientRect();
  const {innerWidth: width, innerHeight: height} = panel.ownerDocument.defaultView;
  const below = height - box.bottom - POPOVER_GAP * 2;
  const above = box.top - POPOVER_GAP * 2;
  const {style} = panel;
  style.maxHeight = '';
  const isBelow = panel.offsetHeight <= below || below >= above;
  style.maxHeight = `${isBelow ? below : above}px`;
  const top = isBelow ? box.bottom + POPOVER_GAP : box.top - POPOVER_GAP - panel.offsetHeight;
  style.top = `${top}px`;
  style.left = `${clamp(box.left, POPOVER_GAP, Math.max(POPOVER_GAP, width - panel.offsetWidth - POPOVER_GAP))}px`;
}

const ARROWS = {ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0]};

/** The item an arrow leads to: the nearest one in that direction, so columns of any length work. */
function itemInDirection(from, [dx, dy], items) {
  const centre = (item) => {
    const box = item.getBoundingClientRect();
    return [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
  };
  const [x, y] = centre(from);
  let best = null,
    bestDistance = Infinity;
  for (const item of items) {
    const [itemX, itemY] = centre(item);
    const ahead = (itemX - x) * dx + (itemY - y) * dy;
    const aside = Math.abs((itemX - x) * dy) + Math.abs((itemY - y) * dx);
    if (ahead < 2 || ahead + aside * 3 >= bestDistance) continue;
    bestDistance = ahead + aside * 3;
    best = item;
  }
  return best;
}

/** @returns {HTMLElement|null} where the key moves the focus; null when the key is not one of the popover's */
function nextPopoverItem(e) {
  const at = openPopover.panel.ownerDocument.activeElement;
  // a list or a slider keeps the arrows for its own value
  if (!openPopover.panel.contains(at) || at.matches('select, input')) {
    return null;
  }
  if (e.key === 'Home') return popoverItems()[0];
  if (e.key === 'End') return popoverItems().at(-1);
  if (!(e.key in ARROWS)) return null;
  if (openPopover.isColumn && ARROWS[e.key][0]) return null;
  return itemInDirection(at, ARROWS[e.key], popoverItems()) || at;
}

// Before the map sees a key: Escape closes the popover and does not give the tool up.
function pressPopoverKey(e) {
  if (!openPopover) return;
  isPointerPress = false; // this listener comes before the one in focus.js, and what follows is the key's work
  if (e.key === 'Escape') {
    closePopover(true);
  } else {
    const next = nextPopoverItem(e);
    if (!next) return;
    next.focus();
  }
  e.preventDefault();
  e.stopPropagation();
}

// Tab leaves the popover like any other part of the page; behind the focus it does not stay open.
function leavePopover({target}) {
  if (openPopover && ![openPopover.panel, openPopover.button].some((part) => part.contains(target)))
    closePopover();
}

/** Closes the popover for a press outside it. @returns {boolean} whether the press was on the map */
function dismissPopover({target}) {
  if (!openPopover || openPopover.panel.contains(target)) return false;
  // the menu of the map names the map itself as its button, and a press there is still one outside
  const {button} = openPopover;
  if (button.contains(target) && !button.matches(MAP_SURFACES)) return false;
  closePopover();
  return !!target.closest?.(MAP_SURFACES);
}
function swallowPress(e) {
  const {type} = e;
  if (type === 'pointerdown') isPressSwallowed = dismissPopover(e);
  // Enter, Space and element.click() also end in a click, but no press came before it (detail is 0)
  const isFromPress = type !== 'click' || e.detail > 0;
  if (isPressSwallowed && isFromPress) e.stopPropagation();
  if (type === 'click') isPressSwallowed = false;
}

const PRESS_EVENTS =
  'pointerdown mousedown touchstart pointerup mouseup touchend click dblclick'.split(' ');

/** The rules of popovers for this window, or for the one of a detached view. */
function bindPopoverWindow(page) {
  page.addEventListener('keydown', pressPopoverKey, true);
  page.addEventListener('focusin', leavePopover);
  for (const type of PRESS_EVENTS) page.addEventListener(type, swallowPress, true);
  page.addEventListener('resize', () => closePopover());
}
bindPopoverWindow(window);
