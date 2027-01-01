/* ================= Areas: what two outlines make together ================= */
// The edges of both shapes are cut at every meeting, each piece is asked what lies on its two sides, and the pieces with
// ground of the result on one side only are walked round into rings. Points go to a fine grid first, so pieces that meet
// do so exactly. Nothing here knows the map: shapes are `{pts, holes}` in cells and no argument is changed.

/** @typedef {{pts: number[][], holes?: number[][][]}} ContourShape */

const CONTOUR_GRID = 1024; // steps of one cell
const CONTOUR_SIDE = 1 / 256; // cells: how far beside an edge its side is looked at
const MAX_CONTOUR_EDGES = 6000;
const MAX_CUT_ROUNDS = 5; // a cut that goes to the grid moves an edge a little and may make another meeting
const LEAST_PART = 1e-2; // square cells: less than that is no area
const CONTOUR_DIGITS = 3;

const gridPoint = ([x, y]) => [
  Math.round(x * CONTOUR_GRID) / CONTOUR_GRID,
  Math.round(y * CONTOUR_GRID) / CONTOUR_GRID,
];
const pointKey = ([x, y]) => `${x},${y}`;
const isSamePoint = ([ax, ay], [bx, by]) => ax === bx && ay === by;
const ringsOfShape = ({pts, holes = []}) => [pts, ...holes].filter((ring) => ring?.length >= 3);
/** Above zero when the inner side is to the left of the way along the ring. */
const turnOfRing = (ring) =>
  ring.reduce((sum, [x, y], k) => {
    const [nextX, nextY] = ring[(k + 1) % ring.length];
    return sum + x * nextY - nextX * y;
  }, 0) / 2;
const isInRings = (x, y, rings) =>
  rings.reduce((isIn, ring) => isIn !== pointInPoly(x, y, ring), false);

/* ---------- cutting the edges where they meet ---------- */

const gridEdges = (ring) => {
  const points = ring.map(gridPoint);
  return points
    .map((point, k) => [point, points[(k + 1) % points.length]])
    .filter(([a, b]) => !isSamePoint(a, b));
};

/** Places of one edge where another one crosses or touches it, on the grid. */
function meetingsOf([a, b], [c, d]) {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const [ex, ey] = [d[0] - c[0], d[1] - c[1]];
  const turn = dx * ey - dy * ex;
  const slack = 0.75 / CONTOUR_GRID;
  const places = [c, d].filter((point) => distToSeg(...point, ...a, ...b) < slack);
  if (Math.abs(turn) > 1e-12) {
    const at = ((c[0] - a[0]) * ey - (c[1] - a[1]) * ex) / turn;
    const along = ((c[0] - a[0]) * dy - (c[1] - a[1]) * dx) / turn;
    if (at > 0 && at < 1 && along > 0 && along < 1)
      places.push(gridPoint([a[0] + dx * at, a[1] + dy * at]));
  }
  return places.filter((point) => !isSamePoint(point, a) && !isSamePoint(point, b));
}

const areBoxesApart = ([a, b], [c, d]) =>
  Math.max(a[0], b[0]) < Math.min(c[0], d[0]) ||
  Math.max(c[0], d[0]) < Math.min(a[0], b[0]) ||
  Math.max(a[1], b[1]) < Math.min(c[1], d[1]) ||
  Math.max(c[1], d[1]) < Math.min(a[1], b[1]);

/** One round of cutting. @returns {{edges: number[][][], isCut: boolean}} */
function cutEdges(edges) {
  const cuts = edges.map(() => []);
  for (let i = 0; i < edges.length; i++)
    for (let j = i + 1; j < edges.length; j++) {
      if (areBoxesApart(edges[i], edges[j])) continue;
      cuts[i].push(...meetingsOf(edges[i], edges[j]));
      cuts[j].push(...meetingsOf(edges[j], edges[i]));
    }
  const pieces = new Map(); // two edges that run together are one
  let isCut = false;
  edges.forEach(([a, b], k) => {
    const away = ([x, y]) => (x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1]);
    const points = [a, ...cuts[k].sort((p, q) => away(p) - away(q)), b];
    isCut ||= cuts[k].length > 0;
    for (let i = 1; i < points.length; i++) {
      const [from, to] = [points[i - 1], points[i]];
      if (isSamePoint(from, to)) continue;
      const key = [pointKey(from), pointKey(to)].sort().join('|');
      if (!pieces.has(key)) pieces.set(key, [from, to]);
    }
  });
  return {edges: [...pieces.values()], isCut};
}

