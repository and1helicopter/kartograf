/* ================= World check: one list of what may go wrong in the game ================= */
// 2D, 3D and the export dialog read the same result. Nothing is changed here. Only what makes the package useless for the
// chosen target is critical: an intersection or a flooded house never stops an export.

const ADVICE = 0;
const WARNING = 1;
const ERROR = 2;
const CRITICAL = 3;
const MASK_NUMBERS = 255; // of an 8-bit mask, 0 is «nothing»
const CHECK_BATCH = 150; // objects between two pauses

const CHECK_TYPES = {
  empty: 'Ничего не выбрано',
  territory: 'Территория не задана',
  size: 'Размер карты высот',
  heights: 'Повреждены высоты',
  many: 'Слишком много записей',
  lost: 'Серии нет в проекте',
  flooded: 'Здания в воде',
  dry: 'Озеро без воды',
  uphill: 'Русло идёт вверх',
  bridge: 'Мост через границу',
  edge: 'Объект на границе',
  complex: 'Контур не обрезать',
  style: 'Вид из стиля не найден',
  data: 'Не всё попадёт в игру',
  partial: 'Проверено не всё',
  ...TROUBLE_TYPES,
};

/**
 * @typedef {object} CheckIssue
 * @property {string} id from the type and the keys of its records: an ignored issue stays ignored
 * @property {string} type of CHECK_TYPES @property {number} severity
 * @property {TroubleSide[]} sides @property {?number[]} at in cells of the open map
 * @property {object} doc the map it is about @property {string} text
 * @property {TroubleFix} [fix] @property {number} [size] a heightmap size that the target takes
 * @property {BorderBridge} [bridge] @property {string} [decision] key of the draft that decides about it
 *
 * @typedef {object} CheckScope
 * @property {object} opt of `exportOptionsNow` @property {TerritoryState} state @property {?ExportBorder} border
 * @property {Record<string, object[]>} lists of the open map as they are packed @property {{lists: object, doc: object}[]} packed
 */

/* ---------- what is checked ---------- */

const exportedListsOf = (doc) =>
  Object.fromEntries(
    Object.keys(objectLists()).map((list) => [
      list,
      (doc[list] || []).filter((record) => !hasRecordFlag(record, 'isExcluded', doc)),
    ]),
  );
/** Every map of the archive with its records. @returns {{lists: object, doc: object}[]} */
function packedMaps(opt, state = territoryState()) {
  const ofRegions = (regions) => regions.map((doc) => ({lists: exportedListsOf(doc), doc}));
  if (state.kind === 'regions') return ofRegions(state.regions);
  if (!isPartOfWorld(state))
    return [
      {lists: packageLists(), doc: active},
      ...ofRegions(opt.regions ? exportedRegions() : []),
    ];
  const border = territoryBorder(state);
  return border
    ? [{lists: listsAtBorder(exportedLists(), border, exportDraft()), doc: active}]
    : [];
}
/** @returns {CheckScope} */
function checkScope() {
  saveActive();
  const opt = exportOptionsNow();
  const state = territoryState();
  const packed = packedMaps(opt, state);
  const lists = packed.find(({doc}) => doc === active)?.lists || null;
  return {opt, state, border: territoryBorder(state), lists, packed};
}

const makeIssue = (type, severity, text, more = {}) => ({
  ...{type, severity, text, sides: [], at: null, doc: active},
  ...more,
});
const aboutRecord = (list, record) => ({
  sides: [{list, record}],
  at: centreOfTraces(tracesOf(list, record).flat()),
});
function centreOfTraces(points) {
  if (!points.length) return null;
  const {x, y} = townBounds(points);
  return [x, y];
}

/* ---------- what stops the package ---------- */

