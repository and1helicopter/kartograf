/* ================= Panes: the two views on the screen — split, floating or alone ================= */
const PANE_BOXES = {map: $('paneMap'), scene: $('paneScene')};
const PANE_BARS = {
  map: document.querySelector('[data-pane-bar="map"]'),
  scene: document.querySelector('[data-pane-bar="scene"]'),
};
const PANE_SURFACES = '#view, #view3d';
const SHARE_STEP = 0.04; // of a press of an arrow on the divider
const FLOAT_STEP = 16; // px of a press of an arrow on the corner of the floating view
let flatSize = null; // of the 2D map when its camera was last put in line with it

const firstView = () => (paneOptions.isSwapped ? 'scene' : 'map');

/* ---------- which arrangement a window of this size shows ---------- */

/** Room for both views, with the panel that stands between them taken off. */
function panesRoom() {
  const {width, height} = $('panes').getBoundingClientRect();
  return {width: width - ($('sideBetween').hidden ? 0 : $('sideBetween').offsetWidth), height};
}

/** @returns {'single'|'columns'|'rows'|'float'} rows of a narrow window are not saved */
function shownArrangement() {
  if (!isPairShown() || awayView) return 'single';
  if (paneOptions.floating) return 'float';
  return paneOptions.split === 'columns' && $('panes').offsetWidth < COLUMN_MIN * 2
    ? 'rows'
    : paneOptions.split;
}
/** Whether a panel can stand between the views. */
const hasColumns = () => shownArrangement() === 'columns';

/* ---------- putting the panes in line ---------- */

function placeFloat(box) {
  const {width: roomX, height: roomY} = $('panes').getBoundingClientRect();
  const {x, y, width, height} = paneOptions.float;
  const shown = {width: Math.min(width, roomX - 8), height: Math.min(height, roomY - 8)};
  const left = clamp(x ?? PANEL_MARGIN, 0, Math.max(0, roomX - shown.width));
  const top = clamp(y ?? roomY, 0, Math.max(0, roomY - shown.height - (y === null ? 12 : 0)));
  Object.assign(box.style, {
    left: `${left}px`,
    top: `${top}px`,
    width: `${shown.width}px`,
    height: `${shown.height}px`,
  });
}

function placePane(id, arrange) {
  const box = PANE_BOXES[id];
  const isFirst = firstView() === id;
  const isFloating = arrange === 'float' && paneOptions.floating === id;
  box.classList.toggle('panefloat', isFloating);
  Object.assign(box.style, {left: '', top: '', width: '', height: '', flexGrow: '', order: ''});
  if (isFloating) placeFloat(box);
  if (!PANE_SPLITS.includes(arrange)) return;
  box.style.order = isFirst ? 1 : 5;
  box.style.flexGrow = isFirst ? paneOptions.share : 1 - paneOptions.share;
}

/** What a press on a view does while it is not the active one. */
function paneTitle(id) {
  if (!isPairShown() || space === id || isToolReady(id)) return '';
  return tr('Щелчок сделает этот вид активным. Камера слушается сразу.');
}

function syncPaneBar(id) {
  const bar = PANE_BARS[id];
  const isLocked = lockedViews.has(id);
  const isActive = isPairShown() && space === id;
  PANE_BOXES[id].classList.toggle('active', isActive);
  setHidden(bar, !isPairShown());
  setText(bar.querySelector('[data-pane-state]'), isActive ? 'активный вид' : '');
  const lock = bar.querySelector('[data-pane-lock]');
  setAttribute(lock, 'aria-pressed', String(isLocked));
  setAttribute(lock, 'title', tr(isLocked ? 'Разрешить правку' : 'Только просмотр'));
  const surface = $(id === 'map' ? 'view' : 'view3d');
  setAttribute(surface, 'title', paneTitle(id));
  for (const mark of PANE_BOXES[id].querySelectorAll('[data-view-lock]'))
    setHidden(mark, !isLocked || isPairShown() || space !== id);
}

/** The switches of both views stand once, in the bar of the first view of this window. */
function placeShared(arrange) {
  const main = awayView
    ? otherView(awayView)
    : arrange === 'float'
      ? otherView(paneOptions.floating)
      : firstView();
  const bar = PANE_BARS[main];
  const shared = $('paneShared');
  if (shared.parentElement !== bar) bar.querySelector('[data-pane-lock]').before(shared);
  setHidden(shared, !isPairShown());
  setHidden($('paneBack'), !awayView);
  setAttribute($('crossEdit'), 'aria-pressed', String(paneOptions.isCrossEdit));
  setAttribute($('linkViews'), 'aria-pressed', String(isLinked));
}

