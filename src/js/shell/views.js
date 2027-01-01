/* ================= Views: the 2D map and the 3D view, which are shown and which one is active ================= */
// `space` and `view` describe the active view, so commands and keys need not know about the other one. «Рядом» shows both
// at once: what belongs to the view that is not active (its tool, brush, selection, unfinished line…) is parked here and
// comes back with the focus. What is *shown* is asked with isFlatShown() and isSceneShown().

let isPair = false; // «Рядом»; kept while another workspace is open, so that leaving it brings both views back
let homeSpace = 'map'; // the view to come back to from the caves, the sketch or the diagram
/** @type {{map: ?object, scene: ?object}} the state of a view that is not active; null: not opened yet */
const parkedViews = {map: null, scene: null};
const lockedViews = new Set(); // «Только просмотр», for the session
let workspaceReturn = null; // the cameras from before the caves, the sketch or the diagram
let isSceneOpen = false; // whether the 3D view is built and drawn

const VIEW_NAMES = {map: '2D-карта', scene: '3D-карта'};
const otherView = (id) => (id === 'map' ? 'scene' : 'map');

/** Whether a space is one of the two views of the world, and not the caves, the sketch or the diagram. */
const isHome = (id = space) => id === 'map' || id === 'scene';
const isPairShown = () => isPair && isHome();
const isFlatShown = () => (space === 'scene' ? isPair : space !== 'caves');
const isSceneShown = () => (space === 'map' ? isPair : space === 'scene' || space === 'caves');

/* ---------- the state of a view ---------- */

/** Makes one object hold exactly the fields of another: `brush` and the folds are constants that others refer to. */
function replaceFields(target, source) {
  for (const key of Object.keys(target)) if (!Object.hasOwn(source, key)) delete target[key];
  Object.assign(target, source);
}

/** What belongs to the active view alone. Selected things are kept as things, so that they never slide to a neighbour. */
function captureView() {
  return {
    tool,
    tab,
    previousTool,
    brush: {...brush},
    isSculpting: v3.edit,
    poi: pois[selectedPoi] || null,
    town: editingTown,
    picks,
    isFraming,
    propsTab,
    subject: shownSubject,
    draft,
    regionDrag,
    isPaused,
    pickArmed,
    areProposalsOpen,
    group: openGroups.map,
    folds: {...moreOpen},
  };
}

/** Puts a state into the globals and nothing more: no buttons, no drawing. */
function applyView(state) {
  ({
    tool,
    tab,
    previousTool,
    propsTab,
    draft,
    regionDrag,
    isPaused,
    pickArmed,
    areProposalsOpen,
    picks,
    isFraming,
  } = state);
  replaceFields(brush, state.brush);
  replaceFields(moreOpen, state.folds);
  v3.edit = state.isSculpting;
  selectedPoi = state.poi ? pois.indexOf(state.poi) : -1;
  editingTown = towns.includes(state.town) ? state.town : null;
  shownSubject = state.subject;
  openGroups.map = state.group;
}

/** A view that is opened for the first time starts with «Выбор»: the first press cannot change anything. */
function freshView() {
  return {
    ...captureView(),
    tool: 'select',
    tab: tab === 'sketch' ? 'nature' : tab,
    previousTool: '',
    brush: structuredClone(brush),
    isSculpting: false,
    poi: null,
    town: null,
    picks: {main: null, rest: []},
    isFraming: false,
    propsTab: 'tool',
    subject: null,
    draft: null,
    regionDrag: null,
    isPaused: false,
    pickArmed: false,
    areProposalsOpen: false,
    group: 'edit',
  };
}

function parkView() {
  parkedViews[space] = captureView();
  homeSpace = space;
}

function unparkView(id) {
  applyView(parkedViews[id] || freshView());
  parkedViews[id] = null;
}

/** Another document: the views begin anew, only their places on the screen stay. */
function forgetViews() {
  parkedViews.map = parkedViews.scene = null;
  workspaceReturn = null;
  draft = null;
  regionDrag = null;
  forgetCameras();
  awaitedView = null;
  renamedView = '';
  syncViewCommands();
}

/** The unfinished line of the 2D map, whichever view is active. */
const flatDraft = () => (space === 'map' ? draft : parkedViews.map?.draft) || null;

