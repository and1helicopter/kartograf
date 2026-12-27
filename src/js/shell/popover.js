/* ================= Popovers: the launcher, the menus of the dock, layers and places ================= */
// One is open at a time. The press that closes a popover ends there: on the map it neither draws nor selects.
const MAP_SURFACES = '#view, #view3d, #atlasCanvas';
const POPOVER_ITEMS = 'button, input, select, a[href]';
let openPopover = null; // {panel, button, onClose}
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
 * @param {{focus?: HTMLElement, onClose?: () => void}} [options]
 */
function showPopover(panel, button, {focus, onClose} = {}) {
  closePopover();
  openPopover = {panel, button, onClose};
  panel.hidden = false;
  button.setAttribute('aria-expanded', 'true');
  placePopover(panel, button);
  (focus || popoverItems()[0])?.focus();
}

function closePopover(isFocusReturned = false) {
  if (!openPopover) return;
  const {panel, button, onClose} = openPopover;
  openPopover = null;
  panel.hidden = true;
  button.setAttribute('aria-expanded', 'false');
  onClose?.();
  if (isFocusReturned) button.focus();
}

/** A popover of the dock stands above its button and stays inside the stage; the others are placed by the styles. */
function placePopover(panel, button) {
  if (panel.parentElement !== $('dockWrap')) return;
  const wrap = $('dockWrap').getBoundingClientRect();
  const stage = $('stage').getBoundingClientRect();
  panel.style.maxHeight = `${$('dock').getBoundingClientRect().top - stage.top - 16}px`;
  const centre = button.getBoundingClientRect().left - wrap.left;
  panel.style.left = `${clamp(centre, 0, Math.max(0, wrap.width - panel.offsetWidth))}px`;
}

const ARROWS = {ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0]};

/** The item an arrow leads to: the nearest one in that direction, so columns of any length work. */
function itemInDirection(from, [dx, dy]) {
  const centre = (item) => {
    const box = item.getBoundingClientRect();
    return [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
  };
  const [x, y] = centre(from);
  let best = null,
    bestDistance = Infinity;
  for (const item of popoverItems()) {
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
  const at = document.activeElement;
  // a list or a slider keeps the arrows for its own value
  if (!openPopover.panel.contains(at) || at.matches('select, [type=range], [type=number]')) {
    return null;
  }
  if (e.key === 'Home') return popoverItems()[0];
  if (e.key === 'End') return popoverItems().at(-1);
  return e.key in ARROWS ? itemInDirection(at, ARROWS[e.key]) || at : null;
}

// Before the map sees a key: Escape closes the popover and does not give the tool up.
window.addEventListener(
  'keydown',
  (e) => {
    if (!openPopover) return;
    if (e.key === 'Escape') {
      closePopover(true);
    } else {
      const next = nextPopoverItem(e);
      if (!next) return;
      next.focus();
    }
    e.preventDefault();
    e.stopPropagation();
  },
  true,
);
// Tab leaves the popover like any other part of the page; behind the focus it does not stay open.
window.addEventListener('focusin', ({target}) => {
  if (openPopover && ![openPopover.panel, openPopover.button].some((part) => part.contains(target)))
    closePopover();
});

/** Closes the popover for a press outside it. @returns {boolean} whether the press was on the map */
function dismissPopover({target}) {
  if (!openPopover || openPopover.panel.contains(target) || openPopover.button.contains(target))
    return false;
  closePopover();
  return !!target.closest?.(MAP_SURFACES);
}
for (const type of [
  'pointerdown',
  'mousedown',
  'touchstart',
  'pointerup',
  'mouseup',
  'touchend',
  'click',
])
  window.addEventListener(
    type,
    (e) => {
      if (type === 'pointerdown') isPressSwallowed = dismissPopover(e);
      // Enter, Space and element.click() also end in a click, but no press came before it (detail is 0)
      const isFromPress = type !== 'click' || e.detail > 0;
      if (isPressSwallowed && isFromPress) e.stopPropagation();
      if (type === 'click') isPressSwallowed = false;
    },
    true,
  );
window.addEventListener('resize', () => closePopover());

/** Lets a button open and close a panel. */
function bindPopover(button, panel, options = () => ({})) {
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', panel.id);
  button.onclick = () => {
    if (isPopoverOpen(panel)) closePopover(true);
    else showPopover(panel, button, options());
  };
}
