/* ================= Saving by hand: the place of a project, what was written there and how a write ends ================= */
// A project remembers its place: a file, a file in a folder, an entry of the library or «download». Only a closed file or
// a completed transaction makes it «Сохранён»; a download is a request, and nobody but the person knows how it ended.
// The state belongs to the world object, so another project never inherits a place.

/**
 * @typedef {object} SavePlace
 * @property {'file'|'folder'|'library'|'download'} kind
 * @property {string} name shown to the person
 * @property {object} [dir] handle of the folder
 * @property {object} [handle] handle of the file
 * @property {string} [id] of the entry of the library
 * @property {string} key names this place in the copies that were made while the project had it
 * @property {string} [stamp] what the target was like after the last read or write; a difference means another writer
 *
 * @typedef {object} ProjectState
 * @property {?SavePlace} place
 * @property {number} savedAt when the last write was confirmed
 * @property {?Map<object, object>} written the step that every document stood on in the last written state
 * @property {?{at: number, revision: number, written: Map<object, object>}} requested a download that was asked for
 * @property {?{at: number, cause: string, place: SavePlace}} failure
 * @property {string} emergencyId the copy of this project after a failure
 * @property {string} partialId the same without its named branches, where the browser had no room for more
 * @property {string} sessionId of the session record
 * @property {VersionAbout[]} versions
 * @property {UnreadOriginal[]} unread originals whose history could not be read; see unread-original.js
 */

/** @type {WeakMap<object, ProjectState>} */
const projectStates = new WeakMap();
function projectState(world = docs.world) {
  if (!projectStates.has(world))
    projectStates.set(world, {
      place: null,
      savedAt: 0,
      written: null,
      requested: null,
      failure: null,
      emergencyId: '',
      partialId: '',
      sessionId: '',
      versions: [],
      unread: [],
    });
  return projectStates.get(world);
}

// eslint-disable-next-line prefer-const -- counted in autosave.js, which shares this scope
let projectRevision = 0; // counts every change of the project, also those that are no step of the history
// eslint-disable-next-line prefer-const -- the same without walks along the history, which are no edits
let editRevision = 0;
/** @type {?{world: object, isWriting: boolean, isAgain: boolean, promise: Promise<string>}} one save at a time */
let saveRun = null;

/* ---------- what is saved and what is not ---------- */

const openSteps = () => new Map(projectDocs().map((doc) => [doc, historyOf(doc).at]));

/** The project is as it was written: opened from its place, or loaded without edits. */
function noteAsWritten(savedAt = 0) {
  Object.assign(projectState(), {savedAt, written: openSteps()});
}

/** Walking along the history is no edit, but the open state is then not the one in the file. */
function isAwayFromWritten() {
  const {written} = projectState();
  return !!written && projectDocs().some((doc) => written.get(doc) !== historyOf(doc).at);
}

/** Whether replacing the project would lose something that no confirmed save holds. */
const isWorkUnsaved = () => !isProjectClosed && (fileDirty || isAwayFromWritten());

/** @returns {''|'saving'|'failed'|'requested'|'changed'|'away'|'saved'} */
function saveMark() {
  if (!docs.world || isProjectClosed) return '';
  const {failure, requested, savedAt} = projectState();
  if (saveRun?.isWriting && saveRun.world === docs.world) return 'saving';
  if (failure) return 'failed';
  if (fileDirty) return requested?.revision === projectRevision ? 'requested' : 'changed';
  if (!savedAt) return '';
  return isAwayFromWritten() ? 'away' : 'saved';
}

/* ---------- preparing: everything is ready before the target is opened ---------- */

/**
 * The whole project as the text of its file, with the revision and the steps that it holds.
 * @param {object} run remembers what the person has agreed to leave out, so that a retry does not ask again
 * @returns {Promise<?object>} null when the person has cancelled
 */
async function prepareProject(run) {
  if (docs.world !== run.world) return null;
  // the map, its history and its versions are taken at one moment; only the packing of the versions waits
  const [revision, edits] = [projectRevision, editRevision];
  const written = openSteps();
  const map = JSON.stringify(serializeProject());
  const about = aboutProject();
  const {text, dropped, leftOut} = await takeFileHistory()();
  if (docs.world !== run.world) return null;
  const names = leftOut.map((name) => `«${name}»`).join(', ');
  if (names && run.agreed !== names && !(await askLeftOut(names))) return null;
  run.agreed = names;
  const parts = text ? [map.slice(0, -1), ',"history":', text, '}'] : [map];
  const notes = [];
  if (dropped)
    notes.push(`Старых шагов истории не войдёт: ${dropped}. Для истории в файле есть 64 МБ.`);
  if (names) notes.push(`В файл не войдут: ${names}.`);
  const blob = new Blob(parts, {type: 'application/json'});
  return {blob, revision, edits, written, about, notes, isWhole: !names};
}
/** Versions and named branches are never left out without a question. */
const askLeftOut = (names) =>
  askBox(
    'Не всё помещается в файл',
    `Для истории в файле есть 64 МБ. Не поместились или не прочитались версии и ветки: ${names}.`,
    'Сохранить без них',
    'В открытом проекте они останутся, и он будет считаться изменённым. Чтобы сохранить всё, нажмите «Отмена» и удалите лишние версии или ветки.',
  );

