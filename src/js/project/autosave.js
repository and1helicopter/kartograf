/* ================= Autosave (IndexedDB) ================= */
let saveTimer = 0;
// fileDirty: the project has edits that no confirmed save holds. saveState tells about the background copy only:
// saveBroken means that its last write was refused; the message is shown once, not on every edit.
let fileDirty = false,
  saveState = '',
  saveBroken = false,
  recoveryAt = 0; // when the background copy was stored
// eslint-disable-next-line prefer-const -- assigned in start-page.js, which shares this scope
let isProjectClosed = false; // «Закрыть проект»: nothing is written until another project is open

function setSaveState(state) {
  saveState = state;
  syncSaveMarks();
}
function idbOpen() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('kartograf', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('maps');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
function idbGet(key) {
  return idbOpen().then(
    (db) =>
      new Promise((res, rej) => {
        const r = db.transaction('maps').objectStore('maps').get(key);
        r.onsuccess = () => {
          db.close();
          res(r.result);
        };
        r.onerror = () => {
          db.close();
          rej(r.error);
        };
      }),
  );
}
// `isOfWorld` is false for records that are not drawn in the world: 3D has nothing to rebuild then
function scheduleSave(isOfWorld = true) {
  if (isProjectClosed) return;
  takeOpenEdits();
  fileDirty = true;
  projectRevision++;
  editRevision++;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(autosave, 1200); // before anything is drawn: a failure there must not cost the copy
  if (isOfWorld) noteEdit();
  if (isOfWorld) followAreaRules();
  if (isOfWorld) noteHistoryEdit();
  setSaveState(saveBroken ? 'failed' : 'pending');
}
const plainDoc = (d) => ({
  kind: d.kind,
  id: d.id,
  name: d.name,
  vscale: d.vscale || 1,
  manual: !!d.manual,
  exportTarget: d.exportTarget || 'unity',
  style: d.style || null,
  N: d.N,
  km: d.km,
  latN: d.latN,
  latS: d.latS,
  seed: d.seed,
  blend: d.blend ?? undefined,
  rect: d.rect,
  detailAmp: d.detailAmp,
  elev: d.elev,
  biome: d.biome,
  rivers: d.rivers,
  roads: d.roads,
  pois: d.pois,
  cliffs: d.cliffs,
  canyons: d.canyons || [],
  plots: d.plots,
  zones: d.zones || [],
  lakes: d.lakes || [],
  vegZones: d.vegZones || [],
  vegBiome: d.vegBiome || {},
  towns: d.towns || [],
  proposals: d.proposals || [],
  atlas: d.atlas,
  caves: d.caves,
  sketch: d.sketch || null,
  ref: d.ref || null,
  savedViews: d.savedViews || [],
  folders: d.folders || [],
  sightSets: d.sightSets || [],
  mapLooks: d.mapLooks || [],
  operationSets: d.operationSets || [],
  heightSets: d.heightSets || [],
  ...natureFieldsOf(d),
  ...objectFieldsOf(d),
  guideGroups: d.guideGroups || [],
  guides: d.guides || [],
  hierarchies: d.hierarchies || [],
  terrainLayers: d.terrainLayers || [],
  terrainMasks: d.terrainMasks || [],
  terrainActive: d.terrainActive || {},
  isExcluded: !!d.isExcluded,
  link: d.link || null,
});
/** A document as it is now: the map may be edited before the database has taken the record. */
function copiedDoc(doc) {
  const ground = groundToSave(doc);
  return {
    ...structuredClone({...plainDoc(doc), elev: null, biome: null}),
    elev: ground.elev.slice(),
    biome: ground.biome.slice(),
    terrainTiles: tilesToSave(doc),
  };
}
/** The open project as a record of the database. Only `current` holds its place; a copy knows the key of it. */
function projectRecord() {
  saveActive();
  return {
    v: 2,
    at: Date.now(),
    dirty: isWorkUnsaved(),
    world: copiedDoc(docs.world),
    regions: docs.regions.map(copiedDoc),
    active: isRegion() ? docs.regions.indexOf(active) : -1,
    session: takeSession(),
    placeKey: projectState().place?.key || '',
    unread: packUnread(false),
    versions: versionAbouts(),
    ...browserHistory(),
  };
}
async function autosave() {
  clearTimeout(saveTimer);
  saveTimer = 0;
  if (!docs.world || isProjectClosed) return;
  const {place, savedAt} = projectState();
  const {world} = docs;
  const revision = projectRevision;
  try {
    const record = {...projectRecord(), place, savedAt, unread: packUnread(true)};
    tellShortHistory(await writeCurrent(record));
    saveBroken = false;
    recoveryAt = record.at;
    noteCopy(world, record.at, revision);
    if (!saveTimer) setSaveState('saved');
    keepIntervalCopy();
  } catch {
    if (!saveBroken)
      toast(
        'Не удалось записать копию для восстановления. Сохраните проект (Ctrl+S), чтобы не потерять работу.',
      );
    saveBroken = true;
    setSaveState('failed');
  }
}

let isHistoryLeftOut = false; // told once
function tellShortHistory(lack) {
  if (lack && !isHistoryLeftOut)
    toast('В копию для восстановления вошла не вся история шагов: браузеру не хватило места');
  isHistoryLeftOut = !!lack;
}

/* ---------- two tabs: the record `current` has one owner at a time ---------- */

const TAB_ID = newStorageId();
const OWNER_KEY = 'current-owner'; // {tab, stamp}: a small record, so that `current` is not read before every write
const UNREAD = 'unread'; // the record could not be read: it is kept before anything replaces it
let ownStamp = ''; // of the record that this tab has loaded or written last

/** Puts the record in only while the owner is still the expected one. @returns {Promise<boolean>} */
async function putCurrent(record, expected, owner) {
  const db = await idbOpen();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('maps', 'readwrite');
      const store = transaction.objectStore('maps');
      const request = store.get(OWNER_KEY);
      let isPut = false;
      let failure = null;
      request.onsuccess = () => {
        if ((request.result?.stamp || '') !== expected) return;
        try {
          store.put(record, 'current');
          store.put(owner, OWNER_KEY);
          isPut = true;
        } catch (error) {
          failure = error;
          transaction.abort();
        }
      };
      transaction.oncomplete = () => resolve(isPut);
      transaction.onerror = transaction.onabort = () => reject(failure || transaction.error);
    });
  } finally {
    db.close();
  }
}

