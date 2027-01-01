/* ================= Areas: points of an outline, borders in common, and a cut drawn by hand ================= */
// The points are edited with «Выбор» on the 2D map while one area is selected. A point that two areas have in common moves
// in both of them when either border is shared or that stretch is linked; the links hold by the place, so both areas need a
// point there. A result that would cross itself is taken back.

const HANDLE_REACH = 9; // screen pixels
const LEAST_EDGE_FOR_MIDDLE = 30; // screen pixels: a shorter edge has no handle in its middle
const SAME_PLACE = 0.02; // cells
const WELD_REACH = 0.75; // cells: borders so near to each other are taken for one

/** @type {{mode: ''|'points'|'cut', point: ?{ring: number, k: number}, line: number[][]}} */
const contourWork = {mode: '', point: null, line: []};

const ringAt = (record, ring) => (ring ? record.holes?.[ring - 1] : record.pts);
const ringCount = (record) => 1 + (record.holes?.length || 0);
const areNear = ([ax, ay], [bx, by], reach = SAME_PLACE) => Math.hypot(ax - bx, ay - by) <= reach;
const areaRef = (record) => ({list: 'zones', record});

/** The area whose points are in work; its record changes with every step back. @returns {?object} */
function contourSubject() {
  if (!contourWork.mode || tool !== 'select' || space !== 'map' || isDrawingPaused()) return null;
  const refs = selectedRefs();
  return refs.length === 1 && refs[0].list === 'zones' ? refs[0].record : null;
}
/** The chosen point, if the outline still has it. */
function chosenPoint(record) {
  const {point} = contourWork;
  return point && ringAt(record, point.ring)?.[point.k] ? point : null;
}
function setContourMode(mode) {
  Object.assign(contourWork, {mode, point: null, line: []});
  if (mode) {
    dropContourPlan();
    if (space !== 'map') switchSpace('map');
    if (armedTool() !== 'select') runCommand('select');
    propsTab = 'selection';
  }
  needsDraw = true;
  renderToolBody();
}

/* ---------- points that belong together ---------- */

function allVertices(record) {
  return Array.from({length: ringCount(record)}, (_, ring) =>
    ringAt(record, ring).map((from, k) => ({record, ring, k, from: [...from]})),
  ).flat();
}
const hasSeamAt = ({seams = []}, place) => seams.some((point) => areNear(point, place));
const isLinkedAt = (record, other, place) =>
  record.border === 'shared' ||
  other.border === 'shared' ||
  hasSeamAt(record, place) ||
  hasSeamAt(other, place);

/** With the points of an area those of its neighbours that stand at the same places and are linked. */
function withLinked(record, vertices) {
  const places = new Map();
  const cellOf = ([x, y]) => `${Math.round(x)},${Math.round(y)}`;
  for (const {from} of vertices) {
    const key = cellOf(from);
    places.set(key, [...(places.get(key) || []), from]);
  }
  const isHere = ([x, y]) =>
    [-1, 0, 1].some((dx) =>
      [-1, 0, 1].some((dy) =>
        places
          .get(`${Math.round(x) + dx},${Math.round(y) + dy}`)
          ?.some((at) => areNear(at, [x, y])),
      ),
    );
  const others = zones
    .filter((zone) => zone !== record)
    .flatMap((zone) =>
      allVertices(zone).filter(({from}) => isHere(from) && isLinkedAt(record, zone, from)),
    );
  return [...vertices, ...others];
}
const ownersOf = (vertices) => [...new Set(vertices.map(({record}) => record))];

/** Puts points where `move` takes them from the places that they had; the marks of linked stretches go along. */
function moveVertices(vertices, move, seams) {
  for (const {record, ring, k, from} of vertices) ringAt(record, ring)[k] = move(from);
  for (const {record, k, from} of seams) record.seams[k] = move(from);
}
/** The marks of linked stretches at some points. */
const seamsAt = (vertices) =>
  ownersOf(vertices).flatMap((record) =>
    (record.seams || [])
      .map((from, k) => ({record, k, from: [...from]}))
      .filter(({from}) => vertices.some((one) => areNear(one.from, from))),
  );

const shapesBefore = (records) =>
  new Map(records.map((record) => [record, structuredClone(contourShape(record))]));

