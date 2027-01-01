/* ================= Control points of one line on the 2D map: handles, drags, the chosen point and its numbers ================= */
// A drag works on a copy of the points: the line itself changes once, when the button goes up, as one step of undo.

/**
 * @typedef {{x: number, y: number}} LinePoint in cells of the map, with the numbers that its line gives to a point
 * @typedef {object} PointField
 * @property {string} key of the point
 * @property {string} name
 * @property {number} least
 * @property {number} most
 * @property {string} [usual] what an empty field means; without it the field cannot be empty
 *
 * @typedef {object} PointLine a line whose points are in work
 * @property {object|string} key another one forgets the chosen point
 * @property {LinePoint[]} points
 * @property {number[]} locked numbers of the stretches that stay; stretch k goes from point k to point k + 1
 * @property {() => boolean} mayChange says itself why not
 * @property {(points: LinePoint[], change: {moved?: number, added?: number, removed?: number}) => void} put one step
 * @property {(k: number) => void} [lock] locks a stretch or lets it go
 * @property {PointField[]} fields
 * @property {boolean} [isClosed] an outline
 */

/** @type {{key: any, chosen: number, drag: ?{k: number, at: number[], points: LinePoint[], isNew: boolean, isMoved: boolean}}} */
const lineWork = {key: null, chosen: -1, drag: null};

/** @returns {?PointLine} the line whose points the map shows */
function shownPointLine() {
  if (space !== 'map' || draft || isDrawingPaused()) return null;
  const line = tool === 'crest' ? crestPointLine() : selectedWaterLine();
  if (line && line.key !== lineWork.key)
    Object.assign(lineWork, {key: line.key, chosen: -1, drag: null});
  return line;
}
/** With «Выбор» the points of the one watercourse, lake or road that is selected. @returns {?PointLine} */
function selectedWaterLine() {
  const refs = tool === 'select' ? selectedRefs() : [];
  if (refs.length !== 1) return null;
  const [{list, record}] = refs;
  if (list === 'lakes') return isEditableOutline(record) ? lakePointLine(record) : null;
  if (list === 'roads') return record.ctrl ? roadPointLine(record) : null;
  return list === 'rivers' && record.ctrl ? riverPointLine(record) : null;
}
/** The point after another one; the outline of a lake goes round. */
const pointAfter = ({points}, k) => points[(k + 1) % points.length];
const stretchCount = ({points, isClosed}) => points.length - (isClosed ? 0 : 1);
const isPointLocked = ({locked}, k) => locked.includes(k - 1) || locked.includes(k);
const middleOfPoints = (one, other) => ({x: (one.x + other.x) / 2, y: (one.y + other.y) / 2});

/* ---------- the pointer ---------- */