/** A record written by another tab goes to «Восстановление» first: one copy for each such tab, its newest one. */
async function rescueCurrent(owner) {
  const record = await idbGet('current');
  if (!record) return;
  record.session = await newestSession(record.session);
  const {world, regions = []} = record;
  const about = {
    ...{docId: world?.id, name: world?.name || '', N: world?.N || 0, regions: regions.length},
    ...{picture: '', versions: (record.versions || []).map(({id}) => id)},
  };
  try {
    about.picture = docPicture(world);
  } catch {
    // a damaged record is kept as it is; the list then shows it without a picture
  }
  const id = `tab-${owner?.tab || 'unknown'}`;
  const size = world?.elev ? recordSize({world, regions}) : 0;
  await putWithData(
    'copies',
    {...about, id, kind: 'tab', reason: '', at: record.at || Date.now(), size},
    record,
  );
}

/** @type {Promise<any>} the writes of this tab go one after another, each with all its attempts */
let currentWrite = Promise.resolve();
/** @returns {Promise<CopyLack>} */
function writeCurrent(record) {
  const write = currentWrite.then(() => putRecord(record, replaceCurrent));
  currentWrite = write.catch(() => {}); // the caller hears of a failure; the next write starts all the same
  return write;
}
async function stampAfterRescue() {
  const found = await idbGet(OWNER_KEY);
  if ((found?.stamp || '') !== ownStamp) await rescueCurrent(found);
  return found?.stamp || '';
}
async function replaceCurrent(record) {
  for (let attempt = 0; attempt < 5; attempt++) {
    // a page that is being closed may have time for one transaction only, so the usual case needs no more
    const isUsual = attempt === 0 && ownStamp !== UNREAD;
    const expected = isUsual ? ownStamp : await stampAfterRescue();
    const owner = {tab: TAB_ID, stamp: newStorageId()};
    try {
      if (await putCurrent(record, expected, owner)) {
        ownStamp = owner.stamp;
        return;
      }
    } catch (error) {
      // a browser that cannot store the handle of a file: the project then has to ask for its place again
      const {place, unread} = record;
      const hasPlaces = !!place || unread.some((one) => one.place);
      if (error?.name !== 'DataCloneError' || !hasPlaces) throw error;
      record = {...record, place: null, unread: unread.map((one) => ({...one, place: null}))};
    }
  }
  throw new Error('Another tab keeps writing its map');
}

