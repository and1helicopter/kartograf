/* ================= Terrain operations: how each one is calculated, always on a copy of the heights ================= */
// They are the same calculations as the brushes and «Эрозия всей карты», but every chance comes from a stored number: an
// operation gives the same ground each time it is asked.

const NOISE_OCTAVES = 5;
/**
 * @typedef {object} OpWork
 * @property {Task} task stops the calculation between its slices
 * @property {Float32Array} heights changed in place; nobody else sees them
 * @property {number} n cells of a side
 * @property {number} mpp metres of a cell
 * @property {(share: number) => void} show 0..1 of this operation
 * @property {{u: number, v: number, h: number, w: number}[]} [line] of an operation along a line
 */

/** Goes over the rows of a map in slices. @param {(from: number, to: number) => void} work */
const overRows = ({task, n, show}, work, rows = n) =>
  runInSlices(task, {total: rows, chunk: 8, work, show});
/** Gives every cell a new height. @param {(height: number, x: number, y: number) => number} change */
function changeHeights(job, change) {
  const {heights, n} = job;
  return overRows(job, (from, to) => {
    for (let y = from; y < to; y++)
      for (let x = 0; x < n; x++) heights[y * n + x] = change(heights[y * n + x], x, y);
  });
}

/** How much of the height is left at a part of the way from the line (0) to the edge of its influence (1). */
const FALLOFF_SHAPES = {
  round: (q) => smooth(1 - q),
  sharp: (q) => (1 - q) ** 1.4,
  flat: (q) => (q < 0.4 ? 1 : smooth((1 - q) / 0.6)),
};
/** The stretches of a smoothed line with the height and the reach at both ends, in cells. */
function lineStretches({line, n, mpp}) {
  const ctrl = line.map(({u, v}) => [u * n, v * n]);
  const reach = line.map(({w}) => Math.max(1, w / mpp));
  const path = smoothPath(ctrl, Math.max(1, Math.min(...reach) / 5));
  const places = nearestIndexes(path, ctrl);
  const heights = valuesAlong(
    path,
    places,
    line.map(({h}) => h),
  );
  const reaches = valuesAlong(path, places, reach);
  return path.slice(1).map((to, k) => {
    const from = path[k];
    const most = Math.max(reaches[k], reaches[k + 1]);
    return {
      ...{from, dx: to[0] - from[0], dy: to[1] - from[1]},
      ...{h0: heights[k], h1: heights[k + 1], w0: reaches[k], w1: reaches[k + 1]},
      ...{top: Math.min(from[1], to[1]) - most, bottom: Math.max(from[1], to[1]) + most},
    };
  });
}
/** Raises or lowers the ground along the line; where two stretches meet the greater one counts. */
function shapeAlongLine(job, {falloff, rough, seed}, sign) {
  const {heights, n} = job;
  const stretches = lineStretches(job);
  const shape = FALLOFF_SHAPES[falloff];
  const {fbm} = gradNoise(seed);
  const scale = 4 / Math.max(...stretches.map(({w0}) => w0));
  return overRows(job, (from, to) => {
    for (let y = from; y < to; y++) {
      const near = stretches.filter(({top, bottom}) => y + 0.5 >= top && y + 0.5 <= bottom);
      if (!near.length) continue;
      for (let x = 0; x < n; x++) {
        let most = 0;
        for (const one of near) {
          const [px, py] = [x + 0.5 - one.from[0], y + 0.5 - one.from[1]];
          const length = one.dx * one.dx + one.dy * one.dy || 1e-9;
          const t = clamp((px * one.dx + py * one.dy) / length, 0, 1);
          const q = Math.hypot(px - one.dx * t, py - one.dy * t) / lerp(one.w0, one.w1, t);
          if (q < 1) most = Math.max(most, lerp(one.h0, one.h1, t) * shape(q));
        }
        if (most > 0) {
          const uneven = 1 + rough * 0.9 * fbm(x * scale, y * scale, NOISE_OCTAVES);
          heights[y * n + x] += sign * most * Math.max(0, uneven);
        }
      }
    }
  });
}

/** @type {Record<string, (job: OpWork, params: object) => Promise<boolean>>} false: stopped */
const OP_RUNS = {
  async smooth({task, heights, n, mpp, show}, {radius}) {
    const cells = clamp(Math.round(radius / mpp / 2), 1, Math.floor(n / 8));
    let values = heights;
    for (const share of [0.5, 1]) {
      values = boxBlurWH(values, n, n, cells);
      show(share);
      await taskPause();
      if (task.isStopped) return false;
    }
    heights.set(values);
    return true;
  },
  terrace: (job, {step, riser}) => changeHeights(job, (height) => terraced(height, step, riser)),
  noise(job, {amplitude, size, seed}) {
    const {fbm} = gradNoise(seed);
    const scale = job.mpp / size;
    return changeHeights(
      job,
      (height, x, y) => height + amplitude * fbm(x * scale, y * scale, NOISE_OCTAVES),
    );
  },
  raise: (job, {metres}) => changeHeights(job, (height) => height + metres),
  level: (job, {height: wanted, way}) =>
    changeHeights(job, (height) => {
      if ((way === 'up' && height > wanted) || (way === 'down' && height < wanted)) return height;
      return wanted;
    }),
  rain: ({task, heights, n, mpp, show}, {amount, depth, talus, seed}) =>
    rainStages(task, heights, {
      ...{n, mpp, depth, talus: talus === 'yes', strength: amount, rnd: seeded(seed * 7919 + 17)},
      show: (stage, from, size) => (share) => show(from + share * size),
    }),
  async scree(job, {angle, passes}) {
    const {heights, n, mpp, show} = job;
    const steepness = Math.tan((angle * Math.PI) / 180);
    for (let pass = 0; pass < passes; pass++) {
      const isDone = await overRows(
        {...job, show: (share) => show((pass + share) / passes)},
        (from, to) => thermalCore(heights, n, mpp, 1, 0, from, n - 1, to, steepness),
        n - 1,
      );
      if (!isDone) return false;
    }
    return true;
  },
  ridgeLine: (job, params) => shapeAlongLine(job, params, 1),
  valleyLine: (job, params) => shapeAlongLine(job, params, -1),
  async valleys({task, heights, n, mpp, show}, {power}) {
    for (const share of fluvialStages(heights, n, mpp, power, {sea: seaLevel()})) {
      show(share);
      await taskPause();
      if (task.isStopped) return false;
    }
    return true;
  },
};
