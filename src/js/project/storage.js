/* ================= Storage: the second browser database and what may go wrong with a write ================= */
// The database `kartograf` (autosave.js) stays as older builds know it, so its version is never raised. Everything new
// lives here: the library, copies for recovery, versions, sessions and links to recent projects. A list keeps small
// records apart from `data`, so that showing it does not read whole maps.
const PROJECTS_DB = 'kartograf-projects';
const PROJECT_STORES = ['library', 'copies', 'versions', 'recent', 'sessions', 'data'];

const newStorageId = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);

function openProjectsDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(PROJECTS_DB, 1);
    request.onupgradeneeded = () => {
      for (const name of PROJECT_STORES) request.result.createObjectStore(name);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Runs one transaction. The promise resolves only when the transaction is complete, so a result is evidence that the
 * records are stored.
 * @param {() => Promise<IDBDatabase>} open
 * @param {string[]} names of the stores
 * @param {'readonly'|'readwrite'} mode
 * @param {(stores: Object<string, IDBObjectStore>) => ?IDBRequest} work its request gives the result
 */
async function inDatabase(open, names, mode, work) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(names, mode);
      const stores = Object.fromEntries(names.map((name) => [name, transaction.objectStore(name)]));
      let request = null;
      try {
        request = work(stores);
      } catch (error) {
        transaction.abort(); // what the work has already put must not be stored alone
        reject(error);
        return;
      }
      transaction.oncomplete = () => resolve(request?.result);
      transaction.onerror = transaction.onabort = () =>
        reject(transaction.error || new Error('The transaction was aborted'));
    });
  } finally {
    db.close();
  }
}

const inProjectsDb = (names, mode, work) => inDatabase(openProjectsDb, names, mode, work);
const listStored = (name) => inProjectsDb([name], 'readonly', (stores) => stores[name].getAll());
const readStored = (name, id) => inProjectsDb([name], 'readonly', (stores) => stores[name].get(id));
const putStored = (name, id, value) =>
  inProjectsDb([name], 'readwrite', (stores) => stores[name].put(value, id));

/** A record of a list and its large part, both or neither. */
const putWithData = (name, about, data) =>
  inProjectsDb([name, 'data'], 'readwrite', (stores) => {
    stores.data.put(data, about.id);
    return stores[name].put(about, about.id);
  });
const removeStored = (name, ids) =>
  inProjectsDb([name, 'data'], 'readwrite', (stores) => {
    for (const id of ids) {
      stores[name].delete(id);
      stores.data.delete(id);
    }
  });

/* ---------- why a write has failed ---------- */

/** @typedef {'refused'|'missing'|'space'|'storage'|'other'} FailureCause */
const FAILURE_TEXTS = {
  refused: 'Нет разрешения на запись. Браузер или система не дали доступ к этому месту.',
  missing:
    'Файла или папки больше нет на прежнем месте: их переместили, переименовали или удалили.',
  space: 'Не хватает места на диске или в хранилище браузера.',
  storage: 'Браузер не даёт сайту хранить данные: хранилище выключено или недоступно.',
  other: 'Записать не получилось.',
};
const ERROR_CAUSES = {
  NotAllowedError: 'refused',
  SecurityError: 'refused',
  NotFoundError: 'missing',
  QuotaExceededError: 'space',
};

/** @param {boolean} isBrowser whether the write went to the database of the browser @returns {FailureCause} */
function causeOfFailure(error, isBrowser = false) {
  const {name = ''} = error || {};
  if (isBrowser && name !== 'QuotaExceededError' && name !== 'NotFoundError') return 'storage';
  return ERROR_CAUSES[name] || 'other';
}

/* ---------- which ways this browser offers ---------- */

const PICKERS = {
  open: 'showOpenFilePicker',
  file: 'showSaveFilePicker',
  folder: 'showDirectoryPicker',
};
/** Ways that the browser has refused although the function is there: a page from a disk or inside a frame. */
const refusedPickers = new Set();
const hasPicker = (way) => typeof window[PICKERS[way]] === 'function' && !refusedPickers.has(way);
const isCancelled = (error) => error?.name === 'AbortError';

const PROJECT_TYPES = [{description: 'Kartograf', accept: {'application/json': ['.json']}}];

/**
 * Asks the person for a file or a folder. Must be called straight from a press.
 * @returns {Promise<{handle?: object, isRefused?: boolean}>} nothing when the person has changed their mind
 */
async function pickFromDisk(way, options) {
  try {
    const picked = await window[PICKERS[way]](options);
    return {handle: Array.isArray(picked) ? picked[0] : picked};
  } catch (error) {
    if (isCancelled(error)) return {};
    if (error?.name !== 'SecurityError') throw error;
    refusedPickers.add(way);
    return {isRefused: true};
  }
}

/** Asks the browser once not to evict the data under pressure; it may answer no, and nothing depends on it. */
async function askToKeepStorage() {
  try {
    if (!(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    // an optional browser feature: without it the data is stored all the same
  }
}

/** @returns {Promise<?{usage: number, quota: number}>} bytes; null when the browser does not say */
async function storageUsed() {
  try {
    const {usage, quota} = await navigator.storage.estimate();
    return {usage, quota};
  } catch {
    return null; // an optional browser feature
  }
}

/* ---------- small records ---------- */

const formatMegabytes = (bytes) => {
  const value = bytes / 1048576;
  const rounded = value < 10 ? Math.round(value * 10) / 10 : Math.round(value);
  return `${localNumber(rounded)} ${tr('МБ')}`; // stands beside names, where nothing is translated later
};
const storedDate = (at) =>
  new Date(at).toLocaleString(localeName(), {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

const DOC_PICTURE_SIDE = 160;
/** A small picture of a world without opening it: heights and biomes, lit from the north-west. */
function docPicture(doc) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = DOC_PICTURE_SIDE;
  const context = canvas.getContext('2d');
  const image = context.createImageData(DOC_PICTURE_SIDE, DOC_PICTURE_SIDE);
  const {N: n, elev: heights, biome: biomes, km} = doc;
  const cell = n / DOC_PICTURE_SIDE;
  const at = (x, y) =>
    heights[Math.min(n - 1, Math.floor(y * cell)) * n + Math.min(n - 1, Math.floor(x * cell))];
  const metres = (km * 1000) / DOC_PICTURE_SIDE;
  const sea = doc.seaLevel || 0;
  for (let y = 0; y < DOC_PICTURE_SIDE; y++)
    for (let x = 0; x < DOC_PICTURE_SIDE; x++) {
      const height = at(x, y) - sea;
      const slope = (at(x + 1, y) - at(Math.max(0, x - 1), y)) / (2 * metres);
      const drop = (at(x, y + 1) - at(x, Math.max(0, y - 1))) / (2 * metres);
      const light = clamp(1 + (slope + drop) * 1.6, 0.6, 1.25);
      const kind = biomes[Math.floor(y * cell) * n + Math.floor(x * cell)];
      const isGround = height >= 0 && kind > 0 && BIOME_RGB[kind];
      const from = hypsoIndex(height);
      const colour = isGround ? BIOME_RGB[kind] : HYPSO.subarray(from, from + 3);
      const to = (y * DOC_PICTURE_SIDE + x) * 4;
      for (let k = 0; k < 3; k++) image.data[to + k] = colour[k] * (height < 0 ? 1 : light);
      image.data[to + 3] = 255;
    }
  context.putImageData(image, 0, 0);
  return canvas.toDataURL('image/jpeg', 0.8);
}
