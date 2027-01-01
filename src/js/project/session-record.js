/* ================= Session record: tools, cameras, the open view and started lines, apart from the map ================= */
// It is small, so it is written shortly after a change, while the map itself is written only after an edit. Every copy
// of the project carries the record of its moment. Documents are named by their ids and the grid that the points are in.
const SESSION_TICK_MS = 1500;
const MAX_DRAFT_POINTS = 20000;

/**
 * @typedef {object} SessionRecord
 * @property {string} id the background copy names it, so that the two belong together
 * @property {number} at
 * @property {string} doc id of the open document
 * @property {?{home: 'map'|'scene', isPair: boolean}} view
 * @property {?SessionLayers} layers
 * @property {?{map: ?ToolState, scene: ?ToolState, erosion: object}} tools
 * @property {{map?: CameraPose, scene?: CameraPose}} cameras of the open document
 * @property {{poi?: {index: number, name: string}, town?: {index: number, name: string}}} selection
 * @property {StoredDraft[]} drafts
 * @property {string[]} tasks names of the jobs that were running: they cannot be continued
 *
 * @typedef {{tool: string, brush: object}} ToolState
 *
 * @typedef {object} SessionLayers what is hidden, without isolations and what a tool has uncovered
 * @property {Record<string, Record<string, boolean>>} own by the id of the view
 * @property {string[]} dimmed
 * @property {{isOn: boolean, apart: string[]}} link
 * @property {{edit: string[], pick: string[]}} locks
 * @property {Record<string, HiddenObject[]>} objects hidden by themselves, by the id of the view
 * @property {Record<string, string[]>} folders ids of the hidden folders, by the id of the view
 * @property {Record<string, string[]>} guides ids of the hidden guidelines, by the id of the view
 * @property {Record<string, string[]>} guideGroups ids of their hidden groups, by the id of the view
 *
 * @typedef {object} HiddenObject records have no ids: one that cannot be found surely is shown again
 * @property {string} doc
 * @property {string} list
 * @property {number} index
 * @property {string} name
 * @property {number[]} at its first point
 *
 * @typedef {object} StoredDraft
 * @property {string} doc
 * @property {number} size the grid of the document
 * @property {string} kind
 * @property {number[][]} pts
 * @property {number[]} snapped numbers of the points that stand exactly at a target
 * @property {object} values
 * @property {object} ground see `surveyLine`
 * @property {?object} earlier
 * @property {boolean} isInHand
 */

/* ---------- taking ---------- */

/** @type {{doc: ?object, poses: object}} the last known cameras: a view that is closed cannot be asked */
let knownCameras = {doc: null, poses: {}};
function takeCameras() {
  if (knownCameras.doc !== active) knownCameras = {doc: active, poses: {}};
  if (isHome())
    for (const id of ['map', 'scene'])
      if (isCameraReady(id)) knownCameras.poses[id] = cameraPose(id);
  // a restored camera whose pane has not been built yet is still the last one
  const awaited = awaitedCameras?.doc === active ? awaitedCameras.poses : {};
  return {...knownCameras.poses, ...awaited};
}

const viewState = (id) => (space === id ? captureView() : parkedViews[id]);
function takeTools() {
  const own = (id) => {
    const state = viewState(id);
    return state && {tool: state.tool, brush: state.brush};
  };
  return {map: own('map'), scene: own('scene'), erosion: {...ero}};
}

function takeSelection() {
  const nameAt = (list, index) =>
    list[index] ? {index, name: String(list[index].name || '')} : undefined;
  return {poi: nameAt(pois, selectedPoi), town: nameAt(towns, towns.indexOf(editingTown))};
}

const MAX_HIDDEN_KEPT = 5000;
const firstPlaceOf = (list, record) => recordOutline(list, record)[0] || [0, 0];
/** @returns {HiddenObject[]} */
function takeHiddenObjects(viewId) {
  const {hiddenRecords} = layerSights[viewId];
  if (!hiddenRecords.size) return [];
  return projectDocs()
    .flatMap((doc) =>
      OBJECT_LISTS.flatMap((list) =>
        doc[list].map((record, index) => ({doc: doc.id, list, index, record})),
      ),
    )
    .filter(({record}) => hiddenRecords.has(record))
    .slice(0, MAX_HIDDEN_KEPT)
    .map(({record, ...place}) => ({
      ...{...place, name: String(record.name || '')},
      at: firstPlaceOf(place.list, record),
    }));
}

