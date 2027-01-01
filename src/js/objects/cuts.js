/* ================= Placed objects: live cuts of one object by another, and cuts that are fixed in the object ================= */
// A live cut is only a link: the target names the cutter and the shape is worked out from where both of them stand now.
// A fixed cut is a volume in the metres of the target. Bodies are upright prisms, so a cut slices a body by height and
// takes the plans of the slices apart. What this cannot do exactly (leaning objects, rocks, pitched roofs) is refused
// with a reason, and the body stays whole.

const CUT_SLACK = 0.01; // metres; a thinner slice is nothing
const DEEP_DOWN_M = 50; // where the foundation of a cutter ends
const CUT_NAMES = {
  minus: 'Вычесть',
  common: 'Оставить общее',
  half: 'Отрезать по плоскости',
};

/**
 * @typedef {{ring: number[][], holes?: number[][][], low: number, high: number}} CutVolume in metres of the target
 * @typedef {{cut: object, cutter: ?PlacedObject, block: string, isTouching: boolean}} CutReport
 * @typedef {{bodies: ObjectBody[], key: string, reports: CutReport[]}} SolidState
 */

const boxOfRing = (ring) => {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, z] of ring) {
    box[0] = Math.min(box[0], x);
    box[1] = Math.min(box[1], z);
    box[2] = Math.max(box[2], x);
    box[3] = Math.max(box[3], z);
  }
  return box;
};
const doBoxesMeet = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/** How high the objects stand: on the map, or on the ground that the 3D view draws. */
const baseIn = (record, where) => (where === 'scene' ? shownBaseOf(record) : baseOfPlaced(record));

/** What a cutter takes up, in metres of the target. @returns {CutVolume[]} */
function volumesOfCutter(target, cutter, kind, where) {
  const toCells = cellsOfObject(cutter);
  const toTarget = objectOfCells(target);
  const put = (ring) => ring.map((point) => toTarget(toCells(point)));
  if (kind === 'half') return [halfSpace(target, cutter, put)];
  const rise = baseIn(cutter, where) - baseIn(target, where);
  const height = (own) => (rise + own * cutter.scale) / target.scale;
  return shapeOfPlaced(cutter)
    .bodies.filter(({isSmall}) => !isSmall)
    .map(({ring, low, high, isFoundation, roof}) => ({
      ring: put(ring),
      low: height(low) - (isFoundation ? DEEP_DOWN_M : 0),
      high: height(high + (roof?.rise || 0)),
    }));
}
/** All on one side of the plane through the middle of the cutter along its width. */
function halfSpace(target, cutter, put) {
  const [x0, z0, x1, z1] = shapeOfPlaced(target).box;
  const apart = Math.hypot(target.x - cutter.x, target.y - cutter.y) * mppNow();
  const reach = (apart + Math.hypot(x1 - x0, z1 - z0) * target.scale * 2 + 10) / cutter.scale;
  return {
    ring: put([[-reach, 0], [reach, 0], [reach, reach], [-reach, reach]]), // prettier-ignore
    ...{low: -1e4, high: 1e4},
  };
}

/** Why a pair cannot be cut at all. */
function pairBlock(target, cutter) {
  const isLeaning = ({axis}) => axis === 'normal';
  const isStone = (record) => shapeOfPlaced(record).bodies.some(({isRock}) => isRock);
  if (isLeaning(target) || isLeaning(cutter))
    return 'Срез не построен: один из объектов наклонён по земле. Поставьте ему ось «Вертикально»';
  if (isStone(target) || isStone(cutter))
    return 'Срез не построен: у скалы нет ровных стен. Объекты просто перекрываются';
  return '';
}

/**
 * The slices of a body that a cut leaves.
 * @param {ObjectBody} body @param {(CutVolume & {box: number[]})[]} volumes
 * @returns {ObjectBody[] | string} or why it cannot be done
 */