/** @returns {?{k: number, isNew: boolean}} the handle under a press; a new one stands in the middle of stretch k */
function pointHandleAt(line, [sx, sy]) {
  const isAt = ({x, y}) => {
    const [px, py] = toScreen(x, y);
    return Math.hypot(px - sx, py - sy) <= HANDLE_REACH;
  };
  const k = line.points.findIndex(isAt);
  if (k >= 0) return {k, isNew: false};
  const stretches = Array.from({length: stretchCount(line)}, (_, i) => i);
  const stretch = stretches.findIndex(
    (i) => hasMiddleHandle(line, i) && isAt(middleOfPoints(line.points[i], pointAfter(line, i))),
  );
  return stretch >= 0 ? {k: stretch, isNew: true} : null;
}
function hasMiddleHandle(line, k) {
  const {points, locked} = line;
  const [one, other] = [points[k], pointAfter(line, k)];
  return (
    !locked.includes(k) &&
    Math.hypot(one.x - other.x, one.y - other.y) * cam.zoom >= LEAST_EDGE_FOR_MIDDLE
  );
}
/** @returns {boolean} whether the press belongs to a point and to nothing else */
function pressLinePoint(at) {
  const line = shownPointLine();
  const handle = line && pointHandleAt(line, at);
  if (!handle) return false;
  const points = line.points.map((point) => ({...point}));
  let {k} = handle;
  if (handle.isNew) {
    points.splice(k + 1, 0, pointBetween(points[k], pointAfter(line, k)));
    k++;
  }
  lineWork.drag = {k, at, points, isNew: handle.isNew, isMoved: false};
  if (!handle.isNew) chooseLinePoint(k);
  needsDraw = true;
  return true;
}
/** A new point takes the middle of the numbers of its neighbours; one that neither of them has is left out. */
function pointBetween(one, other) {
  const point = middleOfPoints(one, other);
  for (const key of new Set([...Object.keys(one), ...Object.keys(other)]))
    if (key !== 'x' && key !== 'y') {
      const known = [one[key], other[key]].filter(Number.isFinite);
      point[key] = known.reduce((sum, value) => sum + value, 0) / known.length;
    }
  return point;
}
function dragLinePoint([x, y], at) {
  const {drag} = lineWork;
  const line = shownPointLine();
  if (!line || !lineWork.drag) return;
  if (!drag.isMoved) {
    if (Math.hypot(at[0] - drag.at[0], at[1] - drag.at[1]) <= CLICK_SLOP) return;
    const isHeld = !drag.isNew && isPointLocked(line, drag.k);
    if (isHeld)
      showBlock(null, {reason: 'Точка стоит у закреплённого отрезка. Сначала отпустите его'});
    if (isHeld || !line.mayChange()) {
      lineWork.drag = null;
      return;
    }
    drag.isMoved = true;
  }
  const spot = snapMoved([x, y], null);
  const [toX, toY] = (spot ? [spot.x, spot.y] : [x, y]).map((value) => clamp(value, 0, N));
  Object.assign(drag.points[drag.k], {x: roundCell(toX), y: roundCell(toY)});
  needsDraw = true;
}
function endLinePoint() {
  const {k, points, isNew, isMoved} = lineWork.drag;
  lineWork.drag = null;
  const line = shownPointLine();
  if (!line || (!isMoved && !isNew)) return;
  if (!isMoved && !line.mayChange()) return;
  lineWork.chosen = k;
  line.put(points, isNew ? {added: k} : {moved: k});
  pointsChanged();
}

/* ---------- the chosen point ---------- */

function pointsChanged() {
  needsDraw = true;
  renderToolBody();
}
function chooseLinePoint(k) {
  lineWork.chosen = k;
  pointsChanged();
}
function addAfterLinePoint(line, k) {
  const from = Math.min(k, stretchCount(line) - 1);
  if (line.locked.includes(from)) {
    showBlock(null, {reason: 'Отрезок закреплён. Сначала отпустите его'});
    return;
  }
  if (!line.mayChange()) return;
  const points = [...line.points];
  points.splice(from + 1, 0, pointBetween(points[from], pointAfter(line, from)));
  lineWork.chosen = from + 1;
  line.put(points, {added: from + 1});
  pointsChanged();
}
function removeLinePoint(line, k) {
  const reason =
    line.points.length <= (line.isClosed ? 3 : 2)
      ? line.isClosed
        ? 'У контура должно остаться хотя бы три точки'
        : 'У линии должно остаться хотя бы две точки'
      : isPointLocked(line, k)
        ? 'Точка стоит у закреплённого отрезка. Сначала отпустите его'
        : '';
  if (reason) showBlock(null, {reason});
  if (reason || !line.mayChange()) return;
  lineWork.chosen = Math.max(0, k - 1);
  line.put(
    line.points.filter((_, i) => i !== k),
    {removed: k},
  );
  pointsChanged();
}
/** @returns {boolean} whether the key was for the points */
function pressPointKey(key) {
  const line = shownPointLine();
  if (!line || !line.points[lineWork.chosen]) return false;
  if (key === 'Delete') removeLinePoint(line, lineWork.chosen);
  else if (key === 'Escape') chooseLinePoint(-1);
  else return false;
  return true;
}

/* ---------- «Свойства» ---------- */

