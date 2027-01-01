/* ================= Series of placed objects: independent copies, linked instances, versions ================= */
// A component has the parts of a series; each instance names it with a version. A change of the series makes a new version,
// and only the instances that a person has chosen go over to it: the others keep the one they have.

const instancesOf = (id) => active.placed.filter(({component}) => component === id);
const placedRefs = (records) => records.map((record) => ({list: 'placed', record}));

/** Takes the fields away that a change has emptied. */
function withoutEmpty(record) {
  for (const key of Object.keys(record)) if (record[key] === undefined) delete record[key];
  return record;
}
const freeStructureWord = (base, names) => {
  const word = base.slice(0, MAX_STRUCTURE_NAME - 6);
  const taken = new Set(names);
  if (!taken.has(word)) return word;
  let number = 2;
  while (taken.has(`${word} ${number}`)) number++;
  return `${word} ${number}`;
};

/** Whether some parts hold a series, at any depth. */
function usesSeries(parts, id, depth = 0) {
  return (
    depth <= MAX_NESTING &&
    parts.some(
      ({component, version}) =>
        component &&
        (component === id || usesSeries(componentParts(component, version), id, depth + 1)),
    )
  );
}

/** The parts of an object with the values of its own written into them. @returns {ObjectPart[]} */
function partsWithOwn(record) {
  const {component, version, overrides = {}} = record;
  const parts = component ? componentParts(component, version) : record.parts;
  if (!parts) return partsOfPlaced(record).map((part) => ({...part, id: newStructureId()}));
  return parts
    .filter(({id}) => !overrides[id]?.isHidden)
    .map((part) => {
      const {size, colour} = overrides[part.id] || {};
      return {...structuredClone(part), ...(size && {size: [...size]}), ...(colour && {colour})};
    });
}

/** Old versions that nobody has any more go away. */
function dropUnusedVersions() {
  const used = new Set();
  const note = (one) => one.component && used.add(`${one.component} ${one.version}`);
  active.placed.forEach(note);
  active.arrays.forEach(({sample}) => note(sample));
  for (const {parts, past} of active.components)
    for (const list of [parts, ...past.map((old) => old.parts)]) list.forEach(note);
  for (const component of active.components)
    component.past = component.past.filter(({version}) => used.has(`${component.id} ${version}`));
}

/* ---------- copies ---------- */

/** Where a copy stands: beside its original, to the right of it. */
function besideOf(record) {
  const [width] = sizeOfPlaced(record);
  const [cos, sin] = turnOf(record.turn);
  const way = (width + 2) / mppNow();
  const edge = N - POI_EDGE;
  return {
    x: roundPlace(clamp(record.x + cos * way, 0, edge)),
    y: roundPlace(clamp(record.y + sin * way, 0, edge)),
  };
}
/** A record like another one, with an id and a name of its own and without its array and its cuts. */
function newLike(record, change) {
  const copy = {...structuredClone(record), id: newStructureId(), ...change};
  for (const field of ['uid', 'array', 'slot', 'isOwnPlace', 'cuts']) delete copy[field];
  copy.name = freePlacedName(tr(placedKind(copy)));
  return withoutEmpty(copy);
}
/** @param {Ref[]} refs @param {(record: PlacedObject) => object} copyOf */
function addCopies(refs, copyOf, done) {
  const records = presentRefs(refs)
    .filter(({list}) => list === 'placed')
    .map(({record}) => record);
  if (!records.length || !mayEdit() || !mayAddTo('placed') || !hasRoomForPlaced(records.length))
    return;
  pushUndo();
  const copies = records.map((record) => {
    const copy = copyOf(record);
    active.placed.push(copy);
    return copy;
  });
  putSelection(placedRefs(copies));
  placedChanged();
  toast(`${tr(done)}: ${copies.length}`);
}
const copyRefs = (refs) =>
  addCopies(
    refs,
    (record) => newLike(record, {...bakedSeries(record), ...besideOf(record)}),
    'Независимых копий',
  );

/** Makes a series of an object that has none. Inside a step. @returns {ObjectComponent} */
function makeSeriesOf(record) {
  const parts = partsWithOwn(record);
  const component = {
    id: newStructureId(),
    name: freeStructureWord(
      record.name,
      active.components.map(({name}) => name),
    ),
    ...{version: 1, parts, past: []},
  };
  active.components.push(component);
  toSeries(record, component);
  return component;
}
function toSeries(record, {id, version}) {
  for (const field of ['model', 'size', 'colour', 'parts', 'overrides']) delete record[field];
  Object.assign(record, {component: id, version});
}
function linkRefs(refs) {
  const placed = refs.filter(({list, record}) => list === 'placed' && !record.component);
  if (placed.length && !mayChangeRefs(placed)) return;
  if (active.components.length + placed.length > MAX_COMPONENTS) {
    showBlock(null, {reason: ID_LISTS.components.over});
    return;
  }
  addCopies(
    refs,
    (record) => {
      if (!record.component) makeSeriesOf(record);
      return newLike(record, besideOf(record));
    },
    'Связанных экземпляров',
  );
}
/** «Отсоединить»: the object keeps its look and does not follow the series any more. */
function detachRefs(refs) {
  const linked = refs.filter(({record}) => record.component);
  changePlaced(
    linked,
    'Отсоединить',
    (record) => withoutEmpty(Object.assign(record, bakedSeries(record))),
    'Отсоединено',
  );
}

/* ---------- several objects as one ---------- */

