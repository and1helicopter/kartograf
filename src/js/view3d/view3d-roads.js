/* ================= 3D roads: streets, roads and bridges ================= */
// A road is a ribbon that follows the displayed ground, with its edges sunk into it: so it has no
// thickness and no gap, and its border is as irregular as the ground.
const ROAD_STEP_M = 1.6; // between two cross sections
const ROAD_LIFT_M = 0.09;
const COBBLED_M = 5; // streets at least this wide are paved
const BRIDGE_PIER_M = 13; // at most between two piers
const BRIDGE_CLEAR_M = 2.4; // over the water

/** A line without points that repeat the one before. */
const withoutRepeats = (line) =>
  line.filter((p, k) => !k || Math.hypot(...minus2(p, line[k - 1])) >= 0.01);

/** Points every few metres along a line in metres, with the direction there. */
function* walkLine(points, step) {
  const line = withoutRepeats(points);
  for (let k = 1; k < line.length; k++) {
    const [a, b] = [line[k - 1], line[k]],
      length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const count = Math.max(1, Math.ceil(length / step)),
      way = [(b[0] - a[0]) / length, (b[1] - a[1]) / length],
      next = line[k + 1];
    for (let n = 0; n < count; n++)
      yield {at: a.map((v, axis) => lerp(v, b[axis], n / count)), way, isCorner: !n && k > 1};
    if (!next) yield {at: b, way, isCorner: false};
  }
}

/** Lays a ribbon of a width along a line of the map. */
function addRibbon(sketch, line, {width, colour, kind, lift = ROAD_LIFT_M, step = ROAD_STEP_M}) {
  const [ox, oz] = sketch.origin,
    half = width / 2;
  // across: metres from the middle and height over the ground
  const profile = [
    [-half - 0.55, -0.3],
    [-half + 0.1, lift],
    [0, lift + Math.min(0.05, half * 0.02)],
    [half - 0.1, lift],
    [half + 0.55, -0.3],
  ];
  const first = sketch.count;
  let before = null,
    wayBefore = null;
  for (const {at, way, isCorner} of walkLine(line, step)) {
    // at a bend both directions share the cross section
    const mean =
        isCorner && wayBefore ? unit3([way[0] + wayBefore[0], 0, way[1] + wayBefore[1]]) : null,
      dir = mean ? [mean[0], mean[2]] : way;
    wayBefore = way;
    const row = profile.map(([aside, up]) => {
      const x = at[0] - dir[1] * aside,
        z = at[1] + dir[0] * aside;
      return {p: [x - ox, standAt(x, z) + up, z - oz], x, z};
    });
    if (before)
      for (let k = 1; k < row.length; k++) {
        const corners = [before[k - 1], before[k], row[k], row[k - 1]];
        const n = unit3(cross3(minus3(row[2].p, before[2].p), minus3(row[3].p, row[1].p)));
        const up = n[1] < 0 ? n.map((v) => -v) : n;
        for (const i of [0, 1, 2, 0, 2, 3])
          sketch.vertex(corners[i].p, up, colour, corners[i].p[0], corners[i].p[2], kind);
      }
    before = row;
  }
  if (sketch.count > first) sketch.note(first, {lane: {line, half, lift}});
}

function roadLook(width) {
  if (!hasRichLook3D()) {
    const colour = lin(T3.THREE, STYLE.palette.road).lerp(lin(T3.THREE, '#eed4a9'), 0.55);
    return {width, kind: SKIN.plain, colour: colour.toArray(), lift: ROAD_LIFT_M};
  }
  const isPaved = width >= COBBLED_M;
  return {
    width,
    kind: isPaved ? SKIN.cobbles : SKIN.earth,
    colour: isPaved ? linearRgb('#7f776a') : linearRgb('#75634b'),
    lift: isPaved ? ROAD_LIFT_M + 0.02 : ROAD_LIFT_M,
  };
}

function addStreets(sketch, streets) {
  for (const {pts, width} of streets) {
    const line = pts.map(([x, y]) => [fromMapPx(x), fromMapPx(y)]);
    addRibbon(sketch, line, roadLook(width));
  }
}

