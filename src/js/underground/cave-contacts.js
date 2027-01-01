/* ================= Where two routes meet: crossings in plan and volumes that really touch ================= */
// A contact is told by the distance between the bores, a crossing only by the plan. «Оставить» is kept in the route as
// `kept: [{id, x, y}]`, the other route and the place, so a contact elsewhere is told again.

const TOUCH_SHARE = 0.9; // of the radius: the relief of the wall makes a bore a little narrower
const TOUCH_PIECE = 24; // rings in a piece with a ball around it

/**
 * @typedef {object} CaveMeeting
 * @property {boolean} isContact
 * @property {number[]} routes places in `active.caves`
 * @property {number[][]} at the middle of each bore there: x, y, z in metres
 * @property {number[]} along the way along each bore
 * @property {number} gap metres of rock between the walls, negative in a contact
 * @property {number} reach both radii together
 */

const ballsOf = ({rings}) => {
  const balls = [];
  for (let first = 0; first < rings.length - 1; first += TOUCH_PIECE) {
    const last = Math.min(rings.length - 1, first + TOUCH_PIECE);
    const centre = rings[Math.floor((first + last) / 2)].at;
    let reach = 0;
    for (let k = first; k <= last; k++)
      reach = Math.max(reach, Math.hypot(...minus3(rings[k].at, centre)) + rings[k].r);
    balls.push({first, last, centre, reach});
  }
  return balls;
};

/** Every stretch where two bores overlap, at its deepest place. */
function touchesOf(one, other) {
  const nearest = new Map(); // ring of the first bore → {gap, at, along, reach}
  const others = ballsOf(other);
  for (const ball of ballsOf(one))
    for (const far of others) {
      if (Math.hypot(...minus3(ball.centre, far.centre)) > ball.reach + far.reach) continue;
      for (let k = ball.first; k <= ball.last; k++)
        for (let j = far.first; j < far.last; j++) {
          const [ring, a, b] = [one.rings[k], other.rings[j], other.rings[j + 1]];
          const way = minus3(b.at, a.at);
          const t = clamp(dot3(minus3(ring.at, a.at), way) / (dot3(way, way) || 1), 0, 1);
          const at = addScaled(a.at, way, t);
          const reach = (ring.r + lerp(a.r, b.r, t)) * TOUCH_SHARE;
          const gap = Math.hypot(...minus3(ring.at, at)) - reach;
          if (gap >= 0 || gap >= (nearest.get(k)?.gap ?? 0)) continue;
          nearest.set(k, {gap, reach, at: [ring.at, at], along: [ring.s, lerp(a.s, b.s, t)]});
        }
    }
  const runs = [];
  let last = -9;
  for (const k of [...nearest.keys()].sort((a, b) => a - b)) {
    const touch = nearest.get(k);
    if (k > last + 1) runs.push(touch);
    else if (touch.gap < runs.at(-1).gap) runs[runs.length - 1] = touch;
    last = k;
  }
  return runs;
}

/** Where the lines of two routes cross on the map, whatever lies between them. */
function crossingsOf(one, other) {
  const found = [];
  for (let i = 1; i < one.length; i++)
    for (let j = 1; j < other.length; j++) {
      const [a, b, c, d] = [one[i - 1], one[i], other[j - 1], other[j]];
      const [ux, uz, vx, vz] = [b[0] - a[0], b[2] - a[2], d[0] - c[0], d[2] - c[2]];
      const turn = ux * vz - uz * vx;
      if (Math.abs(turn) < 1e-9) continue;
      const t = ((c[0] - a[0]) * vz - (c[2] - a[2]) * vx) / turn;
      const s = ((c[0] - a[0]) * uz - (c[2] - a[2]) * ux) / turn;
      if (t < 0 || t > 1 || s < 0 || s > 1) continue;
      const mix = (from, to, part) => from.map((value, k) => lerp(value, to[k], part));
      const [p, q] = [mix(a, b, t), mix(c, d, s)];
      const reach = p[3] + q[3];
      found.push({at: [p, q], along: [0, 0], reach, gap: Math.abs(p[1] - q[1]) - reach});
    }
  return found;
}

