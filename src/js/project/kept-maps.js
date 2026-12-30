/* ================= Replaced maps: the last ones lie in the old database, where older builds see them too ================= */
// A project about to be replaced is kept in the browser. The list `kept-index` holds the newest first, KEPT_MAX at
// most; each entry names the key of its record.
const KEPT_MAX = 5;

const listOfOlderBuild = (meta) => (meta ? [{key: 'previous', name: meta.name, at: meta.at}] : []); // it had a single slot

async function keptList() {
  try {
    return (await idbGet('kept-index')) || listOfOlderBuild(await idbGet('previous-meta'));
  } catch {
    return [];
  }
}

/**
 * Changes the list and its records together: both or neither.
 * @param {(list: object[], store: IDBObjectStore) => object[]} change gives the new list
 * @returns {Promise<void>} only after the transaction is complete
 */
async function changeKept(change) {
  const db = await idbOpen();
  try {
    await new Promise((resolve, reject) => {
      const transaction = db.transaction('maps', 'readwrite');
      const store = transaction.objectStore('maps');
      const apply = (list) => store.put(change(list, store), 'kept-index');
      const index = store.get('kept-index');
      index.onsuccess = () => {
        if (index.result) return void apply(index.result);
        const older = store.get('previous-meta');
        older.onsuccess = () => apply(listOfOlderBuild(older.result));
      };
      transaction.oncomplete = resolve;
      transaction.onerror = transaction.onabort = () =>
        reject(transaction.error || new Error('The transaction was aborted'));
    });
  } finally {
    db.close();
  }
}

/**
 * Keeps the open project as it is at the moment of the call.
 * @param {string} [spared] key of a kept map that must not go for the new one: it is being opened
 * @returns {Promise<'whole'|'partial'|'none'>} «partial»: the map without its named branches or a version
 */
async function keepPrevious(spared = '') {
  const key = `kept:${Date.now()}`;
  const record = projectRecord();
  const about = {...aboutProject(), key, at: Date.now()};
  const put = (form, lack) =>
    changeKept((list, store) => {
      store.put(form, key);
      const old = list.slice(KEPT_MAX - 1);
      for (const entry of old) if (entry.key !== spared) store.delete(entry.key);
      const own = {...about, size: recordSize(form), lack};
      const left = [...list.slice(0, KEPT_MAX - 1), ...old.filter((entry) => entry.key === spared)];
      return [own, ...left];
    });
  try {
    const lack = await putRecord(record, put, {mayLackBranches: true});
    await storeVersionsOf(projectState());
    const areVersionsKept = versionList().every(({source}) => !source);
    return lack === 'branches' || !areVersionsKept ? 'partial' : 'whole';
  } catch {
    return 'none'; // the caller asks whether to go on
  }
}

const dropKept = (key) =>
  changeKept((list, store) => {
    store.delete(key);
    return list.filter((entry) => entry.key !== key);
  });
