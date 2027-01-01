/* ================= Versions: the whole project under a name ================= */
// A version is never removed by a limit. Its map lies in the second database; the project itself carries only the list.
// In a project file a version is what differs from the saved state.
const MAX_VERSIONS = 100;
const MAX_VERSION_NAME = 60;
const MAX_PICTURE_TEXT = 200000;
const VERSION_ID = /^[a-z0-9-]{1,40}$/;
const WEEK_MS = 7 * DAY_MS;

/**
 * @typedef {object} VersionAbout
 * @property {string} id
 * @property {string} name
 * @property {number} at
 * @property {boolean} isAuto made before returning to another version
 * @property {string} picture
 * @property {number} N
 * @property {number} regions
 * @property {number} size bytes
 * @property {VersionSource} [source] only while the browser has not stored it
 *
 * @typedef {{data?: VersionData, raw?: object, bases?: object[]}} VersionSource the map, or how a file has it with the
 *   ground that it differs from
 * @typedef {{open: string, docs: object[]}} VersionData the documents with heights in half metres, the world first
 */

const versionList = () => projectState().versions;
const versionBytes = ({docs: list}) =>
  list.reduce((sum, doc) => sum + doc.elev.byteLength + doc.biome.length + terrainBytes(doc), 0);

/* ---------- taking and storing ---------- */

function takeVersion(name, isAuto) {
  saveActive();
  const {name: title, N: size, regions, picture} = aboutProject();
  const data = {
    open: active.id,
    docs: projectDocs().map((doc) => {
      const fields = structuredClone({...plainDoc(doc), elev: null, biome: null});
      const ground = groundToSave(doc);
      return {
        ...{...fields, elev: halvesOf(ground.elev), biome: ground.biome.slice()},
        terrainTiles: tilesToSave(doc),
      };
    }),
  };
  return {
    ...{id: newStorageId(), name: name || title, at: Date.now(), isAuto, picture, N: size, regions},
    size: versionBytes(data),
    source: {data},
  };
}

/**
 * Moves the map of a version into the browser.
 * @returns {Promise<'stored'|'memory'|'damaged'>} «memory»: the browser has refused, and it stays with the page
 */
async function storeVersion(version) {
  const {id, at, size, source} = version;
  let data = null;
  try {
    const known = await readStored('versions', id);
    if (known?.at !== at) {
      data = sourceData(source);
      if (!data) return 'damaged';
      // a file may bring another version under an id that is here already
      const ownId = known ? newStorageId() : id;
      const about = {id: ownId, at, size, storedAt: Date.now()};
      await withRoom(() => putWithData('versions', about, data));
      version.id = ownId;
    }
    delete version.source;
    return 'stored';
  } catch {
    return 'memory'; // the caller says that the version lives as long as the page
  }
}

/** @returns {?VersionData} of a version that the browser does not hold; null when a file has brought a damaged one */
function sourceData({data, raw, bases}) {
  if (data) return data;
  try {
    return readVersionData(raw, bases);
  } catch (error) {
    console.warn(error);
    return null;
  }
}
const loadVersion = ({id, source}) => (source ? sourceData(source) : readStored('data', id));

/** The list for a record of the browser: the maps lie apart. */
const versionAbouts = () => versionList().map(({source, ...about}) => about);

/** @type {?Promise<?VersionAbout>} a version that is being made: leaving the project waits for it */
let versionRun = null;

/** @returns {Promise<?VersionAbout>} null when there are too many */
async function createVersion(name, isAuto = false) {
  if (versionList().length >= MAX_VERSIONS) {
    toast(`Версий уже ${MAX_VERSIONS}. Удалите лишние.`);
    return null;
  }
  const run = addVersion(takeVersion(name, isAuto));
  versionRun = run;
  try {
    return await run;
  } finally {
    if (versionRun === run) versionRun = null;
  }
}
async function addVersion(version) {
  const {world} = docs;
  const how = await storeVersion(version);
  if (docs.world !== world) return null; // another project is open by now
  versionList().push(version);
  scheduleSave(false);
  if (how !== 'stored')
    toast('Браузер не дал сохранить версию. Она есть, пока открыта страница: сохраните проект');
  return version;
}

/* ---------- in the text of a file ---------- */