const isSharedPoint = (one, other) =>
  one.points.some((p) =>
    other.points.some((q) => p.x === q.x && p.y === q.y && p.depth === q.depth),
  );
const planDistance = (p, q) => Math.hypot(p[0] - q[0], p[2] - q[2]);

let meetingsFound = {key: '', list: []};
/** @returns {CaveMeeting[]} contacts first; points that both routes already share are none */
function caveMeetings() {
  const solids = active.caves.map((c) => BORES.solids.get(boreKey(c)));
  if (solids.some((solid) => !solid)) return [];
  const key = JSON.stringify(active.caves.map((c, i) => [boreKey(c), solids[i].made]));
  if (meetingsFound.key === key) return meetingsFound.list;
  const list = [];
  active.caves.forEach((one, i) =>
    active.caves.slice(i + 1).forEach((other, k) => {
      const j = i + 1 + k;
      const shared = isSharedPoint(one, other) ? sharedPlaces(one, other) : [];
      const isShared = ({at, reach}) =>
        shared.some((place) => Math.hypot(...minus3(place, at[0])) < reach * 2);
      const touches = touchesOf(solids[i].bore, solids[j].bore).filter((t) => !isShared(t));
      const crossings = crossingsOf(boreRoute(one).points, boreRoute(other).points).filter(
        (cross) =>
          !isShared(cross) &&
          !touches.some(({at, reach}) => planDistance(at[0], cross.at[0]) < reach * 2),
      );
      const routes = [i, j];
      list.push(...touches.map((touch) => ({...touch, routes, isContact: true})));
      list.push(...crossings.map((cross) => ({...cross, routes, isContact: false})));
    }),
  );
  list.sort((a, b) => b.isContact - a.isContact || a.gap - b.gap);
  meetingsFound = {key, list};
  return list;
}
function sharedPlaces(one, other) {
  const {points} = boreRoute(one);
  return points.filter((_, k) => isSharedPoint({points: [one.points[k]]}, other));
}

/* ---------- what can be done with a contact ---------- */

const pagePlace = ([x, , z]) => ({
  x: pageCoord(x / meta.km + 500),
  y: pageCoord(z / meta.km + 500),
});
function keptMark({routes, at, reach}) {
  const [one, other] = routes.map((i) => active.caves[i]);
  const {x, y} = pagePlace(at[0]);
  return one.kept?.find(
    (mark) => mark.id === other.id && Math.hypot(mark.x - x, mark.y - y) * meta.km < reach * 2,
  );
}
/** Remembers or forgets that a contact is meant to be. The shape of the routes stays. */
function keepContact(meeting, isKept) {
  if (!mayEdit()) return;
  const mark = keptMark(meeting);
  const [one, other] = meeting.routes.map((i) => active.caves[i]);
  pushUndo();
  if (isKept) {
    other.id ||= newStructureId();
    one.kept = [...(one.kept || []), {id: other.id, ...pagePlace(meeting.at[0])}];
  } else {
    one.kept = one.kept.filter((item) => item !== mark);
    if (!one.kept.length) delete one.kept;
  }
  commitCave();
}

/** Both routes get the same point between their bores, as one step. */
function joinRoutes({routes, at, along}) {
  if (!mayEdit()) return;
  const middle = at[0].map((value, k) => (k < 3 ? (value + at[1][k]) / 2 : value));
  const place = pagePlace(middle);
  const depth = clamp(caveHeight({...place, depth: 0}) - middle[1], 0, 9000);
  const shared = {...place, depth: +depth.toFixed(2)};
  const marks = routes.map((i) => BORES.solids.get(boreKey(active.caves[i])).bore.marks);
  pushUndo();
  routes.forEach((i, side) => putSharedPoint(active.caves[i], shared, marks[side], along[side]));
  commitCave();
  toast('Маршруты соединены общей точкой');
}
function putSharedPoint(c, shared, marks, along) {
  const {points} = c;
  const [x, y, z] = boreRoute({...c, points: [shared]}).points[0];
  const awayFrom = (p) =>
    Math.hypot(...minus3(boreRoute({...c, points: [p]}).points[0], [x, y, z]));
  const near = points.findIndex((p) => awayFrom(p) < (p.radius || c.radius));
  if (near >= 0) {
    Object.assign(points[near], shared);
    return;
  }
  if (points.length < 2) {
    points.push(shared);
    return;
  }
  // stations in one place have one mark between them, then the nearest stretch is told by the numbers left
  const after = marks.findIndex((mark) => mark > along);
  const next = after < 0 ? points.length - 1 : clamp(after, 1, points.length - 1);
  const neighbours = [points[next - 1], points[next]];
  const isOwn = neighbours.some(({radius}) => radius);
  const radii = neighbours.map(({radius}) => radius || c.radius);
  points.splice(next, 0, {...shared, ...(isOwn && {radius: (radii[0] + radii[1]) / 2})});
}