/* ---------- walking the pieces round ---------- */

/** The pieces that bound the result, each with the result to its left. */
function borderPieces(edges, isResult) {
  const border = [];
  for (const [a, b] of edges) {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const length = Math.hypot(dx, dy);
    const aside = [(-dy / length) * CONTOUR_SIDE, (dx / length) * CONTOUR_SIDE];
    const middle = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const isLeft = isResult(middle[0] + aside[0], middle[1] + aside[1]);
    const isRight = isResult(middle[0] - aside[0], middle[1] - aside[1]);
    if (isLeft !== isRight) border.push(isLeft ? [a, b] : [b, a]);
  }
  return border;
}

/** Of the ways on from a point the one that turns most to the left, so rings that only touch stay apart. */
function wayOn([from, at], ways) {
  const back = Math.atan2(from[1] - at[1], from[0] - at[0]);
  const turnTo = ([, to]) => {
    const turn = back - Math.atan2(to[1] - at[1], to[0] - at[0]);
    return turn <= 1e-9 ? turn + Math.PI * 2 : turn;
  };
  return ways.reduce((best, way) => (turnTo(way) < turnTo(best) ? way : best));
}

/** @returns {?number[][][]} rings; null when the pieces do not close */
function walkRings(border) {
  const waysFrom = new Map();
  for (const piece of border) {
    const key = pointKey(piece[0]);
    if (!waysFrom.has(key)) waysFrom.set(key, []);
    waysFrom.get(key).push(piece);
  }
  const left = new Set(border);
  const rings = [];
  for (const start of border) {
    if (!left.has(start)) continue;
    const ring = [];
    for (let piece = start; ; ) {
      left.delete(piece);
      ring.push(piece[0]);
      if (isSamePoint(piece[1], start[0])) break;
      const ways = (waysFrom.get(pointKey(piece[1])) || []).filter((way) => left.has(way));
      if (!ways.length) return null;
      piece = wayOn(piece, ways);
    }
    rings.push(...simpleRings(ring));
  }
  return rings;
}

/** A ring that comes back to one of its points is taken apart there. */
function simpleRings(ring) {
  const rings = [];
  const way = [];
  const places = new Map(); // point → where it stands on the way
  for (const point of ring) {
    const at = places.get(pointKey(point));
    if (at !== undefined) {
      const loop = way.splice(at);
      for (const one of loop) places.delete(pointKey(one));
      rings.push(loop);
    }
    places.set(pointKey(point), way.length);
    way.push(point);
  }
  return [...rings, way].filter((one) => one.length >= 3);
}

/** Takes out the points that only the cutting has put on a straight stretch. @param {Set<string>} kept */
function withoutCuts(ring, kept) {
  const points = ring.filter((point, k) => {
    if (kept.has(pointKey(point))) return true;
    const [before, after] = [ring.at(k - 1), ring[(k + 1) % ring.length]];
    return distToSeg(...point, ...before, ...after) > 1.5 / CONTOUR_GRID;
  });
  return points.length >= 3 ? points : ring;
}

/** Puts every hole into the smallest outline round it. @returns {ContourShape[]} the largest first */
function shapesOfRings(rings, kept) {
  const isWorth = (ring) => Math.abs(turnOfRing(ring)) >= LEAST_PART;
  const good = rings.filter(isWorth);
  const outer = good
    .filter((ring) => turnOfRing(ring) > 0)
    .map((ring) => ({ring, size: turnOfRing(ring), holes: []}))
    .sort((a, b) => b.size - a.size);
  for (const hole of good.filter((ring) => turnOfRing(ring) < 0)) {
    // a place beside an edge: a corner may lie on the outline itself
    const [a, b] = hole;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const place = [
      (a[0] + b[0]) / 2 - ((b[1] - a[1]) / length) * CONTOUR_SIDE,
      (a[1] + b[1]) / 2 + ((b[0] - a[0]) / length) * CONTOUR_SIDE,
    ];
    outer.findLast(({ring}) => pointInPoly(...place, ring))?.holes.push(hole);
  }
  const tidy = (ring) =>
    withoutCuts(ring, kept).map((point) => point.map((value) => +value.toFixed(CONTOUR_DIGITS)));
  return outer.map(({ring, holes}) => ({
    pts: tidy(ring),
    ...(holes.length && {holes: holes.map(tidy)}),
  }));
}

