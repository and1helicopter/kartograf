/* ================= Peaks: horns, pyramids, twin summits, volcanoes ================= */
// A single high mountain placed with a click, shaped the way real ones are. Horns and pyramids (the Matterhorn,
// Tetnuldi) are faces carved by glaciers: planes meeting in sharp arêtes, steep under the summit and easing into
// cirques at the foot, scored by couloirs. A twin summit (Ushba) is two horns with a notch between them. A volcano
// (Elbrus, Kazbek) is a broad concave cone with radial gullies, its top split into twin domes with small craters.
// The peak rises from the ground around it: its base is the typical height of the ring where its foot will be.
const PEAK_PRESETS = {
  matterhorn: {name: 'Как Маттерхорн', form: 'horn', h: 4478, steep: 52, faces: 4, twin: 0, rough: 0.6},
  tetnuldi: {name: 'Как Тетнульди', form: 'pyramid', h: 4858, steep: 42, faces: 3, twin: 0, rough: 0.5},
  ushba: {name: 'Как Ушба', form: 'twin', h: 4710, steep: 56, faces: 4, twin: 900, rough: 0.7},
  elbrus: {name: 'Как Эльбрус', form: 'volcano', h: 5642, steep: 28, faces: 4, twin: 1500, rough: 0.5},
  kazbek: {name: 'Как Казбек', form: 'volcano', h: 5047, steep: 33, faces: 4, twin: 0, rough: 0.55},
};
const PEAK_FORMS = [['horn', 'Рог'], ['pyramid', 'Пирамида'], ['twin', 'Двуглавая'], ['volcano', 'Вулкан']];
let peakGN = null, peakGNseed = -1;
function peakNoise(){ if (peakGNseed !== meta.seed) { peakGN = gradNoise(meta.seed * 13 + 101); peakGNseed = meta.seed; } return peakGN; }
// the typical ground height on a ring around a point (the median, so a valley or a spur does not skew it)
function ringBase(cx, cy, Rpx){
  const v = []; for (let k = 0; k < 48; k++) { const a = k / 48 * Math.PI * 2, x = Math.round(cx + Math.cos(a) * Rpx), y = Math.round(cy + Math.sin(a) * Rpx); if (x >= 0 && y >= 0 && x < N && y < N) v.push(elev[y * N + x]); }
  if (!v.length) return seaLevel(); v.sort((a, b) => a - b); return Math.max(seaLevel(), v[v.length >> 1]);
}
// footprint and shape constants for the current settings, with the base found iteratively (the foot depends on the base)
function peakPlan(cx, cy){
  const b0 = brush, mpp = mppNow(), form = b0.peakForm, H = b0.peakH, steep = clamp(b0.peakSteep, 15, 70) * Math.PI / 180;
  const gam = form === 'volcano' ? 2.3 : form === 'pyramid' ? 1.25 : 1.7;
  let base = Math.max(seaLevel(), elev[clamp(Math.round(cy), 0, N - 1) * N + clamp(Math.round(cx), 0, N - 1)]), R = 0;
  for (let it = 0; it < 3; it++) {
    const Hr = Math.max(50, H - base); R = b0.peakWidth > 0 ? b0.peakWidth * 1000 / 2 : gam * Hr / Math.tan(steep);
    if (form === 'twin') R += b0.peakTwin / 2; if (form === 'volcano' && b0.peakTwin > 0) R += b0.peakTwin * 0.3;
    base = ringBase(cx, cy, R * 0.92 / mpp);
  }
  return {form, H, base, Hr: H - base, R, gam, steep, mpp, faces: clamp(b0.peakFaces | 0, 3, 6), rot: b0.peakRot * Math.PI / 180, twin: b0.peakTwin, rough: clamp(b0.peakRough, 0, 1)};
}
// The form of a peak on its own: (metres east, metres south of the centre) → height above the base.
function peakShape(P, rnd) {
  const g = peakNoise();
  // the faces of a horn or a pyramid: directions a little uneven, and slopes too (no two faces of a real horn match)
  const sR = P.form === 'twin' ? Math.max(P.R * 0.3, P.R - P.twin / 2) : P.R;
  const mkFaces = () => { const F = []; for (let k = 0; k < P.faces; k++) { const a = P.rot + k * 2 * Math.PI / P.faces + (rnd() - 0.5) * 0.4; F.push({nx: Math.sin(a), ny: -Math.cos(a), s: (P.Hr / sR) * (0.86 + 0.28 * rnd()), sh: rnd() < 0.5}); } return F; };
  const wl = P.R * 0.5, wa = P.R * 0.07 * (0.4 + P.rough);
  const horn = (F, px0, py0, Hr) => {
    // the arêtes wander and the faces bulge: real horns are not geometric pyramids
    const px = px0 + wa * g.n2(px0 / wl + 5.1, py0 / wl + 1.7) + wa * 0.35 * g.n2(px0 / (wl * 0.3) + 2.2, py0 / (wl * 0.3) + 8.8);
    const py = py0 + wa * g.n2(px0 / wl + 9.4, py0 / wl + 3.6) + wa * 0.35 * g.n2(px0 / (wl * 0.3) + 6.6, py0 / (wl * 0.3) + 4.1);
    let m1 = -1e9, m2 = -1e9, k1 = 0;
    for (let k = 0; k < F.length; k++) { const q = (px * F[k].nx + py * F[k].ny) * F[k].s; if (q > m1) { m2 = m1; m1 = q; k1 = k; } else if (q > m2) m2 = q; }
    const q = m1 / Hr; if (q >= 1) return 0;
    let z = Hr * Math.pow(Math.max(0, 1 - Math.max(0, q)), P.gam);
    if (P.rough > 0) {
      const f = F[k1], dn = px * f.nx + py * f.ny, ac = -px * f.ny + py * f.nx, lam = Math.max(60, Hr * 0.07);
      const mid = Math.pow(Math.sin(Math.PI * clamp(q, 0, 1)), 0.7);
      z -= P.rough * Hr * 0.04 * (1 - g.ridged(ac / lam + 3.3, dn / (3.2 * lam) + 1.7, 3)) * mid;           // couloirs down the faces
      const crest = Math.exp(-(m1 - m2) / (Hr * 0.025));
      z += P.rough * Hr * 0.022 * crest * (g.ridged(px / (lam * 0.5) + 1.1, py / (lam * 0.5) + 6.2, 2) - 0.55) * (1 - q); // jagged crests, towers on the arêtes
      if (f.sh) z += P.rough * Hr * 0.05 * crest * Math.exp(-(((q - 0.45) / 0.08) ** 2));                  // a shoulder on a ridge
      z += P.rough * Hr * 0.014 * g.fbm(px / (lam * 0.6) + 9.1, py / (lam * 0.6) + 2.3, 3) * q * (1 - q) * 4; // broken rock
    }
    return z;
  };
  let shape;
  if (P.form === 'volcano') {
    const ks = [11, 17, 23, 31].map(k => [k, rnd() * 6.28, 0.6 + 0.4 * rnd()]), Hs = P.twin > 0 ? P.Hr * 0.06 : 0, rs = Math.max(600, P.twin * 0.9);
    const ax = Math.sin(P.rot), ay = -Math.cos(P.rot), c1 = [ax * P.twin / 2, ay * P.twin / 2], c2 = [-ax * P.twin / 2, -ay * P.twin / 2];
    shape = (px, py) => {
      const r = Math.hypot(px, py), th = Math.atan2(py, px), Rt = P.R * (1 + 0.12 * g.fbm(Math.cos(th) * 1.6 + 4.2, Math.sin(th) * 1.6 + 8.1, 3)), u = r / Rt;
      if (u >= 1) return 0;
      let z = (P.Hr - Hs) * Math.pow(1 - u, P.gam);
      if (Hs > 0) for (const [cxx, cyy] of [c1, c2]) { const d = Math.hypot(px - cxx, py - cyy) / rs; if (d < 1) z = Math.max(z, (P.Hr - Hs) * Math.pow(1 - u, P.gam) + Hs * (Math.pow(1 - d, 1.4) - 0.2 * Math.exp(-((d / 0.1) ** 2))) / 0.8); }
      else { const d = r / Math.max(250, P.R * 0.03); z -= P.Hr * 0.025 * Math.exp(-d * d); }      // a summit crater
      if (P.rough > 0) { let ph = 0; for (const [k, f, a] of ks) ph += a * Math.sin(k * th + f + 0.8 * g.n2(px / 900 + 1.3, py / 900 + 4.4)); ph /= 2.2;
        z -= P.rough * P.Hr * 0.05 * smooth(1 - Math.abs(ph) * 3) * u * (1 - u) * 4;                       // radial gullies (barrancos)
        z += P.rough * P.Hr * 0.006 * g.fbm(px / 300 + 7.7, py / 300 + 1.9, 3) * (1 - u); }
      return z;
    };
  } else if (P.form === 'twin') {
    const F1 = mkFaces(), F2 = mkFaces(), ax = Math.sin(P.rot + Math.PI / 2), ay = -Math.cos(P.rot + Math.PI / 2), d = P.twin / 2;
    shape = (px, py) => Math.max(horn(F1, px - ax * d, py - ay * d, P.Hr), horn(F2, px + ax * d, py + ay * d, P.Hr - 25));
  } else { const F = mkFaces(); shape = (px, py) => horn(F, px, py, P.Hr); }
  return shape;
}
// Raises the ground to the peak with a soft maximum, so the foot blends into whatever is there. Ground that is already
// as high as the peak stays untouched. Returns the highest point under the peak.
function raisePeak({cx, cy, box: [x0, y0, x1, y1]}, P, shape) {
  const {mpp, Hr, R, base} = P;
  const FOOT = 0.2; // share of the radius where the peak fades to zero, so that it ends at the drawn circle
  const blend = Math.max(15, Hr * 0.012);
  let top = -1e9;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const px = (x + 0.5 - cx) * mpp;
      const py = (y + 0.5 - cy) * mpp;
      const z = shape(px, py) * smooth((R - Math.hypot(px, py)) / (FOOT * R));
      if (z <= 0) continue;
      const i = y * N + x;
      const ground = elev[i];
      const target = base + z;
      if (target > ground) {
        // near the foot the peak only adds its own rise, so the valleys around it keep their floors; the rise starts
        // from zero where the old ground reaches the surface of the peak
        const gap = target - ground;
        const rise = z * 0.35 * smooth(gap / (0.5 * z + blend));
        const softMax =
          (ground + target + Math.hypot(gap, blend)) / 2 - (blend / 2) * Math.exp(-gap / blend);
        elev[i] = Math.max(ground, lerp(ground + rise, softMax, smooth(z / (0.3 * Hr))));
      }
      top = Math.max(top, elev[i]);
    }
  return top;
}
// Snow and ice above the snow line, rock where it is too steep for snow to stay; only on ground the peak has raised.
function icePeak([x0, y0, x1, y1], mpp, before) {
  const glacier = BIOMES.findIndex((b) => b.id === 'glacier');
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const ground = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = (y0 + y) * N + x0;
    ground.set(elev.subarray(row, row + w), y * w);
  }
  // ice lies where the ground is gentle at the scale of a glacier, not on every flat pixel of a face
  const wide = boxBlurWH(ground, w, h, Math.max(1, Math.round(250 / mpp)));
  const isIce = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const j = y * w + x;
      if (ground[j] < brush.peakSnow) continue;
      const slopeX = (wide[j + 1] - wide[j - 1]) / (2 * mpp);
      const slopeY = (wide[j + w] - wide[j - w]) / (2 * mpp);
      if (Math.hypot(slopeX, slopeY) < 0.75) isIce[j] = 1;
    }
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = (y0 + y) * N + x0 + x;
      if (elev[i] === before[i]) continue;
      let near = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) near += isIce[(y + dy) * w + x + dx];
      if (near >= 5) biome[i] = glacier;
    }
}
function placePeak(cx, cy) {
  const P = peakPlan(cx, cy);
  if (P.Hr < 150) {
    toast(
      `Вершина ${P.H} м почти не выше рельефа вокруг (≈ ${Math.round(P.base)} м): поднимите высоту`,
    );
    return null;
  }
  pushUndo();
  const {mpp} = P;
  const reach = P.R / mpp + 2;
  const guard = makeBrushGuard(mapBeforeStep().elev);
  const box = [
    Math.max(0, Math.floor(cx - reach)),
    Math.max(0, Math.floor(cy - reach)),
    Math.min(N - 1, Math.ceil(cx + reach)),
    Math.min(N - 1, Math.ceil(cy + reach)),
  ];
  const [x0, y0, x1, y1] = box;
  const shape = peakShape(P, seeded(Math.round(cx * 131 + cy * 71) + meta.seed));
  const top = raisePeak({cx, cy, box}, P, shape);
  // rain on the new slopes (no talus pass: the faces should stay steep)
  const area = {x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1};
  const rnd = seeded(Math.round(cx * 7 + cy * 13));
  keepInLastEdit(box, () =>
    erodeCore(elev, N, mpp, Math.round(area.w * area.h * 0.12), area, rnd, {depth: 0.25, life: 30, sea: seaLevel()}),
  );
  if (brush.peakGlacier) icePeak(box, mpp, mapBeforeStep().elev);
  restoreGuarded(box, guard, mapBeforeStep());
  markDirty(x0, y0, x1 + 1, y1 + 1);
  scheduleSave();
  toast(
    `Вершина ${Math.round(top)} м: подножие ${fmtLen(P.R * 2)} на высоте ≈ ${Math.round(P.base)} м. Отменить — Ctrl+Z`,
  );
  return {top, base: P.base, R: P.R, box};
}
let peakHoverPlan = null;
function peakHover(){ const k = Math.round(hover[0]) + ',' + Math.round(hover[1]) + ',' + brush.peakH + brush.peakForm + brush.peakSteep + brush.peakWidth + brush.peakTwin;
  if (!peakHoverPlan || peakHoverPlan.k !== k) peakHoverPlan = Object.assign(peakPlan(hover[0], hover[1]), {k}); return peakHoverPlan; }