/** Bridges of a town: pieces that share a point are one bridge, from bank to bank. */
function bridgeLines(town) {
  const key = (p) => p.map((v) => v.toFixed(5)).join(),
    left = new Set(town.streets.filter((street) => street.bridge && street.pts.length > 1)),
    lines = [];
  while (left.size) {
    const [first] = left;
    left.delete(first);
    const line = {pts: first.pts.slice(), width: first.width};
    for (let isGrowing = true; isGrowing; ) {
      isGrowing = false;
      for (const street of left) {
        const {pts} = street;
        const joins = [
          [line.pts.at(-1), pts[0], () => line.pts.push(...pts.slice(1))],
          [line.pts.at(-1), pts.at(-1), () => line.pts.push(...pts.slice(0, -1).reverse())],
          [line.pts[0], pts.at(-1), () => line.pts.unshift(...pts.slice(0, -1))],
          [line.pts[0], pts[0], () => line.pts.unshift(...pts.slice(1).reverse())],
        ];
        const join = joins.find(([a, b]) => key(a) === key(b));
        if (!join) continue;
        join[2]();
        left.delete(street);
        isGrowing = true;
        break;
      }
    }
    lines.push(line);
  }
  return lines;
}

/** Cross sections of a bridge with the height of its deck: level with both banks at its ends. */
function bridgeDeck(line) {
  const points = [...walkLine(line, 1)];
  let run = 0;
  points.forEach((point, k) => {
    if (k) run += Math.hypot(...minus2(point.at, points[k - 1].at));
    point.s = run;
  });
  const [bankA, bankB] = [points[0], points.at(-1)].map(({at}) => standAt(...at) + 0.12);
  let least = 0; // how much the deck has to rise to clear the water everywhere
  for (const point of points) {
    const t = point.s / run,
      arch = Math.sin(Math.PI * t) ** 0.8;
    point.arch = arch;
    point.level = lerp(bankA, bankB, t);
    point.ground = standAt(...point.at);
    if (t > 0.2 && t < 0.8)
      least = Math.max(least, (point.ground + BRIDGE_CLEAR_M - point.level) / arch);
  }
  const rise = Math.max(least, Math.min(1.6, run * 0.03));
  for (const point of points) {
    point.level += rise * point.arch;
    // a hump of the bank must not come through the deck
    const nearEnd = Math.min(point.s, run - point.s);
    point.level = Math.max(point.level, point.ground + Math.min(0.12, 0.02 + nearEnd));
  }
  return {points, run};
}

const minus2 = (a, b) => [a[0] - b[0], a[1] - b[1]];

function addBridges(sketch, bridges) {
  const [ox, oz] = sketch.origin,
    stone = {colour: linearRgb('#a39885'), kind: SKIN.masonry},
    paving = {colour: roadLook(COBBLED_M).colour, kind: SKIN.cobbles};
  for (const {pts, width} of bridges) {
    const line = withoutRepeats(pts.map(([x, y]) => [fromMapPx(x), fromMapPx(y)]));
    if (line.length < 2) continue;
    const {points, run} = bridgeDeck(line);
    if (run < 1) continue;
    const first = sketch.count,
      half = width / 2,
      spans = Math.max(1, Math.round(run / BRIDGE_PIER_M));
    const rows = points.map((point) => {
      const {at, way, level, s, ground} = point,
        t = ((s / run) * spans) % 1,
        vault = Math.sqrt(Math.max(0, 1 - (Math.abs(2 * t - 1) / 0.86) ** 2)); // 0 at a pier
      const place = (aside) => [at[0] - way[1] * aside - ox, at[1] + way[0] * aside - oz],
        deep = ground - 1.5;
      const top = level - 0.75,
        low =
          vault > 0 ? Math.max(deep, lerp(top - Math.min(4, run / spans / 2), top, vault)) : deep;
      return {place, at, level, s, low};
    });
    const faces = (asideA, heightA, asideB, heightB, look, isPlanar) => {
      for (let k = 1; k < rows.length; k++) {
        const [p, q] = [rows[k - 1], rows[k]];
        const corner = (row, aside, height) => {
          const [x, z] = row.place(aside);
          return [x, height(row), z];
        };
        const corners = [
          corner(p, asideA, heightA),
          corner(q, asideA, heightA),
          corner(q, asideB, heightB),
          corner(p, asideB, heightB),
        ];
        sketch.quad(
          corners,
          corners.map(([x, y, z], n) => (isPlanar ? [x, z] : [[p.s, q.s, q.s, p.s][n], y])),
          look,
        );
      }
    };
    const deck = (row) => row.level,
      rail = (row) => row.level + 0.95,
      under = (row) => row.low;
    faces(half, deck, -half, deck, paving, true);
    faces(-half - 0.4, under, half + 0.4, under, stone, true);
    for (const side of [1, -1]) {
      const outer = side * (half + 0.4),
        inner = side * half;
      const pair = (a, ha, b, hb) =>
        side > 0 ? faces(b, hb, a, ha, stone, a !== b) : faces(a, ha, b, hb, stone, a !== b);
      pair(outer, rail, outer, under);
      pair(inner, deck, inner, rail);
      pair(inner, rail, outer, rail);
    }
    sketch.note(first, {bridge: {rows, half}});
  }
}

