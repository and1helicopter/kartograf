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
  async valleys({task, heights, n, mpp, show}, {power}) {
    for (const share of fluvialStages(heights, n, mpp, power)) {
      show(share);
      await taskPause();
      if (task.isStopped) return false;
    }
    return true;
  },
};
