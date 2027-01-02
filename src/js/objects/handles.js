/* ================= Placed objects: outline, handles, contact and the label over the active view ================= */
// One drawing over the view serves the 2D map and the 3D view: only the way from a place to the screen differs. It is
// brought up to date in every frame while something is selected or dragged, because the camera may move.

const HANDLE_GAP_PX = 30; // from the object to the handles of turning and of the height
const HANDLE_GRIP_PX = 13;
const MOST_OUTLINES = 200; // more selected objects get one frame together

const objectFrame = document.createElementNS(SVG_NS, 'svg');
objectFrame.classList.add('objectframe');
objectFrame.setAttribute('aria-hidden', 'true');
const objectLabel = document.createElement('div');
objectLabel.className = 'objectlabel';
objectLabel.setAttribute('role', 'status');

/* ---------- the way to the screen ---------- */

/** A height as the 3D view shows it. The 2D map has no use for it and may be open before there is any 3D ground. */
const heightIn3D = (altitude) => (built ? toShown(altitude) : 0);
/** Height of the displayed ground or of the water on it, in metres as they are shown. @type {GroundAt} */
const shownGroundAt = (x, y) => (built ? toShown(Math.max(surfaceAt(x, y), seaLevel())) : 0);
/** The base of an object in the 3D view: as far from that ground as it is from the ground of the map. */
const shownBaseOf = (record) => supportUnder(record, shownGroundAt) + liftOfPlaced(record);

/** @returns {?number[]} pixels of the window of a place at a shown height */
function scenePointAt([x, y], height) {
  const point = new T3.THREE.Vector3(
    (x / N - 0.5) * 1000,
    height * built.upm,
    (y / N - 0.5) * 1000,
  );
  point.project(T3.camera);
  if (point.z < -1 || point.z > 1) return null;
  const {left, top, width, height: tall} = T3.renderer.domElement.getBoundingClientRect();
  return [left + ((point.x + 1) / 2) * width, top + ((1 - point.y) / 2) * tall];
}
const isGroundReady3D = () => !!T3?.terrain && !!built && $('load3d').hidden;
/** @returns {(place: number[], height: number) => ?number[]} */
function placeProjector() {
  if (space === 'scene') return scenePointAt;
  const project = flatScreenPoint();
  return (place) => project(place);
}

/* ---------- what is in hand ---------- */

/** @returns {Ref[]} the selected objects that can be moved right now */
function refsInHand() {
  if (!active || !isHome() || isDrawingPaused() || armedTool() !== 'select') return [];
  if (space === 'scene' && (!isGroundReady3D() || isWalkMoving() || WALK.isAiming)) return [];
  const isShown = recordSight(layerView());
  return splitLocked(selectedRefs().filter(isMovable)).free.filter(({list, record}) =>
    isShown(list, record),
  );
}

/** The corners of the frame round the objects, in cells: along the object itself when there is one. */
function handFrameCorners(refs) {
  const placed = refs.filter(({list}) => list === 'placed');
  if (placed.length === 1 && refs.length === 1) {
    const [{record}] = placed;
    const [x0, z0, x1, z1] = shapeOfPlaced(record).box;
    return cornersOfRect({x0, y0: z0, x1, y1: z1}).map(cellsOfObject(record));
  }
  const places = refs.flatMap(({list, record}) => recordOutline(list, record));
  const [xs, ys] = [0, 1].map((axis) => places.map((place) => place[axis]));
  return cornersOfRect({
    ...{x0: arrayMin(xs), y0: arrayMin(ys), x1: arrayMax(xs), y1: arrayMax(ys)},
  });
}

/**
 * @typedef {{kind: 'turn'|'scale'|'height'|'pivot', at: number[], corner?: number[]}} ObjectHandle `at` in pixels of the window
 * @typedef {{refs: Ref[], corners: ?number[][], handles: ObjectHandle[], base: number}} FrameInHand
 */