/** What a version has instead of the saved state of the same document. */
function versionTiles({N: n, elev: heights, biome: biomes}, base) {
  const now = halvesOf(base.elev);
  const tiles = [];
  for (let index = 0; index < tilesPerSide(n) ** 2; index++) {
    const corner = tileCorner(index, n);
    const hasOwnHeights = changedCells(now, heights, n, corner);
    const hasOwnBiomes = changedCells(base.biome, biomes, n, corner);
    if (!hasOwnHeights && !hasOwnBiomes) continue;
    tiles.push([
      index,
      hasOwnHeights && b64(bytesOf(copyTile(heights, n, corner))),
      hasOwnBiomes && b64(copyTile(biomes, n, corner)),
    ]);
  }
  return tiles;
}
const sameDocOf = (list, {id, kind, N: n}) =>
  list.find((doc) => doc.id === id && doc.kind === kind && doc.N === n);

/** The ground of every document in the form of a file, for as long as the versions are compared with it. */
const takeBases = () =>
  projectDocs().map(({id, kind, N: n, elev: heights, biome: biomes}) => ({
    ...{id, kind, N: n, elev: halvesOf(heights), biome: biomes.slice()},
  }));

function versionText({id, name, at, isAuto, picture}, {open, docs: list}, bases) {
  const packed = list.map((doc) => {
    const {elev: heights, biome: biomes, terrainTiles, ...fields} = doc;
    if (terrainTiles?.size) fields.terrainTiles = packTerrainTiles(terrainTiles);
    const base = sameDocOf(bases, doc);
    if (base) return {...fields, tiles: versionTiles(doc, base)};
    return {...fields, elevation: b64(bytesOf(heights)), biomes: b64(biomes)};
  });
  return JSON.stringify({id, name, at, isAuto, picture, open, docs: packed});
}

/**
 * Takes the list of versions and the ground that they are compared with. The maps are read one after another later, and
 * each is let go before the next.
 * @returns {(limit: number) => Promise<{versions: {name: string, text: string, size: number}[], leftOut: string[]}>}
 *   `leftOut` names those that cannot be read or that all together are over the limit
 */
function takeVersionTexts() {
  const list = versionList().map((version) => [version, versionAboutOf(version)]);
  const bases = list.length ? takeBases() : [];
  return async (limit) => {
    const leftOut = [];
    let versions = [];
    let total = 0;
    for (const [version, about] of list) {
      const text = await textOfVersion(version, about, bases);
      const size = text ? byteLength(text) + 1 : 0;
      if (text) versions.push({name: about.name, text, size});
      else leftOut.push(about.name);
      total += size;
      while (total > limit) {
        const biggest = versions.reduce((a, b) => (b.size > a.size ? b : a));
        versions = versions.filter((one) => one !== biggest);
        leftOut.push(biggest.name);
        total -= biggest.size;
      }
    }
    return {versions, leftOut};
  };
}
const versionAboutOf = ({id, name, at, isAuto, picture}) => ({id, name, at, isAuto, picture});
/** @returns {Promise<string>} empty when the map cannot be read: the file is then written without it, after a question */
async function textOfVersion(version, about, bases) {
  try {
    const data = await loadVersion(version);
    return data?.docs ? versionText(about, data, bases) : '';
  } catch {
    return '';
  }
}

/* ---------- reading ---------- */

function readVersionAbout(raw) {
  const {id, name, at, isAuto, picture, N: size, regions, size: bytes} = asObject(raw);
  const isGood =
    typeof id === 'string' && VERSION_ID.test(id) && typeof name === 'string' && !!name.trim();
  if (!isGood || !Number.isFinite(at)) return null;
  const hasPicture = isShortText(picture, MAX_PICTURE_TEXT) && picture.startsWith('data:image/');
  return {
    ...{id, name: name.trim().slice(0, MAX_VERSION_NAME), at, isAuto: isAuto === true},
    picture: hasPicture ? picture : '',
    N: isId(size) ? size : 0,
    regions: isId(regions) ? regions : 0,
    size: isId(bytes) ? bytes : 0,
  };
}
/** The list of a record of the browser. */
function readVersionList(raw) {
  const list = Array.isArray(raw) ? raw.slice(0, MAX_VERSIONS).map(readVersionAbout) : [];
  const ids = new Set();
  return list.filter((about) => about && !ids.has(about.id) && ids.add(about.id));
}

const isGridGood = (n) => isId(n) && n >= 64 && n <= 4096;
const packedLength = (bytes) => 4 * Math.ceil(bytes / 3); // of base64