/* ---------- shown ---------- */

function caveMeetingList() {
  const box = makeElement('div', 'stack');
  const meetings = caveMeetings().filter(({routes}) => routes.every(isCaveShown));
  if (!meetings.length) return box;
  box.append(makeElement('h3', '', 'Пересечения'), ...meetings.map(meetingRow));
  return box;
}
function meetingRow(meeting, k) {
  const {isContact, routes, gap} = meeting;
  const isKept = isContact && !!keptMark(meeting);
  const row = makeElement('div', isContact && !isKept ? 'cavecontact is-contact' : 'cavecontact');
  const names = makeElement('b', '', routes.map((i) => active.caves[i].name).join(' × '));
  names.dataset.noi18n = '';
  const state = isKept
    ? tr('Касаются, оставлено так')
    : isContact
      ? tr('Туннели соприкасаются')
      : `${tr('Пересекаются только в плане. Между стенками')} ${fmtLen(Math.max(0, gap))}`;
  const facts = makeElement('span', isContact && !isKept ? '' : 'hint', state);
  facts.dataset.noi18n = '';
  const show = cardButton(`meetingShow-${k}`, 'Показать', () => showMeeting(meeting));
  const join = cardButton(`meetingJoin-${k}`, 'Соединить', () => joinRoutes(meeting));
  const keep = cardButton(`meetingKeep-${k}`, 'Оставить', () => keepContact(meeting, true));
  const remind = cardButton(`meetingRemind-${k}`, 'Напоминать снова', () =>
    keepContact(meeting, false),
  );
  const buttons = isContact ? [join, isKept ? remind : keep] : [];
  row.append(names, facts, buttonRow(show, ...buttons));
  return row;
}
function showMeeting({at, reach}) {
  if (!built) return;
  const [x, y, z] = at[0];
  Object.assign(orbit, {
    ...{tx: x / meta.km, tz: z / meta.km, ty: (y - built.baseH) * built.upm},
    r: clamp(reach * 8 * built.upm, 35, 800),
  });
  applyOrbit();
}
/** A dot at every meeting, and a grey line over the rock between two routes that only cross in plan. */
function addMeetings3D(group) {
  const {THREE} = T3;
  const place = ([x, y, z]) =>
    new THREE.Vector3(x / meta.km, (y - built.baseH) * built.upm, z / meta.km);
  const overlay = {transparent: true, depthTest: false, depthWrite: false, toneMapped: false};
  for (const meeting of caveMeetings()) {
    if (!meeting.routes.every(isCaveShown)) continue;
    const isOpen = meeting.isContact && !keptMark(meeting);
    const color = isOpen ? 0xff6a55 : 0xb4bcbc;
    const [one, other] = meeting.at.map(place);
    if (!meeting.isContact) {
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([one, other]),
        new THREE.LineBasicMaterial({color, ...overlay}),
      );
      line.renderOrder = 8;
      group.add(line);
    }
    const mark = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: stationDot3D(THREE),
        color,
        sizeAttenuation: false,
        ...overlay,
      }),
    );
    mark.position.copy(one.lerp(other, 0.5));
    mark.renderOrder = 9;
    mark.userData = {size: XRAY_MARK * (isOpen ? 1.5 : 0.9)};
    group.add(mark);
  }
}
