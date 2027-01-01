/* ================= Areas: operations over outlines, shown before they are made ================= */
// An operation first gives a plan: the new outlines and what becomes of the areas that it started from. The plan is drawn on
// the map and waits for «Применить». Whatever changes an outline goes through `changeContours`, which also takes the areas
// below along. Only outlines change: the ground, the objects and the biomes stay where they are.

const CONTOUR_OPS = {
  union: {name: 'Объединить', note: 'Одна область из всех выбранных'},
  subtract: {name: 'Вычесть', note: 'Из главной области убрать остальные'},
  intersect: {name: 'Пересечь', note: 'Оставить только общую часть'},
  split: {name: 'Разделить', note: 'Разрезать главную область второй областью или линией'},
  hole: {name: 'Вырезать отверстие', note: 'Вторая область целиком лежит внутри главной'},
};
/** What happens to the areas below when the outline of a parent changes. */
const CHILD_CHOICES = {
  keep: 'Оставить и предупредить',
  clip: 'Обрезать по родителю',
  move: 'Сдвинуть и растянуть вместе с ним',
};
const LINES_THAT_CUT = ['rivers', 'roads', 'cliffs', 'canyons'];
/** Choices of this session; they are no part of the map. */
const contourChoice = {children: 'keep', keepsSources: false};

/**
 * @typedef {object} ContourPlan
 * @property {string} op of CONTOUR_OPS, 'similar' or 'copy'
 * @property {object} doc
 * @property {ContourShape[]} parts the new outlines, the largest first
 * @property {?object} target the area that takes the largest part; null: new areas
 * @property {object[]} gone areas that disappear
 * @property {object} [pattern] the area whose name and parameters a new one begins with
 * @property {?number[][]} [line] drawn by hand to split the area
 * @property {string} text what will happen
 * @property {object[]} sources @property {string} print of them, to notice a change
 */
/** @type {?ContourPlan} */
let contourPlan = null;

const contourShape = ({pts, holes}) => ({pts, ...(holes && {holes})});
const contourPrint = (records) => JSON.stringify(records.map(contourShape));
const shapeSize = (shape) => areaShape(shape).size;
const sizeText = (shapes) =>
  tr(areaText(shapes.reduce((sum, shape) => sum + shapeSize(shape), 0) * mppNow() ** 2));

/* ---------- plans ---------- */

const ANY = (isIn) => isIn.some(Boolean);
const ALL = (isIn) => isIn.every(Boolean);
const FIRST_ONLY = ([isIn, ...others]) => isIn && !others.some(Boolean);

/** @returns {{parts?: ContourShape[], reason?: string}} */
function partsOfOperation(op, main, others, line) {
  const shapes = [main, ...others].map(contourShape);
  if (op === 'split') {
    const half = line ? halfByLine(line, shapes[0]) : shapes[1];
    if (!half) return {reason: 'У линии разреза нет длины'};
    const sides = [ALL, FIRST_ONLY].map((isWanted) => combineShapes([shapes[0], half], isWanted));
    if (sides.some((side) => !side)) return {};
    if (sides.some((side) => !side.length))
      return {reason: 'Линия не проходит через область, поэтому делить нечего'};
    return {parts: sides.flat().sort((a, b) => shapeSize(b) - shapeSize(a))};
  }
  const isWanted = {union: ANY, intersect: ALL, subtract: FIRST_ONLY, hole: FIRST_ONLY}[op];
  const parts = combineShapes(shapes, isWanted);
  if (!parts) return {};
  if (!parts.length)
    return {
      reason:
        op === 'intersect'
          ? 'У этих областей нет общего места'
          : 'От области ничего не осталось бы. Чтобы убрать её совсем, удалите её',
    };
  if (op === 'hole') {
    const isInside = others.every((inner) => isShapeInside(areaShape(inner), areaShape(main)));
    const count = (shape) => shape.holes?.length || 0;
    if (!isInside || parts.length > 1 || count(parts[0]) <= count(main))
      return {reason: 'Отверстие должно целиком лежать внутри области и не касаться её края'};
  }
  return {parts};
}

