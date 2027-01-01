/* ================= Link of a region with the world: what both were like when they were linked last ================= */
// The link is a field of the region and no step of the history. It holds plain data: the ground of both maps on the grid
// of the world, and for every object a short print of each of its fields. Two such states tell later which side changed.

const MAX_LINKED_OBJECTS = 50000;
const MAX_PRINT = 80; // characters: a longer value is known by its length and its hash
const MAX_FIELD_NAME = 40;
const MAX_PRINTED_FIELDS = 60;

/**
 * @typedef {Record<string, string>} Prints field of a record → its value in short
 * @typedef {{uid: string, was: Prints}} LinkedSide a record as it was; the uid names it in its own document
 * @typedef {{list: string, world: ?LinkedSide, region: ?LinkedSide}} LinkedObject null: it was not on that map
 *
 * @typedef {object} RegionLink never changed in place, so copies of a project may share it
 * @property {string[]} kinds of LINK_KINDS; the others stay local
 * @property {RegionGrid} grid
 * @property {?{world: string, region: string}} heights half metres, Int16, base64; null when they are local
 * @property {?{world: string, region: string}} biomes one byte for a cell, base64
 * @property {LinkedObject[]} objects
 */

/* ---------- prints ---------- */

/** Two 32-bit mixes of a text: enough to notice a change, and nothing is ever read back from it. */
function textHash(text) {
  let [one, two] = [0xdeadbeef, 0x41c6ce57];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    one = Math.imul(one ^ code, 2654435761);
    two = Math.imul(two ^ code, 1597334677);
  }
  return [one, two].map((half) => (half >>> 0).toString(36)).join('');
}
const printOf = (value) => {
  const text = JSON.stringify(value);
  return text.length <= MAX_PRINT ? text : `#${text.length}:${textHash(text)}`;
};
/** @returns {Prints} of everything that makes the object, see `objectFields` */
const printsOf = (record) =>
  Object.fromEntries(
    Object.entries(objectFields(record))
      .filter(([, value]) => value !== undefined)
      .map(([field, value]) => [field, printOf(value)]),
  );
/** @returns {string[]} fields whose values are not what they were */
const changedPrints = (now, was) =>
  [...new Set([...Object.keys(now), ...Object.keys(was)])].filter(
    (field) => now[field] !== was[field],
  );

/* ---------- reading ---------- */

/** @type {WeakSet<object>} regions whose link was damaged: the person is told once when the project opens */
const lostLinks = new WeakSet();