/** @param {PointLine} line @returns {HTMLElement[]} the chosen point, its numbers and what can be done with it */
function linePointSection(line) {
  const {points, locked, fields, lock} = line;
  const k = lineWork.chosen;
  const point = points[k];
  const go = (to) => chooseLinePoint((to + points.length) % points.length);
  const title = point ? `Точка ${k + 1} из ${points.length}` : `Точек: ${points.length}`;
  const parts = [
    makeElement('b', 'panelLabel', title),
    buttonRow(
      cardButton('pointBefore', 'Предыдущая', () => go(point ? k - 1 : points.length - 1)),
      cardButton('pointNext', 'Следующая', () => go(k + 1)),
    ),
  ];
  if (!point) {
    parts.push(hintLine('Тяните точку по карте. Кружок между точками добавляет новую.'));
    return parts;
  }
  for (const field of fields) parts.push(pointFieldRow(line, k, field));
  parts.push(
    buttonRow(
      cardButton('pointAdd', 'Добавить точку', () => addAfterLinePoint(line, k)),
      cardButton('pointDrop', 'Удалить точку', () => removeLinePoint(line, k)),
    ),
  );
  if (lock && k < points.length - 1)
    parts.push(
      buttonRow(
        cardButton('pointLock', 'Закрепить отрезок до следующей', () => lock(k), {
          isOn: locked.includes(k),
        }),
      ),
    );
  return parts;
}
function pointFieldRow(line, k, {key, name, least, most, usual}) {
  const input = document.createElement('input');
  const value = line.points[k][key];
  Object.assign(input, {type: 'number', step: 'any', min: least, max: most});
  input.value = value ?? '';
  if (usual) input.placeholder = tr(usual);
  input.onchange = () => {
    const typed = parseFloat(input.value);
    const isEmpty = usual && !input.value.trim();
    if ((!Number.isFinite(typed) && !isEmpty) || !line.mayChange()) {
      input.value = value ?? '';
      return;
    }
    const {[key]: old, ...rest} = line.points[k];
    const point = isEmpty ? rest : {...rest, [key]: clamp(typed, least, most)};
    line.put(replaceIn(line.points, line.points[k], point), {});
    pointsChanged();
  };
  input.onkeydown = (e) => e.key === 'Enter' && input.blur();
  return labelledField(`point-${key}`, name, input);
}

/* ---------- drawing ---------- */

function drawLinePoints() {
  const line = shownPointLine();
  if (!line) return;
  const {drag, chosen} = lineWork;
  const points = drag?.points || line.points;
  const shown = {...line, points};
  ctx.save();
  if (drag?.isMoved) drawMovedLine(points, !!line.isClosed);
  for (const k of line.locked) drawLockedStretch(points[k], points[k + 1]);
  points.forEach((point, k) => {
    if (!drag && k < stretchCount(line) && hasMiddleHandle(shown, k)) {
      const {x, y} = middleOfPoints(point, pointAfter(shown, k));
      const [sx, sy] = toScreen(x, y);
      ctx.beginPath();
      ctx.arc(sx, sy, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      ctx.fill();
      ctx.strokeStyle = '#141414';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    const isChosen = k === (drag ? drag.k : chosen);
    const colour = isChosen ? '#ffd23f' : isPointLocked(line, k) ? '#b9c2c7' : '#fff';
    drawHandle([point.x, point.y], isChosen ? 6 : 4, colour);
  });
  ctx.restore();
}
/** The way through the points while one of them is being dragged. */
function drawMovedLine(points, isClosed) {
  const places = placesOf(points);
  tracePoints(isClosed ? places : smoothPath(places), isClosed);
  for (const [colour, width] of [
    ['rgba(20,20,20,.75)', 5],
    ['#ffd23f', 2.5],
  ]) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}
function drawLockedStretch(one, other) {
  tracePoints(
    [
      [one.x, one.y],
      [other.x, other.y],
    ],
    false,
  );
  ctx.strokeStyle = 'rgba(20,20,20,.7)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([3, 4]);
  ctx.stroke();
  ctx.setLineDash([]);
}
