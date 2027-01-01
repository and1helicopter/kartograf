/* ================= Tunnels: the shape of a bore ================= */
// A route becomes one continuous tube: straight spans with rounded corners, a flat floor, wider at
// its stations, closed at both ends. Everything is in metres (x east, y up, z south) and depends
// only on the arguments, so the 3D view, the GLB and whoever walks inside see the same bore. The
// graphics card evaluates the same section, see BORE_GLSL: keep the two in step.
const BORE_PASSAGE = 0.72; // radius between the stations, of the radius of the route
const BORE_FLOOR = 0.55; // depth of the floor below the centre, of the local radius
const BORE_CORNER = 0.33; // how far the path may cut a corner, of the radius of the route
const BORE_SIDES = 48; // vertices around
const BORE_ARC = 0.16; // radians between two rings of a bend
const BORE_RINGS = 1500; // about the most of one route
const BORE_SUNK = 3; // depth below the ground, in radii, where nothing of it can be seen any more
const BORE_REACH = 7; // how far a mouth is extended at most, in radii

const addScaled = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const minus3 = (a, b) => addScaled(a, b, -1);
const unit3 = (a) => addScaled([0, 0, 0], a, 1 / (Math.hypot(...a) || 1));
const cross3 = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** How far the rock stands into the bore (of the local radius): 0 .. 0.17. */
function boreRelief(x, y, z, radius) {
  const k = 4 / radius,
    a = x * k,
    b = y * k,
    c = z * k;
  const wide = Math.sin(a * 0.9 + 1.7 * Math.sin(b * 0.7 + c * 0.4)) * Math.sin(c * 0.8 + b + 0.6),
    mid = Math.sin(a * 2.3 + b * 1.1 + 1.3 * Math.sin(c * 1.9)) * Math.sin(c * 2.6 - b * 2.1 + 1.1),
    small = Math.sin(a * 5.1 - c * 3.7 + Math.sin(b * 4.3)) * Math.sin(b * 5.7 + c * 4.9 + a * 1.3);
  return 0.085 + 0.045 * wide + 0.027 * mid + 0.013 * small;
}

/**
 * Distance from the centre to the wall without its relief.
 * @param {number} up how much the direction points up inside the section, -1..1
 * @param {{r: number, floor: number, round: number}} ring round: 1 where a steep bore has no floor
 */
function boreWall(up, {r, floor, round}) {
  if (up >= 0) return r;
  // upright walls below the centre, then the floor, with a filled corner between them
  const wall = r / Math.sqrt(Math.max(1 - up * up, 0.61)),
    ground = floor / Math.max(-up, 0.001),
    fill = 0.16 * r,
    mix = clamp(0.5 + (0.5 * (ground - wall)) / fill, 0, 1);
  const flat = lerp(ground, wall, mix) - fill * mix * (1 - mix);
  return lerp(flat, r, round);
}

/** 1 on the floor, 0 on the walls: the floor has almost no relief. */
const boreFlatness = (up, wall, {floor, round}) =>
  (1 - round) * smooth(((-up * wall) / floor - 0.72) / 0.25);

/** Stations without repeats, as [x, y, z]. */
function boreStations(points) {
  const out = [];
  for (const p of points)
    if (!out.length || Math.hypot(...minus3(p, out.at(-1))) > 0.01) out.push(p);
  return out;
}

// How far beyond a mouth the bore still touches the ground
function boreExit(from, out, radius, ground) {
  const step = radius / 4,
    floor = radius * BORE_PASSAGE * BORE_FLOOR;
  let length = radius;
  for (let l = step; l <= radius * BORE_REACH; l += step) {
    const [x, y, z] = addScaled(from, out, l);
    length = l;
    if (ground(x, z) < y - floor - radius * 0.15) break;
  }
  return length + radius * 1.25; // the dome at the end stays outside
}

