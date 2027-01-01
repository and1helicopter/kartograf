/* ================= Roads: the profile along a road, and the ground that is made to fit it ================= */
// The ground changes only when «Изменить землю» is pressed. A road that is moved later leaves its old bed where it was.

const BED_SMOOTH_M = 14; // on both sides, when a road is levelled
const BED_SLOPE = 1.5; // metres to the side for a metre of height
const LEAST_BED_SIDE_M = 5;
const MOST_BED_SIDE_M = 80;
const MAX_BED_MPP = 12; // on a coarser map a road is thinner than a cell

/** @typedef {{at: number[], s: number, ground: number, level: number, rise: number, grade: number, isHeld: boolean}} RoadSample */

/** Places along a road with the ground there. @returns {RoadSample[]} */
function roadSamples(road) {
  const {pts} = road;
  const {grade, rise, kind} = profileOf(road);
  const mpp = mppNow();
  const usual = {fill: rise, cut: -rise}[kind] || 0;
  const places = road.ctrl && nearestIndexes(pts, placesOf(ctrlCells(road)));
  const rises = road.ctrl?.some(({r}) => r !== undefined)
    ? valuesAlong(
        pts,
        places,
        road.ctrl.map(({r}) => r ?? usual),
      )
    : pts.map(() => usual);
  const gradeAt = (k) => {
    const stretch = places
      ? Math.max(
          0,
          places.findLastIndex((place) => place <= k),
        )
      : 0;
    return road.ctrl?.[stretch]?.g ?? grade;
  };
  const held = spanRanges(road);
  const samples = [];
  let s = 0;
  for (let k = 1; k < pts.length; k++) {
    const [a, b] = [pts[k - 1], pts[k]];
    const cells = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const count = Math.max(1, Math.ceil(cells / 0.7));
    for (let n = 0; n < count + (k === pts.length - 1 ? 1 : 0); n++) {
      const at = [0, 1].map((axis) => lerp(a[axis], b[axis], n / count));
      const along = s + (cells * mpp * n) / count;
      const ground = mapGroundAt(at[0] - 0.5, at[1] - 0.5);
      samples.push({
        ...{at, s: along, ground, level: ground, grade: gradeAt(k - 1)},
        rise: lerp(rises[k - 1], rises[k], n / count),
        isHeld: held.some(({from, to}) => along > from && along < to),
      });
    }
    s += cells * mpp;
  }
  return samples;
}

/** The lowest line over some heights, or the highest under them, that keeps to the grades. @param {1|-1} side */
function keepGrade(samples, heights, side) {
  const line = heights.map((height) => height * side);
  const step = (k, n) => {
    const fall =
      (Math.min(samples[k].grade, samples[n].grade) / 100) * Math.abs(samples[k].s - samples[n].s);
    line[k] = Math.max(line[k], line[n] - fall);
  };
  for (let k = 1; k < line.length; k++) step(k, k - 1);
  for (let k = line.length - 2; k >= 0; k--) step(k, k + 1);
  return line.map((height) => height * side);
}
function smoothedGround(samples) {
  const reach = Math.max(1, Math.round(BED_SMOOTH_M / (0.7 * mppNow())));
  return samples.map((_, k) => {
    let [sum, count] = [0, 0];
    for (let n = Math.max(0, k - reach); n <= Math.min(samples.length - 1, k + reach); n++) {
      sum += samples[n].ground;
      count++;
    }
    return sum / count;
  });
}
const sideOfBed = ({level, ground}) =>
  clamp(BED_SLOPE * Math.abs(level - ground), LEAST_BED_SIDE_M, MOST_BED_SIDE_M);

/**
 * @typedef {{samples: RoadSample[], length: number, grade: number, cut: number, fill: number, isOverGrade: boolean}} RoadPlan
 *   `grade`: the greatest one in per cent; `cut` and `fill` in cubic metres
 */
