/* ================= Settlements: one building, street or wall of a settlement ================= */
// Parts are plain records of the settlement. One that a person has changed gets `isKept`: a new plan is made round it.
// On the 2D map parts are dragged with the same handles as placed objects; in 3D they are chosen and changed by numbers.

const PART_KINDS = {buildings: 'Здание', streets: 'Улица', walls: 'Стена'};
/**
 * @typedef {{kind: 'buildings'|'streets'|'walls', index: number}} TownPart
 * @typedef {{kind: 'move'|'turn'|'scale'|'end', from: number[], at: number[], isMoved: boolean, next: ?object, corner?: number[], index?: number}} PartDrag
 */
/** @type {?{town: object, part: ?TownPart, isOutlining: boolean, ring: number[][], drag: ?PartDrag}} */
let townWork = null;

/** @returns {?object} the settlement whose parts are in work; the work ends with its selection */
function townInWork() {
  if (!townWork) return null;
  if (!isHome() || armedTool() !== 'select' || selectedTown() !== townWork.town) townWork = null;
  return townWork?.town || null;
}
function enterTown(town) {
  townWork = {town, part: null, isOutlining: false, ring: [], drag: null};
  propsTab = 'selection';
  renderToolBody();
  followObjectFrame();
}
function leaveTown() {
  townWork = null;
  renderToolBody();
  needsDraw = true;
}
const partOfTown = ({town, part}) => (part && town[part.kind][part.index]) || null;
const middleOf = (pts) =>
  [0, 1].map((axis) => pts.reduce((sum, p) => sum + p[axis], 0) / pts.length);

/** What lies at a place: a building, then a wall, then a street. @returns {?TownPart} */
function townPartAt(town, [x, y]) {
  const reach = (half) => half / mppNow() + 3 / cam.zoom;
  const isOnLine = (pts, half, isClosed = false) =>
    nearestOnLine(isClosed ? [...pts, pts[0]] : pts, [x, y]).away <= reach(half);
  const found = {
    buildings: town.buildings.findLastIndex(({pts}) => pointInPoly(x, y, pts)),
    walls: town.walls.findIndex(({pts, thick, closed}) => isOnLine(pts, thick || 2.5, closed)),
    streets: town.streets.findIndex(({pts, width}) => isOnLine(pts, width / 2)),
  };
  const kind = Object.keys(found).find((key) => found[key] >= 0);
  return kind ? {kind, index: found[kind]} : null;
}

/* ---------- changes ---------- */

/** @param {object} part @param {ObjectMove} move @returns {object} */
function movedPart(part, {shift = [0, 0], turn = 0, scale = 1, pivot}) {
  const way = turnOf(turn);
  const put = ([x, y, ...rest]) => {
    const [east, south] = turnedPoint([(x - pivot[0]) * scale, (y - pivot[1]) * scale], way);
    return [pivot[0] + east + shift[0], pivot[1] + south + shift[1]]
      .map((v) => roundPlace(clamp(v, 0, N)))
      .concat(rest);
  };
  return {...part, pts: part.pts.map(put), ...(part.towers && {towers: part.towers.map(put)})};
}
/** One step: another part in the place of one, or nothing. @param {?object} next */
function putTownPart({town, part}, next) {
  if (!mayEdit() || !mayChangeRecord('towns', town)) return false;
  pushUndo();
  const list = [...town[part.kind]];
  if (next) list[part.index] = {...next, isKept: true};
  else list.splice(part.index, 1);
  town[part.kind] = list;
  if (!next) townWork.part = null;
  townPartsChanged();
  return true;
}
function townPartsChanged() {
  saveActive();
  objectsChanged();
  if (isSceneShown() && T3) placePois3D();
}
const changeTownPart = (change) => {
  const part = partOfTown(townWork);
  if (part) putTownPart(townWork, change(part));
};
const shiftTownPart = (move) =>
  changeTownPart((part) => movedPart(part, {pivot: middleOf(part.pts), ...move}));
/** A building beside the chosen one, or in the middle of the settlement. */
function addBuilding() {
  const {town, part} = townWork;
  const source = part?.kind === 'buildings' ? partOfTown(townWork) : town.buildings[0];
  if (!source || !mayEdit() || !mayChangeRecord('towns', town)) return;
  const size = townBounds(source.pts).span;
  const copy = movedPart(source, {shift: [size + 2 / mppNow(), 0], pivot: middleOf(source.pts)});
  pushUndo();
  town.buildings = [...town.buildings, {...copy, isKept: true}];
  townWork.part = {kind: 'buildings', index: town.buildings.length - 1};
  townPartsChanged();
}

/* ---------- a plan round what stays ---------- */

/** @returns {{buildings: object[], streets: object[], walls: object[]}} */
const keptParts = (town) =>
  Object.fromEntries(
    Object.keys(PART_KINDS).map((kind) => [kind, town[kind].filter(({isKept}) => isKept)]),
  );
