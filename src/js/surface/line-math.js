/* ================= Lines with control points: where the points lie on the finished line, and what changes between them ================= */

/**
 * Which point of a finished line belongs to each control point: the nearest one, never before the one of the control
 * point that comes earlier. The ends of the line belong to the first and the last.
 * @param {number[][]} line @param {number[][]} anchors @returns {number[]}
 */
function nearestIndexes(line, anchors) {
  const last = line.length - 1;
  let from = 0;
  return anchors.map(([x, y], k) => {
    if (k === 0) return 0;
    if (k === anchors.length - 1) return last;
    const until = Math.max(from, last - (anchors.length - 1 - k));
    let best = from;
    let least = Infinity;
    for (let i = from; i <= until; i++) {
      const distance = (line[i][0] - x) ** 2 + (line[i][1] - y) ** 2;
      if (distance < least) [best, least] = [i, distance];
    }
    from = Math.min(best + 1, last);
    return best;
  });
}

/**
 * Values of the control points spread over the line, evenly by its length between two of them.
 * @param {number[][]} line @param {number[]} indexes see `nearestIndexes` @param {number[]} values of the control points
 * @returns {number[]} one for each point of the line
 */
function valuesAlong(line, indexes, values) {
  const result = new Array(line.length).fill(values[0]);
  for (let k = 0; k < indexes.length - 1; k++) {
    const [from, to] = [indexes[k], indexes[k + 1]];
    const ways = [0];
    for (let i = from + 1; i <= to; i++)
      ways.push(ways.at(-1) + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
    for (let i = from; i <= to; i++)
      result[i] = lerp(values[k], values[k + 1], ways.at(-1) ? ways[i - from] / ways.at(-1) : 1);
  }
  return result;
}

/** The fewest points whose straight line stays within a distance of the given one. @returns {number[]} their places */
function keyIndexes(line, tolerance) {
  const kept = new Set([0, line.length - 1]);
  const spans = [[0, line.length - 1]];
  while (spans.length) {
    const [from, to] = spans.pop();
    let farthest = -1;
    let most = tolerance;
    for (let i = from + 1; i < to; i++) {
      const distance = distToSeg(...line[i], ...line[from], ...line[to]);
      if (distance > most) [farthest, most] = [i, distance];
    }
    if (farthest < 0) continue;
    kept.add(farthest);
    spans.push([from, farthest], [farthest, to]);
  }
  return [...kept].sort((a, b) => a - b);
}
/** The same with a limit of the number of points: the tolerance grows until they fit. */
function keyIndexesUpTo(line, tolerance, most) {
  let found = keyIndexes(line, tolerance);
  for (let wider = tolerance * 1.6; found.length > most; wider *= 1.6)
    found = keyIndexes(line, wider);
  return found;
}

/* ---------- lines of changing width ---------- */

/** @returns {?number[]} the width at every point of a watercourse in metres; null when it is the same everywhere */
const widthsOf = ({widths, pts}) => (widths?.length === pts.length ? widths : null);
const widthAt = (line, k) => widthsOf(line)?.[k] ?? line.width;
const widestOf = (line) => Math.max(line.width, ...(widthsOf(line) || []));

/**
 * The outline of a line whose width changes, as one path: filled once it has no darker spots at its points.
 * @param {CanvasRenderingContext2D} context @param {number[][]} points @param {number[]} widths one for each point
 */
function traceRibbon(context, points, widths) {
  context.beginPath();
  points.forEach(([x, y], k) => {
    const half = widths[k] / 2;
    context.moveTo(x + half, y);
    context.arc(x, y, half, 0, Math.PI * 2, true); // turns like the strips, so nothing is cut out
    if (!k) return;
    const [fromX, fromY] = points[k - 1];
    const length = Math.hypot(x - fromX, y - fromY);
    if (!length) return;
    const [nx, ny] = [-(y - fromY) / length, (x - fromX) / length];
    const old = widths[k - 1] / 2;
    context.moveTo(fromX + nx * old, fromY + ny * old);
    context.lineTo(x + nx * half, y + ny * half);
    context.lineTo(x - nx * half, y - ny * half);
    context.lineTo(fromX - nx * old, fromY - ny * old);
    context.closePath();
  });
}