/** What the profile of a road would make of the ground. @returns {RoadPlan} */
function planRoadBed(road) {
  const samples = roadSamples(road);
  const {kind} = profileOf(road);
  const length = samples.at(-1).s;
  if (kind !== 'ground') {
    // at its ends the road comes down to the ground that it starts from
    const wanted = (ground) =>
      samples.map(({rise, s, grade}, k) => {
        const most = (grade / 100) * Math.min(s, length - s);
        return ground[k] + clamp(rise, -most, most);
      });
    if (kind === 'level') {
      const line = wanted(smoothedGround(samples));
      const [over, under] = [keepGrade(samples, line, 1), keepGrade(samples, line, -1)];
      samples.forEach((one, k) => (one.level = (over[k] + under[k]) / 2));
    } else {
      const line = keepGrade(
        samples,
        wanted(samples.map(({ground}) => ground)),
        kind === 'fill' ? 1 : -1,
      );
      samples.forEach((one, k) => (one.level = line[k]));
    }
    for (const one of samples) one.level = Math.max(one.level, seaLevel() + 0.6);
  }
  return {samples, length, ...sumsOfBed(road, samples)};
}
function sumsOfBed(road, samples) {
  let [cut, fill, grade, isOverGrade] = [0, 0, 0, false];
  for (let k = 1; k < samples.length; k++) {
    const [a, b] = [samples[k - 1], samples[k]];
    const step = b.s - a.s;
    if (!step || a.isHeld || b.isHeld) continue;
    const away = Math.abs(b.level - a.level) / step;
    grade = Math.max(grade, away * 100);
    if (away * 100 > Math.min(a.grade, b.grade) + 0.5) isOverGrade = true;
    const high = (a.level + b.level - a.ground - b.ground) / 2;
    const volume = step * Math.abs(high) * (road.width + sideOfBed({level: high, ground: 0}));
    if (high > 0) fill += volume;
    else cut += volume;
  }
  return {cut, fill, grade, isOverGrade};
}
/** Length and greatest grade of a road on the ground as it is, over stretches of some metres. */
function measureRoad(road) {
  const samples = roadSamples(road);
  let [grade, k] = [0, 0];
  for (let n = 1; n < samples.length; n++) {
    if (samples[n].s - samples[k].s < 10) continue;
    if (!samples[n].isHeld && !samples[k].isHeld)
      grade = Math.max(
        grade,
        (Math.abs(samples[n].ground - samples[k].ground) / (samples[n].s - samples[k].s)) * 100,
      );
    k = n;
  }
  return {length: samples.at(-1).s, grade};
}