function readLinkGrid(raw) {
  const {x, y, cols, rows, step} = asObject(raw);
  const isGood =
    [x, y].every(isId) && [cols, rows, step].every((count) => isId(count) && count > 0);
  mustBe(isGood && Math.max(cols, rows) * step <= 4096, 'the grid of a link');
  return {x, y, cols, rows, step};
}
/** The texts stay as they are; unpacking them once shows that they can be used. */
function readLinkGround(raw, bytes) {
  const {world, region} = asObject(raw);
  for (const text of [world, region]) {
    mustBe(typeof text === 'string', 'the ground of a link');
    readBytes(text, bytes, {left: Infinity}); // no more than the file itself holds
  }
  return {world, region};
}
function readLinkedSide(raw) {
  if (raw === null || raw === undefined) return null;
  const {uid, was} = asObject(raw);
  const fields = Object.entries(asObject(was));
  const isGood =
    isStructureId(uid) &&
    fields.length <= MAX_PRINTED_FIELDS &&
    fields.every(
      ([field, print]) => isShortText(field, MAX_FIELD_NAME) && isShortText(print, MAX_PRINT),
    );
  mustBe(isGood, 'an object of a link');
  return {uid, was: Object.fromEntries(fields)};
}
function readLinkedObjects(raw) {
  mustBe(Array.isArray(raw) && raw.length <= MAX_LINKED_OBJECTS, 'the objects of a link');
  const known = {world: new Set(), region: new Set()};
  return raw.map((entry) => {
    const {list} = asObject(entry);
    const sides = {world: readLinkedSide(entry.world), region: readLinkedSide(entry.region)};
    mustBe(ARRANGED_LISTS.includes(list) && !!(sides.world || sides.region), 'a linked object');
    for (const [side, ids] of Object.entries(known)) {
      const uid = sides[side]?.uid;
      mustBe(!uid || !ids.has(uid), 'an object that is linked twice');
      if (uid) ids.add(uid);
    }
    return {list, ...sides};
  });
}
/** @returns {RegionLink} @throws {Error} when any part of it is damaged: a half of a link would mislead */
function readRegionLink(raw) {
  const {kinds: names, grid: rawGrid, heights, biomes, objects} = asObject(raw);
  const isKnown = Array.isArray(names) && names.every((kind) => LINK_KINDS.includes(kind));
  mustBe(isKnown && names.length > 0, 'the kinds of a link');
  const kinds = LINK_KINDS.filter((kind) => names.includes(kind));
  const grid = readLinkGrid(rawGrid);
  const cells = grid.cols * grid.rows;
  return {
    ...{kinds, grid},
    heights: kinds.includes('heights') ? readLinkGround(heights, cells * 2) : null,
    biomes: kinds.includes('biomes') ? readLinkGround(biomes, cells) : null,
    objects: readLinkedObjects(objects),
  };
}
/** Checks the link of a document that is being opened. Without it the region is an independent map, as before linking. */
function cleanLink(doc) {
  const raw = doc.link ?? null;
  doc.link = null;
  if (!raw) return doc;
  try {
    mustBe(doc.kind === 'region', 'the map of a link');
    doc.link = readRegionLink(raw);
  } catch (error) {
    console.warn(error);
    lostLinks.add(doc);
  }
  return doc;
}
/** @returns {string} a text for the person, empty when every link was good */
function lostLinksText(regions = docs.regions) {
  const names = regions.filter((region) => lostLinks.has(region)).map(docName);
  if (!names.length) return '';
  const all = names.map((name) => `«${name}»`).join(', ');
  return `Связь с миром повреждена и пропущена: ${all}. Сами карты целы`;
}

/** Whether the states of a link lie on the same cells as now: a finer world or another frame has others. */
const isLinkFitting = ({grid}, now) =>
  !!now && ['x', 'y', 'cols', 'rows', 'step'].every((key) => grid[key] === now[key]);

/* ---------- what has changed in the ground ---------- */

/** What has become of a cell or an object since the two maps were linked last. */
const LINK_STATES = {same: 0, world: 1, region: 2, conflict: 3, agreed: 4};
const MAX_CONFLICT_SPOTS = 12; // rows: with more places the smallest ones share the last row and its answer

/** @returns {{world: Int16Array|Uint8Array, region: Int16Array|Uint8Array}} */
function unpackLinkGround(kind, {world, region}) {
  return Object.fromEntries(
    Object.entries({world, region}).map(([side, text]) => {
      const bytes = unb64(text);
      return [side, kind === 'heights' ? new Int16Array(bytes.buffer) : bytes];
    }),
  );
}

/** @returns {(cell: number) => number} one of LINK_STATES */
function heightState({world, region}, was) {
  return (cell) => {
    const [ours, theirs] = [
      world.heights[cell] - was.world[cell] / 2,
      region.heights[cell] - was.region[cell] / 2,
    ];
    const isWorld = Math.abs(ours) > HEIGHT_TOLERANCE;
    const isRegion = Math.abs(theirs) > HEIGHT_TOLERANCE;
    if (!isWorld || !isRegion)
      return isWorld ? LINK_STATES.world : isRegion ? LINK_STATES.region : LINK_STATES.same;
    return Math.abs(ours - theirs) <= HEIGHT_TOLERANCE ? LINK_STATES.agreed : LINK_STATES.conflict;
  };
}
/** Whether a biome has become another one. Water on either side of time belongs to the heights and the lakes. */
const isOtherBiome = (now, before) => !!now && !!before && now !== before;
function biomeState({world, region}, was) {
  return (cell) => {
    const [ours, theirs] = [world.biomes[cell], region.biomes[cell]];
    const isWorld = isOtherBiome(ours, was.world[cell]);
    const isRegion = isOtherBiome(theirs, was.region[cell]);
    if (!isWorld || !isRegion)
      return isWorld ? LINK_STATES.world : isRegion ? LINK_STATES.region : LINK_STATES.same;
    return ours === theirs ? LINK_STATES.agreed : LINK_STATES.conflict;
  };
}

