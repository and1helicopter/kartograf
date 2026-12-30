// Simulated storage for the cases of saving, the start page and recovery: file pickers with files in memory, a database
// in memory, downloads that are written down and never started. It is installed before the scripts of the page. What it
// proves is how the interface treats an answer, never that a real file or database is correct.
'use strict';

/**
 * Runs in the page. `window.__fake` steers it:
 *   next      what the next picker gives: a file name, or the name of an error; {file, folder} for a page that may ask
 *             in either way
 *   folders   the folders that hold files of their own; any other folder shows all files that have no path
 *   isCaseBlind   a folder finds a file whatever the case of its name, as Windows does; the handles then differ
 *   log       what has touched the files: [act, path], act: picker, truncate, create, open, write, remove
 *   files     Map: name → {text, at, permission}; a file that is not in it is missing
 *   answer    what the person answers when the page asks for a permission
 *   writeError, dbError   the name of the error of the next writes, '' for none
 *   refuses   a function (value) => true for a record that the browser has no room for
 *   hold()    makes every stream wait before it closes until release()
 *   holdDb()  makes every write to a database wait until releaseDb()
 *   emptiesPicked   the window «Сохранить» empties an existing file at once, as the real one does
 *   keep()    carries files and databases over the next reload
 *   downloads names and sizes of the files that the page wanted to download
 */
