/* ================= Placed objects: dragging them and their handles in both views ================= */
// A press on a selected object or on its handle belongs to it; any other press pans, turns the camera or draws a frame as
// before. The step of undo is made at the first real movement, so one gesture is one step. Everything is worked out from
// the start of the drag. Numbers typed meanwhile set the value exactly.

/**
 * @typedef {object} ObjectDrag
 * @property {'move'|'turn'|'scale'|'height'|'pivot'} kind
 * @property {string} view
 * @property {number[]} at where the press was, in pixels of the window
 * @property {number[]} grip from the pointer to the anchor of the objects, in pixels
 * @property {MovedObject[]} moved
 * @property {number[]} pivot
 * @property {number} base shown height of the plane that an object with its own height moves in
 * @property {boolean} isMoved
 * @property {?Step} step
 * @property {string} typed
 * @property {''|'x'|'y'} axis the direction that is locked
 * @property {ObjectMove} move
 * @property {?ObjectHandle} handle
 */
/** @type {?ObjectDrag} */
let objectDrag = null;

const draggedRecord = () => objectDrag?.moved[0]?.ref.record || null;

/* ---------- the press ---------- */

/** Whether a point of the window lies on one of the objects in hand. */
function isOnHand(refs, at) {
  if (space === 'scene') {
    const under = placedUnder3D(at);
    if (under) return refs.some(({record}) => record === under);
  }
  const found = refsUnder(at);
  return !!found.length && refs.some((ref) => isSameRef(ref, found[0]));
}

/** @param {PointerEvent} e @returns {boolean} whether the press belongs to the objects in hand */
function pressObject(e) {
  const isPlain = !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey;
  const frame = objectDrag ? null : frameInHand();
  if (!frame || editBlock()) return false;
  const at = [e.clientX, e.clientY];
  const handle = objectHandleAt(frame, at);
  if (!handle && (!isPlain || isFraming || !isOnHand(frame.refs, at))) return false;
  const pivot = pivotOf(frame.refs);
  const [{record}] = frame.refs;
  const anchor = placeProjector()([record.x, record.y], frame.base) || at;
  objectDrag = {
    ...{kind: handle?.kind || 'move', view: space, at, handle, pivot, base: frame.base},
    grip: [anchor[0] - at[0], anchor[1] - at[1]],
    moved: rememberPlaces(frame.refs),
    ...{isMoved: false, step: null, typed: '', axis: '', move: {pivot}},
  };
  followObjectFrame();
  return true;
}

/** The place of the anchor for a pointer: on the ground, or at the height that the object keeps. */
function anchorPlace([x, y]) {
  const {grip, view: viewId, base} = objectDrag;
  const at = [x + grip[0], y + grip[1]];
  if (viewId !== 'scene') {
    const {left, top} = cv.getBoundingClientRect();
    return toMap(at[0] - left, at[1] - top);
  }
  if (draggedRecord().isOnSurface !== false) return terrainHit3D(...at);
  return placeOnPlane3D(at, base);
}
/** Where the line of sight crosses a level. @param {number} height as it is shown @returns {?number[]} */
function placeOnPlane3D([clientX, clientY], height) {
  const {left, top, width, height: tall} = T3.renderer.domElement.getBoundingClientRect();
  const ray = rayThrough3D({
    x: (2 * (clientX - left)) / width - 1,
    y: 1 - (2 * (clientY - top)) / tall,
  }).ray;
  const level = new T3.THREE.Plane(new T3.THREE.Vector3(0, 1, 0), -height * built.upm);
  const hit = ray.intersectPlane(level, new T3.THREE.Vector3());
  return hit && [hit.x, hit.z].map((v) => clamp((v / 1000 + 0.5) * N, 0, N - POI_EDGE));
}

/* ---------- the movement ---------- */

