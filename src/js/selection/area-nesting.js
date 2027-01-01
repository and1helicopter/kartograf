/* ================= Areas: which of them lies inside which, by their outlines alone ================= */
// The project has no parents of areas yet, so they follow from the map: an area belongs to the smallest one that holds
// the whole of it. Nothing of this is saved. Equal and crossing outlines hold neither each other, so they stay side by side.
const OUTLINE_SLACK = 1e-3; // pixels of the map: an edge that runs along another one still lies inside
const SIZE_SLACK = 1e-6; // of the larger area: outlines that enclose the same ground are equal

/** @typedef {{rings: number[][][], size: number, x0: number, y0: number, x1: number, y1: number}} AreaShape */

const ringSize = (ring) =>
  Math.abs(
    ring.reduce((sum, [x, y], k) => {
      const [nextX, nextY] = ring[(k + 1) % ring.length];
      return sum + x * nextY - nextX * y;
    }, 0),
  ) / 2;

/** @returns {AreaShape} the outline first, then the holes */
function areaShape({pts, holes = []}) {
  const rings = [pts, ...holes].filter((ring) => ring?.length >= 3);
  const [outer = [], ...inner] = rings;
  const [xs, ys] = [0, 1].map((axis) => outer.map((point) => point[axis]));
  const size = outer.length ? ringSize(outer) : 0;
  return {
    rings,
    size: Math.max(0, size - inner.reduce((sum, ring) => sum + ringSize(ring), 0)),
    ...(outer.length
      ? {x0: arrayMin(xs), y0: arrayMin(ys), x1: arrayMax(xs), y1: arrayMax(ys)}
      : {x0: 0, y0: 0, x1: 0, y1: 0}),
  };
}

const ringEdges = (ring) => ring.map((point, k) => [point, ring[(k + 1) % ring.length]]);
const isOnRing = ([x, y], ring) =>
  ringEdges(ring).some(([a, b]) => distToSeg(x, y, ...a, ...b) <= OUTLINE_SLACK);

/** Inside the outline and in no hole; the edges of both belong to the area. */
function isInShape(point, {rings: [outline, ...holes]}) {
  if ([outline, ...holes].some((ring) => isOnRing(point, ring))) return true;
  return pointInPoly(...point, outline) && !holes.some((ring) => pointInPoly(...point, ring));
}

/** Where other edges cross or touch a stretch, as shares of its length. */
function cutsOf([a, b], edges) {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const length = Math.hypot(dx, dy);
  const cuts = [0, 1];
  if (!length) return cuts;
  for (const [c, d] of edges) {
    const [ex, ey] = [d[0] - c[0], d[1] - c[1]];
    const turn = dx * ey - dy * ex;
    if (Math.abs(turn) > 1e-12) {
      const at = ((c[0] - a[0]) * ey - (c[1] - a[1]) * ex) / turn;
      const along = ((c[0] - a[0]) * dy - (c[1] - a[1]) * dx) / turn;
      if (at > 0 && at < 1 && along >= -1e-9 && along <= 1 + 1e-9) cuts.push(at);
    }
    // the ends of an edge that runs along this one
    for (const point of [c, d])
      if (distToSeg(...point, ...a, ...b) <= OUTLINE_SLACK)
        cuts.push(
          clamp(((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / (length * length), 0, 1),
        );
  }
  return cuts.sort((one, other) => one - other);
}

/** Whether every part of a ring lies in a shape: between two crossings a stretch is wholly in or wholly out. */
function isRingInShape(ring, shape) {
  const edges = shape.rings.flatMap(ringEdges);
  return ringEdges(ring).every(([a, b]) => {
    const cuts = cutsOf([a, b], edges);
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return cuts.every((from, k) => {
      const to = cuts[k + 1] ?? from;
      if ((to - from) * length <= OUTLINE_SLACK * 2) return true;
      const middle = (from + to) / 2;
      return isInShape([a[0] + (b[0] - a[0]) * middle, a[1] + (b[1] - a[1]) * middle], shape);
    });
  });
}

/** A place well inside some rings, holes left out: the middle of the widest stretch of a level that meets them. */
function placeInRings(rings) {
  const levels = [...new Set(rings.flat().map(([, y]) => y))].sort((a, b) => a - b);
  let best = null;
  for (let k = 1; k < levels.length; k++) {
    const y = (levels[k - 1] + levels[k]) / 2;
    const crossings = rings
      .flatMap(ringEdges)
      .filter(([a, b]) => a[1] > y !== b[1] > y)
      .map(([a, b]) => a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]))
      .sort((a, b) => a - b);
    for (let i = 0; i + 1 < crossings.length; i += 2) {
      const width = Math.min(crossings[i + 1] - crossings[i], levels[k] - levels[k - 1]);
      if (width > (best?.width || 0))
        best = {width, place: [(crossings[i] + crossings[i + 1]) / 2, y]};
    }
  }
  return best?.place || null;
}

/** @param {AreaShape} inner @param {AreaShape} outer @returns {boolean} whether the whole of one lies in the other */
function isShapeInside(inner, outer) {
  if (!inner.rings.length || !outer.rings.length) return false;
  if (inner.size >= outer.size * (1 - SIZE_SLACK)) return false;
  const isBoxInside =
    inner.x0 >= outer.x0 - OUTLINE_SLACK &&
    inner.y0 >= outer.y0 - OUTLINE_SLACK &&
    inner.x1 <= outer.x1 + OUTLINE_SLACK &&
    inner.y1 <= outer.y1 + OUTLINE_SLACK;
  if (!isBoxInside || !inner.rings.every((ring) => isRingInShape(ring, outer))) return false;
  const place = placeInRings(inner.rings);
  if (!place || !isInShape(place, outer)) return false;
  // the edges may go round a hole of the outer one: then its middle is ground of the inner one only
  return outer.rings.slice(1).every((hole) => {
    const middle = placeInRings([hole]);
    return !middle || !isInShape(middle, inner);
  });
}

/**
 * The area that each one lies in. A holder is always larger than what it holds, so no chain of them comes back to itself.
 * @param {object[]} areas records of one map
 * @returns {Map<object, ?object>} area → the smallest one round it, or null
 */
function nestAreas(areas) {
  const shapes = areas.map((record) => ({record, shape: areaShape(record)}));
  shapes.sort((a, b) => a.shape.size - b.shape.size);
  return new Map(
    shapes.map(({record, shape}, k) => {
      const holder = shapes.slice(k + 1).find((other) => isShapeInside(shape, other.shape));
      return [record, holder?.record || null];
    }),
  );
}