// Height of a square grid between its samples.
function sampleSquare(grid, side, x, y) {
  x = clamp(x, 0, side - 1.001);
  y = clamp(y, 0, side - 1.001);
  const xi = x | 0;
  const yi = y | 0;
  const i = yi * side + xi;
  const north = lerp(grid[i], grid[i + 1], x - xi);
  const south = lerp(grid[i + side], grid[i + side + 1], x - xi);
  return lerp(north, south, y - yi);
}
/* After a hill or range is raised by hand: the same river-grown relief as the sketch model, solved on a square around the
   stroke (its border stays as it was and serves as the outlet), blended in only where the stroke changed the ground.
   No foothills are added: a high range from a narrow brush stands steep. Returns whether the relief was solved. */
function growReliefLocal(bx0, by0, bx1, by1, before) {
  const mpp = mppNow();
  let rise = 0;
  let largestChange = 0;
  for (let y = by0; y <= by1; y++)
    for (let x = bx0; x <= bx1; x++) {
      const change = elev[y * N + x] - before[y * N + x];
      rise = Math.max(rise, change);
      largestChange = Math.max(largestChange, Math.abs(change));
    }
  const w = bx1 - bx0 + 1;
  const h = by1 - by0 + 1;
  const longSide = Math.max(w, h);
  const pad = Math.max(6, Math.round(longSide * 0.2));
  const S = Math.min(N, longSide + 2 * pad);
  if (S < 24 || largestChange < 30) return false;
  const X0 = clamp(Math.round((bx0 + bx1) / 2 - S / 2), 0, N - S);
  const Y0 = clamp(Math.round((by0 + by1) / 2 - S / 2), 0, N - S);
  const patch = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    const row = (Y0 + y) * N + X0;
    patch.set(elev.subarray(row, row + S), y * S);
  }

  const P = S > 200 ? 256 : 128;
  const k = S / P;
  const sea = seaLevel(); // the solver counts from the sea
  const target = new Float32Array(P * P);
  for (let y = 0; y < P; y++)
    for (let x = 0; x < P; x++)
      target[y * P + x] = -sea + sampleSquare(patch, S, (x + 0.5) * k - 0.5, (y + 0.5) * k - 0.5);
  // The solver limits slopes and would flatten a high range on a narrow base. So the rivers are solved as if the ground
  // were wide enough for the range to rise at about 23 degrees, and the heights survive.
  const SUPPORTED_SLOPE = 0.42;
  const halfWidth = Math.min(w, h) / 2;
  const stretch = Math.max(1, rise / (SUPPORTED_SLOPE * mpp * halfWidth));
  const solver = evolveRelief(target, P, k * mpp * stretch, {
    seed: meta.seed,
    noCone: true,
    fixedEdge: true,
    tgtK: 1.05,
    kW: 18,
    res: P,
    rb: 32,
  });
  let step = solver.next();
  while (!step.done) step = solver.next();
  const relief = step.value;

  const weight = new Float32Array(S * S);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const i = (Y0 + y) * N + X0 + x;
      const toBorder = Math.min(x, y, S - 1 - x, S - 1 - y);
      weight[y * S + x] = smooth(Math.abs(elev[i] - before[i]) / 60) * smooth(toBorder / pad);
    }
  const softWeight = boxBlurWH(weight, S, S, 2);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const i = (Y0 + y) * N + X0 + x;
      const j = y * S + x;
      if (softWeight[j] <= 0.001 || elev[i] <= sea) continue;
      const solved = sea + sampleSquare(relief, P, (x + 0.5) / k - 0.5, (y + 0.5) / k - 0.5);
      elev[i] = lerp(elev[i], Math.min(solved, patch[j] + 40), softWeight[j]);
    }
  markDirty(X0, Y0, X0 + S, Y0 + S);
  return true;
}
// «Доводка»: rain over the patch that was just edited — gullies, scree at the foot of new slopes, softer seams
function naturalize(x0, y0, x1, y1, strength = ero.autoStr){
  const mpp = mppNow(), pad = 6;
  x0 = clamp(Math.floor(x0) - pad, 0, N - 2); y0 = clamp(Math.floor(y0) - pad, 0, N - 2); x1 = clamp(Math.ceil(x1) + pad, 1, N - 1); y1 = clamp(Math.ceil(y1) + pad, 1, N - 1);
  const w = x1 - x0 + 1, h = y1 - y0 + 1; if (w < 4 || h < 4 || strength <= 0) return;
  const count = Math.round(w * h * 0.45 * strength);
  erodeCore(elev, N, mpp, count, {x0, y0, w, h}, seeded((x0 * 73856093) ^ (y0 * 19349663) ^ count), {depth: 0.3 + 0.3 * Math.min(1, strength), life: 40, sea: seaLevel()});
  thermalCore(elev, N, mpp, 2, x0, y0, x1, y1, 0.9);
  softenRect(x0, y0, x1, y1, 0.25);
  markDirty(x0 - 2, y0 - 2, x1 + 3, y1 + 3);
}
function softenRect(x0, y0, x1, y1, k){
  x0 = Math.max(1, x0); y0 = Math.max(1, y0); x1 = Math.min(N - 2, x1); y1 = Math.min(N - 2, y1); const w = x1 - x0 + 3, h = y1 - y0 + 3; if (w < 3 || h < 3) return;
  const src = new Float32Array(w * h); for (let y = 0; y < h; y++) src.set(elev.subarray((y0 - 1 + y) * N + x0 - 1, (y0 - 1 + y) * N + x0 - 1 + w), y * w);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const j = y * w + x;
    const avg = (src[j - 1] + src[j + 1] + src[j - w] + src[j + w]) * 0.125 + (src[j - w - 1] + src[j - w + 1] + src[j + w - 1] + src[j + w + 1]) * 0.0625 + src[j] * 0.25;
    elev[(y0 - 1 + y) * N + x0 - 1 + x] = src[j] + (avg - src[j]) * k; }
}
let stroke = null;
function strokeTo(mx, my){
  const spacing = Math.max(0.5, brush.size * 0.22);
  const [lx, ly] = stroke.last; const dx = mx - lx, dy = my - ly; const dist = Math.hypot(dx, dy);
  if (dist < spacing) return;
  const steps = Math.floor(dist / spacing);
  for (let k = 1; k <= steps; k++) dab(lx + dx * k / steps, ly + dy * k / steps, stroke.sign);
  stroke.last = [mx, my];
}