/** Points of the path with their direction, and where its bends and stations are. */
function borePath(stations, extents) {
  const path = [],
    marks = [0],
    bends = [];
  const directions = stations.slice(1).map((p, i) => unit3(minus3(p, stations[i])));
  let along = -extents[0];
  const put = (at, dir) => path.push({at, dir, s: along});
  const line = (from, dir, length, step) => {
    const count = Math.max(1, Math.ceil(length / step));
    for (let k = 1; k <= count; k++) {
      along += length / count;
      put(addScaled(from, dir, (length * k) / count), dir);
    }
  };
  let total = extents[0] + extents[1];
  for (let i = 1; i < stations.length; i++)
    total += Math.hypot(...minus3(stations[i], stations[i - 1]));
  const step = Math.max(Math.min(...stations.map((p) => p[3])) / 6, total / BORE_RINGS);
  let from = addScaled(stations[0], directions[0], -extents[0]);
  put(from, directions[0]);
  for (let i = 1; i < stations.length; i++) {
    const corner = stations[i],
      radius = corner[3],
      dir = directions[i - 1],
      next = directions[i];
    const span = Math.hypot(...minus3(corner, from));
    const turn = next ? Math.acos(clamp(dot3(dir, next), -1, 1)) : 0;
    if (turn < 0.01) {
      line(from, dir, span + (next ? 0 : extents[1]), step);
      marks.push(next ? along : along - extents[1]);
      from = corner;
      continue;
    }
    const half = Math.min(turn, 3) / 2,
      room = 0.48 * Math.min(...[i - 1, i].map((k) => boreSpan(stations, k)));
    const bend = Math.min(
      (BORE_CORNER * radius) / (1 / Math.cos(half) - 1),
      room / Math.tan(half),
      8 * radius,
    );
    const cut = bend * Math.tan(half);
    if (span > cut) line(from, dir, span - cut, step);
    from = path.at(-1).at;
    const side = unit3(minus3(next, addScaled([0, 0, 0], dir, dot3(dir, next)))),
      count = Math.max(2, Math.ceil(turn / Math.min(BORE_ARC, step / bend)));
    const first = along;
    for (let k = 1; k <= count; k++) {
      const angle = (turn * k) / count;
      along = first + bend * angle;
      put(
        addScaled(addScaled(from, dir, bend * Math.sin(angle)), side, bend * (1 - Math.cos(angle))),
        addScaled(addScaled([0, 0, 0], dir, Math.cos(angle)), side, Math.sin(angle)),
      );
    }
    marks.push((first + along) / 2);
    bends.push({from: first, to: along, radius: bend, first: side, dir, turn});
    from = path.at(-1).at;
  }
  return {path, marks, bends};
}

const boreSpan = (stations, k) => Math.hypot(...minus3(stations[k + 1], stations[k]));

/** The radius along a route: even between two stations. @returns {(s: number) => number} */
function radiusAlong(stations, marks) {
  return (s) => {
    let k = 1;
    while (k < marks.length - 1 && s > marks[k]) k++;
    const t = clamp((s - marks[k - 1]) / (marks[k] - marks[k - 1] || 1), 0, 1);
    return lerp(stations[k - 1][3], stations[k][3], t);
  };
}

/**
 * The bore of a route.
 * @param {{points: number[][], mouths: [boolean, boolean],
 *   ground: (x: number, z: number) => number}} route points: [x, y, z, radius] of the stations;
 *   mouths: whether the first and the last station lie on the ground and lead out
 * @returns {{radius: number, rings: object[], marks: number[]}} radius: the widest one; rings: at, dir, side, up, s,
 *   r, floor, round, own (the radius of the route there); marks: s of the stations
 */