const keptCount = (town) => Object.values(keptParts(town)).flat().length;

/** What a new plan must not touch. @returns {{isFree: (pts: number[][], isLine?: boolean) => boolean}} */
function roomAroundKept({buildings, streets, walls}) {
  const mpp = mppNow();
  const hulls = buildings.map(({pts}) => hullOf(pts));
  const lines = [
    ...streets.map(({pts, width}) => ({pts, half: width / 2 + 1})),
    ...walls.map(({pts, thick, closed}) => ({
      ...{pts: closed ? [...pts, pts[0]] : pts, half: (thick || 2.5) + 1},
    })),
  ];
  const isFree = (pts, isLine = false) => {
    const own = isLine ? pts : hullOf(pts);
    if (hulls.some((hull) => shortestWayOut(hull, own).depth * mpp > -0.5)) return false;
    return !lines.some(({pts: line, half}) => {
      const isNear = (place) => nearestOnLine(line, place).away * mpp < half;
      // a street may cross a kept one, but not lie on it
      if (isLine) return pts.every(isNear);
      return pts.some(isNear) || line.some(([x, y]) => pointInPoly(x, y, pts));
    });
  };
  return {isFree};
}
/** A new plan inside an outline only. */
function rebuildTownPart(town, ring) {
  if (!hasTownPlan(town)) return;
  const isOut = ({pts, isKept}) => isKept || !pointInPoly(...middleOf(pts), ring);
  const kept = Object.fromEntries(
    Object.keys(PART_KINDS).map((kind) => [kind, town[kind].filter(isOut)]),
  );
  const options = {...town.options, seed: town.options.seed + 7919};
  const next = planTown(town.outline, town.name, options, {
    kept,
    isWanted: (pts) => pointInPoly(...middleOf(pts), ring),
  });
  if (next.error) {
    toast(next.error);
    return;
  }
  if (!mayEdit() || !mayChangeRecord('towns', town)) return;
  pushUndo();
  for (const kind of Object.keys(PART_KINDS)) town[kind] = next[kind];
  Object.assign(town, {options, population: next.population});
  Object.assign(townWork, {part: null, isOutlining: false, ring: []});
  townPartsChanged();
}

/* ---------- the pointer ---------- */