const takeHiddenIds = (kind) => ({
  map: [...layerSights.map[kind]],
  scene: [...layerSights.scene[kind]],
});
/** @returns {SessionLayers} */
function takeSessionLayers() {
  const {edit, pick} = layerLocks();
  return {
    own: {map: {...layerSights.map.own}, scene: {...layerSights.scene.own}},
    dimmed: [...layerSights.map.dimmed],
    sceneLook: takeSceneLook(),
    overlays: {map: takeOverlayLook('map'), scene: takeOverlayLook('scene')},
    link: {isOn: layerLink.isOn, apart: [...layerLink.apart]},
    locks: {edit: [...edit], pick: [...pick]},
    objects: {map: takeHiddenObjects('map'), scene: takeHiddenObjects('scene')},
    folders: takeHiddenIds('hiddenFolders'),
    guides: takeHiddenIds('hiddenGuides'),
    guideGroups: takeHiddenIds('hiddenGuideGroups'),
  };
}

function storedDraft(doc, {kind, pts, values, ground, earlier = null}, isInHand = false) {
  const line = {kind, pts, snapped: snappedIndexes(pts)};
  return {doc: doc.id, size: doc.N, ...line, values, ground, earlier, isInHand};
}
/** The waiting lines of every document, and the one in hand as if it were put aside now. */
function takeDrafts() {
  const waiting = projectDocs().flatMap((doc) =>
    [...waitingDrafts(doc).values()].map((draftAside) => storedDraft(doc, draftAside)),
  );
  const inHand = flatDraft();
  if (!inHand?.pts.length) return waiting;
  const {kind, pts} = inHand;
  const values = pickValues(viewState('map').brush, kind);
  const rest = waiting.filter((one) => one.doc !== active.id || one.kind !== kind);
  return [...rest, storedDraft(active, {kind, pts, values, ground: surveyLine(kind, pts)}, true)];
}

/** @returns {SessionRecord} */
function takeSession() {
  const state = projectState();
  state.sessionId ||= newStorageId();
  const {drafts, tools, cameras, view: isViewKept, selection} = savingOptions.session;
  const home = isHome() ? space : homeSpace;
  return {
    id: state.sessionId,
    at: Date.now(),
    doc: active.id,
    view: isViewKept ? {home, isPair} : null,
    layers: isViewKept ? takeSessionLayers() : null,
    tools: tools ? takeTools() : null,
    cameras: cameras ? takeCameras() : {},
    selection: selection && isHome() ? takeSelection() : {},
    drafts: drafts ? takeDrafts() : [],
    tasks: holdingTasks().map(({name}) => name),
  };
}

/* ---------- writing ---------- */

let keptSession = ''; // the text of the record as it was written last
let isKeepingSession = false;
let isSessionStale = false; // the views have changed while the record was being written
let areSessionsTidied = false;

const sessionText = (session) => JSON.stringify({...session, at: 0});

/** Writes the record when it has changed. Only the tab whose map is the background copy does so. */
async function keepSession() {
  const isReady = docs.world && !isProjectClosed && recoveryAt > 0 && !isGestureOpen();
  if (!isReady || isKeepingSession || saveBroken) return;
  if (!projectState().sessionId) {
    // the background copy of an older build names no record yet; a line that has just been started is worth it
    if (flatDraft() || waitingDrafts().size) autosave();
    return;
  }
  const session = takeSession();
  const text = sessionText(session);
  if (text === keptSession) return;
  isKeepingSession = true;
  try {
    if (((await idbGet(OWNER_KEY))?.stamp || '') !== ownStamp) return;
    await putStored('sessions', session.id, session);
    keptSession = text;
    await tidySessions();
  } catch {
    // the background copy tells about a storage that refuses to write; it carries a session record too
  } finally {
    isKeepingSession = false;
  }
  if (!isSessionStale) return;
  isSessionStale = false;
  keepSession();
}
/** Other views are open: a page that is reloaded at once must not come back to the earlier ones. */
function sessionViewsChanged() {
  if (isKeepingSession) isSessionStale = true;
  else setTimeout(keepSession); // after the switch has ended
}
/** Hidden layers are a part of the record; before a project is open there is nothing to write. */
function sessionLayersChanged() {
  if (docs.world && !isProjectClosed) sessionViewsChanged();
}
async function tidySessions() {
  if (areSessionsTidied) return;
  areSessionsTidied = true;
  const old = (await listStored('sessions')).filter(({at}) => Date.now() - at > 30 * DAY_MS);
  if (old.length)
    await removeStored(
      'sessions',
      old.map(({id}) => id),
    );
}
setInterval(keepSession, SESSION_TICK_MS);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) keepSession();
});