/** @returns {?FrameInHand} */
function frameInHand() {
  const refs = refsInHand();
  const placed = refs.filter(({list}) => list === 'placed');
  if (!placed.length) return refs.length ? {refs, corners: null, handles: [], base: 0} : null;
  const isScene = space === 'scene';
  const project = placeProjector();
  const base = isScene ? shownBaseOf(placed[0].record) : 0;
  const places = handFrameCorners(refs);
  const corners = places.map((place) => project(place, base));
  if (!corners.every(Boolean)) return {refs, corners: null, handles: [], base};
  const pivot = pivotOf(refs);
  const handles = corners.map((at, k) => ({kind: 'scale', at, corner: places[k]}));
  const middle = [0, 1].map((axis) => corners.reduce((sum, at) => sum + at[axis], 0) / 4);
  const front = [0, 1].map((axis) => (corners[0][axis] + corners[1][axis]) / 2);
  const away = Math.hypot(front[0] - middle[0], front[1] - middle[1]) || 1;
  const turnAt = front.map((v, axis) => v + ((v - middle[axis]) / away) * HANDLE_GAP_PX);
  handles.unshift({kind: 'turn', at: turnAt, from: front});
  if (isScene) {
    const {record} = placed[0];
    const top = project([record.x, record.y], base + shapeOfPlaced(record).height * record.scale);
    if (top) handles.unshift({kind: 'height', at: [top[0], top[1] - HANDLE_GAP_PX], from: top});
  }
  const pivotAt = project(pivot, base);
  // a small object would be covered by its own pivot, so there it can only be seen
  const size = Math.hypot(corners[0][0] - corners[2][0], corners[0][1] - corners[2][1]);
  if (pivotAt) handles.push({kind: 'pivot', at: pivotAt, isFixed: size < 70 && refs.length === 1});
  return {refs, corners, handles, base};
}

/** @param {number[]} at in pixels of the window @returns {?ObjectHandle} */
function objectHandleAt(frame, [x, y]) {
  const near = frame.handles
    .filter(({isFixed}) => !isFixed)
    .map((handle) => ({handle, away: Math.hypot(handle.at[0] - x, handle.at[1] - y)}))
    .filter(({away}) => away <= HANDLE_GRIP_PX)
    .sort((a, b) => a.away - b.away);
  return near[0]?.handle || null;
}

/* ---------- drawing ---------- */

