/* ================= «Править внутри»: single plants of a zone, added ones and glades ================= */
/** @type {?{zone: object, mode: ''|'add'|'glade', kind: number|'fill', member: ?GroveMember, drag: ?object, glade: number[][]}} */
let groveWork = null;

/** @returns {?object} the zone that is being edited inside; the work ends with its selection */
function groveInWork() {
  if (!groveWork) return null;
  const isSelected = isHome() && selectedRefs().some(({record}) => record === groveWork.zone);
  if (!isSelected || armedTool() !== 'select') groveWork = null;
  return groveWork?.zone || null;
}
function enterGrove(zone) {
  const ref = {list: 'vegZones', record: zone};
  if (!isSameRef(selectedRefs()[0], ref) || selectedRefs().length > 1) putSelection([ref]);
  const canAddTrees = zone.perHa > 0 || !groveOf(zone)?.rules.fill;
  groveWork = {
    ...{zone, mode: '', kind: canAddTrees ? mainSpecies(zone) * PLANT_VARIANTS : 'fill'},
    ...{member: null, drag: null, glade: []},
  };
  moreOpen.groveInside = true;
  propsTab = 'selection';
  objectsChanged();
  followObjectFrame();
}
function leaveGrove() {
  groveWork = null;
  renderToolBody();
  needsDraw = true;
}
const mainSpecies = ({share}) => share.indexOf(Math.max(...share));
function setGroveMode(mode) {
  Object.assign(groveWork, {mode: groveWork.mode === mode ? '' : mode, glade: [], member: null});
  renderToolBody();
  followObjectFrame();
}

/* ---------- changes ---------- */

/** One step: new edits for the zone. @param {(edits: GroveEdits) => GroveEdits} change */
function changeGroveEdits(zone, change) {
  const ref = {list: 'vegZones', record: zone};
  if (!mayEdit() || !mayChangeRefs([ref])) return false;
  const edits = change(readGroveEdits(zone.edits));
  if (edits.removed.length + edits.added.length > MAX_GROVE_EDITS) {
    showBlock(null, {reason: `В одной роще помещается правок: ${MAX_GROVE_EDITS}`});
    return false;
  }
  pushUndo();
  zone.edits = edits;
  groveChanged();
  return true;
}
function groveChanged() {
  saveActive();
  objectsChanged();
  followPlaced3D();
}
/** The edits without one plant: an added one goes, a grown one leaves a hole. */
function withoutMember(edits, {added, x, y, key, zone}) {
  const isSame = (one) => one.x === added.x && one.y === added.y && one.kind === added.kind;
  if (added) return {...edits, added: edits.added.filter((one) => !isSame(one))};
  const {seed} = groveOf(zone) || {seed: 0};
  const hole = {x: roundPlace(x), y: roundPlace(y), key, ...(seed && {seed})};
  return {...edits, removed: [...edits.removed, hole]};
}
function removeMember() {
  const {zone, member} = groveWork;
  if (!member) return;
  if (changeGroveEdits(zone, (edits) => withoutMember(edits, member))) groveWork.member = null;
}
/** Moves, turns or changes one plant: it leaves the generator and becomes one put by hand. */
function changeMember(change) {
  const {zone, member} = groveWork;
  const {x, y, turn, size, kind} = {...member, ...change};
  const plant = {
    ...{x: roundPlace(x), y: roundPlace(y), turn: roundTurn(turn)},
    ...{size: clamp(+size.toFixed(3), 0.05, 20), kind},
  };
  const isDone = changeGroveEdits(zone, (edits) => {
    const rest = withoutMember(edits, member);
    return {...rest, added: [...rest.added, plant]};
  });
  if (isDone && groveWork) {
    groveWork.member = {...member, ...plant, added: plant, key: undefined};
    renderToolBody();
  }
}
function addMember([x, y]) {
  const {zone, kind} = groveWork;
  if (!isInArea(x, y, zone)) {
    showBlock(null, {reason: 'Посадить можно внутри контура этой рощи'});
    return;
  }
  const turn = Math.round(cellDice(Math.round(x * 100), Math.round(y * 100), 5)[0] * 360);
  const size = ((zone.sMin ?? 0.75) + (zone.sMax ?? 1.15)) / 2;
  const plant = {x: roundPlace(x), y: roundPlace(y), turn, size: kind === 'fill' ? 1 : size, kind};
  changeGroveEdits(zone, (edits) => ({...edits, added: [...edits.added, plant]}));
}
function finishGlade() {
  const {zone, glade} = groveWork;
  groveWork.glade = [];
  if (glade.length < 3) return;
  changeGroveEdits(zone, (edits) => ({...edits, glades: [...edits.glades, glade]}));
}

/* ---------- the pointer on the 2D map ---------- */