/** What a list shows about the open project. */
function aboutProject() {
  const {world, regions} = docs;
  const {id: docId, name, N: size} = world;
  const versions = projectState().versions.map(({id}) => id);
  return {docId, name, N: size, regions: regions.length, picture: docPicture(world), versions};
}
const projectFileName = () => `${slug(docs.world.name)}.kartograf.json`;

/* ---------- the four ways ---------- */

async function stampOf(handle) {
  try {
    return fileStamp(await handle.getFile());
  } catch {
    return ''; // the write is confirmed already; without a stamp the next save asks before it overwrites
  }
}

/** A file appears in its new state only when the stream closes, so a failed write leaves the earlier one. */
async function writeStream(handle, blob) {
  const stream = await handle.createWritable();
  try {
    await stream.write(blob);
    await stream.close();
  } catch (error) {
    try {
      await stream.abort();
    } catch {
      // the stream has broken by itself; the reason is in the first error
    }
    throw error;
  }
}

const CHANGED = 'changed'; // the target is not what the person has agreed to replace: nothing was written

async function writeToFile(place, {blob}, expected) {
  await allowAccess(place.handle);
  if (fileStamp(await place.handle.getFile()) !== expected) return CHANGED;
  await writeStream(place.handle, blob);
  return {...place, stamp: await stampOf(place.handle)};
}

async function writeToFolder(place, prepared, expected) {
  if (expected !== null) return writeToFile(place, prepared, expected);
  const handle = await place.dir.getFileHandle(place.name, {create: true});
  const file = await handle.getFile();
  if (file.size) return CHANGED; // another program has just made it
  try {
    return await writeToFile({...place, handle}, prepared, fileStamp(file));
  } catch (error) {
    await dropEmptyFile(place.dir, place.name);
    throw error;
  }
}

/** The file that a failed first write has left behind holds nothing. */
async function dropEmptyFile(dir, name) {
  try {
    const file = await (await dir.getFileHandle(name)).getFile();
    if (!file.size) await dir.removeEntry(name);
  } catch {
    // an empty file stays in the folder; the failure itself is told by the caller
  }
}

async function writeToLibrary(place, {blob, about}, expected) {
  const id = place.id || newStorageId();
  const stamp = newStorageId();
  const text = await blob.text();
  const entry = {...about, id, stamp, at: Date.now(), size: blob.size};
  const result = await withRoom(() => putInLibrary(entry, text, expected));
  if (!result.isPut) return CHANGED;
  await askToKeepStorage();
  return {kind: 'library', name: about.name, id, key: id, stamp};
}

async function writeByDownload(place, {blob}) {
  const {status, text} = await requestDownload(place.name, blob);
  if (status === 'failed') throw new Error(text);
  if (status === 'requested') return place;
  toast(text);
  return null;
}

/** Each gets the stamp that its target must still have, null for a new one, and gives the place, `CHANGED` or null. */
const WRITERS = {
  file: writeToFile,
  folder: writeToFolder,
  library: writeToLibrary,
  download: writeByDownload,
};

/* ---------- one save from the request to its end ---------- */

/** @typedef {'saved'|'requested'|'cancelled'|'failed'} SaveResult only «saved» is evidence */

/**
 * «Сохранить», «Сохранить как…» and «Сохранить копию…». A request during a write is answered by one more write.
 * @param {''|'as'|'copy'} [way]
 * @param {{isLeaving?: boolean}} [options] `isLeaving`: asked for by the question before the project goes
 * @returns {Promise<SaveResult>}
 */