const pathOf = (points, isClosed = true) =>
  points.every(Boolean)
    ? points.map(([x, y], k) => `${k ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('') +
      (isClosed ? 'Z' : '')
    : '';
const ROTATE_GLYPH = 'M5 -3A6 6 0 1 0 6 2M5.500 -7V-2.500H1';
const HEIGHT_GLYPH = 'M0 -7V7M-4 -3L0 -7L4 -3M-4 3L0 7L4 3';

/** A mark with its look and, for a handle, its place. */
function frameMark(look, shape, at = null) {
  return {look, shape, at};
}
function handleMarks({kind, at, from}) {
  const line = from ? [frameMark('stem', pathOf([from, at], false))] : [];
  if (kind === 'scale') return [frameMark('grip', 'M-5 -5H5V5H-5Z', at)];
  if (kind === 'pivot')
    return [frameMark('pivot', 'M-9 0H9M0 -9V9M5 0A5 5 0 1 1 -5 0A5 5 0 1 1 5 0', at)];
  return [
    ...line,
    frameMark('grip', 'M11 0A11 11 0 1 1 -11 0A11 11 0 1 1 11 0', at),
    frameMark('glyph', kind === 'turn' ? ROTATE_GLYPH : HEIGHT_GLYPH, at),
  ];
}

/** Where an object touches the ground: a dot; over the ground a ring, in the ground a cross. */
function contactMarks(record, project) {
  const isScene = space === 'scene';
  const {points} = contactOf(record);
  const support = isScene ? shownBaseOf(record) : 0;
  return points.flatMap(({place, away}) => {
    const at = project(place, support);
    if (!at) return [];
    if (Math.abs(away) <= CONTACT_SLACK)
      return [frameMark('touch', 'M3 0A3 3 0 1 1 -3 0A3 3 0 1 1 3 0', at)];
    const ground = isScene ? project(place, support - away) : null;
    const line = ground
      ? [frameMark(away > 0 ? 'gapline' : 'sunkline', pathOf([at, ground], false))]
      : [];
    return away > 0
      ? [
          ...line,
          frameMark('gap', 'M4.500 0A4.500 4.500 0 1 1 -4.500 0A4.500 4.500 0 1 1 4.500 0', at),
        ]
      : [...line, frameMark('sunk', 'M-4 -4L4 4M4 -4L-4 4', at)];
  });
}
function outlineMark(record, project, look) {
  const base = space === 'scene' ? shownBaseOf(record) : 0;
  return frameMark(look, pathOf(placedOutline(record).map((place) => project(place, base))));
}

/** @returns {object[]} everything that lies over the view now */
function marksInView() {
  if (space === 'scene' && !isGroundReady3D()) return [];
  const project = placeProjector();
  const preview = placedPreview();
  if (preview) return [outlineMark(preview, project, 'outline'), ...contactMarks(preview, project)];
  const frame = frameInHand();
  const marks = [];
  const placed = (frame?.refs || [])
    .filter(({list}) => list === 'placed')
    .map(({record}) => record);
  if (objectDrag?.isMoved) marks.push(...startMarks(project));
  if (placed.length <= MOST_OUTLINES)
    marks.push(...placed.map((record) => outlineMark(record, project, 'outline')));
  if (frame?.corners && placed.length > 1) marks.push(frameMark('box', pathOf(frame.corners)));
  if (placed.length === 1) marks.push(...contactMarks(placed[0], project));
  marks.push(...workMarks(project), ...checkMarks(project));
  marks.push(...territoryPickMarks(project));
  if (frame && objectDrag?.kind !== 'move') marks.push(...frame.handles.flatMap(handleMarks));
  return marks;
}

/** What «Разместить» would put under the pointer. @returns {?PlacedObject} */
function placedPreview() {
  if (!isHome() || armedTool() !== 'poi' || !isModelPlaced() || isDrawingPaused()) return null;
  if (space === 'map') {
    if (!hover || !isWithinMap(...hover)) return null;
    const spot = snapOnMap(hover);
    return newPlaced(...(spot ? [spot.x, spot.y] : hover));
  }
  if (!isGroundReady3D() || !restingHover3D) return null;
  const at = terrainHit3D(restingHover3D.clientX, restingHover3D.clientY);
  return at && newPlaced(...at);
}

/* ---------- the label ---------- */

/** @returns {?{lines: string[], at: number[]}} */
function labelInView() {
  const project = placeProjector();
  const preview = placedPreview();
  const about = preview || (objectDrag?.isMoved ? draggedRecord() : null);
  if (!about) return null;
  const base = space === 'scene' && about.id ? shownBaseOf(about) : 0;
  const at = project([about.x, about.y], base);
  if (!at) return null;
  const contact = about.id ? contactOf(about).text : '';
  return {lines: [...(preview ? [] : dragTexts()), contact].filter(Boolean), at};
}

let isFrameRunning = false;
let shownMarks = '';
function drawObjectFrame() {
  isFrameRunning = false; // an error in this frame must not stop the next one from being asked for
  const label = labelInView();
  const marks = marksInView();
  if (!marks.length && !label && !needsObjectFrame()) {
    shownMarks = '';
    objectFrame.remove();
    objectLabel.remove();
    return;
  }
  const pane = viewPane(space);
  const {left, top} = pane.getBoundingClientRect();
  if (objectFrame.parentElement !== pane) pane.append(objectFrame, objectLabel);
  const text = JSON.stringify([marks, left, top]);
  if (text !== shownMarks) {
    shownMarks = text;
    objectFrame.replaceChildren(...marks.map((mark) => markElement(mark, left, top)));
  }
  objectLabel.hidden = !label;
  if (label) {
    setText(objectLabel, label.lines.map(tr).join('\n'));
    objectLabel.style.transform = `translate(${label.at[0] - left + 24}px, ${label.at[1] - top + 24}px)`;
  }
  isFrameRunning = true;
  requestAnimationFrame(drawObjectFrame);
}
function markElement({look, shape, at}, left, top) {
  const group = document.createElementNS(SVG_NS, 'g');
  const [x, y] = at ? [at[0] - left, at[1] - top] : [-left, -top];
  group.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
  group.dataset.look = look;
  for (const part of ['halo', 'line']) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('class', part);
    path.setAttribute('d', shape);
    group.append(path);
  }
  return group;
}
/** Whether something may have to be drawn in the next frame. */
const needsObjectFrame = () =>
  !!objectDrag ||
  (isHome() && armedTool() === 'poi' && isModelPlaced()) ||
  refsInHand().length > 0 ||
  hasObjectWork() ||
  isCheckShown() ||
  isPickingTerritory();

/** Called whenever the selection, the tool or the view may be another one. */
function followObjectFrame() {
  if (isFrameRunning || !active || !needsObjectFrame()) return;
  isFrameRunning = true;
  drawObjectFrame();
}
