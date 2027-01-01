/* ================= Saved views: named places of the camera that belong to the open document ================= */
// A saved view is the camera of one view, its projection or colouring and the layers that were on. It is kept in the
// document (`savedViews`), so it goes into the project file and the autosave, but never into the map for a game.
const MAX_SAVED_VIEWS = 40;
const MAX_VIEW_NAME = 60;
const VIEW_COMMAND = 'savedView:'; // the ids of the commands that show the saved views
const LAYER_ID = /^[A-Za-z][\w-]{0,39}$/;
const MAX_LAYERS = 60;

/**
 * @typedef {CameraPose & {id: string, name: string, mode?: string, layers: Object<string, boolean>, key: string,
 *   isSkipped: boolean}} SavedView `mode`: the colouring of the 2D map; `key`: the combination that shows the view;
 *   `isSkipped`: left out of the travel
 */

/* ---------- reading: a file may hold anything ---------- */

/** @param {Set<string>} taken @returns {string} a short id that no other view of the document has */
function newViewId(taken) {
  let id = '';
  while (!id || taken.has(id)) id = Math.random().toString(36).slice(2, 8);
  return id;
}
// a number would pass the pattern and then share its command with the same digits in a string
const isViewId = (id) => typeof id === 'string' && /^[a-z0-9]{1,12}$/.test(id);
const isWithin = (value, limit) => Number.isFinite(value) && Math.abs(value) <= limit;

function readLayers(raw) {
  const known = Object.entries(asObject(raw)).filter(
    ([id, isOn]) => LAYER_ID.test(id) && typeof isOn === 'boolean',
  );
  return Object.fromEntries(known.slice(0, MAX_LAYERS));
}

/** What only one kind of view has. @returns {?object} null for broken numbers */
function readKindOfView(raw) {
  if (raw.view === 'map')
    return {mode: isMode2d(raw.mode) ? raw.mode : 'map', isFitted: raw.isFitted === true};
  if (!isWithin(raw.theta, 1e4) || !isWithin(raw.phi, 10) || !isWithin(raw.altitude, 1e5))
    return null;
  return {
    altitude: raw.altitude,
    theta: raw.theta % (2 * Math.PI),
    phi: clamp(raw.phi, ...TILT_LIMITS),
    projection: pickOne(raw.projection, Object.keys(PROJECTIONS), 'perspective'),
  };
}

/** @returns {?SavedView} null for a record that shows nothing */
function readSavedView(raw) {
  const {id, name, view: kind, x, y, span, key} = asObject(raw);
  if (!['map', 'scene'].includes(kind) || typeof name !== 'string' || !name.trim()) return null;
  if (!isWithin(x, 10) || !isWithin(y, 10) || !isWithin(span, 100) || span <= 0) return null;
  const own = readKindOfView(raw);
  if (!own) return null;
  const isKeyGood = typeof key === 'string' && key.length < 30 && !!key && isKeptCombo(key);
  return {
    id: isViewId(id) ? id : '', // `readSavedViews` gives a new one
    name: name.trim().slice(0, MAX_VIEW_NAME),
    view: kind,
    x: clamp(x, -0.2, 1.2),
    y: clamp(y, -0.2, 1.2),
    span: clamp(span, 1e-7, 10),
    ...own,
    layers: readLayers(raw.layers),
    key: isKeyGood ? key : '',
    isSkipped: raw.isSkipped === true,
  };
}

/** The good records of a list; an absent or a broken one is empty. @returns {SavedView[]} */
function readSavedViews(raw) {
  if (!Array.isArray(raw)) return [];
  const ids = new Set();
  const keys = new Set();
  const views = raw.slice(0, 500).map(readSavedView).filter(Boolean).slice(0, MAX_SAVED_VIEWS);
  for (const saved of views) {
    if (!saved.id || ids.has(saved.id)) saved.id = newViewId(ids);
    ids.add(saved.id);
    if (keys.has(saved.key)) saved.key = '';
    if (saved.key) keys.add(saved.key);
  }
  return views;
}

/* ---------- the list of the open document ---------- */

const savedViews = () => active?.savedViews || [];
const savedViewById = (id) => savedViews().find((saved) => saved.id === id);

/** A saved view is not a change of the ground: it is written with the document, and 3D has nothing to rebuild. */
function savedViewsChanged() {
  syncViewCommands();
  scheduleSave(false);
  syncViewsPanel();
  syncRibbon();
}

/** The records belong to the document, so a view for looking does not change them. */
const mayChangeViews = () => mayEdit(cameraView());

/** The layers that the person has chosen, under the ids of their switches; what is only for a while stays out. */
const takeLayers = (kind) =>
  Object.fromEntries(
    layersOf(kind).map((layer) => [layerSwitchId(layer, kind), layerSights[kind].own[layer.id]]),
  );

/** The active view as it is now. */
function takeView() {
  const kind = cameraView();
  const pose = cameraPose(kind);
  if (kind === 'map') pose.mode = mode2d;
  return {...pose, layers: takeLayers(kind)};
}

/** «Сохранённый вид 3»: the first number that is free. */
function freeViewName() {
  const names = new Set(savedViews().map(({name}) => name));
  let number = savedViews().length + 1;
  while (names.has(`${tr('Сохранённый вид')} ${number}`)) number++;
  return `${tr('Сохранённый вид')} ${number}`;
}