/* ---------- reading: a record may be damaged or belong to another build ---------- */

/** The fields of a known set of values; what has another type is left out. */
function readValues(raw, known) {
  const isAlike = (value, usual) => {
    if (Array.isArray(usual))
      return Array.isArray(value) && value.length === usual.length && value.every(Number.isFinite);
    return typeof value === typeof usual && (typeof value !== 'number' || Number.isFinite(value));
  };
  return Object.fromEntries(
    Object.entries(asObject(raw)).filter(
      ([key, value]) => Object.hasOwn(known, key) && isAlike(value, known[key]),
    ),
  );
}
function readToolState(raw) {
  const {tool: id, brush: values} = asObject(raw);
  return toolById(id)
    ? {tool: id, brush: {...readValues(values, brush), ...readBrushExtras(values)}}
    : null;
}

const isPlace = (place, size) =>
  Array.isArray(place) &&
  place.length >= 2 &&
  place.every(Number.isFinite) &&
  isWithin(place[0], size * 2) &&
  isWithin(place[1], size * 2);

function isGroundGood(ground, {kind, pts}) {
  const {heights, isWet, joins} = asObject(ground);
  const points = hasGround(kind) ? pts.length : 0;
  const stretches = OUTLINE_TOOLS.includes(kind) ? points : Math.max(0, points - 1);
  return (
    Array.isArray(heights) &&
    heights.length === stretches &&
    heights.every((row) => Array.isArray(row) && row.every(Number.isFinite)) &&
    Array.isArray(isWet) &&
    isWet.length === points &&
    Array.isArray(joins) &&
    joins.every((join) => ['rivers', 'canyons'].includes(join?.list))
  );
}
/** Numbers of snapped points, all or none: one wrong number says that the list belongs to another line. */
function readSnappedIndexes(raw, count) {
  const isGood =
    Array.isArray(raw) &&
    new Set(raw).size === raw.length &&
    raw.every((k) => Number.isInteger(k) && k >= 0 && k < count);
  return isGood ? [...raw] : [];
}
/** @returns {?StoredDraft} */
function readStoredDraft(raw) {
  const {doc, size, kind, pts, snapped, values, ground, earlier, isInHand} = asObject(raw);
  if (!Object.hasOwn(DRAFT_VALUES, kind) || typeof doc !== 'string' || !(size > 0)) return null;
  const isLine = Array.isArray(pts) && pts.length > 0 && pts.length <= MAX_DRAFT_POINTS;
  if (!isLine || !pts.every((place) => isPlace(place, size))) return null;
  if (!isGroundGood(ground, {kind, pts})) return null;
  const parts = ['changed', 'wet', 'lost'].map((part) => asObject(earlier)[part]);
  const [changed, wet, lost] = parts;
  return {
    ...{doc, size, kind, pts, ground, isInHand: isInHand === true},
    snapped: readSnappedIndexes(snapped, pts.length),
    values: {...pickValues(brush, kind), ...readValues(values, pickValues(brush, kind))},
    earlier: parts.every(Array.isArray) ? {changed, wet, lost} : null,
  };
}

function readSessionCameras(raw) {
  const read = (id) => {
    const pose = asObject(raw)[id];
    const saved = pose && readSavedView({...pose, view: id, name: id});
    return saved && {...pickCamera(saved)};
  };
  return Object.fromEntries(
    ['map', 'scene'].map((id) => [id, read(id)]).filter(([, pose]) => pose),
  );
}
const CAMERA_FIELDS = [
  'view',
  'x',
  'y',
  'span',
  'isFitted',
  'altitude',
  'theta',
  'phi',
  'projection',
];
const pickCamera = (saved) =>
  Object.fromEntries(CAMERA_FIELDS.filter((key) => key in saved).map((key) => [key, saved[key]]));