function boreOf({points, mouths, ground}) {
  let stations = boreStations(points);
  const isChamber = stations.length < 2,
    radius = Math.max(...stations.map((p) => p[3]));
  if (isChamber) {
    // a single chamber is a bore along its own diameter
    const [[x, y, z]] = stations,
      half = radius * 0.05;
    stations = [
      [x - half, y, z, radius],
      [x + half, y, z, radius],
    ];
  }
  const outward = (a, b) => unit3(minus3(stations.at(a), stations.at(b)));
  const extents = [
    [0, 1],
    [-1, -2],
  ].map(([a, b], k) =>
    mouths[k] && !isChamber
      ? boreExit(stations.at(a), outward(a, b), stations.at(a)[3], ground)
      : stations.at(a)[3] * (isChamber ? 0.95 : 1),
  );
  const {path, marks, bends} = borePath(stations, extents),
    start = path[0].s,
    end = path.at(-1).s;
  // stations inside the rock are chambers
  const wide = marks.filter((_, k) =>
    k === 0 ? !mouths[0] : k === marks.length - 1 ? !mouths[1] : true,
  );
  const radiusAt = radiusAlong(stations, marks);
  let side = null;
  const rings = path.map(({at, dir, s}) => {
    const own = radiusAt(s);
    const rough = side || (Math.hypot(dir[0], dir[2]) > 1e-6 ? [-dir[2], 0, dir[0]] : [1, 0, 0]);
    side = unit3(minus3(rough, addScaled([0, 0, 0], dir, dot3(rough, dir))));
    const chamber = isChamber
      ? 1
      : wide.reduce(
          (most, mark) => Math.max(most, 1 - smooth((Math.abs(s - mark) / own - 0.7) / 1.8)),
          0,
        );
    const base = own * lerp(BORE_PASSAGE, 1, chamber);
    // the ends are domes
    const k = Math.max(0, 1 - Math.min(s - start, end - s) / (own * 0.95));
    const steep = (Math.asin(Math.min(1, Math.abs(dir[1]))) * 180) / Math.PI;
    return {
      at,
      dir,
      s,
      own,
      side,
      up: cross3(side, dir)[1] < 0 ? cross3(dir, side) : cross3(side, dir),
      r: base * Math.sqrt(Math.max(0.03, 1 - k * k)),
      floor: base * BORE_FLOOR,
      round: smooth((steep - 46) / 10),
      tight: tightestBend(bends, s, own),
    };
  });
  return {radius, rings, marks, isChamber};
}

/** The bend that limits how far the wall may stand out towards its centre. */
function tightestBend(bends, s, radius) {
  let best = null;
  for (const {from, to, radius: bend, first, dir, turn} of bends) {
    const away = Math.max(from - s, s - to, 0),
      limit = bend * 0.9 + away * 1.1;
    if (limit > radius * 1.2 || (best && best.limit < limit)) continue;
    const angle = turn * clamp((s - from) / (to - from), 0, 1);
    const towards = addScaled(addScaled([0, 0, 0], first, Math.cos(angle)), dir, -Math.sin(angle));
    best = {limit, towards};
  }
  return best;
}

/** The direction inside a section that is up. */
function boreUp(dir) {
  const flat = Math.hypot(dir[0], dir[2]);
  if (flat < 0.02) return null;
  return [(-dir[0] * dir[1]) / flat, flat, (-dir[2] * dir[1]) / flat];
}

const BORE_TURNS = Array.from({length: BORE_SIDES}, (_, j) => {
  const turn = (j / BORE_SIDES) * 2 * Math.PI;
  return [Math.cos(turn), Math.sin(turn)];
});

/** Writes the wall points of a ring into `out` from place `o` on, relative to `origin`. */
function writeRing(ring, origin, out, o) {
  const {at, side, up, dir, r, tight, isSmooth} = ring,
    above = boreUp(dir);
  for (const [c, s] of BORE_TURNS) {
    const wx = side[0] * c + up[0] * s,
      wy = side[1] * c + up[1] * s,
      wz = side[2] * c + up[2] * s;
    const lift = above ? wx * above[0] + wy * above[1] + wz * above[2] : 0;
    let reach = boreWall(lift, ring);
    if (!isSmooth)
      reach -=
        boreRelief(at[0] + wx * reach, at[1] + wy * reach, at[2] + wz * reach, r) *
        r *
        (1 - 0.93 * boreFlatness(lift, reach, ring));
    let x = wx * reach,
      y = wy * reach,
      z = wz * reach;
    if (tight) {
      const [tx, ty, tz] = tight.towards,
        over = Math.max(0, x * tx + y * ty + z * tz - tight.limit);
      x -= tx * over;
      y -= ty * over;
      z -= tz * over;
    }
    out[o++] = at[0] - origin[0] + x;
    out[o++] = at[1] - origin[1] + y;
    out[o++] = at[2] - origin[2] + z;
  }
}