/** @returns {boolean} */
function addSavedView(name) {
  if (!mayChangeViews()) return false;
  if (!isCameraReady(cameraView())) return false;
  if (savedViews().length >= MAX_SAVED_VIEWS) {
    toast(`В списке уже ${MAX_SAVED_VIEWS} видов. Удалите лишний.`);
    return false;
  }
  const title = name.trim().slice(0, MAX_VIEW_NAME) || freeViewName();
  const id = newViewId(new Set(savedViews().map((saved) => saved.id)));
  active.savedViews.push({...takeView(), id, name: title, key: '', isSkipped: false});
  savedViewsChanged();
  toast('Вид сохранён');
  return true;
}

/** The record keeps its name, its key and its place in the list. */
function updateSavedView(id) {
  const saved = savedViewById(id);
  if (!saved || !mayChangeViews() || !isCameraReady(cameraView())) return;
  const {name, key, isSkipped} = saved;
  replaceFields(saved, {...takeView(), id, name, key, isSkipped});
  savedViewsChanged();
  toast('Вид обновлён');
}

function renameSavedView(id, name) {
  const saved = savedViewById(id);
  const title = name.trim().slice(0, MAX_VIEW_NAME);
  if (!saved || !title || title === saved.name || !mayChangeViews()) return;
  saved.name = title;
  savedViewsChanged();
}

async function deleteSavedView(id) {
  if (!savedViewById(id) || !mayChangeViews()) return;
  const doc = active;
  const isSure = await askBox(
    'Удалить сохранённый вид?',
    'Карта не изменится. Отменить удаление нельзя.',
    'Удалить',
  );
  if (!isSure || active !== doc) return;
  doc.savedViews = doc.savedViews.filter((saved) => saved.id !== id);
  savedViewsChanged();
}

/** @param {-1|1} step towards the end of the list */
function moveSavedView(id, step) {
  const list = savedViews();
  const from = list.findIndex((saved) => saved.id === id);
  if (from < 0 || !list[from + step] || !mayChangeViews()) return;
  [list[from], list[from + step]] = [list[from + step], list[from]];
  savedViewsChanged();
}

/* ---------- showing a saved view ---------- */

/** @type {?{doc: object, saved: SavedView}} a view that waits until its pane is built */
let awaitedView = null;

/** Layers that one switch showed together in the records of 0.0.0.11. */
const SPLIT_LAYERS = {roadsOn: 'showStruct', plotsOn: 'showStruct'};

/** A layer that the record does not name stays as it is. */
function showLayers({view: kind, layers}) {
  const chosen = layersOf(kind).map((layer) => {
    const id = layerSwitchId(layer, kind);
    return [layer.id, layers[id] ?? (kind === 'map' ? layers[SPLIT_LAYERS[id]] : undefined)];
  });
  changeOneView(kind, Object.fromEntries(chosen));
}

/**
 * Puts a remembered choice into one view. The other one keeps its own: a linked layer that the two show differently after
 * it leaves the link, and the page says which.
 * @param {ViewId} viewId @param {Object<string, boolean>} chosen by the id of the layer
 * @param {() => void} [change] what else belongs to it
 */
function changeOneView(viewId, chosen, change = () => {}) {
  const linked = pairedLayers().filter(isLayerLinked);
  changeLayers(() => {
    change();
    for (const {id} of layersOf(viewId))
      if (typeof chosen[id] === 'boolean') chooseLayer(id, viewId, chosen[id]);
    for (const id of layersApart(linked)) layerLink.apart.add(id);
  });
  const parted = linked.filter((id) => !isLayerLinked(id)).map((id) => layerById(id).name);
  if (parted.length)
    toast(`Теперь 2D и 3D различаются, связь снята со слоёв: ${parted.join(', ')}`);
}

/** Opens the kind of view that was saved and puts its camera there; nothing in the map changes. */
function recallSavedView(id) {
  const saved = savedViewById(id);
  if (!saved) return;
  stopTravel();
  leaveWalk();
  setView(saved.view === 'scene' ? '3d' : saved.mode);
  if (cameraView() !== saved.view || !isHome()) return; // the page is busy with something else
  awaitedView = {doc: active, saved};
  showAwaitedView();
}

function showAwaitedView() {
  if (!awaitedView) return;
  const {doc, saved} = awaitedView;
  if (doc !== active || cameraView() !== saved.view || !isHome()) {
    awaitedView = null;
    return;
  }
  if (!isCameraReady(saved.view)) return;
  awaitedView = null;
  if (saved.view === 'scene') orbitPin = null;
  showPose(saved);
  showLayers(saved);
  syncNavPanel();
}

/* ---------- commands: a saved view is found by the search and has a key like any other command ---------- */

function viewCommand({id, name, key}) {
  return {
    id: VIEW_COMMAND + id,
    name,
    desc: '',
    icon: 'camera',
    isUserText: true,
    spaces: HOME_SPACES,
    keepsPause: true,
    keys: key ? [key] : [],
    /** The key lives in the document and not among the settings of the person. */
    keepKey([combo = '']) {
      const saved = savedViewById(id);
      if (!saved || saved.key === combo) return;
      saved.key = combo;
      savedViewsChanged();
    },
    /** Asked before a change of the keys that would reach this record. @returns {string} empty when it may */
    keyRefusal: () =>
      lockedViews.has(cameraView())
        ? `Вид «${VIEW_NAMES[cameraView()]}» открыт только для просмотра: клавиши сохранённых видов не меняются`
        : '',
    run: () => recallSavedView(id),
  };
}

function syncViewCommands() {
  for (const id of [...COMMANDS.keys()]) if (id.startsWith(VIEW_COMMAND)) COMMANDS.delete(id);
  addCommands(savedViews().map(viewCommand));
}