function cutBody(body, volumes, isCommon) {
  const top = body.high + (body.roof?.rise || 0);
  const box = boxOfRing(body.ring);
  const near = volumes.filter(
    (one) =>
      one.low < top - CUT_SLACK && one.high > body.low + CUT_SLACK && doBoxesMeet(one.box, box),
  );
  if (!near.length) return isCommon ? [] : [body];
  if (body.roof && near.some(({high}) => high > body.high + CUT_SLACK))
    return 'Срез не построен: он задел бы скатную крышу, а её можно оставить только целой';
  const levels = [body.low, body.high, ...near.flatMap(({low, high}) => [low, high])]
    .filter((level) => level >= body.low && level <= body.high)
    .sort((a, b) => a - b)
    .filter((level, k, all) => !k || level - all[k - 1] > CUT_SLACK);
  const pieces = [];
  for (let k = 1; k < levels.length; k++) {
    const [low, high] = [levels[k - 1], k === levels.length - 1 ? body.high : levels[k]];
    const here = near.filter((one) => one.low < (low + high) / 2 && one.high > (low + high) / 2);
    const place = {
      ...{low, high, isPiece: true},
      isFoundation: !!body.isFoundation && k === 1,
      roof: k === levels.length - 1 ? body.roof : undefined,
    };
    if (!here.length) {
      if (!isCommon) pieces.push({...body, ...place});
      continue;
    }
    const plans = [{pts: body.ring, holes: body.holes || []}, ...here.map(asPlan)];
    const left = combineShapes(plans, ([isBody, ...others]) =>
      isCommon ? isBody && others.some(Boolean) : isBody && !others.some(Boolean),
    );
    if (!left) return 'Срез не построен: контуры слишком сложные';
    for (const {pts, holes = []} of left)
      pieces.push({...body, ...place, ring: outwards(pts), holes: holes.map(outwards)});
  }
  return pieces;
}
const asPlan = ({ring, holes = []}) => ({pts: ring, holes});

/** One cut of a whole object. @returns {{bodies: ObjectBody[], block: string, isTouching: boolean}} */
function cutBodies(bodies, volumes, kind) {
  const isCommon = kind === 'common';
  const boxed = volumes.map((one) => ({...one, box: boxOfRing(one.ring)}));
  const next = [];
  let isTouching = false;
  for (const body of bodies) {
    const pieces = cutBody(body, boxed, isCommon);
    if (typeof pieces === 'string') return {bodies, block: pieces, isTouching: true};
    if (pieces.length !== 1 || pieces[0] !== body) isTouching = true;
    next.push(...pieces);
  }
  if (next.length) return {bodies: next, block: '', isTouching};
  const block = isCommon
    ? 'Общего места у объектов нет, поэтому объект оставлен целым'
    : 'Срез убрал бы объект целиком, поэтому он оставлен целым';
  return {bodies, block, isTouching};
}

/* ---------- the state of an object ---------- */

const solidCache = {map: new WeakMap(), scene: new WeakMap()};

/** What the cuts of an object depend on. */
function cutsKeyOf(record, where) {
  const {cuts = [], openings = []} = record;
  if (!cuts.length && !openings.length) return '';
  const placeOf = (one) => [
    one.x,
    one.y,
    one.turn,
    one.scale,
    !!one.isMirrored,
    baseIn(one, where),
  ];
  const live = cuts
    .filter(({isEnabled}) => isEnabled)
    .map(({id, cutter, kind}) => {
      const other = placedById(cutter);
      return [id, kind, other && [placeOf(other), other.axis, shapeOfPlaced(other).key]];
    });
  return JSON.stringify([live.length ? placeOf(record) : 0, record.axis, live, openings]);
}

/** @param {PlacedObject} record @param {'map'|'scene'} [where] @returns {SolidState} */
function solidStateOf(record, where = 'map') {
  const shape = shapeOfPlaced(record);
  const cutsKey = cutsKeyOf(record, where);
  if (!cutsKey) return {bodies: shape.bodies, key: shape.key, reports: []};
  const key = shape.key + cutsKey;
  const known = solidCache[where].get(record);
  if (known?.key === key) return known;
  const state = {key, ...makeSolid(record, shape.bodies, where)};
  solidCache[where].set(record, state);
  return state;
}
function makeSolid(record, whole, where) {
  let bodies = whole;
  const groups = Map.groupBy
    ? Map.groupBy(record.openings || [], ({group}) => group)
    : groupOpenings(record.openings || []);
  for (const volumes of groups.values())
    ({bodies} = cutBodies(bodies, volumes, volumes[0].kind || 'minus'));
  const reports = (record.cuts || []).map((cut) => {
    const cutter = placedById(cut.cutter);
    const report = {cut, cutter, block: '', isTouching: false};
    if (!cutter || !cut.isEnabled) return report;
    const block = pairBlock(record, cutter);
    if (block) return {...report, block};
    const kind = cut.kind || 'minus';
    const done = cutBodies(bodies, volumesOfCutter(record, cutter, kind, where), kind);
    ({bodies} = done);
    return {...report, block: done.block, isTouching: done.isTouching};
  });
  return {bodies, reports};
}
function groupOpenings(openings) {
  const groups = new Map();
  for (const one of openings) groups.set(one.group, [...(groups.get(one.group) || []), one]);
  return groups;
}

/* ---------- links ---------- */