function shiftOfDrag(at) {
  const place = anchorPlace(at);
  if (!place) return null;
  const [{was}] = objectDrag.moved;
  const main = draggedRecord();
  const isFlat = objectDrag.view !== 'scene';
  const spot = isFlat
    ? snapMoved(place, main)
    : isSnapping() && findSnap(sceneLens(place, at), place, main);
  const to = spot ? [spot.x, spot.y] : place;
  return lockedShift([to[0] - was.x, to[1] - was.y]);
}
/** The way along the chosen axes, when a direction is locked. @param {number[]} shift in cells */
function lockedShift(shift) {
  const {axis} = objectDrag;
  if (!axis) return shift;
  const [cos, sin] = turnOf(axesTurn(objectDrag.moved[0].ref));
  const along = axis === 'x' ? [cos, sin] : [-sin, cos];
  const way = shift[0] * along[0] + shift[1] * along[1];
  return along.map((v) => v * way);
}
const angleTo = ([x, y], [px, py]) => (Math.atan2(y - py, x - px) * 180) / Math.PI;

/** @param {number[]} at of the pointer in the window @returns {?ObjectMove} */
function moveOfDrag(at, isFine) {
  const {kind, pivot, at: from, view: viewId} = objectDrag;
  if (kind === 'move') {
    const shift = shiftOfDrag(at);
    return shift && {pivot, shift};
  }
  const middle = placeProjector()(pivot, objectDrag.base);
  if (!middle) return null;
  if (kind === 'turn') {
    let turn = angleTo(at, middle) - angleTo(from, middle);
    if (viewId === 'scene') turn = turnOnGround(from, at) ?? turn;
    return {pivot, turn: isFine ? turn : Math.round(turn / 5) * 5};
  }
  if (kind === 'scale') {
    const [now, was] = [at, from].map(([x, y]) => Math.hypot(x - middle[0], y - middle[1]));
    return {pivot, scale: clamp(now / Math.max(was, 4), 0.05, 20)};
  }
  const {record} = objectDrag.moved[0].ref;
  const metres = scenePointAt([record.x, record.y], objectDrag.base + 1);
  const pixels = metres ? Math.abs(metres[1] - middle[1]) : 1;
  return {pivot, rise: (from[1] - at[1]) / Math.max(pixels, 0.05)};
}
/** The camera squeezes a turn, so in 3D it is taken from the places under the pointer. */
function turnOnGround(from, at) {
  const [was, now] = [from, at].map((point) => placeOnPlane3D(point, objectDrag.base));
  return was && now ? angleTo(now, objectDrag.pivot) - angleTo(was, objectDrag.pivot) : null;
}

/** The value of a drag as a number that can be typed. */
function dragValue({shift, turn, scale, rise}) {
  if (shift) return Math.hypot(...shift) * mppNow();
  if (turn !== undefined) return turn;
  return scale ?? rise;
}
/** The same movement with a typed value. @returns {ObjectMove} */
function typedMove(move) {
  const value = readTypedSum(objectDrag.typed, dragValue(move));
  if (value === null) return move;
  if (move.turn !== undefined) return {...move, turn: value};
  if (move.scale !== undefined) return {...move, scale: clamp(value, 0.05, 20)};
  if (move.rise !== undefined) return {...move, rise: value};
  const length = Math.hypot(...move.shift) || 1;
  return {...move, shift: move.shift.map((v) => ((v / length) * value) / mppNow())};
}

/** Makes the step of the gesture. @returns {boolean} false when the objects must not be changed: the drag has ended */
function beginObjectMove() {
  const refs = objectDrag.moved.map(({ref}) => ref);
  if (objectDrag.kind === 'pivot') return true;
  if (!mayEdit(objectDrag.view) || !mayChangeRefs(refs)) {
    objectDrag = null;
    return false;
  }
  objectDrag.step = pushUndo({name: 'Перемещение объектов'});
  return true;
}
/** @param {PointerEvent} e */
function dragObject(e) {
  const at = [e.clientX, e.clientY];
  if (!objectDrag.isMoved) {
    if (Math.hypot(at[0] - objectDrag.at[0], at[1] - objectDrag.at[1]) <= CLICK_SLOP) return;
    if (!beginObjectMove()) return;
    objectDrag.isMoved = true;
  }
  // an undo in the middle of the gesture has put other records in
  if (objectDrag.step && !isStillNewest(objectDrag.step)) {
    objectDrag = null;
    return;
  }
  objectDrag.pointer = at;
  objectDrag.isFine = e.shiftKey;
  followDrag();
}
function followDrag() {
  const {pointer, isFine, moved, kind} = objectDrag;
  if (kind === 'pivot') {
    const place = anchorOfPivot(pointer);
    if (place)
      setPivot(
        moved.map(({ref}) => ref),
        place,
      );
    return;
  }
  const move = moveOfDrag(pointer, isFine);
  if (!move) return;
  objectDrag.move = objectDrag.typed ? typedMove(move) : move;
  applyMove(moved, objectDrag.move);
  needsDraw = true;
  followPlaced3D();
}
function anchorOfPivot(at) {
  if (space === 'scene') return placeOnPlane3D(at, objectDrag.base);
  const {left, top} = cv.getBoundingClientRect();
  return toMap(at[0] - left, at[1] - top);
}

