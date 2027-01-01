/* ================= Erosion (editor) ================= */
const ero = {strength: 1, depth: 0.5, talus: true, auto: true, autoStr: 0.5};
function erodeDroplets(count, area){ const bb = erodeCore(elev, N, mppNow(), count, area, Math.random, {depth: ero.depth, sea: seaLevel()}); if (bb) markDirty(bb[0] - 4, bb[1] - 4, bb[2] + 5, bb[3] + 5); }
function thermalPass(iter, x0 = 0, y0 = 0, x1 = N - 1, y1 = N - 1){ thermalCore(elev, N, mppNow(), iter, x0, y0, x1, y1); markDirty(x0, y0, x1 + 1, y1 + 1); }
/** The three stages of rain over a whole map, on a copy of its heights. @returns {Promise<boolean>} false: stopped */
async function rainOverMap(task, heights) {
  const {doc} = task;
  const {N: n} = doc;
  const say = (text) => $('eroProg') && setText($('eroProg'), text);
  let drawnAt = -Infinity;
  const show = (stage, from, size) => (share) => {
    task.show(stage, from + share * size);
    say(`${tr(stage)}: ${Math.round((from + share * size) * 100)}%`);
    if (performance.now() - drawnAt < PREVIEW_MS) return;
    drawTaskPreview(task, heights, n);
    drawnAt = performance.now();
  };
  const mpp = (doc.km * 1000) / n;
  return rainStages(task, heights, {...ero, n, mpp, rnd: Math.random, show}); // the sliders may be moved meanwhile
}
/**
 * Rain, scree and a light smoothing, in slices.
 * @param {Task} task
 * @param {Float32Array} heights changed in place
 * @param {{n: number, mpp: number, rnd: () => number, depth: number, talus: boolean, strength: number, show: (stage: string,
 *   from: number, size: number) => (share: number) => void}} options
 * @returns {Promise<boolean>} false: stopped
 */
async function rainStages(task, heights, {n, mpp, rnd, depth, talus, strength, show}) {
  const isRained = await runInSlices(task, {
    total: Math.round(n * n * 0.32 * strength),
    chunk: 200,
    work: (from, to) => erodeCore(heights, n, mpp, to - from, null, rnd, {depth, sea: seaLevel()}),
    show: show('Дождь размывает карту', 0, 0.9),
  });
  if (!isRained) return false;
  for (let pass = 0; talus && pass < 3; pass++) {
    const isDone = await runInSlices(task, {
      total: n - 1,
      chunk: 8,
      work: (from, to) => thermalCore(heights, n, mpp, 1, 0, from, n - 1, to),
      show: show('Осыпи на склонах', 0.9 + pass * 0.03, 0.03),
    });
    if (!isDone) return false;
  }
  const source = heights.slice();
  return runInSlices(task, {
    total: n - 1,
    chunk: 8,
    work: (from, to) => softenRows(heights, source, n, 0.3, from, to),
    show: show('Сглаживание', 0.99, 0.01),
  });
}
const PREVIEW_MS = 700;

/**
 * Rain over the whole open map. The map itself is not touched until the end.
 * @param {boolean} [isStep] see `commitHeights`
 * @returns {Promise<boolean>} whether the map has got the new heights
 */
async function erodeAll(isStep = true) {
  if (!mayChangeHeights()) return false;
  saveActive();
  const {elev: before} = active;
  const heights = before.slice();
  const task = startTask({name: 'Эрозия всей карты', locks: 'heights', canStop: true});
  let isKept = false;
  try {
    isKept = (await rainOverMap(task, heights)) && (await commitHeights(task, heights, isStep));
  } finally {
    task.end();
  }
  const text = isKept ? 'Эрозия закончена. Отменить — Ctrl+Z' : 'Эрозия остановлена, рельеф не изменился';
  if ($('eroProg')) setText($('eroProg'), text);
  if (isStep) toast(text);
  return isKept;
}

/** Valleys of rivers over the whole map: one long step, so it only gives the page a moment to say so. */
async function carveValleys() {
  if (!mayChangeHeights()) return;
  saveActive();
  const {N: n, km, elev: before} = active;
  const heights = before.slice();
  const task = startTask({name: 'Речные долины', locks: 'heights'});
  task.show('Реки режут долины');
  let isKept = false;
  try {
    await taskPause(50);
    fluvialCarve(heights, n, (km * 1000) / n, ero.fluvial ?? 0.6, seaLevel());
    isKept = await commitHeights(task, heights);
  } finally {
    task.end();
  }
  if (isKept && $('eroProg')) setText($('eroProg'), 'Готово. Отменить — Ctrl+Z.');
}