let isBorrowing = false;
/**
 * Runs something as if the other view were the active one: the 2D map is drawn with its own tool while 3D is active.
 * Synchronous only, and never one inside another.
 * @param {'map'|'scene'} id
 * @param {() => void} work
 */
function runInView(id, work) {
  const state = parkedViews[id];
  if (!isPairShown() || space === id || !state || isBorrowing) {
    work();
    return;
  }
  const live = captureView();
  const [liveSpace, liveView] = [space, view];
  isBorrowing = true;
  applyView(state);
  space = id;
  view = id === 'scene' ? '3d' : mode2d;
  try {
    work();
  } finally {
    applyView(live);
    space = liveSpace;
    view = liveView;
    isBorrowing = false;
  }
}

/* ---------- changing the presentation ---------- */

const canChangeViews = () => !!active && !projectTask() && !stroke;

/** A press that is under way in the 2D map belongs to the view that is being left. */
function dropPress() {
  dropMarquee();
  panning = null;
  poiDrag = null;
  cancelObjectDrag();
  spaceDown = false;
  if (draft) draft.dragging = false;
}

/**
 * Opens one view, both views, or another workspace.
 * @param {'map'|'scene'|'caves'|'sketch'|'atlas'} next the view that becomes active
 * @param {boolean} [pair] both views side by side
 */
function openViews(next, pair = isPair) {
  if (!canChangeViews() || (next === 'sketch' && isRegion())) return;
  if (next === space && pair === isPair) return;
  closePopover();
  $('banner').hidden = true;
  dropPress();
  leaveWalk();
  if (isHome()) parkView();
  else closeWorkspace();
  isPair = pair;
  space = next;
  if (isHome()) unparkView(next);
  else openWorkspace();
  view = isSceneShown() && space !== 'map' ? '3d' : space === 'sketch' ? 'map' : mode2d;
  if (space === 'caves' && built?.window) build3D();
  syncSketchUI(); // the whole page follows, the panes included
  syncMapOpts();
  if (isSceneShown() && $('load3d').hidden) drawCaves3D();
  sessionViewsChanged();
}

const showAlone = (id) => openViews(id, false);
const showPair = () => openViews(isHome() ? space : homeSpace, true);
/** From the caves, the sketch or the diagram to what was open before. */
const returnToMap = () => (isHome() ? undefined : openViews(homeSpace, isPair));

/** Goes to where a command works: in «Рядом» the focus moves and both views stay. */
function switchSpace(next) {
  if (isPairShown() && isHome(next)) activateView(next);
  else openViews(next, isHome(next) ? false : isPair);
}

/** The caves turn the camera of the 3D view, the sketch and the diagram move the one of the 2D map. */
function openWorkspace() {
  const {tx, ty, tz, r, theta, phi} = orbit;
  workspaceReturn = {orbit: {tx, ty, tz, r, theta, phi}, place: flatPlace()};
  applyView(freshView());
  if (space === 'sketch') startSketch();
}

function closeWorkspace() {
  if (space === 'atlas') closeAtlas();
  if (space === 'caves') endCaveEdit();
  if (space === 'sketch') endSketch();
  if (!workspaceReturn) return;
  Object.assign(orbit, workspaceReturn.orbit);
  if (workspaceReturn.place) showFlatPlace(workspaceReturn.place);
  else fit(); // a map that nobody had moved was fitted into its pane
  workspaceReturn = null;
}

function startSketch() {
  savedMode = mode2d;
  sketch ||= {
    fromMap: true,
    land: [],
    lines: [],
    marks: [],
    opt: {rough: 0.5, hMul: 1, seed: meta.seed, foot: 0.55, valleys: 0.6},
  };
  sketch.stage = 'sketch';
  saveActive();
}

function endSketch() {
  if (sketch) {
    sketch.stage = 'model';
    sketch.fromMap = true;
  }
  skStroke = null;
  skDrag = null;
  skSel = -1;
  if (savedMode) mode2d = savedMode;
  savedMode = null;
}