/** The corners that the handles of a part stand at, in cells. */
const partCorners = ({pts}) => {
  if (pts.length === 4) return pts;
  const {x0, y0, x1, y1} = townBounds(pts);
  return cornersOfRect({x0, y0, x1, y1});
};
/** @returns {ObjectHandle[]} in pixels of the window */
function partHandles(project) {
  const part = townWork.drag?.next || partOfTown(townWork);
  if (!part || space !== 'map') return [];
  if (townWork.part.kind !== 'buildings')
    return part.pts.map((place, index) => ({kind: 'end', at: project(place, 0), index}));
  const places = partCorners(part);
  const corners = places.map((place) => project(place, 0));
  const middle = middleOf(corners);
  const front = [0, 1].map((axis) => (corners[0][axis] + corners[1][axis]) / 2);
  const away = Math.hypot(front[0] - middle[0], front[1] - middle[1]) || 1;
  const turnAt = front.map((v, axis) => v + ((v - middle[axis]) / away) * HANDLE_GAP_PX);
  return [
    {kind: 'turn', at: turnAt, from: front},
    ...corners.map((at, k) => ({kind: 'scale', at, corner: places[k]})),
  ];
}
/** @returns {boolean} whether the press belongs to the parts */
function pressTown(e, place) {
  if (tool !== 'select' || draft || !townInWork()) return false;
  const at = [e.clientX, e.clientY];
  if (townWork.isOutlining) {
    townWork.ring.push(place.map(roundPlace));
    followObjectFrame();
    return true;
  }
  const handle = objectHandleAt({handles: partHandles(placeProjector())}, at);
  if (!handle) {
    const part = townPartAt(townWork.town, place);
    townWork.part = part;
    renderToolBody();
    followObjectFrame();
    if (!part) return false; // beside the parts the map works as usual
  }
  const {corner, index} = handle || {};
  townWork.drag = {
    ...{kind: handle?.kind || 'move', from: place, at, corner, index},
    ...{isMoved: false, next: null},
  };
  return true;
}
function dragTown(e, place) {
  const {drag, isOutlining, ring} = townWork || {};
  if (isOutlining && e.buttons & 1) {
    const last = ring.at(-1);
    if (last && Math.hypot(last[0] - place[0], last[1] - place[1]) * cam.zoom > 9)
      ring.push(place.map(roundPlace));
    return true;
  }
  const part = drag && partOfTown(townWork);
  if (!part) return false;
  if (!drag.isMoved && Math.hypot(e.clientX - drag.at[0], e.clientY - drag.at[1]) <= CLICK_SLOP)
    return true;
  drag.isMoved = true;
  drag.next = draggedPart(part, drag, place, e.shiftKey);
  needsDraw = true;
  return true;
}
/** @param {boolean} isStepped turns in steps of 15° */
function draggedPart(part, {kind, from, corner, index}, place, isStepped) {
  const pivot = middleOf(part.pts);
  if (kind === 'move')
    return movedPart(part, {pivot, shift: [place[0] - from[0], place[1] - from[1]]});
  if (kind === 'end') {
    const pts = part.pts.map((p, k) => (k === index ? place.map(roundPlace) : p));
    return {...part, pts, ...(part.towers && {towers: towersAfter(part, index, place)})};
  }
  if (kind === 'scale') {
    const size = (at) => Math.hypot(at[0] - pivot[0], at[1] - pivot[1]);
    return movedPart(part, {pivot, scale: clamp(size(place) / (size(corner) || 1), 0.2, 5)});
  }
  const angle = (at) => (Math.atan2(at[1] - pivot[1], at[0] - pivot[0]) * 180) / Math.PI;
  const turn = angle(place) - angle(from);
  return movedPart(part, {pivot, turn: isStepped ? Math.round(turn / 15) * 15 : turn});
}
/** A tower that stands at a corner of a wall goes along with it. */
function towersAfter({pts, towers}, index, place) {
  const [x, y] = pts[index];
  const isHere = ([tx, ty]) => Math.hypot(tx - x, ty - y) * mppNow() < 1;
  return towers.map((tower) => (isHere(tower) ? [...place.map(roundPlace), tower[2]] : tower));
}
function endTownDrag(isCancelled) {
  const drag = townWork?.drag;
  if (!drag) return;
  townWork.drag = null;
  if (drag.next && !isCancelled) putTownPart(townWork, drag.next);
}
/** A click of the 3D view while the parts are in work. */
function clickTown3D(place) {
  if (!townInWork()) return false;
  if (townWork.isOutlining) townWork.ring.push(place.map(roundPlace));
  else {
    const part = withSceneReach(() => townPartAt(townWork.town, place));
    if (!part && !pointInPoly(...place, townWork.town.outline || [])) return false;
    townWork.part = part;
    renderToolBody();
  }
  followObjectFrame();
  return true;
}
/** A double click on a settlement goes inside; while its outline is drawn it ends the outline. */
function openTownAt(e) {
  if (townInWork()) {
    if (townWork.isOutlining) finishTownRing();
    return true;
  }
  const {left, top} = cv.getBoundingClientRect();
  const [ref] = refsAt(...toMap(e.clientX - left, e.clientY - top));
  if (ref?.list !== 'towns' || selectedTown() !== ref.record) return false;
  enterTown(ref.record);
  return true;
}
function finishTownRing() {
  const {town, ring} = townWork;
  if (ring.length > 2) rebuildTownPart(town, ring);
  else Object.assign(townWork, {isOutlining: false, ring: []});
  renderToolBody();
}
/** @returns {boolean} whether the key has done something here */
function pressTownKey(key) {
  if (!townInWork()) return false;
  const {drag, ring, isOutlining, part} = townWork;
  if (key === 'Escape') {
    if (drag) townWork.drag = null;
    else if (ring.length) townWork.ring = [];
    else if (isOutlining) townWork.isOutlining = false;
    else if (part) townWork.part = null;
    else townWork = null;
    renderToolBody();
  } else if (key === 'Enter' && isOutlining) finishTownRing();
  else if (key === 'Delete' && isOutlining) ring.pop();
  else if (key === 'Delete' && part) putTownPart(townWork, null);
  else return key === 'Delete'; // the settlement itself is not deleted while its parts are in work
  needsDraw = true;
  return true;
}

/** What the work shows over the view. */
function townMarks(project) {
  const {ring, drag, part} = townWork;
  const put = ([x, y]) => project([x, y], space === 'scene' ? shownGroundAt(x, y) : 0);
  const marks = [];
  if (ring.length) {
    marks.push(frameMark('pad', pathOf(ring.map(put), ring.length > 2)));
    for (const at of ring.map(put)) if (at) marks.push(frameMark('grip', 'M-4 -4H4V4H-4Z', at));
  }
  const now = partOfTown(townWork);
  if (!now) return marks;
  const isRing = part.kind === 'buildings' || now.closed;
  if (drag?.next) marks.push(frameMark('ghost', pathOf(now.pts.map(put), isRing)));
  marks.push(frameMark('outline', pathOf((drag?.next || now).pts.map(put), isRing)));
  for (const handle of partHandles(project))
    marks.push(...handleMarks(handle.kind === 'end' ? {...handle, kind: 'scale'} : handle));
  return marks;
}