const UNREAL_SIZES = [505, 1009, 2017]; // the sizes that the presets of the dialog have
const isUnitySize = (size) => size >= 33 && size <= 4097 && Number.isInteger(Math.log2(size - 1));
/** Whether a target can take a heightmap. Godot and the neutral set take any square. */
const isSizeTaken = (target, size) =>
  target === 'unity' ? isUnitySize(size) : target !== 'unreal' || UNREAL_SIZES.includes(size);

/** What makes the package useless for its target; the export asks for it again before it starts. @returns {CheckIssue[]} */
function criticalIssues({opt, state, packed}) {
  const hasGround = opt.engine || opt.glb || opt.mu;
  if (!hasGround && !opt.td && !opt.project)
    return [makeIssue('empty', CRITICAL, 'Отметьте хотя бы один пункт.')];
  const found = [];
  if (hasGround && state.block) found.push(makeIssue('territory', CRITICAL, state.block));
  // a package in a folder of its own always gets the size of the target, and tiles have theirs
  const hasOwnSize = opt.hires || opt.packages === 'separate';
  if (opt.engine && !hasOwnSize && !isSizeTaken(opt.target, opt.res)) {
    const size = exportTargetResolution(opt.target, exportTargetPlace());
    const name = EXPORT_TARGETS[opt.target].name;
    found.push(makeIssue('size', CRITICAL, `${name} не примет карту высот ${opt.res}`, {size}));
  }
  const maps = hasGround || opt.td ? packed : [];
  for (const {doc} of maps)
    if (doc.elev.some((height) => !Number.isFinite(height)))
      found.push(makeIssue('heights', CRITICAL, 'В карте есть точки без высоты', {doc}));
  return found;
}

/* ---------- everything else ---------- */

function countIssues({opt, packed}) {
  if (!opt.engine) return [];
  return packed.flatMap(({lists, doc}) => {
    const counts = {
      lakes: lists.lakes.length,
      zones: lists.zones.length,
      vegZones: grovesWithClearings(lists.vegZones).length,
    };
    const names = {lakes: 'Озёр', zones: 'Областей', vegZones: 'Рощ с полянами'};
    return Object.entries(counts)
      .filter(([, count]) => count > MASK_NUMBERS)
      .map(
        ([list, count]) =>
        makeIssue('many', ERROR, `${tr(names[list])}: ${count}. ${tr('В маске только 255 номеров, остальные совпадут')}`, {doc, mark: list}), // prettier-ignore
      );
  });
}

function floodedIssues({lists: {towns, rivers, lakes}}) {
  const water = exportedLakeLevels(lakes);
  const isOnMap = ([x, y]) => x >= 0 && y >= 0 && x < N && y < N;
  return towns.flatMap((town) => {
    const box = townBounds(town.outline || town.buildings.flatMap(({pts}) => pts));
    const isRiver = nearbySegments(rivers, box, mppNow());
    const isWet = (place) =>
      isOnMap(place) && (!dryGround(...place, water) || isRiver(...place, 0));
    const wet = town.buildings.filter(({pts}) => pts.some(isWet));
    if (!wet.length) return [];
    const at = centreOfTraces(wet[0].pts);
    const text = `Зданий у воды или в русле: ${wet.length}`;
    return [makeIssue('flooded', WARNING, text, {...aboutRecord('towns', town), at})];
  });
}
function goesUphill({pts}, water) {
  let low = Infinity;
  for (const [x, y] of pts) {
    if (x < 0 || x >= N || y < 0 || y >= N) continue;
    const height = surfaceHeight([x, y], water);
    if (height > low + Math.max(2, mppNow() * 0.09)) return true;
    low = Math.min(low, height);
  }
  return false;
}
function waterIssues({lists: {lakes, rivers}}) {
  const water = exportedLakeLevels(lakes);
  const dry = lakes
    .filter((lake) => !lakeCover(lake))
    .map(
      (lake) =>
      makeIssue('dry', WARNING, 'Уровень ниже дна: в игре здесь будет суша', aboutRecord('lakes', lake)), // prettier-ignore
    );
  const uphill = rivers
    .filter((river) => goesUphill(river, water))
    .map((river) =>
      makeIssue('uphill', WARNING, 'Вода поднимается по склону', aboutRecord('rivers', river)),
    );
  return [...dry, ...uphill];
}