/** Writes the bed into the heights; inside a step. @param {RoadPlan} plan */
function layRoadBed(road, {samples}) {
  const mpp = mppNow();
  const half = Math.max(0.5, road.width / 2 / mpp);
  const laid = samples.filter(({isHeld}) => !isHeld);
  const reachOf = (one) => half + Math.max(1, sideOfBed(one) / mpp);
  const [xs, ys] = [0, 1].map((axis) => laid.map(({at}) => at[axis]));
  const widest = arrayMax(laid.map(reachOf)) + 1;
  const range = (values) => [
    clamp(Math.floor(arrayMin(values) - widest), 0, N - 1),
    clamp(Math.ceil(arrayMax(values) + widest), 0, N - 1),
  ];
  const [[x0, x1], [y0, y1]] = [range(xs), range(ys)];
  const width = x1 - x0 + 1;
  const share = new Float32Array(width * (y1 - y0 + 1)); // 1 on the road, less on its slopes
  const level = new Float32Array(share.length);
  for (const one of laid) {
    const reach = reachOf(one);
    const [sx, sy] = one.at;
    for (
      let y = Math.max(y0, Math.floor(sy - reach));
      y <= Math.min(y1, Math.ceil(sy + reach));
      y++
    )
      for (
        let x = Math.max(x0, Math.floor(sx - reach));
        x <= Math.min(x1, Math.ceil(sx + reach));
        x++
      ) {
        const away = Math.hypot(x + 0.5 - sx, y + 0.5 - sy);
        const near = away <= half ? 2 - away / half : 1 - (away - half) / (reach - half);
        const cell = (y - y0) * width + x - x0;
        if (near <= share[cell]) continue;
        share[cell] = near;
        level[cell] = one.level;
      }
  }
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const cell = (y - y0) * width + x - x0;
      const i = y * N + x;
      if (share[cell] <= 0 || elev[i] < seaLevel()) continue;
      elev[i] = lerp(elev[i], level[cell], share[cell] >= 1 ? 1 : smooth(share[cell]));
    }
  markDirty(x0, y0, x1 + 1, y1 + 1);
}
function bedBlock(road) {
  if (profileOf(road).kind === 'ground') return 'Дорога идёт по земле: выберите другой профиль';
  return mppNow() > MAX_BED_MPP
    ? 'На этом масштабе дорога уже клетки карты. Откройте регион: там её полотно видно'
    : '';
}
function applyRoadBed(road) {
  const reason = bedBlock(road);
  if (reason) {
    showBlock(null, {reason});
    return;
  }
  if (!mayEdit() || !mayChangeHeights() || !mayChangeRecord('roads', road)) return;
  const plan = planRoadBed(road);
  pushUndo();
  layRoadBed(road, plan);
  objectPreview = null;
  roadsChanged();
  if (isSceneShown() && T3) build3D(true);
  toast(`${tr('Срезано')} ${volumeText(plan.cut)}, ${tr('насыпано')} ${volumeText(plan.fill)}`);
}

/* ---------- the preview ---------- */

/** The edges of the changed ground and the line of the road over it. */
function bedMarks(road, project) {
  const {samples} = planRoadBed(road);
  const step = Math.max(1, Math.floor(samples.length / 160));
  const shown = samples.filter((_, k) => k % step === 0 || k === samples.length - 1);
  const mpp = mppNow();
  const edge = (side) =>
    shown.map((one, k) => {
      const [a, b] = [shown[Math.max(0, k - 1)], shown[Math.min(shown.length - 1, k + 1)]];
      const length = Math.hypot(b.at[0] - a.at[0], b.at[1] - a.at[1]) || 1;
      const away = (side * (road.width / 2 + sideOfBed(one))) / mpp / length;
      const at = [one.at[0] - (b.at[1] - a.at[1]) * away, one.at[1] + (b.at[0] - a.at[0]) * away];
      return project(at, shownGroundAt(...at));
    });
  const middle = shown.map(({at, level}) => project(at, heightIn3D(level)));
  return [
    frameMark('pad', pathOf(middle, false)),
    ...[1, -1].map((side) => frameMark('padrim', pathOf(edge(side), false))),
  ];
}
/** The ground and the road along their length, as a small picture. */
function profilePicture({samples, length}) {
  const [WIDTH, HEIGHT] = [300, 90];
  const heights = samples.flatMap(({ground, level}) => [ground, level]);
  const [low, high] = [arrayMin(heights), arrayMax(heights)];
  const span = Math.max(high - low, 1);
  const line = (key) =>
    samples
      .filter((_, k) => k % Math.max(1, Math.floor(samples.length / 150)) === 0)
      .map((one, k) => {
        const x = (one.s / (length || 1)) * WIDTH;
        const y = HEIGHT - 6 - ((one[key] - low) / span) * (HEIGHT - 12);
        return `${k ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join('');
  const picture = document.createElementNS(SVG_NS, 'svg');
  picture.setAttribute('viewBox', `0 0 ${WIDTH} ${HEIGHT}`);
  picture.setAttribute('class', 'roadprofile');
  picture.setAttribute('role', 'img');
  picture.setAttribute(
    'aria-label',
    `${tr('Профиль дороги: от')} ${Math.round(low)} ${tr('до')} ${Math.round(high)} м`,
  );
  for (const key of ['ground', 'level']) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', line(key));
    path.setAttribute('data-line', key);
    picture.append(path);
  }
  return picture;
}
