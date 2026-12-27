/* ================= Layout: the map with an inspector on demand, or Studio with both sides docked ================= */
const STUDIO_KEY = 'kartograf.studio';
const BAR_SPACE = 64; // what the dock takes from the bottom of the stage, its margins included
const TALL_BAR_SPACE = 112; // the same on a phone, where the dock may have two rows
const DOCK_MARGINS = 14;
const narrowScreen = matchMedia('(max-width: 760px)');
const wideScreen = matchMedia('(min-width: 1200px)');
let barSpace = 0; // what a fitted map leaves to the dock; 0 without the dock
let isStudioPinned = rememberedFlag(STUDIO_KEY) ?? false;
let isInspectorOpen = false; // opened over the map; in Studio it is always there

const isStudio = () => isStudioPinned && !narrowScreen.matches;
const isPaletteShown = () => isStudio() && wideScreen.matches && hasTools();
const isInspectorShown = () => isStudio() || isInspectorOpen;

/** Brings the page in line with the pin, the window and the open inspector. */
function syncLayout() {
  studio.classList.toggle('studio', isStudio());
  studio.classList.toggle('has-palette', isPaletteShown());
  studio.classList.toggle(
    'inspecting-over',
    isInspectorOpen && !isStudio() && !narrowScreen.matches,
  );
  $('palette').hidden = !isPaletteShown();
  $('inspector').hidden = !isInspectorShown();
  $('dockSettings').setAttribute('aria-expanded', String(isInspectorShown()));
  $('dockSettings').hidden = isStudio();
  $('inspectorClose').hidden = isStudio();
  for (const id of ['studioPin', 'launcherPin']) {
    $(id).hidden = narrowScreen.matches;
    $(id).setAttribute('aria-pressed', String(isStudio()));
  }
  syncDock();
  placeObjectCard();
}

/** Opens or closes the inspector over the map. The map keeps its size and its place. */
function openInspector(isOpen, {isFocused = false} = {}) {
  const wasInside = $('inspector').contains(document.activeElement);
  if (isOpen) closePopover();
  isInspectorOpen = isOpen;
  syncLayout();
  if (isOpen && isFocused) $('inspector').focus();
  if (!isOpen && wasInside && !isStudio()) $('dockSettings').focus();
}

function pinStudio(isPinned) {
  closePopover();
  isStudioPinned = isPinned;
  isInspectorOpen = false;
  rememberFlag(STUDIO_KEY, isPinned);
  syncLayout();
}

/** Lifts what floats over the map above the dock and fits an untouched map into what is left. */
function syncBarSpace(isDockShown) {
  const isTall = narrowScreen.matches;
  let height = isTall ? TALL_BAR_SPACE : BAR_SPACE;
  if (!isDockShown) height = 0;
  // CSS knows the height of the dock with one row; on a phone it depends on the tool
  const root = document.documentElement.style;
  if (isTall && isDockShown)
    root.setProperty('--bar-space', `${$('dock').offsetHeight + DOCK_MARGINS}px`);
  else root.removeProperty('--bar-space');
  if (height === barSpace) return;
  barSpace = height; // the same for one and two rows: the map does not move when a tool is taken
  if (active && !camMoved) fit();
  needsDraw = true;
}

/** The part of the stage above the dock: a fitted map or a framed object uses it, from the top left corner. */
function stageFree() {
  const {width, height} = $('stage').getBoundingClientRect();
  return {width, height: height - barSpace};
}

/** Follows the size of the stage: an untouched map is fitted, a moved one keeps its zoom and its centre. */
function watchStage() {
  let last = $('stage').getBoundingClientRect();
  new ResizeObserver(() => {
    const now = $('stage').getBoundingClientRect();
    if (camMoved) {
      cam.x += (now.width - last.width) / 2;
      cam.y += (now.height - last.height) / 2;
    } else fit();
    last = now;
    needsDraw = true;
    syncDock();
    placeObjectCard();
  }).observe($('stage'));
}

$('dockSettings').onclick = () => openInspector(!isInspectorOpen, {isFocused: true});
$('inspectorClose').onclick = () => openInspector(false);
$('studioPin').onclick = $('launcherPin').onclick = () => pinStudio(!isStudio());
$('inspector').addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !isInspectorOpen) return;
  e.stopPropagation();
  openInspector(false);
});
narrowScreen.onchange = wideScreen.onchange = syncLayout;