/** Whether an object or a series inside it names a series that is gone. */
function hasLostSeries({component, parts}, doc, depth = 0) {
  if (depth > MAX_NESTING) return false;
  const own = component && componentById(component, doc);
  if (component && !own) return true;
  return (own?.parts || parts || []).some((part) => hasLostSeries(part, doc, depth + 1));
}
const lostSeriesIssues = ({packed}) =>
  packed.flatMap(({lists, doc}) =>
    lists.placed
      .filter((record) => hasLostSeries(record, doc))
      .map((record) =>
        makeIssue('lost', ERROR, 'Вместо объекта в модель пойдёт яркий куб', {
          ...{doc, sides: [{list: 'placed', record}], at: [record.x, record.y]},
        }),
      ),
  );

/** Its real length, what of it is outside and where its banks are. @param {BorderBridge} bridge */
function bridgeText({total, outside, banks}) {
  const inside = banks.filter(Boolean).length;
  const where = [
    'Оба берега за границей',
    'Один берег на территории, другой за границей',
    'Оба берега на территории',
  ][inside];
  const lengths = `Длина ${metresText(total)}, за границей ${metresText(outside)}`;
  return `${tr(lengths)}. ${tr(where)}`;
}
/** What stands on the edge of the chosen ground; all of it, whatever its rule is. */
function borderIssues({border}) {
  if (!border) return [];
  const found = [];
  for (const [list, records] of Object.entries(exportedLists()))
    for (const record of records) {
      if (!boundaryTypeOf(list) || standAtBorder(border, list, record) !== 'cross') continue;
      const about = {...aboutRecord(list, record), decision: exportKey(list, record)};
      for (const bridge of list === 'roads' ? bridgesAtBorder(border, record) : [])
        found.push(
          makeIssue('bridge', WARNING, bridgeText(bridge), {
            ...{sides: about.sides, at: centreOfTraces(bridge.span.pts)},
            ...{bridge, decision: bridge.key, mark: bridge.key},
          }), // prettier-ignore
        );
      found.push(makeIssue('edge', ADVICE, edgeText(border, list, record), about));
      const rule = ruleAtBorder(exportDraft(), list, record);
      if (rule === 'cut' && list !== 'roads' && list !== 'rivers' && isTooComplex(record, border))
        found.push(makeIssue('complex', WARNING, 'Контур слишком сложный и пойдёт целиком', about));
    }
  return found;
}
function edgeText(border, list, record) {
  if (!['roads', 'rivers'].includes(list)) return 'Стоит на границе территории';
  const parts = partsAtBorder(border, record.pts);
  const outside = metresOfParts(record.pts, parts.filter(({isIn}) => !isIn)); // prettier-ignore
  return `За границей ${metresText(outside)} из ${metresText(metresOfLine(record.pts))}`;
}

const styleIssues = ({opt}) =>
  opt.engine
    ? missingKinds().map(
        ({path, kind}) =>
        makeIssue('style', WARNING, `${tr('Вид')} «${kind}»: ${tr('будет взят обычный')}`, {mark: path}), // prettier-ignore
      )
    : [];
const dataIssues = ({opt, packed}) =>
  opt.engine || opt.glb
    ? gameDataRows(opt, packed)
        .filter(({lack}) => lack)
        .map(
          ({id, name, count, lack, goes}) =>
          makeIssue('data', ADVICE, `${tr(name)}: ${count}. ${[...goes, lack].map(tr).join('. ')}`, {mark: id}), // prettier-ignore
        )
    : [];
