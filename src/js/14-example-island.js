/* ================= Example: detailed island ================= */
// Deterministic: the same seed gives the same island on every machine.
function islandShape(n, S, g){
  const H = new Float32Array(n * n), mpp = S / n;
  const ell = (x, y, cx, cy, rx, ry, a) => { const dx = x - cx, dy = y - cy, c = Math.cos(a), s = Math.sin(a); const u = (dx * c + dy * s) / rx, v = (-dx * s + dy * c) / ry; return Math.sqrt(u * u + v * v); };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const X = (x + 0.5) * mpp - S / 2, Y = (y + 0.5) * mpp - S / 2;
    const Xw = X + g.fbm(X / 1200 + 5.2, Y / 1200 + 1.3, 4) * 300, Yw = Y + g.fbm(X / 1200 + 8.7, Y / 1200 + 2.8, 4) * 300;
    let s = 1 - ell(Xw, Yw, 60, -60, 1430, 980, -0.36);                    // main body, long axis WNW–ESE
    s = Math.max(s, (1 - ell(Xw, Yw, -1260, 160, 560, 230, 0.32)) * 0.6);  // west peninsula
    s = Math.max(s, (1 - ell(Xw, Yw, 1180, 380, 520, 210, -0.5)) * 0.66);  // south-east cape
    s += g.fbm(X / 560 + 3.1, Y / 560 + 7.7, 5) * 0.16 + g.fbm(X / 150 + 9.1, Y / 150 + 4.4, 3) * 0.035;
    const dBay = Math.min(ell(Xw * 0.5 + X * 0.5, Yw * 0.5 + Y * 0.5, -470, 690, 340, 240, 0.45),   // lagoon in the south-west
      distToSeg(X, Y, -500, 760, -640, 1080) / 70 + 0.15);                                          // its mouth to the open sea
    const islet = 1 - Math.hypot(X - 1150, Y - 1170) / 200 + g.fbm(X / 120 + 2.2, Y / 120 + 6.1, 3) * 0.25;
    let h;
    if (s > 0) {
      let low = 3 + 120 * Math.pow(s, 0.95) + g.fbm(X / 380 + 1.1, Y / 380 + 2.3, 5) * 24 * smooth(s / 0.25);
      const plain = 1 - smooth((dBay - 0.9) / 1.3); low = lerp(low, 3 + low * 0.28, plain * 0.85);
      const m1 = Math.exp(-Math.pow(ell(X, Y, 360, -300, 780, 430, -0.5), 2) * 1.5);
      const m2 = Math.exp(-Math.pow(ell(X, Y, -640, -300, 520, 250, 0.3), 2) * 1.8);
      // ridged noise gives crests, the fbm share keeps them from turning into knife edges
      const r1 = g.ridged(X / 640 + 1.7, Y / 640 + 4.2, 6) * 0.55 + (g.fbm(X / 900 + 2.9, Y / 900 + 6.1, 4) * 0.5 + 0.5) * 0.45;
      const r2 = g.ridged(X / 420 + 7.3, Y / 420 + 0.4, 5) * 0.6 + (g.fbm(X / 600 + 1.3, Y / 600 + 9.2, 3) * 0.5 + 0.5) * 0.4;
      const dF = Math.hypot(X - 170, Y - 540) / 190;   // knoll above the lagoon village (fortress)
      h = low + m1 * (300 + 260 * r1) * smooth(s / 0.35) + m2 * (110 + 120 * r2) * smooth(s / 0.3) + 42 * (1 - smooth((dF - 0.3) / 0.7)) * smooth(s / 0.2);
    } else {
      h = -(1.5 + 52 * (1 - Math.exp(s * 4.5))) + g.fbm(X / 300 + 4.4, Y / 300 + 8.8, 4) * 4;
    }
    if (dBay < 1.25) { const t = smooth((1.25 - dBay) / 0.45); const floor = -(1.2 + 4.8 * smooth(1 - dBay)) + g.fbm(X / 90, Y / 90, 3) * 0.8; h = lerp(h, Math.min(h, floor), t); }
    if (islet > 0) h = Math.max(h, 4 + Math.pow(islet, 0.6) * 38 + g.ridged(X / 70, Y / 70, 3) * 8);
    H[y * n + x] = h;
  }
  return H;
}
function islandDetail(H, n, S, g, freqM, amp){
  const mpp = S / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, h = H[i]; const X = x * mpp, Y = y * mpp;
    const a = h > 0 ? amp * (0.25 + clamp(h / 160, 0, 1.6)) : amp * 0.2;
    H[i] = h + g.fbm(X / freqM + 13.1, Y / freqM + 5.7, 3) * a;
  }
}
function* islandGen(SEED){
  const S = 4000; const g = gradNoise(SEED); const rnd = seeded(SEED * 7 + 3);
  let n = 512; let H = islandShape(n, S, g);
  yield 'Форма острова';
  const erodeSteps = function* (label, count, opt){ const chunk = 40000; for (let done = 0; done < count; done += chunk) { erodeCore(H, n, S / n, Math.min(chunk, count - done), null, rnd, opt); yield `${label}: ${Math.round(100 * Math.min(1, (done + chunk) / count))}%`; } };
  yield* erodeSteps('Эрозия 1/3, долины', Math.round(n * n * 1.0), {depth: 0.55, life: 64});
  const H0 = H.slice();
  H = resampleCubic(H, n, 1024); n = 1024; islandDetail(H, n, S, g, 110, 3.0);
  yield* erodeSteps('Эрозия 2/3, овраги', Math.round(n * n * 0.42), {depth: 0.45, inertia: 0.08});
  H = resampleCubic(H, n, 2048); n = 2048; islandDetail(H, n, S, g, 40, 1.0);
  yield* erodeSteps('Эрозия 3/3, промоины', Math.round(n * n * 0.2), {depth: 0.38, inertia: 0.1, depS: 0.2});
  yield 'Осыпи';
  thermalCore(H, n, S / n, 4, 0, 0, n - 1, n - 1, 0.7); softenCore(H, n, 0.5);
  { const b = boxBlur(H, n, 2); for (let i = 0; i < n * n; i++) H[i] += (b[i] - H[i]) * 0.4; } // removes droplet pits, keeps gullies

  // ---- from here on the editor's own tools work on the result: cliffs, rivers, plots ----
  N = n; elev = H; meta.km = S / 1000; meta.seed = SEED; buildFields();
  const mpp = S / n, F = n / 512, rr = (a, b) => a + (b - a) * rnd();
  const out = {rivers: [], roads: [], pois: [], cliffs: [], plots: []};
  const at = (x, y) => H[clamp(Math.round(y), 0, n - 1) * n + clamp(Math.round(x), 0, n - 1)];
  let coarse = downsampleBox(H, n, F);
  let cx = 0, cy = 0, cn = 0; for (let i = 0; i < 512 * 512; i++) if (coarse[i] > 0) { cx += i % 512; cy += (i / 512) | 0; cn++; }
  cx = (cx / cn + 0.5) * F; cy = (cy / cn + 0.5) * F;   // island centre, region pixels
  // outermost coast point along a ray from the centre (used to find the cape tip)
  const coastAt = (deg) => { const a = deg * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a);
    for (let r = n * 0.72; r > 20; r -= 0.5) { const x = cx + dx * r, y = cy + dy * r; if (x < 1 || y < 1 || x > n - 2 || y > n - 2) continue; if (at(x, y) > 0) return [x, y, r]; } return null; };

  yield 'Береговые обрывы';
  // Sea cliffs follow the real coastline: the land is lifted by a profile of the distance to the sea, so coves and
  // headlands keep their shape. Windward north coast and the south-east cape get cliffs, the rest stays low for beaches.
  const sector = (ang, a0, a1, soft) => smooth((ang - a0) / soft) * smooth((a1 - ang) / soft);
  const cliffH = new Float32Array(n * n);
  { const seaM = new Uint8Array(n * n); for (let i = 0; i < n * n; i++) seaM[i] = H[i] < 0 ? 1 : 0;
    const dS = distanceField(seaM, n); const face = 11, keep = 130, fade = 420;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x; if (H[i] < 0) continue; const d0 = dS[i] * mpp; if (d0 > keep + fade) continue;
      const ang = Math.atan2(y - cy, x - cx) * 57.2958, X = x * mpp, Y = y * mpp;
      const hc = (42 * sector(ang, -150, -38, 14) + 30 * sector(ang, 5, 37, 5)) * (0.72 + 0.56 * (g.fbm(X / 520 + 4.1, Y / 520 + 1.7, 3) * 0.5 + 0.5));
      if (hc < 1) continue; cliffH[i] = hc;
      const d = d0 + g.fbm(X / 26 + 7.7, Y / 26 + 3.3, 3) * 5;
      const P = d <= 0 ? 0 : d < face ? Math.pow(smooth(d / face), 0.6) : d < keep ? 1 : 1 - smooth((d - keep) / fade);
      H[i] += hc * P;
    } }
  // rock strata on the fresh faces, then droplets running over the edge cut chutes into them
  { const spots = [];
    for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) { const i = y * n + x; if (cliffH[i] < 8 || H[i] < 1) continue; const gx = (H[i + 1] - H[i - 1]) / (2 * mpp), gy = (H[i + n] - H[i - n]) / (2 * mpp); const st = Math.hypot(gx, gy);
      if (st > 1.1) { H[i] = lerp(H[i], terraced(H[i] + g.fbm(x / 60, y / 60, 2) * 3, 3.2), 0.55); if (rnd() < 0.004) spots.push([x, y]); } }
    for (const [x, y] of spots) erodeCore(H, n, mpp, 70, {cx: x, cy: y, r: 22}, rnd, {depth: 0.6, inertia: 0.2});
    softenCore(H, n, 0.2); }
  { // cliff lines for the map and the export: the coastline wherever cliffs were raised
    const hh = downsampleBox(H, n, F), cc = new Float32Array(512 * 512);
    for (let i = 0; i < n * n; i++) { const j = (((i / n) | 0) / F | 0) * 512 + ((i % n) / F | 0); if (cliffH[i] > cc[j]) cc[j] = cliffH[i]; }
    for (const L of contourLines(hh, 512, 1.0, (x, y) => Math.max(cc[y * 512 + x], cc[y * 512 + x + 1], cc[(y + 1) * 512 + x], cc[(y + 1) * 512 + x + 1]) > 12)) {
      if (L.length < 12) continue; const pts = thinPts(L.map(([x, y]) => [(x + 0.5) * F, (y + 0.5) * F]), 5); if (pts.length < 3) continue;
      const k = pts.length >> 1, [ax, ay] = pts[k - 1], [bx, by] = pts[k]; const len = Math.hypot(bx - ax, by - ay) || 1; const nx = -(by - ay) / len, ny = (bx - ax) / len;
      // +1 = high ground on the left of the drawing direction (screen space)
      const side = at((ax + bx) / 2 - nx * 6, (ay + by) / 2 - ny * 6) > at((ax + bx) / 2 + nx * 6, (ay + by) / 2 + ny * 6) ? 1 : -1;
      let hsum = 0; for (const [x, y] of pts) hsum += cliffH[clamp(Math.round(y), 0, n - 1) * n + clamp(Math.round(x), 0, n - 1)] || 0;
      out.cliffs.push({pts, height: Math.round(Math.max(10, hsum / pts.length)), slope: 11, reach: 130, jag: 0.7, side});
    } }

  yield 'Реки';
  coarse = downsampleBox(H, n, F);
  const {acc, rec} = drainage(coarse, 512); const cellKm2 = Math.pow(mpp * F / 1000, 2);
  const ups = (i) => { const x = i % 512, y = (i / 512) | 0, r = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx > 511 || yy > 511) continue; const j = yy * 512 + xx; if (rec[j] === i) r.push(j); } return r; };
  const traceUp = (start, minSrc) => { const path = [start]; let c = start; for (;;) { const u = ups(c).filter(j => acc[j] >= minSrc); if (!u.length) break; u.sort((a, b) => acc[b] - acc[a]); c = u[0]; path.push(c); } return path; };
  const toReg = (cells) => cells.map(i => [(i % 512 + 0.5) * F, (((i / 512) | 0) + 0.5) * F]);
  const mouths = []; for (let i = 0; i < 512 * 512; i++) if (coarse[i] >= 0 && rec[i] >= 0 && coarse[rec[i]] < 0) mouths.push(i);
  mouths.sort((a, b) => acc[b] - acc[a]);
  const riverSet = [];
  for (const m of mouths) {
    if (riverSet.length >= 6 || acc[m] * cellKm2 < 0.08) break;
    const main = traceUp(m, 0.012 / cellKm2); if (main.length < 40) continue;
    riverSet.push({cells: main.slice().reverse(), km2: acc[m] * cellKm2});
    const inMain = new Set(main); const tribs = [];
    for (let k = 1; k < main.length; k++) for (const j of ups(main[k])) if (!inMain.has(j) && acc[j] * cellKm2 > 0.05) tribs.push([j, main[k]]);
    tribs.sort((a, b) => acc[b[0]] - acc[a[0]]);
    for (const [j, junction] of tribs.slice(0, 2)) { const t = traceUp(j, 0.012 / cellKm2); if (t.length > 25) riverSet.push({cells: t.reverse().concat([junction]), km2: acc[j] * cellKm2}); }
  }
  for (const r of riverSet) {
    // gentle meanders where the ground is flat; steep streams stay straight
    let pts = chaikin(toReg(r.cells), 2), arc = 0;
    pts = pts.map((p, k) => { if (k === 0 || k === pts.length - 1) return p; const q = pts[k - 1], nx2 = pts[k + 1]; arc += Math.hypot(p[0] - q[0], p[1] - q[1]);
      const tx = nx2[0] - q[0], ty = nx2[1] - q[1], tl = Math.hypot(tx, ty) || 1; const flat = 1 - smooth((at(p[0], p[1]) - 6) / 40);
      const off = g.fbm(arc * mpp / 90 + r.km2 * 50, 3.3, 2) * 9 * flat; return [p[0] - ty / tl * off, p[1] + tx / tl * off]; });
    const rv = {pts: thinPts(chaikin(pts, 1), 6), width: Math.round(clamp(3 + Math.sqrt(r.km2) * 14, 4, 14))};
    carveRiver(rv); out.rivers.push(rv);
  }

  yield 'Пляжи и мелководье';
  const land = new Uint8Array(n * n), sea = new Uint8Array(n * n); for (let i = 0; i < n * n; i++) { if (H[i] >= 0) land[i] = 1; else sea[i] = 1; }
  const dSea = distanceField(sea, n), dLand = distanceField(land, n);
  const lifted = new Float32Array(n * n); for (let i = 0; i < n * n; i++) lifted[i] = Math.max(0, H[i]);
  const rim = boxBlur(lifted, n, 14);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x; const sd = (land[i] ? dSea[i] : -dLand[i]) * mpp; if (sd > 80 || sd < -140) continue;
    const beachy = (1 - smooth((rim[i] - 5) / 7)) * smooth((g.fbm(x * mpp / 420 + 2.5, y * mpp / 420 + 9.5, 3) + 0.35) / 0.35);
    if (beachy <= 0) continue;
    if (sd >= 0) { const target = 0.3 + sd * 0.045; const w = beachy * (1 - smooth((sd - 38) / 32)) * (1 - smooth((H[i] - target - 7) / 5)); H[i] = lerp(H[i], target, w); }
    else { const target = -0.25 + sd * 0.055 + g.fbm(x / 9, y / 9, 2) * 0.12; const w = beachy * (1 - smooth((-sd - 70) / 60)); if (H[i] > target - 12) H[i] = lerp(H[i], Math.min(target, -0.05), w); }
  }

  yield 'Места под деревню, крепость, поля';
  // structures are only proposed: their plots level the ground and roads cut beds when the user adds them
  coarse = downsampleBox(H, n, F);
  const flatness = (cx5, cy5, r) => { let s = 0, s2 = 0, c = 0, lo = Infinity; for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { if (dx * dx + dy * dy > r * r) continue; const v = coarse[(cy5 + dy) * 512 + cx5 + dx]; s += v; s2 += v * v; c++; if (v < lo) lo = v; } const m = s / c; return {m, sd: Math.sqrt(Math.max(0, s2 / c - m * m)), lo}; };
  const pick = (x0, y0, x1, y1, r, ok) => { let best = null; for (let y = Math.max(r + 1, y0); y < Math.min(511 - r, y1); y += 2) for (let x = Math.max(r + 1, x0); x < Math.min(511 - r, x1); x += 2) { const f = flatness(x, y, r); const sc = ok(f, x, y); if (sc != null && (!best || sc < best.sc)) best = {x, y, sc, f}; } return best; };
  const blob = (x, y, rad, k, sx = 1, sy = 1, rot = 0) => { const pts = []; for (let j = 0; j < k; j++) { const a = j / k * Math.PI * 2, r = rad * rr(0.8, 1.12); const u = Math.cos(a) * r * sx, v = Math.sin(a) * r * sy; pts.push([+(x + u * Math.cos(rot) - v * Math.sin(rot)).toFixed(2), +(y + u * Math.sin(rot) + v * Math.cos(rot)).toFixed(2)]); } return pts; };
  const rect = (x, y, w, h, rot) => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([u, v]) => [+(x + u * Math.cos(rot) - v * Math.sin(rot)).toFixed(2), +(y + u * Math.sin(rot) + v * Math.cos(rot)).toFixed(2)]);
  const seaDist5 = distanceField(Uint8Array.from(coarse, v => v < 0 ? 1 : 0), 512);
  const lagX = Math.round((n / 2 - 470 / mpp) / F), lagY = Math.round((n / 2 + 690 / mpp) / F);   // lagoon centre on the coarse grid
  const vSite = pick(lagX - 10, lagY - 70, lagX + 80, lagY + 10, 9, (f, x, y) => (f.m < 3 || f.m > 24 || f.lo < 1.2 || seaDist5[y * 512 + x] < 7 || seaDist5[y * 512 + x] > 28) ? null : f.sd + Math.hypot(x - lagX - 30, y - lagY + 25) * 0.02);
  const vx = (vSite.x + 0.5) * F, vy = (vSite.y + 0.5) * F, vR = 50;
  const village = {type: 'village', name: 'Застройка', pts: blob(vx, vy, vR, 11, 1.15, 0.85, rr(0, 3)), flatten: true, margin: 34, wall: false, level: null};
  out.plots.push(village);
  const square = {type: 'square', name: 'Рынок', pts: rect(vx, vy, 18, 14, rr(0, 3)), flatten: true, margin: 4, wall: false, level: null}; out.plots.push(square);
  // pier: from the village edge straight into the lagoon
  let pier = null; { let best = Infinity, bx = 0, by = 0; for (let y = vy - 160; y < vy + 160; y += 2) for (let x = vx - 160; x < vx + 160; x += 2) { if (at(x, y) >= -1.2) continue; const d = Math.hypot(x - vx, y - vy); if (d < best) { best = d; bx = x; by = y; } }
    if (best < Infinity) { const a = Math.atan2(by - vy, bx - vx); const L = 34; const mx = bx - Math.cos(a) * 10 + Math.cos(a) * L / 2, my = by - Math.sin(a) * 10 + Math.sin(a) * L / 2;
      pier = {type: 'special', name: 'Пирс', pts: rect(mx, my, L, 7, a), flatten: true, margin: 2, wall: true, level: null, fixedLevel: 1.4}; out.plots.push(pier); } }
  // fortress on the hill above the village
  const fx0 = Math.round((n / 2 + 170 / mpp) / F), fy0 = Math.round((n / 2 + 540 / mpp) / F); let top = null;
  for (let y = fy0 - 16; y < fy0 + 16; y++) for (let x = fx0 - 16; x < fx0 + 16; x++) { const v = coarse[y * 512 + x] - flatness(x, y, 12).m; if (coarse[y * 512 + x] > 8 && (!top || v > top.v)) top = {x, y, v}; }
  const fx = (top.x + 0.5) * F, fy = (top.y + 0.5) * F;
  const fort = {type: 'fortress', name: 'Двор крепости', pts: blob(fx, fy, 17, 7, 1.25, 0.9, rr(0, 3)), flatten: true, margin: 6, wall: true, level: null}; out.plots.push(fort);
  // fields on gentle ground around the village
  for (let k = 0, made = 0; k < 90 && made < 3; k++) {
    const a = rr(0, Math.PI * 2), d = rr(75, 210); const x = vx + Math.cos(a) * d, y = vy + Math.sin(a) * d; const f5 = flatness((x / F) | 0, (y / F) | 0, 6);
    if (f5.m < 3 || f5.m > 50 || f5.sd > 4.5 || f5.lo < 1.5) continue;
    if (out.plots.some(p => p.type !== 'square' && Math.hypot(p.pts[0][0] - x, p.pts[0][1] - y) < 55)) continue;
    const fl = {type: 'field', name: `Поле ${made + 1}`, pts: rect(x, y, rr(48, 64), rr(30, 40), a + rr(-0.3, 0.3)), flatten: false, margin: 0, wall: false, level: null}; out.plots.push(fl); made++;
  }
  // temple ruins on a mountain spur
  const rSite = pick(140, 120, 400, 300, 3, (f) => (f.m < 255 || f.m > 360) ? null : f.sd);
  const rx = (rSite.x + 0.5) * F, ry = (rSite.y + 0.5) * F;
  const ruins = {type: 'special', name: 'Площадка храма', pts: rect(rx, ry, 14, 10, rr(0, 3)), flatten: true, margin: 8, wall: false, level: null}; out.plots.push(ruins);
  // lighthouse at the tip of the south-east cape
  let tip = null; for (let a = 8; a <= 32; a += 0.5) { const p = coastAt(a); if (p && (!tip || p[2] > tip[2])) tip = p; }
  const tdx = (cx - tip[0]) / tip[2], tdy = (cy - tip[1]) / tip[2]; const lx = tip[0] + tdx * 14, ly = tip[1] + tdy * 14;
  const light = {type: 'special', name: 'Площадка маяка', pts: blob(lx, ly, 5, 8), flatten: true, margin: 6, wall: false, level: null}; out.plots.push(light);

  yield 'Трассы дорог';
  coarse = downsampleBox(H, n, F);
  const wet = new Float32Array(512 * 512);
  for (const rv of out.rivers) for (const [x, y] of rv.pts) { const xi = (x / F) | 0, yi = (y / F) | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const j = clamp(yi + dy, 0, 511) * 512 + clamp(xi + dx, 0, 511); wet[j] = 6; } }
  const c5 = (x, y) => [clamp((x / F) | 0, 1, 510), clamp((y / F) | 0, 1, 510)];
  const routes = [[[vx, vy], [fx, fy], 5], [[vx, vy], [lx, ly], 4], [[vx, vy], [rx, ry], 3]];
  for (const [a, b, w] of routes) { const p = roadPath(coarse, 512, mpp * F, c5(...a), c5(...b), wet); if (!p) continue;
    const pts = thinPts(chaikin(p.map(([x, y]) => [x * F, y * F]), 3), 5); pts[0] = [+a[0].toFixed(2), +a[1].toFixed(2)]; pts[pts.length - 1] = [+b[0].toFixed(2), +b[1].toFixed(2)];
    out.roads.push({pts, width: w}); }
  yield 'Биомы';
  const biomeOut = new Uint8Array(n * n);
  const b5 = boxBlur(H, n, 5), b25 = boxBlur(H, n, 25);
  for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
    const i = y * n + x, h = H[i]; if (h < 0) continue;
    const gx = (H[i + 1] - H[i - 1]) / (2 * mpp), gy = (H[i + n] - H[i - n]) / (2 * mpp); const slope = Math.atan(Math.hypot(gx, gy)) * 57.3;
    const sd = dSea[i] * mpp;
    if (sd < 48 && h < 4.5 && slope < 14) { biomeOut[i] = 8; continue; }
    if (h > 375) { biomeOut[i] = 12; continue; }
    const X = x * mpp, Y = y * mpp; const moist = g.fbm(X / 700 + 31, Y / 700 + 17, 4);
    const forest = (b25[i] - h) / 7 * 0.6 + (b5[i] - h) / 2 * 0.25 + moist * 0.9 + (gy > 0 ? 0.25 : 0) - (h < 25 ? 0.35 : 0) + g.fbm(X / 90 + 5, Y / 90 + 3, 3) * 0.35;
    biomeOut[i] = forest > 0.12 ? (h > 270 ? 4 : 5) : (h > 300 ? 12 : 7);
  }

  // points of interest
  let pk = 0; for (let i = 0; i < n * n; i++) if (H[i] > H[pk]) pk = i;
  const cave = out.cliffs.length ? out.cliffs[0].pts[Math.floor(out.cliffs[0].pts.length * 0.55)] : [cx, cy - 400];
  const isl = (() => { let b = -1, bi = 0; for (let y = n * 0.7 | 0; y < n; y++) for (let x = n * 0.7 | 0; x < n; x++) { const v = H[y * n + x]; if (v > b) { b = v; bi = y * n + x; } } return [bi % n + 0.5, ((bi / n) | 0) + 0.5]; })();
  const sp = (type, name, x, y) => ({type, name, x: +x.toFixed(2), y: +y.toFixed(2)});
  // natural places go on the map
  out.pois.push(sp('peak', 'Пик Ветров', pk % n + 0.5, ((pk / n) | 0) + 0.5), sp('cave', 'Грот', cave[0], cave[1]), sp('landmark', 'Скала Чаек', isl[0], isl[1]));
  // everything built is a proposal, grouped by place
  const proposals = [], P = (kind, item, g, extra) => proposals.push(Object.assign({kind, item, g}, extra || {}));
  P('plot', village, 'Гавань'); P('plot', square, 'Гавань'); if (pier) P('plot', pier, 'Гавань');
  P('poi', sp('village', 'Гавань', vx, vy - vR * 0.7), 'Гавань'); if (pier) P('poi', sp('port', 'Причал', pier.pts[1][0], pier.pts[1][1]), 'Гавань');
  for (const fl of out.plots.filter(p => p.type === 'field')) P('plot', fl, 'Поля');
  P('plot', fort, 'Крепость'); P('poi', sp('castle', 'Крепость', fx, fy), 'Крепость');
  P('plot', light, 'Маяк'); P('poi', sp('tower', 'Маяк', lx, ly), 'Маяк');
  P('plot', ruins, 'Руины храма'); P('poi', sp('ruins', 'Руины храма', rx, ry), 'Руины храма');
  for (const rd of out.roads) P('road', rd, 'Дороги', {bed: true});
  return {H, n, S, biome: biomeOut, ...out, roads: [], plots: [], proposals};
}