const HEAVY_CONTOUR =
  'Контуры слишком подробные для этой операции. Упростите их и попробуйте снова';

/** @param {string} op @param {Ref[]} refs selected, the main one first @param {number[][]} [drawnLine] */
function planContours(op, refs, drawnLine = null) {
  const areas = refs.filter(({list}) => list === 'zones').map(({record}) => record);
  const [main, ...others] = areas;
  const line =
    drawnLine ||
    refs
      .filter(({list}) => LINES_THAT_CUT.includes(list))
      .map(({list, record}) => recordOutline(list, record))[0];
  const {keepsSources} = contourChoice;
  const {parts, reason} = partsOfOperation(op, main, others, line);
  if (!parts) {
    dropContourPlan();
    showBlock(null, {reason: reason || HEAVY_CONTOUR});
    return;
  }
  const isJoined = ['union', 'intersect'].includes(op);
  const plan = {
    ...{op, doc: active, parts, pattern: main, line: drawnLine},
    target: keepsSources ? null : main,
    gone: keepsSources || !isJoined ? [] : others,
    ...{sources: areas, print: contourPrint(areas)},
  };
  showContourPlan({...plan, text: planWords(plan)});
}
function planWords({op, parts, target, gone, sources}) {
  const was = op === 'union' ? sources : sources.slice(0, 1);
  return [
    `Площадь: было ${sizeText(was)}, станет ${sizeText(parts)}`,
    parts.length > 1 && `Частей: ${parts.length}, они лягут в новую папку`,
    gone.length && `Исходных областей исчезнет: ${gone.length}`,
    !target && 'Исходные области останутся, результат будет новым',
  ]
    .filter(Boolean)
    .map(tr)
    .join('. ');
}

function showContourPlan(plan) {
  contourPlan = plan;
  hideBlock();
  needsDraw = true;
  renderToolBody();
  $('contourApply')?.focus({preventScroll: true});
}
function dropContourPlan() {
  if (!contourPlan) return;
  contourPlan = null;
  needsDraw = true;
}
function cancelContourPlan() {
  dropContourPlan();
  renderToolBody();
}
/** The plan, while it still fits the map that it was made for. @returns {?ContourPlan} */
function livingPlan() {
  if (!contourPlan) return null;
  const {op, doc, sources, print} = contourPlan;
  const selected = new Set(selectedRefs().map(({record}) => record));
  const isInHand = op === 'similar' ? tool === 'zone' : sources.every((one) => selected.has(one));
  const isFitting = doc === active && isInHand && print === contourPrint(sources);
  if (!isFitting) dropContourPlan();
  return contourPlan;
}

/* ---------- guards ---------- */

/** Asked before an outline changes. @param {object[]} records */
function mayChangeContours(records) {
  if (!mayEdit() || !mayChangeRefs(records.map((record) => ({list: 'zones', record}))))
    return false;
  const locked = records.filter(({isBorderLocked}) => isBorderLocked);
  if (!locked.length) return true;
  showBlock(null, {
    reason: `Граница заблокирована: «${areaName(locked[0])}»`,
    fixLabel: 'Разблокировать границу',
    fix: () => setBorderLocked(locked, false),
  });
  return false;
}
const canChangeContour = (record) => !record.isBorderLocked && !isRecordLocked('zones', record);

/* ---------- applying ---------- */