/** Checks what can be checked without unpacking the maps, and counts what they take. */
function measureVersion(raw, bases, budget) {
  mustBe(Array.isArray(raw.docs) && raw.docs[0]?.kind === 'world', 'the documents of a version');
  const take = (text, bytes) => {
    mustBe(
      typeof text === 'string' && text.length === packedLength(bytes),
      'the ground of a version',
    );
    spend(budget, text.length);
  };
  let size = 0;
  for (const doc of raw.docs) {
    const {N: n, tiles, elevation, biomes, terrainTiles} = asObject(doc);
    mustBe(isGridGood(n), 'the grid of a version');
    for (const [, , text] of Array.isArray(terrainTiles) ? terrainTiles : []) {
      spend(budget, text?.length || 0);
      size += TILE_CELLS * 2;
    }
    size += n * n * 3;
    if (!tiles) {
      take(elevation, n * n * 2);
      take(biomes, n * n);
      continue;
    }
    mustBe(!!sameDocOf(bases, doc) && Array.isArray(tiles), 'the ground of a version');
    for (const tile of tiles) {
      const [index, heights, kinds] = Array.isArray(tile) ? tile : [];
      mustBe(isId(index) && index < tilesPerSide(n) ** 2, 'a tile of a version');
      if (heights) take(heights, TILE_CELLS * 2);
      if (kinds) take(kinds, TILE_CELLS);
    }
  }
  return {N: raw.docs[0].N, regions: raw.docs.length - 1, size};
}

function readVersionDoc(raw, bases) {
  const free = {left: Infinity}; // counted by `measureVersion`
  const {tiles, elevation, biomes: rawBiomes, ...fields} = raw;
  const {N: n} = fields;
  if (!tiles) {
    const heights = readHalves(elevation, n * n, free);
    return {...fields, elev: heights, biome: readBytes(rawBiomes, n * n, free)};
  }
  const base = sameDocOf(bases, fields);
  const doc = {...fields, elev: base.elev.slice(), biome: base.biome.slice()};
  for (const [index, heights, biomes] of tiles) {
    const corner = tileCorner(index, n);
    if (heights) swapTile(doc.elev, n, corner, readHalves(heights, TILE_CELLS, free));
    if (biomes) swapTile(doc.biome, n, corner, readBytes(biomes, TILE_CELLS, free));
  }
  return doc;
}
/** @returns {VersionData} throws when the version cannot be opened */
function readVersionData(raw, bases) {
  const data = {open: String(raw.open), docs: raw.docs.map((doc) => readVersionDoc(doc, bases))};
  mustBe(!!versionProject(data), 'the maps of a version');
  return data;
}

/**
 * The versions of a file. They stay as they are written, together with the ground they differ from, until the browser
 * takes them one after another: unpacked all at once they could fill the memory.
 */
function installFileVersions(raw, {state, budget, problems}) {
  if (!Array.isArray(raw) || !raw.length) return;
  const bases = takeBases();
  const damaged = [];
  raw.slice(0, MAX_VERSIONS).forEach((rawVersion, k) => {
    const about = readVersionAbout(rawVersion);
    const own = {...budget};
    try {
      mustBe(!!about, 'a version');
      const shape = measureVersion(rawVersion, bases, own);
      Object.assign(budget, own);
      state.versions.push({...about, ...shape, source: {raw: rawVersion, bases}});
    } catch (error) {
      console.warn(error);
      damaged.push(about?.name || `№ ${k + 1}`);
    }
  });
  if (raw.length > MAX_VERSIONS)
    problems.push(`Версий в файле ${raw.length}: открыты первые ${MAX_VERSIONS}.`);
  if (damaged.length) problems.push(damagedText(damaged));
  storeVersionsOf(state);
}
const damagedText = (names) =>
  `Не прочитались версии: ${names.map((name) => `«${name}»`).join(', ')}. Сама карта цела.`;

/** @type {WeakMap<object, Promise<void>>} the versions of a project are stored by one run at a time */
const versionStores = new WeakMap();
/** One after another; a refusal leaves the map in the memory, from where a save takes it as well. */
async function storeVersionsOf(state) {
  while (versionStores.has(state)) await versionStores.get(state);
  if (state.versions.every(({source}) => !source)) return;
  const run = storeEachVersion(state);
  versionStores.set(state, run);
  await run;
  versionStores.delete(state);
}
async function storeEachVersion(state) {
  const damaged = [];
  for (const version of [...state.versions]) {
    if (!version.source || (await storeVersion(version)) !== 'damaged') continue;
    state.versions = state.versions.filter((one) => one !== version);
    damaged.push(version.name);
  }
  if (!damaged.length || projectState() !== state) return;
  toast(damagedText(damaged));
  renderVersions();
}