/** Ends a step that has moved points: a crossing takes it back. @returns {boolean} whether it has stayed */
function settleContours(records, before) {
  const block = records.map(shapeBlock).find(Boolean);
  if (block) {
    cancelStep();
    showBlock(null, {reason: `${block}. Контур возвращён`});
    renderToolBody();
    return false;
  }
  const told = changeContours(records, () => {}, {hasStep: true, before});
  if (told) toast(told);
  return true;
}
/** Moves points of an area at once. @param {(place: number[]) => number[]} move */
function transformVertices(record, own, move) {
  const vertices = withLinked(record, own);
  const records = ownersOf(vertices);
  if (!mayChangeContours(records)) return false;
  const before = shapesBefore(records);
  const seams = seamsAt(vertices);
  pushUndo();
  moveVertices(vertices, move, seams);
  return settleContours(records, before);
}

/** @param {number} percent of the present size, round the middle of the area */
function scaleArea(record, percent) {
  const isGood = percent >= 5 && percent <= 1000 && percent !== 100;
  if (!isGood) {
    renderToolBody();
    return;
  }
  const {x, y, width, height} = boxOf(record);
  const middle = [x + width / 2, y + height / 2];
  const move = (place) =>
    place.map((value, k) => roundCell(middle[k] + ((value - middle[k]) * percent) / 100));
  transformVertices(record, allVertices(record), move);
}
/** @param {number[]} place in cells */
function placeContourPoint(record, {ring, k}, place) {
  const own = [{record, ring, k, from: [...ringAt(record, ring)[k]]}];
  transformVertices(record, own, () => place.map(roundCell));
}

/* ---------- adding and removing points ---------- */

/** The same stretch of neighbours that are linked at both its ends. */
function linkedEdges(record, [a, b]) {
  return zones
    .filter((zone) => zone !== record && isLinkedAt(record, zone, a) && isLinkedAt(record, zone, b))
    .flatMap((zone) =>
      Array.from({length: ringCount(zone)}, (_, ring) => {
        const points = ringAt(zone, ring);
        const k = points.findIndex((point, i) => {
          const next = points[(i + 1) % points.length];
          return (areNear(point, a) && areNear(next, b)) || (areNear(point, b) && areNear(next, a));
        });
        return {record: zone, ring, k};
      }).filter(({k}) => k >= 0),
    );
}
/** @returns {?{ring: number, k: number}} the new point, in a step that stays open for a drag */
function insertPoint(record, {ring, k}) {
  const points = ringAt(record, ring);
  const edge = [points[k], points[(k + 1) % points.length]];
  const places = [{record, ring, k}, ...linkedEdges(record, edge)];
  if (!mayChangeContours(ownersOf(places))) return null;
  const middle = [0, 1].map((axis) => roundCell((edge[0][axis] + edge[1][axis]) / 2));
  const isSeam = edge.every((place) => hasSeamAt(record, place));
  pushUndo();
  for (const one of places) ringAt(one.record, one.ring).splice(one.k + 1, 0, [...middle]);
  if (isSeam) record.seams = [...record.seams, [...middle]];
  saveActive();
  return {ring, k: k + 1};
}
function addContourPoint(record, place) {
  const point = insertPoint(record, place);
  if (!point) return;
  contourWork.point = point;
  objectsChanged();
}

function removeContourPoint(record, {ring, k}) {
  const own = [{record, ring, k, from: [...ringAt(record, ring)[k]]}];
  const vertices = withLinked(record, own);
  const records = ownersOf(vertices);
  if (!mayChangeContours(records)) return;
  if (vertices.some((one) => ringAt(one.record, one.ring).length <= 3)) {
    showBlock(null, {reason: 'У контура должно остаться хотя бы три точки'});
    return;
  }
  const before = shapesBefore(records);
  pushUndo();
  for (const one of vertices.sort((a, b) => b.k - a.k))
    ringAt(one.record, one.ring).splice(one.k, 1);
  for (const one of records)
    if (one.seams)
      putSeams(
        one,
        one.seams.filter((point) => !areNear(point, own[0].from)),
      );
  contourWork.point = null;
  settleContours(records, before);
}