/** The panes, their bars and the 3D view follow the open views. */
function syncPanes() {
  if (awayView && !isPairShown()) returnView();
  followPresentation();
  const isShown = {map: isFlatShown(), scene: isSceneShown()};
  for (const id of ['map', 'scene']) setHidden(PANE_BOXES[id], !isShown[id]);
  const arrange = shownArrangement();
  $('panes').dataset.arrange = arrange;
  for (const id of ['map', 'scene']) {
    if (id !== awayView) placePane(id, arrange);
    syncPaneBar(id);
  }
  placeShared(arrange);
  const divider = $('paneDivider');
  setHidden(divider, !PANE_SPLITS.includes(arrange));
  setAttribute(divider, 'aria-orientation', arrange === 'rows' ? 'horizontal' : 'vertical');
  setAttribute(divider, 'aria-valuenow', String(Math.round(paneOptions.share * 100)));
  syncAwayWindow();
  syncScene();
  fitPanes();
  cameraFocusChanged();
}

/* ---------- sizes ---------- */

/** The room for a fitted map or a framed object. */
function stageFree() {
  const shown = $('mapBody').getBoundingClientRect();
  const isShown = shown.width && shown.height;
  const {width, height} = isShown ? shown : flatSize || $('stage').getBoundingClientRect();
  return {width: isPairCompared() ? width / 2 : width, height};
}

/** An untouched map is fitted into its new pane, a moved one keeps its zoom and its centre. */
function followFlatPane() {
  const {width, height} = $('mapBody').getBoundingClientRect();
  if (!width || !height) return;
  const last = flatSize;
  if (last?.width === width && last.height === height) return;
  flatSize = {width, height};
  panesResized();
  if (camMoved && last) {
    cam.x += (width - last.width) / (isPairShifted ? 4 : 2); // of two pictures each has a half
    cam.y += (height - last.height) / 2;
  } else fit();
  needsDraw = true;
}

function fitPanes() {
  followFlatPane();
  resizeScene();
}

/** Follows the size of the stage and of each pane. */
function watchStage() {
  const panes = new ResizeObserver(fitPanes);
  panes.observe($('mapBody'));
  panes.observe($('sceneBody'));
  new ResizeObserver(() => {
    if ($('panes').dataset.arrange !== shownArrangement() || paneOptions.floating) syncPanes();
    syncPanels();
    keepStripsInside();
  }).observe($('stage'));
}

/* ---------- changing the arrangement ---------- */

function setPaneOptions(changes) {
  Object.assign(paneOptions, changes);
  savePaneOptions();
  syncRibbon();
  syncPanes();
}

/** Every arrangement but one view alone needs both of them. @returns {boolean} */
function needPair() {
  if (!isPairShown()) showPair();
  return isPairShown();
}

function splitViews(split) {
  if (!needPair()) return;
  returnView();
  setPaneOptions({split, floating: ''});
}

function floatView(id) {
  if (!needPair()) return;
  returnView();
  setPaneOptions({floating: id});
}

function swapViews() {
  if (!needPair()) return;
  if (paneOptions.floating) setPaneOptions({floating: otherView(paneOptions.floating)});
  else setPaneOptions({isSwapped: !paneOptions.isSwapped, share: 1 - paneOptions.share});
}

/** @param {'map'|'scene'} id the view whose menu it is */
function paneItems(id) {
  const arrange = shownArrangement();
  const isFloating = arrange === 'float' && paneOptions.floating === id;
  return [
    {
      label: 'Разделить на колонки',
      isChecked: PANE_SPLITS.includes(arrange) && paneOptions.split === 'columns',
      run: () => splitViews('columns'),
    },
    {
      label: 'Разделить на строки',
      isChecked: PANE_SPLITS.includes(arrange) && paneOptions.split === 'rows',
      run: () => splitViews('rows'),
    },
    {label: 'Сделать плавающим', isChecked: isFloating, run: () => floatView(id)},
    {
      label: 'Открыть в отдельном окне',
      isChecked: awayView === id,
      run: () => (awayView === id ? returnView() : detachView(id)),
    },
    '',
    {
      label: 'Поменять виды местами',
      blocked: awayView ? 'Один из видов стоит в отдельном окне' : '',
      run: swapViews,
    },
    {label: 'Показать только этот вид', run: () => showAlone(id)},
  ];
}

for (const [id, bar] of Object.entries(PANE_BARS)) {
  const menu = bar.querySelector('[data-pane-menu]');
  menu.onclick = () => toggleMenu(menu, paneItems(id));
  bar.querySelector('[data-pane-lock]').onclick = () => setLocked(id, !lockedViews.has(id));
  bar.addEventListener('dblclick', (e) => {
    if (!e.target.closest('button') && paneOptions.floating === id) splitViews(paneOptions.split);
  });
}
for (const mark of document.querySelectorAll('[data-view-lock]'))
  mark.onclick = () => setLocked(mark.dataset.viewLock, false);
$('crossEdit').onclick = () => runCommand('crossEdit');
$('linkViews').onclick = () => runCommand('linkViews');
$('paneBack').onclick = () => returnView();

/* ---------- the divider ---------- */

function setShare(share, isSaved = true) {
  paneOptions.share = clamp(share, ...SHARE_LIMITS);
  if (isSaved) savePaneOptions();
  syncPanes();
}

