/* ================= Library of resources: what this browser keeps for all projects ================= */
// The database is a new one: the two that older builds know keep their versions. `items` holds the content of the types
// that had no storage before; styles and brush sets stay where they have always been. `marks` holds what a person has said
// about an item of any type — folder, labels, versions — and `collections` are named lists of items.

const RESOURCES_DB = 'kartograf-resources';
const RESOURCE_STORES = ['items', 'marks', 'collections'];
const MAX_RESOURCES = 2000;
const MAX_RESOURCE_BYTES = 2e6;
const MAX_RESOURCE_VERSIONS = 20;

/**
 * @typedef {object} LibraryItem
 * @property {string} key `type:id`
 * @property {string} type of LIBRARY_TYPES
 * @property {string} id
 * @property {string} name
 * @property {any} payload
 * @property {boolean} [isBuiltIn]
 * @typedef {object} LibraryMark
 * @property {string} [folder] @property {string[]} [tags] @property {boolean} [isFavourite]
 * @property {number} [usedAt]
 * @property {number} [version] 1 without it
 * @property {{version: number, payload: any, at: number}[]} [past]
 */

const resources = {
  isLoaded: false,
  error: '',
  /** @type {LibraryItem[]} */
  items: [],
  /** @type {Map<string, LibraryMark>} */
  marks: new Map(),
  /** @type {{id: string, name: string, keys: string[]}[]} */
  collections: [],
};
const keyOfResource = (type, id) => `${type}:${id}`;
const markOf = (key) => resources.marks.get(key) || {};
const versionOfResource = (key) => markOf(key).version || 1;

function openResourcesDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(RESOURCES_DB, 1);
    request.onupgradeneeded = () => {
      for (const name of RESOURCE_STORES) request.result.createObjectStore(name);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
const inResourcesDb = (names, mode, work) => inDatabase(openResourcesDb, names, mode, work);
const listResources = (name) =>
  inResourcesDb([name], 'readonly', (stores) => stores[name].getAll());

/** Reads everything once. A browser without storage still shows what the page and the project have. */
async function loadResources() {
  try {
    const [items, marks, collections] = await Promise.all(RESOURCE_STORES.map(listResources));
    resources.items = items.map(readStoredResource).filter(Boolean);
    resources.marks = new Map(
      marks.filter(isPlainRecord).map(({key, ...mark}) => [key, readMark(mark)]),
    );
    resources.collections = collections.filter(
      ({id, name, keys} = {}) => id && typeof name === 'string' && Array.isArray(keys),
    );
    resources.error = '';
  } catch {
    resources.error =
      'Браузер не дал открыть библиотеку. Встроенные ресурсы и ресурсы проекта работают';
  }
  resources.isLoaded = true;
  renderResources();
}
function readStoredResource(raw) {
  if (!isPlainRecord(raw) || !LIBRARY_TYPES[raw.type] || typeof raw.id !== 'string') return null;
  const payload = LIBRARY_TYPES[raw.type].read(raw.payload);
  return payload && {...resourceOf(raw.type, raw.id, cutText(raw.name, 80)), payload};
}
const resourceOf = (type, id, name) => ({key: keyOfResource(type, id), type, id, name});
function readMark({folder, tags, isFavourite, usedAt, version, past}) {
  const list = Array.isArray(tags) ? tags.filter((tag) => typeof tag === 'string') : [];
  return {
    folder: cutText(folder, 60),
    tags: list.slice(0, 20).map((tag) => tag.slice(0, 40)),
    isFavourite: isFavourite === true,
    usedAt: Number(usedAt) || 0,
    version: Number.isInteger(version) && version > 0 ? version : 1,
    past: Array.isArray(past) ? past.slice(-MAX_RESOURCE_VERSIONS) : [],
  };
}

/** Everything there is, each type from its own place. @returns {LibraryItem[]} */
function allResources() {
  const stored = Object.entries(LIBRARY_TYPES).flatMap(([type, {own, builtIn}]) => [
    ...(builtIn?.() || []).map((item) => ({
      ...resourceOf(type, item.id, item.name),
      ...{payload: item.payload, isBuiltIn: true},
    })),
    ...(own?.list() || []).map((item) => ({
      ...resourceOf(type, item.id, item.name),
      payload: item.payload,
    })),
  ]);
  return [...stored, ...resources.items];
}
const resourceByKey = (key) => allResources().find((item) => item.key === key) || null;

/* ---------- writing: what has not been stored is never shown as kept ---------- */

function tellNotStored() {
  toast('Библиотека не сохранена: в браузере нет места или хранение запрещено');
}
/** @returns {Promise<boolean>} */
async function putMark(key, changes) {
  const mark = {...markOf(key), ...changes};
  try {
    await inResourcesDb(['marks'], 'readwrite', (stores) => stores.marks.put({key, ...mark}, key));
  } catch {
    tellNotStored();
    return false;
  }
  resources.marks.set(key, mark);
  renderResources();
  return true;
}
/** Keeps the content of an item, new or changed. @returns {Promise<boolean>} */
async function putResource(item, mark = {}) {
  const {key, type, id, name, payload} = item;
  const {own} = LIBRARY_TYPES[type];
  if (JSON.stringify(payload).length > MAX_RESOURCE_BYTES) {
    toast('Ресурс слишком велик для библиотеки');
    return false;
  }
  const isNew = !resourceByKey(key);
  if (isNew && allResources().length >= MAX_RESOURCES) {
    toast(`Ресурсов в библиотеке не больше ${MAX_RESOURCES}`);
    return false;
  }
  if (own) {
    if (own.put({id, name, payload})) return putMark(key, mark);
    tellNotStored();
    return false;
  }
  const nextMark = {...markOf(key), ...mark};
  try {
    await inResourcesDb(['items', 'marks'], 'readwrite', (stores) => {
      stores.marks.put({key, ...nextMark}, key);
      return stores.items.put({type, id, name, payload}, key);
    });
  } catch {
    tellNotStored();
    return false;
  }
  resources.marks.set(key, nextMark);
  resources.items = [...resources.items.filter((one) => one.key !== key), item];
  libraryChanged();
  return true;
}
async function removeResource({key, type, id}) {
  const {own} = LIBRARY_TYPES[type];
  try {
    await inResourcesDb(['items', 'marks'], 'readwrite', (stores) => {
      stores.items.delete(key);
      return stores.marks.delete(key);
    });
    if (own && !own.remove(id)) throw new Error('The list of the type was not stored');
  } catch {
    tellNotStored();
    return false;
  }
  resources.items = resources.items.filter((one) => one.key !== key);
  resources.marks.delete(key);
  libraryChanged();
  return true;
}
/** A new version of an item; the former content can be brought back. */
function putResourceVersion(item, payload) {
  const {key} = item;
  const {past = []} = markOf(key);
  const version = versionOfResource(key);
  const before = {version, payload: item.payload, at: Date.now()};
  const kept = [...past.filter((one) => one.version !== version), before];
  return putResource(
    {...item, payload},
    {version: version + 1, past: kept.slice(-MAX_RESOURCE_VERSIONS)},
  );
}

async function putCollections(collections) {
  try {
    await inResourcesDb(['collections'], 'readwrite', (stores) => {
      stores.collections.clear();
      for (const one of collections) stores.collections.put(one, one.id);
      return null;
    });
  } catch {
    tellNotStored();
    return false;
  }
  resources.collections = collections;
  renderResources();
  return true;
}