/** A record of another build may name layers that are not there, or lack some. @returns {?SessionLayers} */
function readSessionLayers(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const {own, dimmed, link, locks, objects, folders, guides, guideGroups} = raw;
  const overlays = asObject(raw.overlays);
  const readIds = (ids) => ({
    map: readIdList(asObject(ids).map),
    scene: readIdList(asObject(ids).scene),
  });
  const known = (ids, isGood) =>
    Array.isArray(ids) ? [...new Set(ids)].filter((id) => layerById(id) && isGood(id)) : [];
  const readOwn = (viewId) =>
    Object.fromEntries(
      Object.entries(asObject(asObject(own)[viewId])).filter(
        ([id, value]) => canShowLayer(id, viewId) && typeof value === 'boolean',
      ),
    );
  return {
    own: {map: readOwn('map'), scene: readOwn('scene')},
    dimmed: known(dimmed, (id) => layerById(id).canDim),
    sceneLook: readSceneLook(raw.sceneLook),
    overlays: {map: readOverlayLook(overlays.map), scene: readOverlayLook(overlays.scene)},
    link: {
      isOn: asObject(link).isOn === true,
      apart: known(asObject(link).apart, (id) => layerById(id).views.length > 1),
    },
    locks: {
      edit: known(asObject(locks).edit, canLockLayer),
      pick: known(asObject(locks).pick, canLockLayer),
    },
    objects: {
      map: readHiddenObjects(asObject(objects).map),
      scene: readHiddenObjects(asObject(objects).scene),
    },
    folders: readIds(folders),
    guides: readIds(guides),
    guideGroups: readIds(guideGroups),
  };
}
/** @returns {HiddenObject[]} */
const readHiddenObjects = (raw) =>
  (Array.isArray(raw) ? raw : [])
    .slice(0, MAX_HIDDEN_KEPT)
    .filter(
      (one) =>
        ['doc', 'list', 'name'].every((key) => typeof asObject(one)[key] === 'string') &&
        OBJECT_LISTS.includes(one.list) &&
        Number.isInteger(one.index) &&
        Array.isArray(one.at) &&
        one.at.every(Number.isFinite),
    )
    .map(({doc, list, index, name, at}) => ({doc, list, index, name, at}));

/** @returns {?SessionRecord} */
function readSession(raw) {
  const {
    id,
    at,
    doc,
    view: views,
    layers,
    tools,
    cameras,
    selection,
    drafts,
    tasks,
  } = asObject(raw);
  if (typeof id !== 'string' || !Number.isFinite(at)) return null;
  const {home, isPair: hasPair} = asObject(views);
  const states = asObject(tools);
  const list = (value) => (Array.isArray(value) ? value.slice(0, 400) : []);
  return {
    ...{id, at, doc: String(doc)},
    view: VIEW_NAMES[home] ? {home, isPair: hasPair === true} : null,
    layers: readSessionLayers(layers),
    tools: tools && {
      map: readToolState(states.map),
      scene: readToolState(states.scene),
      erosion: readValues(states.erosion, ero),
    },
    cameras: readSessionCameras(cameras),
    selection: asObject(selection),
    drafts: list(drafts).map(readStoredDraft).filter(Boolean),
    tasks: list(tasks).filter((name) => typeof name === 'string'),
  };
}

/** The record that belongs to a background copy: the one written later may be newer than the copy itself. */
async function newestSession(raw) {
  const own = readSession(raw);
  if (!own) return null;
  try {
    const later = readSession(await readStored('sessions', own.id));
    return later && later.at > own.at ? later : own;
  } catch {
    return own; // the second database is not there; the copy has its own record
  }
}

/* ---------- putting back ---------- */

/** @type {?{doc: object, poses: object}} cameras that wait until their panes are built */
let awaitedCameras = null;

/** Called every frame. A camera that the person has moved meanwhile is left alone by `forgetCameras` only. */
function showAwaitedCameras() {
  if (!awaitedCameras) return;
  const {doc, poses} = awaitedCameras;
  if (doc !== active || !Object.keys(poses).length) {
    awaitedCameras = null;
    return;
  }
  for (const [id, pose] of Object.entries(poses)) {
    if (!isHome() || !isCameraReady(id)) continue;
    delete poses[id];
    showPose(pose);
  }
}