/**
 * Cells of a conflict that touch each other are one place.
 * @returns {{cells: number[], places: number}[]} the largest first; the last one may hold several places
 */
function conflictSpots(states, {cols, rows}) {
  const isTaken = new Uint8Array(states.length);
  const spots = [];
  for (let start = 0; start < states.length; start++) {
    if (states[start] !== LINK_STATES.conflict || isTaken[start]) continue;
    const spot = [start];
    isTaken[start] = 1;
    for (let k = 0; k < spot.length; k++) {
      const [col, row] = [spot[k] % cols, Math.floor(spot[k] / cols)];
      for (let y = Math.max(0, row - 1); y <= Math.min(rows - 1, row + 1); y++)
        for (let x = Math.max(0, col - 1); x <= Math.min(cols - 1, col + 1); x++) {
          const cell = y * cols + x;
          if (states[cell] !== LINK_STATES.conflict || isTaken[cell]) continue;
          isTaken[cell] = 1;
          spot.push(cell);
        }
    }
    spots.push(spot);
  }
  spots.sort((one, other) => other.length - one.length);
  const isGrouped = spots.length > MAX_CONFLICT_SPOTS;
  const own = isGrouped ? spots.slice(0, MAX_CONFLICT_SPOTS - 1) : spots;
  const rest = spots.slice(own.length);
  const told = own.map((cells) => ({cells, places: 1}));
  return isGrouped ? [...told, {cells: rest.flat(), places: rest.length}] : told;
}

/**
 * @typedef {object} LinkConflict
 * @property {string} id
 * @property {number} number shown in the list and on the picture
 * @property {number[]} [cells] of the ground
 * @property {number} places of the map that one answer holds for: more than one for the smallest places together
 * @property {ObjectChange} [item]
 *
 * @typedef {object} KindChanges
 * @property {string} kind
 * @property {number} world cells or objects that only the world has changed
 * @property {number} region
 * @property {number} agreed changed on both maps to the same: there is nothing to carry over
 * @property {Uint8Array} [states] of LINK_STATES for each cell
 * @property {object} [was] the ground of the link, unpacked
 * @property {ObjectChange[]} [items]
 * @property {LinkConflict[]} conflicts
 */

/** @returns {KindChanges} */
function groundChanges(kind, {grid, ground}, link) {
  const was = unpackLinkGround(kind, link[kind]);
  const stateAt = (kind === 'heights' ? heightState : biomeState)(ground, was);
  const states = new Uint8Array(grid.cols * grid.rows);
  const counts = [0, 0, 0, 0, 0];
  for (let cell = 0; cell < states.length; cell++) counts[(states[cell] = stateAt(cell))]++;
  const [, world, region, disputed, agreed] = counts;
  const conflicts = disputed ? conflictSpots(states, grid) : [];
  return {kind, states, was, world, region, agreed, conflicts};
}

/* ---------- what has changed in the objects ---------- */

/**
 * @typedef {object} ObjectChange
 * @property {string} list @property {string} kind
 * @property {?LinkedObject} entry null for an object that is newer than the link
 * @property {?object} world the record now @property {?object} region
 * @property {{world: string[], region: string[]}} fields that each side has changed; empty also when it came or went
 * @property {number} state of LINK_STATES
 */

/**
 * Finds the records of a link in one document: by the uid, or by all the prints when an undo has taken the uid away.
 * @param {'world'|'region'} side
 * @returns {{found: Map<LinkedObject, object>, free: Map<string, Set<object>>}} `free`: records that nobody has named
 */