function applyContourPlan() {
  const plan = livingPlan();
  if (!plan) {
    renderToolBody();
    toast('Карта уже другая, поэтому ничего не изменено');
    return;
  }
  const {op, parts, target, gone, pattern} = plan;
  if (!mayChangeContours([target, ...gone].filter(Boolean)) || !mayAddTo('zones')) return;
  if (parts.length > 1 && !hasRoomForFolder()) return;
  dropContourPlan();
  let made = [];
  const told = changeContours(target ? [target] : [], () => {
    const main = target || newAreaLike(pattern, op);
    made = putParts(main, parts);
    if (gone.length) replaceParents(gone, main);
    if (gone.length) takeOutOfLists(gone.map((record) => ({list: 'zones', record})));
  });
  const refs = made.map((record) => ({list: 'zones', record}));
  selectRefs(refs, refs[0]);
  toast([tr(`Готово. Областей в результате: ${made.length}`), told].filter(Boolean).join('. '));
}

function newAreaLike(pattern, op) {
  const record = structuredClone(pattern);
  for (const field of ['uid', 'seams', 'isBorderLocked', 'holes']) delete record[field];
  if (op !== 'similar') record.name = freeAreaName(record.name);
  zones.push(record);
  return record;
}
function freeAreaName(name) {
  const base = name || tr('Область');
  const names = new Set(zones.map((zone) => zone.name));
  let number = 2;
  while (names.has(`${base} ${number}`)) number++;
  return `${base} ${number}`;
}

/** The record takes the largest part; the others become areas like it, all in one new folder. @returns {object[]} */
function putParts(record, parts) {
  putContour(record, parts[0]);
  if (parts.length < 2) return [record];
  const title = `${record.name || tr('Область')}: ${tr('части')}`;
  const folder = putNewFolder({name: title, parent: folderOfRecord(record)});
  const made = parts.slice(1).map((part) => {
    const other = newAreaLike(record, 'part');
    putContour(other, part);
    return other;
  });
  for (const one of [record, ...made]) one.folder = folder.id;
  return [record, ...made];
}
function putContour(record, {pts, holes}) {
  record.pts = pts;
  if (holes?.length) record.holes = holes;
  else delete record.holes;
  if (!record.seams) return;
  const points = new Set([pts, ...(holes || [])].flat().map(pointKey));
  const seams = record.seams.filter((point) => points.has(pointKey(point)));
  if (seams.length) record.seams = seams;
  else delete record.seams;
}

/** Whoever had one of the joined areas above it has the result instead. */
function replaceParents(gone, heir) {
  const ids = new Set(gone.map(({uid}) => uid).filter(Boolean));
  if (!ids.size) return;
  giveUid(heir);
  for (const area of zones)
    for (const {id} of hierarchiesOf()) {
      if (ids.has(area.parents?.[id])) {
        const isCircle = area === heir || areasUpFrom(heir, id).includes(area);
        writeAreaEntry(area, 'parents', id, isCircle ? null : heir.uid);
      }
      const links = area.links?.[id];
      if (!links?.some((uid) => ids.has(uid))) continue;
      const next = links.map((uid) => (ids.has(uid) ? heir.uid : uid));
      const good = [...new Set(next)].filter((uid) => uid !== area.uid);
      writeAreaEntry(area, 'links', id, good.length ? good : null);
    }
}

/* ---------- the one way in which outlines change ---------- */

const boxOf = ({pts}) => {
  const {x0, y0, x1, y1} = areaShape({pts});
  return {x: x0, y: y0, width: x1 - x0 || 1, height: y1 - y0 || 1};
};
const roundCell = (value) => +value.toFixed(CONTOUR_DIGITS);
function moveBetweenBoxes(from, to) {
  return ([x, y]) => [
    roundCell(to.x + ((x - from.x) * to.width) / from.width),
    roundCell(to.y + ((y - from.y) * to.height) / from.height),
  ];
}
function moveContour(record, move) {
  record.pts = record.pts.map(move);
  if (record.holes) record.holes = record.holes.map((ring) => ring.map(move));
  if (record.seams) record.seams = record.seams.map(move);
}

/**
 * One step: the change itself, and then what the person has chosen for the areas below. The guards have been asked.
 * @param {object[]} changed areas whose outlines the change writes
 * @param {() => void} change
 * @param {{hasStep?: boolean}} [how] the step has been made already, as by a drag
 * @returns {string} what has to be told about the areas below; empty when there is nothing
 */
