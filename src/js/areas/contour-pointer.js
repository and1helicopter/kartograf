/* ================= Areas: the outline in hand on the 2D map: handles, drags, the line of a cut and its keys ================= */
/** @type {?{record: object, vertices: object[], at: number[], from: number[], step: ?Step, before: ?Map, isWhole: boolean}} */
let contourDrag = null;
/* ---------- the pointer ---------- */

/** What a press near a handle takes. @returns {?{kind: 'point'|'middle'|'whole', ring: number, k: number}} */
function contourHandleAt(record, [sx, sy]) {
  const isAt = (place) => {
    const [x, y] = toScreen(...place);
    return Math.hypot(x - sx, y - sy) <= HANDLE_REACH;
  };
  const vertices = allVertices(record);
  const vertex = vertices.find(({from}) => isAt(from));
  if (vertex) return {kind: 'point', ring: vertex.ring, k: vertex.k};
  const edge = vertices.find(
    (one) => isAt(middleOfEdge(edgeOf(record, one))) && isEdgeLong(record, one),
  );
  if (edge) return {kind: 'middle', ring: edge.ring, k: edge.k};
  const {x, y, width, height} = boxOf(record);
  return isAt([x + width / 2, y + height / 2]) ? {kind: 'whole', ring: 0, k: 0} : null;
}
const middleOfEdge = ([a, b]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
function isEdgeLong(record, point) {
  const [a, b] = edgeOf(record, point);
  return Math.hypot(a[0] - b[0], a[1] - b[1]) * cam.zoom >= LEAST_EDGE_FOR_MIDDLE;
}

/** @returns {boolean} whether the press belongs to the outline in work and to nothing else */
function pressContour(place, at) {
  const record = contourSubject();
  if (!record) return false;
  if (contourWork.mode === 'cut') {
    addCutPoint(place);
    return true;
  }
  const handle = contourHandleAt(record, at);
  if (!handle) return false;
  if (!mayEdit('map')) return true;
  const isWhole = handle.kind === 'whole';
  contourWork.point = isWhole ? null : {ring: handle.ring, k: handle.k};
  contourDrag = {record, at, isWhole, isNew: handle.kind === 'middle', step: null};
  contourDrag.from = place;
  if (handle.kind !== 'middle') renderToolBody();
  needsDraw = true;
  return true;
}

/** The guards are asked when the pointer really moves: a press alone only chooses. */
function beginContourDrag() {
  const {record, isNew, isWhole} = contourDrag;
  if (isNew) {
    const point = insertPoint(record, contourWork.point);
    if (!point) return false;
    contourWork.point = point;
  }
  const {ring, k} = contourWork.point || {};
  const own = isWhole
    ? allVertices(record)
    : [{record, ring, k, from: [...ringAt(record, ring)[k]]}];
  const vertices = withLinked(record, own);
  const records = ownersOf(vertices);
  if (!isNew && !mayChangeContours(records)) return false;
  const before = shapesBefore(records);
  const step = isNew ? newestStep() : pushUndo();
  Object.assign(contourDrag, {vertices, seams: seamsAt(vertices), before, step});
  return true;
}
function dragContour(place, at) {
  const drag = contourDrag;
  if (!drag.step) {
    if (Math.hypot(at[0] - drag.at[0], at[1] - drag.at[1]) <= CLICK_SLOP) return;
    if (!beginContourDrag()) {
      contourDrag = null;
      return;
    }
  }
  if (!isStillNewest(drag.step)) {
    contourDrag = null; // a step back in the middle of the drag has put other records in
    return;
  }
  const {from, isWhole, vertices, seams, record} = drag;
  const spot = isWhole ? null : snapMoved(place, record);
  const target = (spot ? [spot.x, spot.y] : place).map((value) => clamp(value, 0, N));
  const move = isWhole
    ? ([x, y]) => [roundCell(x + place[0] - from[0]), roundCell(y + place[1] - from[1])]
    : () => target.map(roundCell);
  moveVertices(vertices, move, seams);
  needsDraw = true;
}
function endContourDrag() {
  const {step, before, vertices, isNew, record} = contourDrag;
  const {point} = contourWork;
  contourDrag = null;
  if (step && isStillNewest(step)) settleContours(ownersOf(vertices), before);
  else if (isNew && !step && point) addContourPoint(record, point); // a press without a move
}

/* ---------- a cut by hand ---------- */

function addCutPoint(place) {
  const spot = snapMoved(place, null);
  const point = spot ? [spot.x, spot.y] : place;
  const last = contourWork.line.at(-1);
  if (last && areNear(last, point, (CLICK_SLOP * 2) / cam.zoom)) {
    finishCut(); // the second press of a double click
    return;
  }
  contourWork.line.push(point.map(roundCell));
  needsDraw = true;
  renderToolBody();
}
function finishCut() {
  const record = contourSubject();
  const {line} = contourWork;
  if (!record || line.length < 2) {
    showBlock(null, {reason: 'Поставьте хотя бы две точки линии разреза'});
    return;
  }
  Object.assign(contourWork, {mode: '', line: []});
  planContours('split', [areaRef(record)], line);
  needsDraw = true;
  renderToolBody();
}

/** Keys of the work with an outline. @returns {boolean} whether the key was for it */
function pressContourKey(key) {
  if (key === 'Escape' && contourPlan) {
    cancelContourPlan();
    return true;
  }
  const record = contourSubject();
  if (!record) return false;
  const point = chosenPoint(record);
  if (key === 'Escape') setContourMode('');
  else if (key === 'Enter' && contourWork.mode === 'cut') finishCut();
  else if (key === 'Delete' && contourWork.mode === 'cut') {
    contourWork.line.pop();
    needsDraw = true;
    renderToolBody();
  } else if (key === 'Delete' && point) removeContourPoint(record, point);
  else return key === 'Delete'; // the area itself is not deleted while its points are in work
  return true;
}

/* ---------- drawing on the 2D map ---------- */

function drawContourWork() {
  const plan = livingPlan();
  if (plan) drawContourPlan(plan);
  const record = contourSubject();
  if (!record) return;
  ctx.save();
  if (contourWork.mode === 'cut') drawCutLine();
  else drawContourHandles(record);
  ctx.restore();
}
function drawContourPlan({parts}) {
  ctx.save();
  ctx.lineJoin = 'round';
  for (const shape of parts) {
    ctx.beginPath();
    for (const ring of ringsOfShape(shape)) {
      ring.forEach((point, k) => ctx[k ? 'lineTo' : 'moveTo'](...toScreen(...point)));
      ctx.closePath();
    }
    ctx.fillStyle = 'rgba(255,210,63,.28)';
    ctx.fill('evenodd');
    ctx.strokeStyle = 'rgba(20,20,20,.8)';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = '#ffd23f';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  ctx.restore();
}
function drawCutLine() {
  const places = hover ? [...contourWork.line, hover] : contourWork.line;
  tracePoints(places, false);
  ctx.strokeStyle = 'rgba(20,20,20,.8)';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = '#ffd23f';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([8, 5]);
  ctx.stroke();
  ctx.setLineDash([]);
  for (const place of contourWork.line) drawHandle(place, 4, '#ffd23f');
}
function drawHandle(place, half, colour) {
  const [x, y] = toScreen(...place);
  ctx.beginPath();
  ctx.rect(x - half, y - half, half * 2, half * 2);
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.strokeStyle = '#141414';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}
function drawContourHandles(record) {
  const chosen = chosenPoint(record);
  for (const vertex of allVertices(record)) {
    const isChosen = chosen?.ring === vertex.ring && chosen.k === vertex.k;
    if (isEdgeLong(record, vertex)) {
      const [x, y] = toScreen(...middleOfEdge(edgeOf(record, vertex)));
      ctx.beginPath();
      ctx.arc(x, y, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      ctx.fill();
      ctx.strokeStyle = '#141414';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    const isLinked = record.border === 'shared' || hasSeamAt(record, vertex.from);
    drawHandle(vertex.from, isChosen ? 6 : 4, isChosen ? '#ffd23f' : isLinked ? '#7fd1ff' : '#fff');
  }
  const {x, y, width, height} = boxOf(record);
  const [sx, sy] = toScreen(x + width / 2, y + height / 2);
  ctx.beginPath();
  for (const [dx, dy] of [
    [1, 0],
    [0, 1],
  ]) {
    // prettier-ignore
    ctx.moveTo(sx - dx * 8, sy - dy * 8);
    ctx.lineTo(sx + dx * 8, sy + dy * 8);
  }
  for (const [colour, width2] of [
    ['#141414', 5],
    ['#ffd23f', 2.5],
  ]) {
    // prettier-ignore
    ctx.strokeStyle = colour;
    ctx.lineWidth = width2;
    ctx.stroke();
  }
}