/**
 * @param {ContourShape[]} shapes
 * @param {(isIn: boolean[]) => boolean} isWanted whether ground that lies in these of the shapes belongs to the result
 * @returns {?ContourShape[]} the largest first, empty when nothing is left; null when the outlines are too much for it
 */
function combineShapes(shapes, isWanted) {
  const sides = shapes.map(ringsOfShape);
  let edges = sides.flat().flatMap(gridEdges);
  const kept = new Set(edges.map(([point]) => pointKey(point)));
  for (let round = 0; ; round++) {
    if (edges.length > MAX_CONTOUR_EDGES || round > MAX_CUT_ROUNDS) return null;
    const next = cutEdges(edges);
    edges = next.edges;
    if (!next.isCut) break;
  }
  const border = borderPieces(edges, (x, y) =>
    isWanted(sides.map((rings) => isInRings(x, y, rings))),
  );
  const rings = walkRings(border);
  return rings && shapesOfRings(rings, kept);
}

/* ---------- an outline alone ---------- */

const turnSideOf = ([ax, ay], [bx, by], [x, y]) =>
  Math.sign((bx - ax) * (y - ay) - (by - ay) * (x - ax));
const doEdgesCross = ([a, b], [c, d]) =>
  turnSideOf(a, b, c) * turnSideOf(a, b, d) < 0 && turnSideOf(c, d, a) * turnSideOf(c, d, b) < 0;

/** Where the lines of a shape cross each other; touching is allowed. @returns {?number[]} */
function selfCrossingOf(shape) {
  const edges = ringsOfShape(shape).flatMap((ring) =>
    ring.map((point, k) => [point, ring[(k + 1) % ring.length]]),
  );
  for (let i = 0; i < edges.length; i++)
    for (let j = i + 1; j < edges.length; j++)
      if (!areBoxesApart(edges[i], edges[j]) && doEdgesCross(edges[i], edges[j]))
        return [(edges[i][0][0] + edges[i][1][0]) / 2, (edges[i][0][1] + edges[i][1][1]) / 2];
  return null;
}

/** @returns {string} why a shape cannot be the outline of an area; empty when it can */
function shapeBlock(shape) {
  if (shape.pts.length < 3 || Math.abs(turnOfRing(shape.pts)) < LEAST_PART)
    return 'Контур слишком мал: он не охватывает места';
  if (selfCrossingOf(shape))
    return 'Контур пересекает сам себя. Разведите линии, чтобы они не перекрещивались';
  const isOut = (hole) => hole.every((point) => !pointInPoly(...point, shape.pts));
  return (shape.holes || []).some(isOut) ? 'Вырез вышел за контур области' : '';
}

/**
 * The ground on one side of a line, as a shape: the ends go straight on, far beyond the outline, and close round it.
 * @param {number[][]} line @param {ContourShape} shape
 * @returns {?ContourShape} null when the line has no length
 */
function halfByLine(line, {pts}) {
  const points = line.filter((point, k) => !k || !isSamePoint(point, line[k - 1]));
  if (points.length < 2) return null;
  const all = [...pts, ...points];
  const [xs, ys] = [0, 1].map((axis) => all.map((point) => point[axis]));
  const middle = [(arrayMin(xs) + arrayMax(xs)) / 2, (arrayMin(ys) + arrayMax(ys)) / 2];
  const reach = (Math.hypot(arrayMax(xs) - arrayMin(xs), arrayMax(ys) - arrayMin(ys)) + 1) * 4;
  const beyond = ([bx, by], [x, y]) => {
    const length = Math.hypot(x - bx, y - by);
    return [x + ((x - bx) / length) * reach, y + ((y - by) / length) * reach];
  };
  const [start, end] = [beyond(points[1], points[0]), beyond(points.at(-2), points.at(-1))];
  const angle = ([x, y]) => Math.atan2(y - middle[1], x - middle[0]);
  const [from, to] = [angle(end), angle(start)];
  const turn = to > from ? to - from : to - from + Math.PI * 2;
  const STEPS = 24;
  const round = Array.from({length: STEPS - 1}, (_, k) => {
    const at = from + (turn * (k + 1)) / STEPS;
    return [middle[0] + Math.cos(at) * reach, middle[1] + Math.sin(at) * reach];
  });
  return {pts: [start, ...points, end, ...round]};
}