$('paneDivider').onpointerdown = (e) => {
  if (e.button) return;
  const isRows = shownArrangement() === 'rows';
  const from = paneOptions.share;
  trackDrag(
    e,
    ({dx, dy}) => {
      const {width, height} = panesRoom();
      setShare(from + (isRows ? dy / height : dx / width), false);
    },
    savePaneOptions,
  );
};
$('paneDivider').ondblclick = () => setShare(0.5);
$('paneDivider').onkeydown = (e) => {
  const isRows = shownArrangement() === 'rows';
  const back = isRows ? 'ArrowUp' : 'ArrowLeft';
  const ahead = isRows ? 'ArrowDown' : 'ArrowRight';
  if (e.key !== back && e.key !== ahead) return;
  e.preventDefault();
  e.stopPropagation();
  setShare(paneOptions.share + (e.key === ahead ? SHARE_STEP : -SHARE_STEP));
};

/* ---------- the floating view: moved by its bar, resized by its corner ---------- */

function setFloat(changes, isSaved = true) {
  const room = $('panes').getBoundingClientRect();
  const float = {...paneOptions.float, ...changes};
  float.width = Math.round(clamp(float.width, FLOAT_MIN.width, room.width));
  float.height = Math.round(clamp(float.height, FLOAT_MIN.height, room.height));
  if (float.x !== null) float.x = Math.round(clamp(float.x, 0, room.width));
  if (float.y !== null) float.y = Math.round(clamp(float.y, 0, room.height));
  paneOptions.float = float;
  if (isSaved) savePaneOptions();
  syncPanes();
}

/** Where the floating view stands now, inside the panes. */
function floatPlace(box) {
  const at = box.getBoundingClientRect();
  const room = $('panes').getBoundingClientRect();
  return {x: at.left - room.left, y: at.top - room.top, width: at.width, height: at.height};
}

for (const [id, bar] of Object.entries(PANE_BARS)) {
  const box = PANE_BOXES[id];
  const isFloating = () => box.classList.contains('panefloat');
  bar.addEventListener('pointerdown', (e) => {
    if (e.button || !isFloating() || e.target.closest('button')) return;
    const from = floatPlace(box);
    trackDrag(
      e,
      ({dx, dy}) => setFloat({x: Math.max(0, from.x + dx), y: Math.max(0, from.y + dy)}, false),
      savePaneOptions,
    );
  });
  const corner = document.createElement('div');
  corner.className = 'panecorner';
  corner.tabIndex = 0;
  corner.setAttribute('role', 'separator');
  corner.setAttribute('aria-label', 'Размер плавающего вида');
  corner.title = 'Потяните, чтобы изменить размер. Стрелки делают то же.';
  box.append(corner);
  corner.onpointerdown = (e) => {
    if (e.button) return;
    const from = floatPlace(box);
    trackDrag(
      e,
      ({dx, dy}) => setFloat({...from, width: from.width + dx, height: from.height + dy}, false),
      savePaneOptions,
    );
  };
  corner.onkeydown = (e) => {
    if (!(e.key in ARROWS)) return;
    e.preventDefault();
    e.stopPropagation();
    const [dx, dy] = ARROWS[e.key];
    const from = floatPlace(box);
    setFloat({
      ...from,
      width: from.width + dx * FLOAT_STEP,
      height: from.height + dy * FLOAT_STEP,
    });
  };
}

/* ---------- the first press in the other view only makes it active ---------- */

let heldPress = null; // the pointer whose whole gesture belongs to the change of the focus
let pressesSinceFocus = 2; // a double click whose first half was taken by the focus finishes nothing

/** Whether a double click began and ended in the active view. */
const isWholeDoubleClick = () => pressesSinceFocus > 1;

/** The whole gesture is used up by the press. */
function holdPress(e) {
  pressesSinceFocus = 0;
  heldPress = e.pointerId;
  e.target.setPointerCapture(e.pointerId);
  e.stopPropagation();
}

function guardPress(e) {
  if (!e.target.matches(PANE_SURFACES)) return;
  const {view: id} = e.currentTarget.dataset;
  if (interruptTravel(e, id)) {
    holdPress(e);
    return;
  }
  if (!isPairShown() || space === id) {
    pressesSinceFocus++;
    return;
  }
  // the camera and the menu work at once, wherever the focus is; a walk leaves the map its camera only
  if (pressAction(e, id) !== 'tool' || (WALK.isOn && !isWalkEditing())) return;
  const isReady = isToolReady(id);
  const isActive = activateView(id);
  if (isActive && isReady) {
    pressesSinceFocus = 2;
    return;
  }
  holdPress(e);
}

function guardGesture(e) {
  if (heldPress === null || (e.pointerId !== undefined && e.pointerId !== heldPress)) return;
  e.stopPropagation();
  // the click comes right after the release and still belongs to the gesture
  if (e.type === 'pointerup' || e.type === 'pointercancel') setTimeout(() => (heldPress = null));
}
for (const box of Object.values(PANE_BOXES)) {
  box.addEventListener('pointerdown', guardPress, true);
  for (const type of ['pointermove', 'pointerup', 'pointercancel', 'click', 'dblclick'])
    box.addEventListener(type, guardGesture, true);
}