function putDraftsBack(drafts) {
  for (const {doc: id, size, kind, pts, snapped, values, ground, earlier} of drafts) {
    const doc = projectDocs().find((one) => one.id === id && one.N === size);
    if (!doc) continue;
    markSnapped(pts, snapped);
    waitingDrafts(doc).set(kind, {kind, pts, values, ground, earlier});
  }
}

/** The tool and the values of a view, whether it is the active one or not. */
function putToolBack(id, state) {
  if (!state) return;
  if (space === id) {
    Object.assign(brush, state.brush);
    setTool(state.tool);
    renderToolBody();
    return;
  }
  const {tool: toolId} = state;
  const isUsable =
    id === 'map' || toolId === 'select' || isBrushOf3D(toolId) || isPlacerOf3D(toolId);
  const parked = parkedViews[id] || freshView();
  const isSculpting = id === 'scene' && isUsable && toolId !== 'select';
  parkedViews[id] = {...parked, brush: {...parked.brush, ...state.brush}, isSculpting};
  if (isUsable) Object.assign(parkedViews[id], {tool: toolId, tab: toolById(toolId).tab});
}

/** The records that the entries mean; the same place in the list, name and first point tell the same object. */
function findHiddenObjects(entries) {
  const byId = new Map(projectDocs().map((doc) => [doc.id, doc]));
  return entries.flatMap(({doc, list, index, name, at}) => {
    const record = byId.get(doc)?.[list][index];
    if (!record || String(record.name || '') !== name) return [];
    const [x, y] = firstPlaceOf(list, record);
    return x === at[0] && y === at[1] ? [record] : [];
  });
}

function putLayersBack({own, dimmed, sceneLook, overlays, link, locks, objects, ...hidden}) {
  for (const viewId of BOTH_VIEWS) {
    // some of them are settings of the browser, which has its own record
    const kept = Object.keys(browserLayers()[viewId]);
    const saved = Object.entries(own[viewId]).filter(([id]) => !kept.includes(id));
    Object.assign(layerSights[viewId], {isolations: [], reveals: []});
    layerSights[viewId].hiddenRecords = new Set(findHiddenObjects(objects[viewId]));
    layerSights[viewId].hiddenFolders = new Set(hidden.folders[viewId]);
    layerSights[viewId].hiddenGuides = new Set(hidden.guides[viewId]);
    layerSights[viewId].hiddenGuideGroups = new Set(hidden.guideGroups[viewId]);
    Object.assign(layerSights[viewId].own, Object.fromEntries(saved));
    Object.assign(layerSights[viewId], overlays[viewId]);
  }
  layerSights.map.dimmed = new Set(dimmed);
  putSceneLookBack(sceneLook);
  Object.assign(layerLink, {isOn: link.isOn, apart: new Set(link.apart)});
  projectState().layerLocks = {edit: new Set(locks.edit), pick: new Set(locks.pick)};
  layersChanged();
}

function putSelectionBack({poi, town}) {
  const find = (list, one) => (one && list[one.index]?.name === one.name ? one.index : -1);
  const [place, city] = [find(pois, poi), find(towns, town)];
  if (place < 0 && city < 0) return;
  const [object, settlement] = [pois[place], towns[city]];
  takeSubject(settlement ? {list: 'towns', record: settlement} : {list: 'pois', record: object});
}

/**
 * After a project is open: the document, the views, the tools, the cameras and the started lines come back.
 * @param {?SessionRecord} session
 */
function putSessionBack(session) {
  if (!session) return;
  const isOn = savingOptions.session;
  if (isOn.drafts) putDraftsBack(session.drafts);
  const doc = projectDocs().find(({id}) => id === session.doc);
  if (doc && doc !== active) activate(doc);
  if (isOn.view && session.layers) putLayersBack(session.layers);
  if (isOn.view && session.view && isHome()) openViews(session.view.home, session.view.isPair);
  if (isOn.tools && session.tools && isHome()) {
    Object.assign(ero, session.tools.erosion);
    for (const id of ['map', 'scene']) putToolBack(id, session.tools[id]);
  }
  if (isOn.selection && isHome() && tool === 'select') putSelectionBack(session.selection);
  if (isOn.cameras) awaitedCameras = {doc: active, poses: {...session.cameras}};
  const inHand = isOn.drafts && session.drafts.find((one) => one.isInHand);
  if (inHand?.doc === active.id && space === 'map' && tool === inHand.kind)
    continueDraft(inHand.kind);
  syncWaitingDrafts();
  keptSession = '';
}