/** The parts that an object would give to another one. @param {PlacedObject} main */
function partsSeenFrom(main, record) {
  const toMain = objectOfCells(main);
  const [x, z] = toMain([record.x, record.y]);
  const y = (baseOfPlaced(record) - baseOfPlaced(main)) / main.scale;
  const share = record.scale / main.scale;
  const turn = (main.isMirrored ? -1 : 1) * (record.turn - main.turn);
  const isPlain = share === 1 && !record.isMirrored && !main.isMirrored && !record.overrides;
  if (record.component && isPlain) {
    const {component, version} = record;
    return [{id: newStructureId(), component, version, x, y, z, turn}];
  }
  const side = !!record.isMirrored === !!main.isMirrored ? 1 : -1;
  const way = turnOf(turn);
  return partsOfPlaced(record).map((part) => {
    const at = turnedPoint([part.x * share * side, part.z * share], way);
    return {
      ...{...part, id: newStructureId(), x: x + at[0], z: z + at[1], y: y + part.y * share},
      ...{size: part.size.map((v) => v * share), turn: turn + part.turn * side},
    };
  });
}
const areGoodParts = (parts) => {
  if (areObjectParts(parts)) return true;
  showBlock(null, {reason: `В одном объекте помещается частей: ${MAX_PARTS}`});
  return false;
};
/** One object of several. */
function assembleRefs(refs) {
  const placed = refs.filter(({list}) => list === 'placed');
  if (placed.length < 2 || !mayEdit() || !mayChangeRefs(placed)) return;
  const [{record: main}] = placed;
  const parts = placed.flatMap(({record}) => partsSeenFrom(main, record));
  if (!areGoodParts(parts)) return;
  pushUndo();
  const whole = {...newLike(main, {}), parts};
  for (const field of ['model', 'size', 'colour', 'component', 'version', 'overrides', 'openings'])
    delete whole[field];
  dropRecords(placed);
  active.placed.push(whole);
  dropPlacedLinks();
  putSelection(placedRefs([whole]));
  placedChanged();
}
/** Adds the other selected objects to the series of the one that is an instance. */
function addToSeries(refs) {
  const placed = refs.filter(({list}) => list === 'placed');
  const main = placed.find(({record}) => record.component);
  const others = placed.filter((ref) => ref !== main);
  if (!main || !others.length) return;
  const added = others.flatMap(({record}) => partsSeenFrom(main.record, record));
  if (usesSeries(added, main.record.component)) {
    showBlock(null, {
      reason: 'Серия не может содержать саму себя: уберите из выделения её экземпляры',
    });
    return;
  }
  const parts = [...partsWithOwn(main.record), ...added];
  if (!areGoodParts(parts) || !mayEdit() || !mayChangeRefs(placed)) return;
  const chosen = instancesOf(main.record.component).filter(
    (record) => !isRecordLocked('placed', record),
  );
  pushUndo();
  dropRecords(others);
  dropPlacedLinks();
  putNewVersion(main.record, parts, chosen);
  putSelection([main]);
  placedChanged();
}

/* ---------- a change of the series ---------- */

/** A new version of a series; the chosen instances go over to it. Inside a step. */
function putNewVersion(source, parts, chosen) {
  const component = componentById(source.component);
  component.past.push({version: component.version, parts: component.parts});
  component.version = Math.max(...component.past.map(({version}) => version)) + 1;
  component.parts = parts;
  const ids = new Set(parts.map(({id}) => id));
  for (const record of chosen) {
    record.version = component.version;
    const own = Object.entries(record.overrides || {}).filter(([id]) => ids.has(id));
    if (record === source || !own.length) delete record.overrides;
    else record.overrides = Object.fromEntries(own);
  }
  dropUnusedVersions();
}
/**
 * @param {PlacedObject} source an instance with the wanted look @param {PlacedObject[]} chosen that take it over
 * @param {boolean} isVariant a series of its own instead of a new version
 */
function changeSeries(source, chosen, isVariant) {
  const refs = placedRefs(chosen);
  if (!chosen.length || !mayEdit() || !mayChangeRefs(refs)) return;
  const component = componentById(source.component);
  const parts = partsWithOwn(source);
  if (!areGoodParts(parts)) return;
  if (
    isVariant
      ? active.components.length >= MAX_COMPONENTS
      : component.past.length >= MAX_PAST_VERSIONS
  ) {
    showBlock(null, {
      reason: isVariant
        ? ID_LISTS.components.over
        : 'У серии слишком много старых версий. Переведите на новую те экземпляры, что остались на старых',
    });
    return;
  }
  pushUndo();
  if (isVariant) {
    const names = active.components.map(({name}) => name);
    const name = freeStructureWord(`${component.name}, ${tr('вариант')}`, names);
    const variant = {id: newStructureId(), name, version: 1, parts, past: []};
    active.components.push(variant);
    for (const record of chosen) toSeries(record, variant);
    dropUnusedVersions();
  } else putNewVersion(source, parts, chosen);
  placedChanged();
  toast(
    `${tr(isVariant ? 'Новый вариант серии получили' : 'Серия изменена, экземпляров')}: ${chosen.length}`,
  );
}

/* ---------- which of them are shown in another way ---------- */

/** @type {?{id: string, mode: ''|'dim'|'isolate'}} while «Связанные» is open; the map itself does not change */
let seriesSight = null;
/** @returns {''|'kin'|'pale'|'gone'} how an object looks now */
function placedTone({component}) {
  if (!seriesSight) return '';
  if (component === seriesSight.id) return 'kin';
  return {dim: 'pale', isolate: 'gone'}[seriesSight.mode] || '';
}
function setSeriesSight(sight) {
  if (JSON.stringify(sight) === JSON.stringify(seriesSight)) return;
  seriesSight = sight;
  needsDraw = true;
  followPlaced3D();
  sceneNames.revision = -1; // objects that go take their names along
}
/** Nothing is selected any more: what was shown for it goes. */
function leaveObjectWork() {
  objectPreview = null;
  setSeriesSight(null);
}