function changeContours(changed, change, {hasStep = false, before = null} = {}) {
  const old =
    before || new Map(changed.map((record) => [record, structuredClone(contourShape(record))]));
  const below = areasBelow(changed);
  if (!hasStep) pushUndo();
  change();
  forgetAreaIndex();
  const told = takeAreasAlong(changed, old, below);
  forgetAreaIndex();
  saveActive();
  objectsChanged();
  return told;
}

/** @param {Map<object, ContourShape>} old outlines of the changed areas as they were */
function takeAreasAlong(changed, old, below) {
  const children = below.filter((area) => zones.includes(area));
  if (!children.length) return '';
  const {children: choice} = contourChoice;
  const rootOf = (area) => changed.find((one) => areasBelow([one]).includes(area));
  const pairs = children.map((area) => ({area, root: rootOf(area)})).filter(({root}) => root);
  const free = pairs.filter(({area}) => canChangeContour(area));
  let lost = 0;
  if (choice === 'move')
    for (const {area, root} of free)
      moveContour(area, moveBetweenBoxes(boxOf(old.get(root)), boxOf(root)));
  if (choice === 'clip') for (const {area, root} of free) lost += Number(!clipArea(area, root));
  const outside = pairs.filter(({area, root}) => !isAreaWithin(area, root)).length;
  const skipped = choice === 'keep' ? 0 : pairs.length - free.length;
  return [
    skipped && `Дочерних областей заблокировано и пропущено: ${skipped}`,
    lost && `Дочерних областей не обрезано, они вне родителя: ${lost}`,
    outside && `Дочерних областей выходит за границы родителя: ${outside}`,
  ]
    .filter(Boolean)
    .map(tr)
    .join('. ');
}

/** @returns {boolean} false: nothing of the area would be left, so it stays */
function clipArea(area, root) {
  const parts = combineShapes([area, root].map(contourShape), ALL);
  if (!parts?.length) return false;
  if (isAreaWithin(area, root)) return true;
  if (parts.length > 1 && active.folders.length >= MAX_FOLDERS) return false;
  putParts(area, parts);
  return true;
}
const SLIVER = 0.005; // cells: a strip so thin comes from rounding along an edge in common
/** Whether a child lies within its parent. */
function isAreaWithin(area, parent) {
  const [inner, outer] = [area, parent].map(areaShape);
  if (inner.rings.every((ring) => isRingInShape(ring, outer))) return true;
  const beyond = combineShapes([area, parent].map(contourShape), FIRST_ONLY);
  if (!beyond) return false;
  const edge = inner.rings.flatMap(ringEdges);
  const length = edge.reduce((sum, [a, b]) => sum + Math.hypot(b[0] - a[0], b[1] - a[1]), 0);
  return beyond.reduce((sum, shape) => sum + shapeSize(shape), 0) <= length * SLIVER;
}

/** Parents beyond whose borders an area reaches. @returns {{parent: object, hierarchy: string}[]} */
const outgrownParents = (area) =>
  hierarchiesOf()
    .map(({id}) => ({hierarchy: id, parent: parentOfArea(area, id)}))
    .filter(({parent}) => parent && !isAreaWithin(area, parent));

/* ---------- single changes ---------- */

function setBorderLocked(records, isLocked) {
  changeRefs(
    records.map((record) => ({list: 'zones', record})),
    {
      ...{action: 'border', value: `lock:${isLocked}`, label: 'Изменить', isHarmless: true},
      done: isLocked ? 'Граница заблокирована' : 'Граница разблокирована',
      isTold: true,
      apply(free) {
        for (const {record} of free) writeFlag(record, 'isBorderLocked', isLocked);
      },
    },
  );
}
function dropHoles(record) {
  if (!mayChangeContours([record])) return;
  changeContours([record], () => putContour(record, {pts: record.pts}));
}