/** The places of another map can be measured only while it is open. */
const partialIssues = ({packed}) =>
  packed
    .filter(({doc}) => doc !== active)
    .map(
      ({doc}) =>
      makeIssue('partial', ADVICE, 'Пересечения, вода и граница региона проверяются, когда он открыт', {doc}), // prettier-ignore
    );

/* ---------- the whole check ---------- */

/** Troubles of corrected objects, told of the records of the map. @returns {CheckIssue[]} */
function troublesOfExport(only, all, hasPlants = false) {
  const own = new Map(active.placed.map((record) => [record.id, record]));
  const ofMap = (record) => own.get(record.id) || record;
  return findTroubles(only, {hasPlants, all}).map((trouble) => {
    const {sides, fix} = trouble;
    return {
      ...trouble,
      sides: sides.map((side) => (side.list === 'placed' ? {...side, record: ofMap(side.record)} : side)), // prettier-ignore
      // a move counted from a corrected place would be wrong in the map itself
      isOnlyExport: !!fix && fix.record !== ofMap(fix.record),
      ...(fix && {fix: {...fix, record: ofMap(fix.record)}}),
    };
  });
}

/** @returns {((scope: CheckScope) => CheckIssue[])[]} what is done between two pauses */
function checkSteps({lists, opt}) {
  const steps = [criticalIssues, countIssues, lostSeriesIssues];
  if (lists) {
    steps.push(floodedIssues, waterIssues);
    const {placed: all} = exportedLists(); // with the corrections that are made only for the export
    for (let from = 0; from < all.length; from += CHECK_BATCH)
      steps.push(() => troublesOfExport(all.slice(from, from + CHECK_BATCH), all));
    if (opt.engine || opt.glb) steps.push(borderIssues);
    steps.push(() => troublesOfExport([], all, true));
  }
  return [...steps, styleIssues, dataIssues, partialIssues];
}

/** Whether an issue is about the chosen ground. */
function inTerritory({border}) {
  if (!border || border.isFrame) return () => true;
  const known = new Map();
  const isThere = ({list, record}) => {
    if (!known.has(record)) known.set(record, standAtBorder(border, list, record) !== 'out');
    return known.get(record);
  };
  return ({sides, doc}) => doc !== active || !sides.length || sides.some(isThere);
}

const keyOfSide = ({list, record, part}) =>
  exportKey(list, record) + (part === undefined ? '' : `/${part}`);
function idOfIssue({type, doc, sides, mark, fix}) {
  const plant = fix?.plant && `${fix.plant.kind}@${fix.plant.x.toFixed(2)},${fix.plant.y.toFixed(2)}`; // prettier-ignore
  return [doc.id, type, ...sides.map(keyOfSide), mark || plant].filter(Boolean).join('|');
}
/** Two batches of objects tell of the same pair. @param {Map<string, CheckIssue>} known */
function addIssues(known, issues) {
  for (const issue of issues) {
    const id = idOfIssue(issue);
    let own = id;
    for (let n = 2; known.has(own) && known.get(own).text !== issue.text; n++) own = `${id}#${n}`;
    if (!known.has(own)) known.set(own, {...issue, id: own, doc: issue.doc || active});
  }
}

/**
 * @param {CheckScope} scope @param {() => Promise<boolean>} goesOn called between slices, false stops the check
 * @returns {Promise<{issues: CheckIssue[], isWhole: boolean}>} the worst first; a stopped check is never whole
 */
async function collectIssues(scope, goesOn) {
  const known = new Map();
  const isThere = inTerritory(scope);
  let isWhole = true;
  let start = performance.now();
  for (const step of checkSteps(scope)) {
    addIssues(known, step(scope).map((issue) => ({doc: active, ...issue})).filter(isThere)); // prettier-ignore
    if (performance.now() - start < TASK_SLICE) continue;
    isWhole = await goesOn();
    if (!isWhole) break;
    start = performance.now();
  }
  const issues = [...known.values()].sort((a, b) => b.severity - a.severity);
  return {issues, isWhole};
}