/**
 * Where a point is in a bore.
 * @returns {{edge: number, s: number, round: number, isShaft: boolean, aside: number[],
 *   floor: number, ceiling: number}|null} edge: distance from the centre, 1 at the wall; round: 1
 *   where a steep bore has no floor; aside: way from the centre to the point, x and z; floor and
 *   ceiling: heights straight below and above; null far outside
 */
function boreAt({rings, radius}, x, y, z) {
  let best = null,
    isPast = false; // beyond the end of the span before
  for (let k = 1; k < rings.length; k++) {
    const a = rings[k - 1],
      b = rings[k],
      way = minus3(b.at, a.at),
      from = [x - a.at[0], y - a.at[1], z - a.at[2]];
    const along = dot3(from, way) / dot3(way, way),
      isBeside = along <= 1 && (along >= 0 || isPast);
    isPast = along > 1;
    if (!isBeside) continue; // a point belongs to the span beside it, or to the corner between two
    const t = Math.max(along, 0),
      offset = addScaled(from, way, -t),
      distance = Math.hypot(...offset);
    if (distance > radius * 2) continue;
    const ring = {
      r: lerp(a.r, b.r, t),
      floor: lerp(a.floor, b.floor, t),
      round: lerp(a.round, b.round, t),
    };
    const dir = unit3(way),
      above = boreUp(dir),
      lift = above && distance > 1e-6 ? dot3(offset, above) / distance : 0;
    const wall = boreWall(lift, ring);
    if (best && distance >= best.edge * wall) continue; // the relief only makes it narrower
    const relief =
      boreRelief(x, y, z, ring.r) * ring.r * (1 - 0.93 * boreFlatness(lift, wall, ring));
    const edge = distance / (wall - relief);
    if (best && best.edge <= edge) continue;
    // the floor is a plane along the bore; the roof an arch over it
    const middle = a.at[1] + way[1] * t,
      height = above ? 1 / above[1] : 1,
      run = above ? dot3([from[0] - way[0] * t, 0, from[2] - way[2] * t], dir) : 0,
      rise = above ? (run * dir[1]) / Math.max(0.2, 1 - dir[1] * dir[1]) : 0,
      across = Math.min(ring.r, Math.hypot(offset[0], offset[2]));
    const floor = middle + rise - ring.floor * height;
    best = {
      edge,
      s: lerp(a.s, b.s, t),
      round: ring.round,
      isShaft: Math.abs(dir[1]) > 0.97, // steeper than about 76 degrees
      aside: [offset[0], offset[2]],
      floor: floor + 0.07 * boreRelief(x, floor, z, ring.r) * ring.r,
      ceiling: middle + rise + Math.sqrt(ring.r * ring.r - across * across) * 0.87 * height,
    };
  }
  return best;
}

/** Rings whose wall comes near the ground, as runs [first, last]. */
function boreOpenings({rings, radius}, ground) {
  const runs = [];
  rings.forEach(({at, side, r}, k) => {
    const isNear = [-1.4, -0.7, 0, 0.7, 1.4].some((w) => {
      const [x, y, z] = addScaled(at, side, w * r);
      return ground(x, z) - y < r + 0.6 * radius;
    });
    if (!isNear) return;
    if (runs.length && runs.at(-1)[1] >= k - 2) runs.at(-1)[1] = k;
    else runs.push([k, k]);
  });
  return runs.map(([a, b]) => [Math.max(0, a - 2), Math.min(rings.length - 1, b + 2)]);
}