async function saveProject(way = '', {isLeaving = false} = {}) {
  const block = isLeaving && !projectTask() ? null : projectBlock();
  const reason = isProjectClosed ? 'Проект закрыт: сохранять нечего' : block?.reason;
  if (reason) {
    toast(reason);
    return 'cancelled';
  }
  if (saveRun) {
    if (way) toast('Проект ещё сохраняется');
    else if (saveRun.isWriting) saveRun.isAgain = true;
    return way ? 'cancelled' : saveRun.promise;
  }
  const run = {world: docs.world, isWriting: false, isAgain: false};
  saveRun = run;
  run.promise = runSaves(run, way);
  try {
    return await run.promise;
  } finally {
    saveRun = null;
    syncSaveMarks();
  }
}

async function runSaves(run, way) {
  let result = await saveOnce(run, way);
  while (run.isAgain && result !== 'failed' && docs.world === run.world && isWorkUnsaved()) {
    run.isAgain = false;
    result = await saveOnce(run, '');
  }
  return result;
}

/** @returns {Promise<SaveResult>} */
async function saveOnce(run, way) {
  const state = projectState(run.world);
  let target = way ? null : state.place;
  let isFirst = !target;
  let role = way === 'copy' ? 'copy' : 'main';
  let askedWay = way;
  for (;;) {
    let prepared = null;
    if (!target) {
      prepared = await prepareProject(run);
      if (!prepared) return 'cancelled';
      target = await askSavePlace(askedWay, prepared);
    }
    if (!target) return 'cancelled';
    const outcome = await writeAsked(run, {target, prepared, isFirst, role});
    if (outcome === 'other') {
      askedWay ||= 'as';
      isFirst = true;
      target = null;
      continue;
    }
    if (typeof outcome === 'string') return outcome;
    const next = await askAfterFailure(outcome, role === 'copy');
    if (!next) return 'failed';
    if (next === 'retry') continue;
    isFirst = true;
    target = next === 'download' ? {kind: 'download', name: offeredFileName()} : null;
    // a file that is downloaded after a failure does not take the project away from its place
    if (next === 'download' && role === 'main' && state.place) role = 'fallback';
  }
}

/**
 * Agrees on the destination and writes. When the destination has changed meanwhile, it asks again.
 * @returns {Promise<SaveResult|'other'|object>} «other»: the person wants another place; an object describes a failure
 */
async function writeAsked(run, {target, prepared, isFirst, role}) {
  const {unread} = projectState(run.world);
  const review = newReview({target, isFirst, isCopy: role === 'copy'}, unread);
  let ready = prepared;
  for (;;) {
    let agreed = null;
    try {
      agreed = await agreeOn(review);
    } catch (error) {
      return failedWrite(run, {error, target, role});
    }
    if (typeof agreed === 'string') return agreed;
    // a task may have changed the map while a dialog was open
    if (ready?.revision !== projectRevision) ready = await prepareProject(run);
    if (!ready || docs.world !== run.world) return 'cancelled';
    const result = await writeProject(run, {target, prepared: ready, agreed, isFirst, role});
    if (result !== CHANGED) return result;
  }
}

/**
 * @param {object} run
 * @param {{agreed: Seen, role: 'main'|'copy'|'fallback'}} request `agreed` is what may be replaced. A copy changes
 *   nothing in the state of the project; «fallback» is a download after a failure: the project keeps its place
 * @returns {Promise<SaveResult|'changed'|object>} an object describes a failure
 */
async function writeProject(run, {target, prepared, agreed, isFirst, role}) {
  const state = projectState(run.world);
  const {handle, stamp, original} = agreed;
  run.isWriting = true;
  syncSaveMarks();
  try {
    const place = await WRITERS[target.kind]({...target, ...(handle && {handle})}, prepared, stamp);
    if (!place) return 'cancelled';
    if (place === CHANGED) return CHANGED;
    // a new place gets a key of its own, so a copy made at the earlier one never claims it
    place.key = place.id || original?.key || (!isFirst && target.key) || newStorageId();
    if (original) state.unread = state.unread.filter((one) => one !== original); // replaced on purpose
    if (role === 'copy') await noteOwnFile(run.world, place);
    return noteWritten(run.world, {place, prepared, role});
  } catch (error) {
    return await failedWrite(run, {error, target, role});
  } finally {
    run.isWriting = false;
    syncSaveMarks();
  }
}

/** A copy that was put over the project's own file: the next save must not take it for a change made elsewhere. */
async function noteOwnFile(world, {handle, stamp}) {
  const state = projectState(world);
  if (!handle || !(await state.place?.handle?.isSameEntry?.(handle))) return;
  state.place = {...state.place, stamp};
  if (docs.world === world) autosave();
}