function findLinked(doc, side, entries) {
  const free = new Map(ARRANGED_LISTS.map((list) => [list, new Set(doc[list])]));
  const byUid = new Map(
    ARRANGED_LISTS.flatMap((list) =>
      doc[list].filter(({uid}) => uid).map((record) => [`${list}:${record.uid}`, record]),
    ),
  );
  const found = new Map();
  const take = (entry, record) => {
    found.set(entry, record);
    free.get(entry.list).delete(record);
  };
  const missing = entries.filter((entry) => {
    const record = entry[side] && byUid.get(`${entry.list}:${entry[side].uid}`);
    if (record) take(entry, record);
    return entry[side] && !record;
  });
  if (!missing.length) return {found, free};
  const keyOf = (list, prints) => `${list}:${JSON.stringify(Object.entries(prints).sort())}`;
  const byPrints = new Map(
    [...free].flatMap(([list, records]) =>
      [...records].map((record) => [keyOf(list, printsOf(record)), record]),
    ),
  );
  for (const entry of missing) {
    const key = keyOf(entry.list, entry[side].was);
    const record = byPrints.get(key);
    if (!record) continue;
    take(entry, record);
    byPrints.delete(key);
  }
  return {found, free};
}

/**
 * Pairs what the link does not name: new objects of both maps, and those whose uid an undo has taken away together
 * with an edit.
 * @returns {{entry: ?LinkedObject, list: string, world: ?object, region: ?object}[]}
 */
function pairUnnamed(list, {world, region}, ours, theirs, named) {
  const {toWorld} = frameMoves(region);
  // an object that the link knows from one map only has nobody to look for: a newer one over there is another object
  const isHalf = ([entry, pair], side, other) => pair[side] && !pair[other] && entry[other];
  const half = (side, other) =>
    named.filter((one) => isHalf(one, side, other)).map(([entry, pair]) => [pair[side], entry]);
  const [worldHalves, regionHalves] = [
    new Map(half('world', 'region')),
    new Map(half('region', 'world')),
  ];
  const isHere = (record) => isInRegionFrame(list, record, region.rect);
  const lonelyWorld = [...[...ours].filter(isHere), ...worldHalves.keys()];
  const lonelyRegion = [...theirs, ...regionHalves.keys()].map((record) => ({
    record,
    moved: movedRecord(record, toWorld),
  }));
  const pairs = pairObjects(list, lonelyWorld, lonelyRegion);
  const result = [];
  const isDone = new Set();
  for (const pair of pairs) {
    const [one, other] = [worldHalves.get(pair.world), regionHalves.get(pair.region)];
    if (one && other) continue; // two objects of the link stay two
    const entry = one || other || null;
    if (entry && !(pair.world && pair.region)) continue;
    result.push({entry, list, world: pair.world, region: pair.region});
    isDone.add(pair.world);
  }
  for (const record of lonelyWorld)
    if (!isDone.has(record) && !worldHalves.has(record))
      result.push({entry: null, list, world: record, region: null});
  return result;
}

/** What one side has done with an object. @returns {{isChanged: boolean, fields: string[]}} */
function sideChange(record, was) {
  if (!record || !was) return {isChanged: !!record !== !!was, fields: []};
  const fields = changedPrints(printsOf(record), was);
  return {isChanged: fields.length > 0, fields};
}
function objectState({entry, world, region}, toWorld) {
  if (!world && !region) return {fields: {world: [], region: []}, state: LINK_STATES.agreed};
  const [ours, theirs] = [
    sideChange(world, entry?.world?.was),
    sideChange(region, entry?.region?.was),
  ];
  const fields = {world: ours.fields, region: theirs.fields};
  if (!ours.isChanged || !theirs.isChanged) {
    const state = ours.isChanged ? 'world' : theirs.isChanged ? 'region' : 'same';
    return {fields, state: LINK_STATES[state]};
  }
  const isAgreed =
    !!world && !!region && !fieldsBetween(world, movedRecord(region, toWorld)).length;
  return {fields, state: isAgreed ? LINK_STATES.agreed : LINK_STATES.conflict};
}