/** Vertices and faces of the tube, closed at both ends, its faces turned inwards. */
function boreTube({rings}) {
  const origin = rings[0].at,
    position = new Float32Array((rings.length * BORE_SIDES + 2) * 3);
  rings.forEach((ring, k) => writeRing(ring, origin, position, k * BORE_SIDES * 3));
  [rings[0], rings.at(-1)].forEach((ring, k) => {
    const tip = addScaled(ring.at, ring.dir, (k ? 1 : -1) * ring.r * 0.2);
    position.set(minus3(tip, origin), (rings.length * BORE_SIDES + k) * 3);
  });
  return {position, index: boreIndex(rings.length), origin};
}

/**
 * The tube and how it lies in the ground.
 * @returns {{position: Float32Array, index: Uint32Array, above: Float32Array, light: Float32Array,
 *   openings: number[][], origin: number[], radius: number}} position relative to origin; above:
 *   metres above the ground, at least -BORE_SUNK radii; light: direction of the nearest
 *   opening and how much daylight comes from there
 */
function boreMesh(bore, ground) {
  const {rings, radius} = bore,
    tube = boreTube(bore),
    {position, origin} = tube,
    count = position.length / 3;
  const openings = boreOpenings(bore, ground),
    above = new Float32Array(count).fill(-BORE_SUNK * radius),
    light = new Float32Array(count * 4),
    isNear = new Uint8Array(rings.length);
  for (const [a, b] of openings) isNear.fill(1, a, b + 1);
  const day = boreDaylight(rings, isNear, ground);
  for (let i = 0; i < count; i++) {
    const tip = i - rings.length * BORE_SIDES,
      k = tip < 0 ? Math.floor(i / BORE_SIDES) : tip * (rings.length - 1);
    light.set(day[k], i * 4);
    if (!isNear[k]) continue;
    // no steps in this value: it is interpolated over the faces
    above[i] = Math.max(
      -BORE_SUNK * radius,
      position[i * 3 + 1] +
        origin[1] -
        ground(position[i * 3] + origin[0], position[i * 3 + 2] + origin[2]),
    );
  }
  return {...tube, above, light, openings, radius};
}

function boreIndex(ringCount) {
  const index = new Uint32Array((ringCount - 1) * BORE_SIDES * 6 + BORE_SIDES * 6);
  let o = 0;
  const put = (...three) => {
    index.set(three, o);
    o += 3;
  };
  for (let k = 0; k < ringCount - 1; k++)
    for (let j = 0; j < BORE_SIDES; j++) {
      const a = k * BORE_SIDES + j,
        b = k * BORE_SIDES + ((j + 1) % BORE_SIDES),
        c = a + BORE_SIDES,
        d = b + BORE_SIDES;
      put(a, b, c);
      put(c, b, d);
    }
  const last = (ringCount - 1) * BORE_SIDES;
  for (let j = 0; j < BORE_SIDES; j++) {
    const next = (j + 1) % BORE_SIDES;
    put(ringCount * BORE_SIDES, next, j);
    put(ringCount * BORE_SIDES + 1, last + j, last + next);
  }
  return index;
}

// Daylight along the bore: full where the sky is above, then falling with the square of the distance
function boreDaylight(rings, isNear, ground) {
  const day = rings.map(() => [0, 0, 0, 0]);
  const sweep = (order, sign) => {
    let open = null;
    for (const k of order) {
      const {at, s, r, dir} = rings[k];
      if (isNear[k] && ground(at[0], at[2]) - at[1] < 0.55 * r) open = s;
      if (open === null) continue;
      const away = Math.abs(s - open) / r,
        light = 1 / (1 + (away / 2.6) ** 2);
      if (light > day[k][3]) day[k] = [...addScaled([0, 0, 0], dir, sign), light];
    }
  };
  sweep(rings.keys(), -1);
  sweep([...rings.keys()].reverse(), 1);
  return day;
}