/** @returns {?object} a version as a project of its own: nothing in it belongs to the stored data */
function versionProject({open, docs: list}) {
  const [world, ...regions] = list.map(({elev: halves, biome: biomes, ...fields}) => {
    const own = structuredClone(fields);
    const heights = Float32Array.from(halves, (half) => half / 2);
    const doc = readStoredDoc({...own, elev: heights, biome: biomes.slice()}, fields.kind);
    if (doc) normalizeArtwork(doc);
    return doc;
  });
  if (world?.kind !== 'world' || regions.some((doc) => doc?.kind !== 'region')) return null;
  return {world, regions, active: regions.findIndex(({id}) => id === open), session: null};
}

/* ---------- returning ---------- */

/** What a document has besides its ground, its objects and its identity. */
const SETTING_FIELDS = [
  ...['name', 'km', 'latN', 'latS', 'seed', 'blend', 'vscale', 'manual', 'exportTarget', 'style'],
  ...['rect', 'detailAmp', 'sketch', 'ref', 'savedViews', 'mapLooks', 'isExcluded', 'link'],
  ...['terrainActive', 'operationSets', 'heightSets', ...Object.keys(NATURE_FIELDS)],
];

/** Puts a version into a document of the same grid. Heights that are the same in half metres stay exact. */
function takeVersionIn(doc, from) {
  const now = halvesOf(doc.elev);
  const wanted = halvesOf(from.elev);
  for (let i = 0; i < now.length; i++) if (now[i] !== wanted[i]) doc.elev[i] = from.elev[i];
  doc.biome.set(from.biome);
  for (const field of [...HISTORY_FIELDS, ...SETTING_FIELDS]) doc[field] = from[field];
  doc.terrainTiles = new Map(from.terrainTiles);
  composeTerrain(doc);
  forgetSketchSession(doc); // its steps belong to the sketch that has just been replaced
}

/**
 * Brings the whole project to a version. A document of the same grid gets one step, so an undo takes its ground and
 * objects back; one that is not there or has another grid is replaced.
 * @param {string} name
 * @param {{world: object, regions: object[]}} project see `versionProject`
 */
function returnProject(name, project) {
  saveActive();
  const [state, before, open] = [projectState(), projectDocs(), active];
  const place = (from) => {
    const own = sameDocOf(before, from);
    if (!own) return from;
    const of = [{text: name, isUser: true}];
    const hasStyle = own.kind === 'world';
    startStep(own, {name: 'Возврат к версии:', of, hasStyle, isOnGround: true});
    takeVersionIn(own, from);
    return own;
  };
  const change = () => {
    docs.world = place(project.world);
    projectStates.set(docs.world, state); // the place and the versions stay with the project
    docs.regions = project.regions.map(place);
  };
  const isOpenKept = [project.world, ...project.regions].some((doc) => sameDocOf([open], doc));
  if (isOpenKept) {
    changeByHistory(change, sameRecord);
    mirror(open);
    syncSketchUI(); // the version may have no sketch
    buildFields();
    resetBase();
    syncDocUI();
    syncViewCommands();
    syncViewsPanel();
  } else {
    leaveDrafts();
    change();
    activate(projectDocs().find(({id}) => id === open.id) || docs.world);
  }
  if (docs.world.style) applyStyle(docs.world.style);
  updUndo();
  scheduleSave();
}

/* ---------- maps of versions that no project names any more ---------- */

/** Every record that can still open names its versions; a map that nobody has named for a week goes. */
async function tidyVersions() {
  try {
    const stored = await listStored('versions');
    if (!stored.length || ownStamp === UNREAD) return;
    const current = await idbGet('current');
    const records = [current, ...((await idbGet('kept-index')) || [])];
    const named = new Set(versionList().map(({id}) => id));
    records.push(...(await listStored('copies')));
    for (const record of records)
      for (const one of record?.versions || []) named.add(one.id ?? one); // a list of ids, or of versions
    const isLeft = ({id, storedAt}) => !named.has(id) && Date.now() - storedAt > WEEK_MS;
    const ids = stored.filter(isLeft).map(({id}) => id);
    if (ids.length) await removeStored('versions', ids);
  } catch {
    // nothing is removed when a list cannot be read
  }
}