/**
 * The linked kind that an object belongs to. The sign of a settlement becomes an ordinary one when either of them is moved
 * out of the other; what the link names is followed all the same, or it would be forgotten without a word.
 * @returns {?string} null for a new object of a kind that is not linked
 */
function linkedKindOf({entry, list, world, region}, maps, kinds) {
  const found = [
    world && kindOfRecord(list, world, maps.world),
    region && kindOfRecord(list, region, maps.region),
  ].filter(Boolean);
  if (!entry) return kinds.includes(found[0]) ? found[0] : null;
  const known = [...found, list, 'towns'].find((kind) => kinds.includes(kind));
  return known || null;
}

/** @returns {ObjectChange[]} every object that the link names and every newer one of the linked kinds */
function objectChanges(maps, {kinds, objects}) {
  const [ours, theirs] = [
    findLinked(maps.world, 'world', objects),
    findLinked(maps.region, 'region', objects),
  ];
  const named = new Map(
    objects.map((entry) => [
      entry,
      {world: ours.found.get(entry) || null, region: theirs.found.get(entry) || null},
    ]),
  );
  const {toWorld} = frameMoves(maps.region);
  const changes = [];
  const add = ({entry, list, world, region}) => {
    const kind = linkedKindOf({entry, list, world, region}, maps, kinds);
    if (!kind) return;
    const change = {entry, list, kind, world, region};
    changes.push({...change, ...objectState(change, toWorld)});
  };
  for (const list of ARRANGED_LISTS) {
    const own = [...named].filter(([entry]) => entry.list === list);
    const more = pairUnnamed(list, maps, ours.free.get(list), theirs.free.get(list), own);
    const isPaired = new Set(more.map(({entry}) => entry));
    for (const [entry, pair] of own) if (!isPaired.has(entry)) add({entry, list, ...pair});
    more.forEach(add);
  }
  return changes;
}

/* ---------- all of it ---------- */

/**
 * @param {{region: object, world: object, grid: RegionGrid, ground: object}} survey see `surveyRegion`
 * @param {RegionLink} link that fits the grid
 * @returns {Map<string, KindChanges>} one for each linked kind
 */
function linkChanges(survey, link) {
  const changes = new Map();
  for (const kind of LINK_GROUND)
    if (link.kinds.includes(kind)) changes.set(kind, groundChanges(kind, survey, link));
  const objects = objectChanges(survey, link);
  for (const kind of link.kinds.filter((one) => !LINK_GROUND.includes(one))) {
    const items = objects.filter((item) => item.kind === kind);
    const inState = (state) => items.filter((item) => item.state === LINK_STATES[state]);
    const [world, region] = ['world', 'region'].map((state) => inState(state).length);
    // an object that was on one map only and is gone there is forgotten: both maps did not do anything alike
    const isShared = ({entry}) => !entry || (entry.world && entry.region);
    const agreed = inState('agreed').filter(isShared).length;
    const conflicts = inState('conflict').map((item) => ({item, places: 1}));
    changes.set(kind, {kind, items, world, region, agreed, conflicts});
  }
  let number = 0;
  for (const {kind, conflicts} of changes.values())
    conflicts.forEach((conflict, k) =>
      Object.assign(conflict, {id: `${kind}-${k}`, number: ++number}),
    );
  return changes;
}

/**
 * What is left for the kinds that are not linked: an object that the link names already is told of there and only there.
 * @param {KindComparison[]} kinds @param {Map<string, KindChanges>} changes @returns {KindComparison[]}
 */
function withoutLinked(kinds, changes) {
  const items = [...changes.values()].flatMap((change) => change.items || []);
  const taken = new Set(items.flatMap(({world, region}) => [world, region]).filter(Boolean));
  return kinds.map((found) => {
    if (!found.pairs || changes.has(found.kind)) return found;
    const pairs = found.pairs.filter(({world, region}) => !taken.has(world) && !taken.has(region));
    return {...found, pairs, total: pairs.length, count: pairs.filter(isPairDifferent).length};
  });
}