async function failedWrite(run, {error, target, role}) {
  const cause = causeOfFailure(error, target.kind === 'library');
  const failure = {at: Date.now(), cause, place: target, detail: error?.message || ''};
  if (role !== 'copy') projectState(run.world).failure = failure;
  return {...failure, copy: await keepEmergencyCopy(run.world)};
}

/** @returns {SaveResult} */
function noteWritten(world, {place, prepared, role}) {
  const state = projectState(world);
  const isRequest = place.kind === 'download';
  const {revision, written} = prepared;
  if (projectDocs().some(heightsTask))
    toast('Задача ещё идёт: её результата в сохранённой карте нет');
  else if (role === 'copy' && !isRequest) toast(`Копия сохранена: ${place.name}`);
  if (role === 'main' && isRequest) Object.assign(state, {place, failure: null});
  if (role !== 'copy' && isRequest)
    state.requested = {at: Date.now(), revision, written, isWhole: prepared.isWhole};
  if (role === 'copy' || isRequest) return isRequest ? 'requested' : 'saved';
  Object.assign(state, {place, written, savedAt: Date.now(), requested: null, failure: null});
  if (prepared.notes.length) toast(prepared.notes.join(' '));
  // an edit made during the write is in no file yet, and neither is a version that did not fit
  const isAllWritten = editRevision === prepared.edits && prepared.isWhole;
  if (docs.world === world && isAllWritten) fileDirty = false;
  rememberRecent(place, prepared.about);
  if (docs.world === world) autosave();
  return 'saved';
}

/** «Файл на месте»: the person has seen the downloaded file. Edits made since the request stay unsaved. */
function confirmDownload() {
  const state = projectState();
  const {requested} = state;
  if (!requested) return;
  Object.assign(state, {savedAt: requested.at, written: requested.written, requested: null});
  state.failure = null;
  if (requested.revision === projectRevision && requested.isWhole) fileDirty = false;
  autosave();
  syncSaveMarks();
}

/** @returns {Promise<?{at: number, lack: CopyLack}>} null when the browser has refused the copy too */
async function keepEmergencyCopy(world) {
  const state = projectState(world);
  try {
    if (docs.world !== world) return null;
    const {emergencyId, partialId} = state;
    const [at, revision] = [Date.now(), projectRevision];
    const {id, lack} = await keepCopy('emergency', {id: emergencyId, partialId});
    state[lack === 'branches' ? 'partialId' : 'emergencyId'] = id;
    if (lack !== 'branches') noteCopy(world, at, revision);
    return {at, lack};
  } catch {
    return null; // the caller tells the person that there is no copy
  }
}

/* ---------- in words ---------- */

const PLACE_KINDS = {
  file: 'Файл на диске',
  folder: 'Файл в папке',
  library: 'Библиотека этого браузера',
  download: 'Скачанный файл',
};
const MARK_TEXTS = {
  saving: 'Сохраняю…',
  failed: 'Не удалось сохранить',
  requested: 'Скачивание запущено',
  changed: 'Изменён',
  away: 'Открыт другой шаг',
  saved: 'Сохранён',
};
const MARK_NOTES = {
  saving: 'Проект записывается',
  failed: 'Последняя запись не удалась. Прежний файл не изменился',
  requested:
    'Браузер не сообщает, чем закончилось скачивание. Проверьте файл и нажмите «Файл на месте»',
  changed: 'Есть правки, которых нет в сохранённом проекте. Сохранить: Ctrl+S',
  away: 'В сохранённом проекте открыт другой шаг истории. Правок после сохранения нет',
  saved: 'Все правки записаны',
};

/** «Файл на диске · долина.kartograf.json · 14:20», translated here because of the name. */
function placeText() {
  const {place, savedAt, failure, requested} = projectState();
  const shown = failure?.place || place;
  const at = failure?.at || requested?.at || savedAt;
  const where = shown ? [tr(PLACE_KINDS[shown.kind]), shown.name] : [tr('Места пока нет')];
  if (shown?.dir) where.splice(1, 0, shown.dir.name);
  return [...where, at && storedDate(at)].filter(Boolean).join(' · ');
}

function markItems() {
  const mark = saveMark();
  const {requested} = projectState();
  const copyNote = copyMark()?.note;
  return [
    MARK_NOTES[mark] || '',
    ...(copyNote ? [copyNote] : []),
    {label: placeText(), isUserText: true, blocked: 'Место последнего сохранения', run() {}},
    '',
    ...(requested ? [{label: 'Файл на месте', run: confirmDownload}] : []),
    ...['save', 'saveAs', 'keptMaps'].map(commandItem),
  ];
}
$('saveState').onclick = () => toggleMenu($('saveState'), markItems());