const memberAt = (place) => {
  const reach = Math.max(1, (6 * mppNow()) / cam.zoom);
  return membersNear(groveWork.zone, place, reach)[0] || null;
};
/** @returns {boolean} whether the press belongs to the plants */
function pressGrove(e, place) {
  if (tool !== 'select' || draft || !isWithinMap(...place)) return false;
  if (e.altKey && !groveInWork()) {
    const ref = refsAt(...place).find(({list}) => list === 'vegZones');
    if (!ref) return false;
    enterGrove(ref.record);
  }
  if (!groveInWork()) return false;
  if (groveWork.mode === 'add') addMember(place);
  else if (groveWork.mode === 'glade') groveWork.glade.push(place.map(roundPlace));
  else {
    const member = memberAt(place);
    groveWork.member = member;
    if (!member) return false; // beside the plants the map works as usual
    groveWork.drag = member && {from: place, at: [e.clientX, e.clientY], isMoved: false, to: null};
    renderToolBody();
  }
  followObjectFrame();
  return true;
}
function dragGrove(e, place) {
  const {drag, mode} = groveWork || {};
  if (mode === 'glade' && e.buttons & 1) {
    const last = groveWork.glade.at(-1);
    if (last && Math.hypot(last[0] - place[0], last[1] - place[1]) * cam.zoom > 9)
      groveWork.glade.push(place.map(roundPlace));
    return true;
  }
  if (!drag) return false;
  if (!drag.isMoved && Math.hypot(e.clientX - drag.at[0], e.clientY - drag.at[1]) <= CLICK_SLOP)
    return true;
  drag.isMoved = true;
  const {member} = groveWork;
  drag.to = [member.x + place[0] - drag.from[0], member.y + place[1] - drag.from[1]];
  needsDraw = true;
  return true;
}
function endGroveDrag(isCancelled) {
  const drag = groveWork?.drag;
  if (!drag) return;
  groveWork.drag = null;
  if (drag.to && !isCancelled) changeMember({x: drag.to[0], y: drag.to[1]});
}
/** A click of the 3D view while the plants are in work. */
function clickGrove3D(place) {
  if (!groveInWork()) return false;
  if (groveWork.mode === 'add') addMember(place);
  else if (groveWork.mode === 'glade') groveWork.glade.push(place.map(roundPlace));
  else {
    groveWork.member = membersNear(groveWork.zone, place, 3)[0] || null;
    renderToolBody();
  }
  followObjectFrame();
  return true;
}
/** @returns {boolean} whether the key has done something here */
function pressGroveKey(key) {
  if (!groveInWork()) return false;
  const {mode, glade, drag, member} = groveWork;
  if (key === 'Escape') {
    if (drag) groveWork.drag = null;
    else if (glade.length) groveWork.glade = [];
    else if (mode) setGroveMode(mode);
    else leaveGrove();
  } else if (key === 'Enter' && glade.length) finishGlade();
  else if (key === 'Delete' && glade.length) glade.pop();
  else if (key === 'Delete' && member) removeMember();
  else return key === 'Delete'; // the grove itself is not deleted while its plants are in work
  needsDraw = true;
  return true;
}

/** What the work shows over the view. */
function groveMarks(project) {
  const {member, drag, glade, zone} = groveWork;
  const isScene = space === 'scene';
  const put = ([x, y]) => project([x, y], isScene ? shownGroundAt(x, y) : 0);
  const marks = (groveOf(zone)?.edits.glades || []).map((ring) =>
    frameMark('padrim', pathOf(ring.map(put))),
  );
  if (glade.length) {
    const points = glade.map(put);
    marks.push(frameMark('pad', pathOf(points, glade.length > 2)));
    for (const at of points) if (at) marks.push(frameMark('grip', 'M-4 -4H4V4H-4Z', at));
  }
  if (!member) return marks;
  const at = put(drag?.to || [member.x, member.y]);
  const radius = isScene ? 14 : Math.max(8, (member.reach * cam.zoom) / mppNow() + 4);
  if (at) {
    const r = radius.toFixed(1);
    marks.push(frameMark('outline', `M${r} 0A${r} ${r} 0 1 1 -${r} 0A${r} ${r} 0 1 1 ${r} 0`, at));
  }
  return marks;
}

/** A double click on a grove goes inside. @returns {boolean} whether there was one */
function openGroveAt(e) {
  const {left, top} = cv.getBoundingClientRect();
  if (groveInWork()) {
    if (groveWork.mode === 'glade') finishGlade();
    return true;
  }
  const [ref] = refsAt(...toMap(e.clientX - left, e.clientY - top));
  if (ref?.list !== 'vegZones') return false;
  enterGrove(ref.record);
  return true;
}