/** The objects that an object cuts. */
const targetsOf = ({id}) =>
  active.placed.filter(({cuts}) => cuts?.some(({cutter}) => cutter === id));
/** Whether one of two objects already cuts the other. */
const isCutPair = (a, b) =>
  [
    [a, b],
    [b, a],
  ].some(([target, {id}]) => target.cuts?.some((cut) => cut.isEnabled && cut.cutter === id));

/** @param {PlacedObject} target @param {PlacedObject} cutter */
function addCut(target, cutter, kind) {
  if ((target.cuts?.length || 0) >= MAX_CUTS) {
    showBlock(null, {reason: `У объекта уже ${MAX_CUTS} срезов`});
    return;
  }
  const cut = {id: newStructureId(), cutter: cutter.id, isEnabled: true, kind};
  changePlaced([{list: 'placed', record: target}], 'Добавить срез', (one) => {
    one.cuts = [...(one.cuts || []), cut];
  });
}
function changeCut(target, id, label, change) {
  changePlaced([{list: 'placed', record: target}], label, (one) => {
    const cuts = one.cuts.map((cut) => (cut.id === id ? change(cut) : cut)).filter(Boolean);
    if (cuts.length) one.cuts = cuts;
    else delete one.cuts;
  });
}

/** «Зафиксировать геометрию»: the shape of a cut goes into the target and the link is taken away, in one step. */
function fixCut(target, {cut, cutter, block, isTouching}) {
  if (!cutter || block || !isTouching) {
    showBlock(null, {reason: block || 'Сейчас срез ничего не меняет: фиксировать нечего'});
    return;
  }
  const kind = cut.kind || 'minus';
  const group = newStructureId();
  const round = (v) => +v.toFixed(4);
  const openings = volumesOfCutter(target, cutter, kind, 'map').map(({ring, low, high}) => ({
    ...{ring: ring.map((point) => point.map(round)), low: round(low), high: round(high)},
    ...{kind, group},
  }));
  changePlaced([{list: 'placed', record: target}], 'Зафиксировать геометрию', (one) => {
    one.openings = [...(one.openings || []), ...openings];
    acceptFixedPair(one, cutter);
    const cuts = one.cuts.filter(({id}) => id !== cut.id);
    if (cuts.length) one.cuts = cuts;
    else delete one.cuts;
  });
}
/** Two objects that fit each other now still share their ground: the check need not ask about them. */
function acceptFixedPair(target, cutter) {
  if (active.accepted.length + 2 > MAX_ACCEPTED) return;
  const [a, b] = [target, cutter].map((record) => ({list: 'placed', record}));
  for (const [first, second] of [
    [a, b],
    [b, a],
  ])
    active.accepted.push({
      ...{id: newStructureId(), type: 'cross'},
      pair: [sideKey(first), sideKey(second)],
      models: [sideModel(first), sideModel(second)],
    });
}
function dropOpening(target, group) {
  changePlaced([{list: 'placed', record: target}], 'Убрать вырез', (one) => {
    one.openings = one.openings.filter((opening) => opening.group !== group);
    if (!one.openings.length) delete one.openings;
  });
}

/* ---------- what is left when objects are deleted ---------- */

/** Told before the objects are gone: whose openings close. */
function closingText(refs) {
  const gone = new Set(refs.map(({record}) => record));
  const closed = refs
    .filter(({list}) => list === 'placed')
    .flatMap(({record}) => targetsOf(record))
    .filter((target) => !gone.has(target));
  const names = [...new Set(closed)].map(({name}) => `«${name}»`);
  if (!names.length) return '';
  const more = names.length > 3 ? ` +${names.length - 3}` : '';
  return `${tr('Закрылись вырезы у')}: ${names.slice(0, 3).join(', ')}${more}`;
}
/** Links to placed objects that are not there any more, inside the step that has removed them. */
function dropPlacedLinks() {
  const ids = new Set(active.placed.map(({id}) => id));
  for (const record of active.placed) {
    if (!record.cuts) continue;
    const cuts = record.cuts.filter(({cutter}) => ids.has(cutter));
    if (!cuts.length) delete record.cuts;
    else if (cuts.length < record.cuts.length) record.cuts = cuts;
  }
  const arrays = new Set(active.placed.map(({array}) => array));
  keepInPlace(active.arrays, ({id}) => arrays.has(id));
  keepInPlace(active.accepted, ({pair: [id]}) => ids.has(id)); // the first of a pair is always a placed one
}
/** The list itself stays: the history knows it. */
function keepInPlace(list, isKept) {
  const kept = list.filter(isKept);
  kept.forEach((one, k) => (list[k] = one));
  list.length = kept.length;
}