function install({hasPickers, isDbBlocked, seed}) {
  const kept = window.name.startsWith('fake:') ? JSON.parse(window.name.slice(5)) : null;
  const fake = {
    next: '',
    folders: [],
    log: [],
    answer: 'granted',
    writeError: '',
    dbError: '',
    refuses: null,
    downloads: [],
    pickerCalls: 0,
    writes: 0,
    clock: kept?.clock || 1000,
    files: new Map(kept?.files || []),
    gate: null,
    release: () => {},
    hold() {
      fake.gate = new Promise((done) => {
        fake.release = () => {
          fake.gate = null;
          done();
        };
      });
    },
  };
  fake.holdDb = () => {
    fake.dbGate = new Promise((done) => {
      fake.releaseDb = () => {
        fake.dbGate = null;
        done();
      };
    });
  };
  window.__fake = fake;
  const fail = (name) => {
    throw new DOMException(`simulated ${name}`, name);
  };

  /* ---------- files ---------- */

  class FakeHandle {
    constructor(path, kind = 'file') {
      Object.assign(this, {path, kind, name: path.split('/').at(-1)});
    }
    /** The way of the file in `files`. */
    found() {
      const {path} = this;
      if (!fake.isCaseBlind || fake.files.has(path)) return path;
      const isIt = (other) => other.toLowerCase() === path.toLowerCase();
      return [...fake.files.keys()].find(isIt) || path;
    }
    record() {
      return fake.files.get(this.found()) || fail('NotFoundError');
    }
    async queryPermission() {
      return fake.files.get(this.found())?.permission || 'granted';
    }
    async requestPermission() {
      const file = fake.files.get(this.found());
      if (file) file.permission = fake.answer;
      return fake.answer;
    }
    async isSameEntry(other) {
      return other.path === this.path && other.kind === this.kind;
    }
    async getFile() {
      const {text, at, isShut} = this.record();
      if (isShut) fail('NotReadableError');
      return new File([text], this.name, {type: 'application/json', lastModified: at});
    }
    async createWritable() {
      this.record();
      fake.log.push(['open', this.found()]);
      let text = '';
      return {
        write: async (blob) => {
          if (fake.writeError) fail(fake.writeError);
          text = await blob.text();
        },
        close: async () => {
          if (fake.gate) await fake.gate;
          Object.assign(this.record(), {text, at: ++fake.clock});
          fake.log.push(['write', this.found()]);
          fake.writes++;
        },
        abort: async () => {},
      };
    }
    pathOf(name) {
      return fake.folders.includes(this.path) ? `${this.path}/${name}` : name;
    }
    async getFileHandle(name, {create} = {}) {
      const handle = new FakeHandle(this.pathOf(name));
      if (!fake.files.has(handle.found())) {
        if (!create) fail('NotFoundError');
        fake.log.push(['create', handle.path]);
        fake.files.set(handle.path, {text: '', at: ++fake.clock, permission: 'granted'});
      }
      return handle;
    }
    async removeEntry(name) {
      fake.log.push(['remove', this.pathOf(name)]);
      fake.files.delete(this.pathOf(name));
    }
  }
  const pick = async (kind) => {
    fake.pickerCalls++;
    const name = fake.next[kind] || fake.next;
    if (kind === 'file') fake.log.push(['picker', name]);
    if (/Error$/.test(name)) fail(name);
    if (kind === 'folder') return new FakeHandle(name, 'directory');
    if (kind === 'file' && !fake.files.has(name))
      fake.files.set(name, {text: '', at: ++fake.clock, permission: 'granted'});
    else if (kind === 'file' && fake.emptiesPicked) {
      Object.assign(fake.files.get(name), {text: '', at: ++fake.clock});
      fake.log.push(['truncate', name]);
    }
    return kind === 'open' ? [new FakeHandle(name)] : new FakeHandle(name);
  };
  const picker = (kind) => (hasPickers ? () => pick(kind) : undefined);
  window.showOpenFilePicker = picker('open');
  window.showSaveFilePicker = picker('file');
  window.showDirectoryPicker = picker('folder');
  const realClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function click() {
    if (this.download) fake.downloads.push(this.download);
    else realClick.call(this);
  };

  /* ---------- copies of values, and their way through a reload ---------- */

  const TYPED = {Float32Array, Uint8Array, Int16Array};
  const copy = (value) => {
    if (typeof value === 'function') fail('DataCloneError');
    if (!value || typeof value !== 'object' || value instanceof FakeHandle) return value;
    if (ArrayBuffer.isView(value)) return value.slice();
    if (Array.isArray(value)) return value.map(copy);
    return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, copy(one)]));
  };
  const pack = (key, value) => {
    if (value instanceof FakeHandle) return {$handle: [value.path, value.kind]};
    if (!ArrayBuffer.isView(value)) return value;
    const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    let text = '';
    for (let i = 0; i < bytes.length; i += 32768)
      text += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return {$typed: value.constructor.name, text: btoa(text)};
  };
  const unpack = (key, value) => {
    if (value?.$handle) return new FakeHandle(...value.$handle);
    if (!value?.$typed) return value;
    const bytes = Uint8Array.from(atob(value.text), (letter) => letter.charCodeAt(0));
    return new TYPED[value.$typed](bytes.buffer);
  };

  /* ---------- the database ---------- */

  /** @type {Map<string, Map<string, Map<string, any>>>} database → store → key → value */
  const databases = new Map(
    (kept?.databases || []).map(([name, stores]) => [
      name,
      new Map(
        stores.map(([store, rows]) => [
          store,
          new Map(rows.map(([key, text]) => [key, JSON.parse(text, unpack)])),
        ]),
      ),
    ]),
  );
  fake.databases = databases;
  const later = (work) => setTimeout(work, 0);

  function openTransaction(stores, mode) {
    const queue = [];
    const undo = [];
    let isOver = false;
    const transaction = {
      error: null,
      abort: () => finish(new DOMException('aborted', 'AbortError')),
    };
    const finish = (error) => {
      if (isOver) return;
      isOver = true;
      if (!error) return void transaction.oncomplete?.();
      transaction.error = error;
      undo.reverse().forEach((back) => back());
      later(() => transaction.onabort?.());
    };
    const ask = (work) => {
      if (isOver) fail('TransactionInactiveError');
      const request = {result: undefined};
      queue.push(() => {
        request.result = work();
        request.onsuccess?.();
      });
      return request;
    };
    const change = (rows, key, value) => {
      const had = rows.has(key);
      const before = rows.get(key);
      undo.push(() => (had ? rows.set(key, before) : rows.delete(key)));
      if (value === undefined) rows.delete(key);
      else rows.set(key, value);
    };
    transaction.objectStore = (name) => {
      const rows = stores.get(name) || fail('NotFoundError');
      return {
        get: (key) => ask(() => copy(rows.get(key))),
        getAll: () => ask(() => [...rows.values()].map(copy)),
        put(value, key) {
          const own = copy(value);
          return ask(() => {
            if (fake.refuses?.(own)) finish(new DOMException('simulated', 'QuotaExceededError'));
            else change(rows, key, own);
          });
        },
        delete: (key) => ask(() => change(rows, key)),
      };
    };
    const run = () => {
      if (isOver) return;
      if (fake.dbGate && mode === 'readwrite') return void fake.dbGate.then(run);
      if (fake.dbError && mode === 'readwrite')
        return void finish(new DOMException('simulated', fake.dbError));
      const next = queue.shift();
      if (!next) return void finish();
      next();
      later(run);
    };
    later(run);
    return transaction;
  }

  function openDatabase(name, version) {
    const request = {result: null, error: null};
    fake.versions = {...fake.versions, [name]: version};
    later(() => {
      if (isDbBlocked) {
        request.error = new DOMException('simulated', 'InvalidStateError');
        return void request.onerror?.();
      }
      const isNew = !databases.has(name);
      if (isNew) databases.set(name, new Map());
      const stores = databases.get(name);
      request.result = {
        createObjectStore: (store) => stores.set(store, new Map()),
        transaction: (names, mode = 'readonly') => openTransaction(stores, mode),
        close() {},
      };
      if (isNew) request.onupgradeneeded?.();
      request.onsuccess?.();
    });
    return request;
  }
  Object.defineProperty(window, 'indexedDB', {value: {open: openDatabase}});
  if (seed && !kept) new Function('databases', `(${seed})(databases)`)(databases);

  fake.keep = () => {
    const stores = [...databases].map(([name, one]) => [
      name,
      [...one].map(([store, rows]) => [
        store,
        [...rows].map(([key, value]) => [key, JSON.stringify(value, pack)]),
      ]),
    ]);
    const all = {clock: fake.clock, files: [...fake.files], databases: stores};
    window.name = `fake:${JSON.stringify(all)}`;
  };
}

/**
 * The value for `prepare` of `open` in session.js.
 * @param {{hasPickers?: boolean, isDbBlocked?: boolean, seed?: (databases: Map) => void}} [options] `seed` runs in the
 *   page and fills the databases before the first start
 */
function fakeStorage({hasPickers = true, isDbBlocked = false, seed = null} = {}) {
  const options = JSON.stringify({hasPickers, isDbBlocked, seed: seed && String(seed)});
  return {content: `(${install})(${options});`};
}

module.exports = {fakeStorage};