/* ---------- borders in common ---------- */

function putSeams(record, seams) {
  if (seams.length) record.seams = seams;
  else delete record.seams;
}

/** Puts a point into every stretch of an outline that passes so near to it. */
function weldPoint(record, place) {
  for (let ring = 0; ring < ringCount(record); ring++) {
    const points = ringAt(record, ring);
    const k = points.findIndex((point) => areNear(point, place, WELD_REACH));
    if (k >= 0) {
      points[k] = [...place];
      return true;
    }
    const edge = points.findIndex((point, i) => {
      const next = points[(i + 1) % points.length];
      return distToSeg(...place, ...point, ...next) <= WELD_REACH;
    });
    if (edge >= 0) {
      points.splice(edge + 1, 0, [...place]);
      return true;
    }
  }
  return false;
}
/** Areas whose borders come so near to some places that they can be one border with them. */
const neighboursAt = (record, places) =>
  zones.filter(
    (zone) =>
      zone !== record &&
      places.some((place) =>
        ringsOfShape(zone).some((ring) =>
          ring.some(
            (point, k) =>
              distToSeg(...place, ...point, ...ring[(k + 1) % ring.length]) <= WELD_REACH,
          ),
        ),
      ),
  );

/** Gives neighbours the points of an area and, for a whole border, the area those of its neighbours. */
function weldBorders(record, neighbours, places, isWhole) {
  const own = isWhole ? neighbours.flatMap((zone) => ringsOfShape(zone).flat()) : [];
  for (const zone of neighbours) for (const place of places) weldPoint(zone, place);
  for (const place of own) {
    const isFar = !places.some((one) => areNear(one, place, WELD_REACH));
    if (isFar) weldPoint(record, place);
  }
}

/** @param {boolean} isShared the whole border is common with every neighbour that it touches */
function setBorderShared(record, isShared) {
  if (!isShared) {
    if (mayChangeContours([record])) changeContours([record], () => delete record.border);
    return;
  }
  const places = ringsOfShape(record)
    .flat()
    .map((place) => [...place]);
  const neighbours = [
    ...new Set([
      ...neighboursAt(record, places),
      ...zones.filter(
        (zone) => zone !== record && neighboursAt(zone, ringsOfShape(zone).flat()).includes(record),
      ),
    ]),
  ];
  joinBorders(record, neighbours, () => {
    weldBorders(record, neighbours, places, true);
    record.border = 'shared';
  });
}
function joinBorders(record, neighbours, change) {
  const records = [record, ...neighbours];
  if (!mayChangeContours(records)) {
    renderToolBody();
    return;
  }
  const before = shapesBefore(records);
  pushUndo();
  change();
  if (settleContours(records, before))
    toast(
      neighbours.length
        ? `Граница стала общей с областями: ${neighbours.length}`
        : 'Рядом нет других областей. Граница станет общей, когда они появятся и совпадут с ней',
    );
}

const edgeOf = (record, {ring, k}) => {
  const points = ringAt(record, ring);
  return [points[k], points[(k + 1) % points.length]];
};
const isEdgeLinked = (record, point) =>
  edgeOf(record, point).every((place) => hasSeamAt(record, place));

/** Links the stretch after a point with the neighbour there, or lets it go. */
function toggleEdgeLink(record, point) {
  const edge = edgeOf(record, point).map((place) => [...place]);
  if (isEdgeLinked(record, point)) {
    if (!mayChangeContours([record])) return;
    changeContours([record], () =>
      putSeams(
        record,
        record.seams.filter((seam) => !edge.some((place) => areNear(seam, place))),
      ),
    );
    return;
  }
  const neighbours = zones.filter(
    (zone) =>
      zone !== record && edge.every((place) => neighboursAt(record, [place]).includes(zone)),
  );
  if (!neighbours.length) {
    showBlock(null, {reason: 'У этого отрезка нет соседней области: связывать его не с чем'});
    return;
  }
  joinBorders(record, neighbours, () => {
    weldBorders(record, neighbours, edge, false);
    const fresh = edge.filter((place) => !hasSeamAt(record, place));
    putSeams(record, [...(record.seams || []), ...fresh].slice(0, MAX_SEAM_POINTS));
  });
}