/* ---------- roads between the towns ---------- */

const ROAD_PIECE_M = 260; // a road is laid piece by piece
const ROAD_REACH_M = 6000; // from the camera; beyond this a road is thinner than a pixel

const ROADS = {pieces: [], group: null, key: '', seen: ''};

/** Cuts all roads into pieces that are laid when the camera comes near. Unchanged ones stay. */
function cutRoads3D() {
  // the other looks have the roads in the picture that lies on the ground
  const isShown = isLayerShown('roadsOn', 'scene') && !!CHUNKS.root && hasNaturalGround3D(),
    shown = isShown ? shownRecords('roads', 'scene') : [],
    key = isShown ? [builtKey(), JSON.stringify(shown)].join() : '';
  ROADS.seen = '';
  if (isShown && ROADS.group && ROADS.key === key) return;
  closeRoads3D();
  if (!isShown) return;
  ROADS.key = key;
  ROADS.group = new T3.THREE.Group();
  T3.townGroup.add(ROADS.group);
  for (const {pts, width} of shown) {
    let piece = [];
    let length = 0;
    const metres = pts.map(([x, y]) => [fromMapPx(x), fromMapPx(y)]);
    const finish = () => {
      if (piece.length > 1) ROADS.pieces.push({line: piece, width, stamp: null, mesh: null});
      piece = piece.slice(-1);
      length = 0;
    };
    for (const {at} of walkLine(metres, 24)) {
      if (piece.length) length += Math.hypot(...minus2(at, piece.at(-1)));
      piece.push(at);
      if (length > ROAD_PIECE_M) finish();
    }
    finish();
  }
  for (const piece of ROADS.pieces) {
    const xs = piece.line.map((p) => toMapPx(p[0])),
      ys = piece.line.map((p) => toMapPx(p[1]));
    piece.box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }
}

function closeRoads3D() {
  for (const piece of ROADS.pieces) dropRoad(piece);
  ROADS.group?.parent?.remove(ROADS.group);
  Object.assign(ROADS, {pieces: [], group: null, key: ''});
}

function dropRoad(piece) {
  if (!piece.mesh) return;
  ROADS.group.remove(piece.mesh);
  piece.mesh.geometry.dispose();
  piece.mesh = null;
}

/** Lays or lifts one piece of road. Returns whether there was one to do. */
function settleRoad3D() {
  if (!ROADS.pieces.length) return false;
  const {x, y, z} = cameraInMetres(),
    seen = [CHUNKS.serial, ...[x, y, z].map((v) => Math.round(v / 40))].join();
  if (ROADS.seen === seen) return false; // nothing has moved since all lay well
  for (const piece of ROADS.pieces) {
    const [px, pz] = piece.line[piece.line.length >> 1],
      height = toShown(groundAtM(px, pz)),
      away = Math.hypot(px - x, height - y, pz - z);
    if (away > ROAD_REACH_M) {
      dropRoad(piece);
      piece.stamp = null;
      continue;
    }
    const stamp = groundStamp(...piece.box) + standStamp();
    if (piece.stamp === stamp) continue;
    dropRoad(piece);
    piece.stamp = stamp;
    const sketch = new BuildSketch([px, pz]);
    addRibbon(sketch, piece.line, {
      ...roadLook(piece.width),
      kind: SKIN.earth,
      colour: linearRgb('#75634b'),
      step: away > 1500 ? 6 : 2,
    });
    piece.mesh = sketch.mesh();
    piece.mesh.castShadow = false;
    ROADS.group.add(piece.mesh);
    clipOverlay3D(piece.mesh);
    need3D = true;
    return true;
  }
  ROADS.seen = seen;
  return false;
}