/** The camera of the 2D map without the size of its pane: the point in the middle and the zoom. */
function flatPlace() {
  if (!camMoved) return null;
  const {width, height} = stageFree();
  const [x, y] = toMap(width / 2, height / 2);
  return {x, y, zoom: cam.zoom};
}

function showFlatPlace({x, y, zoom}) {
  const {width, height} = stageFree();
  cam.zoom = zoom;
  cam.x = width / 2 - x * zoom;
  cam.y = height / 2 - y * zoom;
  camMoved = true;
  needsDraw = true;
  updateZoomHud();
}

/* ---------- the focus ---------- */

/**
 * Makes the other view of «Рядом» active. Nothing is finished, drawn or moved.
 * @returns {boolean} whether the view is active now
 */
function activateView(id) {
  if (space === id) return true;
  if (!isPairShown() || !canChangeViews() || (WALK.isOn && !isWalkEditing())) return false;
  dropPress();
  hideBlock();
  parkView();
  space = id;
  view = id === 'scene' ? '3d' : mode2d;
  unparkView(id);
  syncStudio();
  syncMapOpts();
  renderToolBody();
  followReveals();
  cv.style.cursor = toolCursor(hover);
  cameraFocusChanged();
  return true;
}

/** Opens and closes the 3D view together with its pane. A change of the focus never comes here. */
function syncScene() {
  const isShown = isSceneShown();
  if (isShown === isSceneOpen) return;
  isSceneOpen = isShown;
  if (isShown) enter3D();
  else exit3D();
}

/* ---------- «Только просмотр» and editing across the views ---------- */

function setLocked(id, isLocked) {
  if (isLocked) lockedViews.add(id);
  else lockedViews.delete(id);
  hideBlock();
  syncStudio();
}

/** @returns {?Block} why the open view does not change the map */
function editBlock(id = space) {
  if (isProjectBusy()) return projectBlock();
  const comparing = comparingBlock(id);
  if (comparing) return comparing;
  if (!lockedViews.has(id)) return null;
  return {
    reason: `Вид «${VIEW_NAMES[id]}» открыт только для просмотра`,
    fixLabel: 'Разрешить правку',
    fix: () => setLocked(id, false),
  };
}

/** Asked by everything that is about to change the map from a view; says why when it must not. */
function mayEdit(id = space) {
  const block = editBlock(id);
  if (block) showBlock(null, block);
  return !block;
}

/** Whether the tool of a view would work on the next press there. */
function isToolReady(id) {
  if (!isHome()) return true;
  if (
    comparingBlock(id) ||
    lockedViews.has(id) ||
    isProjectBusy() ||
    (WALK.isOn && id === 'map' && !isWalkEditing())
  )
    return false;
  // a view that is only drawn is still not the active one
  return (space === id && !isBorrowing) || paneOptions.isCrossEdit;
}

/** Controls of «Свойства» that change the map at once, and not only the settings of the tool in hand. */
const EDITING_CONTROLS = [
  ...['odel', 'pdel', 'vzdel', 'ldel', 'zdel', 'pname', 'vzname', 'vzh', 'vzg'],
  ...['lname', 'llevel', 'zname', 'zreg', 'del-fall', 'look'],
].map((name) => `[data-${name}]`);
EDITING_CONTROLS.push(
  ...[
    'eAll',
    'eFluv',
    'manU',
    'drainGenerate',
    'findFalls',
    'townApply',
    'townVariant',
    'townDrop',
  ],
  ...['poiDel', 'townFromPoi', 'townFromPlot', 'rDelta', 'materialTint', 'materialTile'],
  ...['materialTile-v', 'materialBump', 'materialBump-v'],
);
const EDITING_SELECTOR = EDITING_CONTROLS.map((name) =>
  name[0] === '[' ? name : `#${name}`,
).join();
/** These act on the selected thing but only show it or save a picture. */
const VIEWING_SELECTOR = '#townFocus, #townScene, #townPng';

function isEditingControl(target) {
  const control = target.closest('button, input, select, textarea');
  if (!control || control.matches(VIEWING_SELECTOR)) return false;
  if (control.closest('#selectionPane, #propCard, .biomeborder, .vegfield')) return true;
  return !!control.closest('#toolBody') && control.matches(`${EDITING_SELECTOR}, .olist input`);
}