// an edit made just before the tab is hidden or closed is written at once instead of waiting for the timer
function flushSave() {
  if (saveTimer) autosave();
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) flushSave();
});
window.addEventListener('pagehide', flushSave);
window.addEventListener('beforeunload', (e) => {
  flushSave(); // the earlier it begins, the likelier the browser lets it end; nothing promises that
  if ((saveState === 'failed' && isWorkUnsaved()) || saveRun?.isWriting) {
    e.preventDefault();
    e.returnValue = '';
  }
});
const RECORD_LISTS = [
  'cliffs',
  'canyons',
  'plots',
  'zones',
  'lakes',
  'vegZones',
  'towns',
  'proposals',
];
/** @returns {?object} a document made of a stored one; null when its heights do not fit its grid */
function readStoredDoc(stored, kind) {
  const doc = Object.assign(newDoc(kind), stored, {
    kind,
    exportTarget: normalizeExportTarget(stored.exportTarget),
    savedViews: readSavedViews(stored.savedViews),
    ...readIdLists(stored),
    isExcluded: stored.isExcluded === true,
    blend: readBlend(stored.blend, kind),
    vegBiome: stored.vegBiome || {},
    sketch: readSketch(stored.sketch),
  });
  for (const field of RECORD_LISTS) doc[field] ||= [];
  readNatureFields(doc, stored);
  const cells = doc.N * doc.N;
  if (doc.elev?.length !== cells || doc.biome?.length !== cells) return null;
  return cleanLink(cleanArrangement(readTerrain(doc, stored)));
}

/** @returns {?object} the project of a record of any version; null when it cannot be read */
function projectOfRecord(record) {
  if (record?.v === 1 && record.elev) {
    const {N: n, elev: heights, biome: biomes, rivers: water, roads: ways, pois: places} = record;
    const old = {N: n, elev: heights, biome: biomes, rivers: water || [], roads: ways || []};
    const world = readStoredDoc({...record.world, ...old, pois: places || []}, 'world');
    return world && {world, regions: [], active: -1, dirty: true, at: 0, session: null};
  }
  if (record?.v !== 2 || !record.world) return null;
  const world = readStoredDoc(record.world, 'world');
  if (!world) return null;
  const regions = (record.regions || []).map((doc) => readStoredDoc(doc, 'region')).filter(Boolean);
  const {active: open, dirty: isDirty, at = 0, place = null, savedAt = 0} = record;
  const {history = null, versions = [], placeKey = place?.key || ''} = record;
  return {
    ...{world, regions, active: open, dirty: isDirty !== false, at, place, savedAt},
    ...{session: readSession(record.session), history, versions, placeKey, isOfBrowser: true},
    unread: readUnread(record.unread),
  };
}
/** The map that was open last. Starting writes nothing: a record that cannot be read is kept before it is replaced. */
async function loadAutosave() {
  try {
    const record = await idbGet('current');
    ownStamp = (await idbGet(OWNER_KEY))?.stamp || '';
    const project = projectOfRecord(record);
    if (record && !project) ownStamp = UNREAD;
    if (project) project.session = await newestSession(project.session);
    return project;
  } catch {
    ownStamp = UNREAD;
    return null;
  }
}