let shapeGN = null, shapeGNseed = -1;
/** Widens the box of changed cells of the current stroke. */
function growStrokeBox(x0, y0, x1, y1) {
  if (!stroke?.bb) return;
  // `fresh`: what the colours of the 3D ground have not taken over yet
  stroke.fresh ||= [Infinity, Infinity, -Infinity, -Infinity];
  for (const box of [stroke.bb, stroke.fresh]) {
    box[0] = Math.min(box[0], x0);
    box[1] = Math.min(box[1], y0);
    box[2] = Math.max(box[2], x1);
    box[3] = Math.max(box[3], y1);
  }
}
// One dab of the erosion brush: rain and scree inside its circle.
function erodeDab(cx, cy) {
  const r = brush.size / 2;
  const box = [Math.floor(cx - r), Math.floor(cy - r), Math.ceil(cx + r), Math.ceil(cy + r)];
  const isInside = (i, x, y) => Math.hypot(x + 0.5 - cx, y + 0.5 - cy) <= r;
  // dabs at one place add up, and a narrow fade would grow into a cut edge
  const feather = Math.max(1, Math.round(r / 2));
  keepInFootprint({box, isInside, feather}, () => {
    erodeDroplets(Math.round(r * r * 0.9 * ero.strength), {cx, cy, r});
    if (ero.talus) thermalPass(1, box[0] - 2, box[1] - 2, box[2] + 2, box[3] + 2);
  });
  const isOnMap = box[2] >= 0 && box[3] >= 0 && box[0] < N && box[1] < N;
  if (isOnMap) growStrokeBox(...box.map((v) => clamp(v, 0, N - 1)));
}
function dab(cx, cy, sign, k = 1){
  if (tool === 'mask') {
    maskDab(cx, cy, sign, k);
    return;
  }
  if (tool === 'erode') {
    erodeDab(cx, cy);
    return;
  }
  const level = tool === 'flatten' ? flattenLevel(cx, cy) : 0;
  [cx, cy] = scatteredPlace(cx, cy);
  const guard = strokeGuard();
  const r = brush.size / 2; const r2 = r * r;
  const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(N - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(N - 1, Math.ceil(cy + r));
  if (x1 < x0 || y1 < y0) return;
  const st = brush.strength * k; const mpp = mppNow(), sea = seaLevel();
  let src = null; const w = x1 - x0 + 1;
  const target = tool === 'terrain' ? targetHeight() : 0;
  // natural shape: a hill grows with spurs and saddles, not as a smooth dome (noise sized to the brush)
  const nat = !isManual() && brush.natural !== false && (tool === 'raise' || (tool === 'terrain' && target - sea >= 600));
  if ((nat || tool === 'rock' || tool === 'ridge') && shapeGNseed !== meta.seed) { shapeGN = gradNoise(meta.seed * 5 + 11); shapeGNseed = meta.seed; } const nk = 2.2 / Math.max(2, r);
  if (tool === 'smooth') {
    src = new Float32Array(w * (y1 - y0 + 1)); const k = Math.max(1, Math.round(r / 6)); const stp = Math.max(1, k >> 1);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      let s = 0, c = 0;
      for (let yy = Math.max(0, y - k); yy <= Math.min(N - 1, y + k); yy += stp) for (let xx = Math.max(0, x - k); xx <= Math.min(N - 1, x + k); xx += stp) { s += elev[yy * N + xx]; c++; }
      src[(y - y0) * w + (x - x0)] = s / c;
    }
  }
  // raise/rough amounts scale with map resolution so brushes feel the same at world and region level
  const scaleH = clamp(mpp / 78, 0.03, 4);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const dx = x + 0.5 - cx, dy = y + 0.5 - cy; const dd = dx * dx + dy * dy; if (dd > r2) continue;
    const t = 1 - dd / r2; const f = t * t; const i = y * N + x;
    const allowed = guard ? guard(i, x, y) : 1;
    if (allowed <= 0) continue;
    const before = elev[i];
    switch (tool) {
      case 'terrain': { const tg = nat ? sea + (target - sea) * (1 + (0.5 + 0.85 * shapeGN.ridged(x * nk + 3.1, y * nk + 7.3, 4) - 1) * Math.min(1, 1.6 * Math.sqrt(dd / r2))) : target; elev[i] += (tg - elev[i]) * st * 0.22 * f; break; }
      case 'raise': elev[i] = clamp(elev[i] + sign * st * 70 * scaleH * f * (nat ? 1 + (0.2 + 1.9 * Math.pow(shapeGN.ridged(x * nk + 3.1, y * nk + 7.3, 4), 1.6) - 1) * Math.min(1, 1.6 * Math.sqrt(dd / r2)) : 1), -H_MAX, H_MAX); break;
      // rock: angular outcrops, the sharp top of a ridged noise; ridge: long crests along the stroke
      case 'rock': elev[i] = clamp(elev[i] + sign * st * 120 * scaleH * f * Math.pow(shapeGN.ridged(x * nk * 2.3 + 1.7, y * nk * 2.3 + 4.9, 5), 2.2), -H_MAX, H_MAX); break;
      case 'ridge': elev[i] = clamp(elev[i] + sign * st * 90 * scaleH * f * Math.pow(shapeGN.ridged(x * nk * 0.7 + 9.2, y * nk * 0.7 + 2.6, 4), 3) * 2, -H_MAX, H_MAX); break;
      case 'smooth': elev[i] = lerp(elev[i], src[(y - y0) * w + (x - x0)], st * 0.6 * f); break;
      case 'rough': elev[i] += (detail[i] - 0.5) * 2 * st * 45 * scaleH * f * (elev[i] > sea ? 1 : 0.4); break;
      case 'terrace': elev[i] = lerp(elev[i], terraced(elev[i], brush.terraceStep, brush.terraceRiser), st * 0.5 * f); break;
      case 'flatten': { const fr = clamp((1 - Math.sqrt(dd / r2)) / Math.max(0.05, 1 - brush.flatHard), 0, 1), fw = fr * fr * (3 - 2 * fr);
        let dl = level - elev[i]; if (brush.flatMode === 'up' && dl < 0) dl = 0; if (brush.flatMode === 'down' && dl > 0) dl = 0;
        elev[i] += dl * Math.min(1, 0.1 + st * 0.9) * fw; break; }
      case 'biome': if (t > 0.08) biome[i] = brush.biome; break;
    }
    if (allowed < 1) elev[i] = lerp(before, elev[i], allowed);
  }
  growStrokeBox(x0, y0, x1, y1);
  markDirty(x0, y0, x1 + 1, y1 + 1);
}