/** A task that has the whole project locks every control; the caves, the sketch and the diagram have their own ones. */
function isGuarded(target) {
  if (!isProjectBusy()) return isEditingControl(target);
  return !!target.closest('#toolPane, #selectionPane')?.contains(target.closest(FOCUSABLE_FIELD));
}
const FOCUSABLE_FIELD = 'button, input, select, textarea';

/** Fields of the lists of the tools: the data attribute holds the place of the record in its list. */
const LISTS_OF_FIELDS = {
  plots: ['pname'],
  zones: ['zname'],
  vegZones: ['vzname', 'vzh', 'vzg'],
  lakes: ['lname', 'llevel'],
};
/** @returns {Ref[]} the object that a field of a list belongs to */
function refsOfField({dataset}) {
  for (const [list, keys] of Object.entries(LISTS_OF_FIELDS)) {
    const key = keys.find((name) => name in dataset);
    const record = key && objectLists()[list][+dataset[key]];
    if (record) return [{list, record}];
  }
  return [];
}
/** The locks that keep a control from working. What reaches several objects leaves the locked ones out itself. */
function lockOfControl(target) {
  // a settlement and its sign get one name: a lock of either keeps both from it
  if (target.id === 'cardName' && isHome()) return refsBlock(renameTargets());
  if (target.closest('#selectionPane') && isHome()) {
    const {free, locked} = splitLocked(selectedRefs());
    return free.length ? null : refsBlock(locked);
  }
  return refsBlock(refsOfField(target));
}
/** @returns {?Block} why a control must not change the map now */
function controlBlock(target) {
  if (editBlock()) return isGuarded(target) ? editBlock() : null;
  return isEditingControl(target) ? lockOfControl(target) : null;
}

/** In a view for looking the controls that change the map say why they do not, and keep their value. */
function guardControl(e) {
  const block = controlBlock(e.target);
  if (!block) {
    guardUnseen(e);
    return;
  }
  if (e.type === 'keydown' && ['Tab', 'Escape', 'F6'].includes(e.key)) return;
  e.preventDefault();
  e.stopPropagation();
  if (e.type !== 'pointerdown') showBlock(null, block);
}
for (const type of ['pointerdown', 'click', 'keydown', 'beforeinput', 'input', 'change'])
  $('props').addEventListener(type, guardControl, true);

// The signs of the diagram are dragged by its own library; moving the sheet stays free
$('atlasCanvas').addEventListener(
  'pointerdown',
  (e) => {
    if (!isProjectBusy() || pressAction(e, 'atlas') === 'pan') return;
    e.stopPropagation();
    mayEdit();
  },
  true,
);

/* ---------- one world in both views ---------- */

const SCENE_FOLLOW_MS = 120;
let sceneFollowTimer = 0;
let editsMade = 0; // counted by scheduleSave and markDirty
let editsBuilt = 0; // how many of them the 3D view shows

/** 3D has been built from the map as it is now. */
const editsAreBuilt = () => (editsBuilt = editsMade);

/** An edit was made. The 3D view takes it over by itself, a few edits at once. */
function noteEdit() {
  editsMade++;
  followObjectsSoon();
  if (isSceneShown() && isHome() && !sceneFollowTimer)
    sceneFollowTimer = setTimeout(followEdits3D, SCENE_FOLLOW_MS);
}

function followEdits3D() {
  sceneFollowTimer = 0;
  if (!isSceneShown() || !isHome() || editsBuilt === editsMade) return;
  if (!T3 || built?.doc !== active) return;
  if (stroke || isProjectBusy() || !$('load3d').hidden) {
    sceneFollowTimer = setTimeout(followEdits3D, SCENE_FOLLOW_MS);
    return;
  }
  build3D(true);
}

let strokeShown = -1; // `editVer` of the ground that the 3D view shows during a stroke of the 2D map

/** Called every frame: the 3D view shows a stroke before the button goes up, wherever it is made. */
function followStroke3D() {
  if (!stroke || !isSceneShown()) return;
  recolourStroke3D();
  if (stroke.is3D || stroke.tool === 'biome' || strokeShown === editVer) return;
  strokeShown = editVer;
  refresh3DHeights();
}