/** @param {?PointerEvent} e none when the press was ended from outside @returns {boolean} whether it was only a click */
function endObjectDrag(e) {
  const {isMoved, kind, move, moved} = objectDrag;
  objectDrag = null;
  if (!isMoved) return !!e && kind === 'move';
  if (kind !== 'pivot') {
    lastTransform = move;
    const refs = moved.map(({ref}) => ref);
    followArrays(refs, move);
    // a pivot goes with the objects that it was put to
    if (move.shift && ownPivot.key === refsKey(refs))
      setPivot(
        refs,
        ownPivot.place.map((v, axis) => v + move.shift[axis]),
      );
    placedChanged();
  }
  return false;
}
/** Esc and a second finger put everything back. @returns {boolean} whether there was a drag */
function cancelObjectDrag() {
  if (!objectDrag) return false;
  const {step, moved} = objectDrag;
  objectDrag = null;
  if (isStillNewest(step)) cancelStep();
  else if (!step) for (const {ref, was} of moved) Object.assign(ref.record, was);
  followPlaced3D();
  needsDraw = true;
  return true;
}
/** @type {?ObjectMove} for «Повторить» */
let lastTransform = null;

/* ---------- numbers and directions during a drag ---------- */

const DRAG_KEYS = /^[0-9.,+\-*/()=%]$/;
window.addEventListener(
  'keydown',
  (e) => {
    if (!objectDrag || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') {
      cancelObjectDrag();
      orbit.isSpent = orbit.ptrs.size > 0; // the same press must not turn the camera
      if (panning) panning.isSpent = true;
    } else if (e.code === 'KeyX' || e.code === 'KeyY') {
      const axis = e.code === 'KeyX' ? 'x' : 'y';
      objectDrag.axis = objectDrag.axis === axis ? '' : axis;
    } else if (e.key === 'Backspace') objectDrag.typed = objectDrag.typed.slice(0, -1);
    else if (DRAG_KEYS.test(e.key)) objectDrag.typed += e.key;
    else return;
    e.preventDefault();
    e.stopPropagation();
    if (objectDrag?.isMoved) followDrag();
  },
  true,
);

/** What the label says about the movement. @returns {string[]} */
function dragTexts() {
  const {move, typed, axis, kind} = objectDrag;
  const record = draggedRecord();
  const texts = [];
  if (move.shift) texts.push(`${tr('Сдвиг')}: ${metresText(Math.hypot(...move.shift) * mppNow())}`);
  if (move.turn !== undefined) texts.push(`${tr('Поворот')}: ${+move.turn.toFixed(1)}°`);
  if (move.scale !== undefined) texts.push(`${tr('Масштаб')}: ×${+move.scale.toFixed(2)}`);
  if (kind === 'height' || (move.shift && record.isOnSurface === false))
    texts.push(`${tr('Над землёй')}: ${metresText(liftOfPlaced(record))}`);
  if (axis) texts.push(`${tr('Только по оси')} ${axis.toUpperCase()}`);
  if (typed) texts.push(`= ${typed}`);
  return texts;
}

/** The start stays visible. */
function startMarks(project) {
  const {moved, base, kind} = objectDrag;
  if (kind === 'pivot') return [];
  const isScene = space === 'scene';
  return moved.slice(0, MOST_OUTLINES).flatMap(({ref, was}) => {
    if (ref.list !== 'placed') return [];
    const ghost = {...ref.record, ...was};
    const height = isScene ? (moved.length === 1 ? base : shownBaseOf(ghost)) : 0;
    const outline = placedOutline(ghost).map((place) => project(place, height));
    const ends = [
      [was.x, was.y],
      [ref.record.x, ref.record.y],
    ].map((place) => project(place, height));
    return [frameMark('ghost', pathOf(outline)), frameMark('way', pathOf(ends, false))];
  });
}
