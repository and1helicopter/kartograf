/* ================= Colour map → world (a painted or AI-made concept map as the top view) ================= */
// Classes read from the picture: 0 water, 1 desert, 2 green, 3 forest, 4 rock, 5 snow, 6 red rock
const MAP_CLS = 7;
function classifyMap(rgba, w, h){
  const cls = new Uint8Array(w * h), white = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = rgba[i * 4] / 255, g = rgba[i * 4 + 1] / 255, b = rgba[i * 4 + 2] / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), v = mx, s = mx > 0 ? (mx - mn) / mx : 0, d = mx - mn + 1e-6;
    let hu = (mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
    const cool = hu >= 165 && hu < 260; let c = 4;
    if (hu >= 50 && hu < 165 && s > 0.18) c = v <= 0.40 ? 3 : 2;
    if (hu < 50 || hu >= 330) c = ((hu < 35 || hu >= 330) && s > 0.3 && v < 0.5) ? 6 : 1;
    if (cool && s <= 0.62) c = 4;
    if (s < 0.25 && v > 0.6) c = 5;
    if ((cool && s > 0.62) || v < 0.17) c = 0;
    cls[i] = c; white[i] = s < 0.3 && v > 0.72 ? 1 : 0;
  }
  return {cls, white};
}
// mean of a 0/1 (or float) field over a (2r+1)² box, any rectangle
function boxMeanWH(src, w, h, r){
  const ii = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += src[y * w + x]; ii[(y + 1) * (w + 1) + x + 1] = ii[y * (w + 1) + x + 1] + row; } }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.max(0, x - r), y0 = Math.max(0, y - r), x1 = Math.min(w, x + r + 1), y1 = Math.min(h, y + r + 1);
    out[y * w + x] = (ii[y1 * (w + 1) + x1] - ii[y0 * (w + 1) + x1] - ii[y1 * (w + 1) + x0] + ii[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
  }
  return out;
}
function classField(cls, w, h, test, r){ const f = new Float32Array(w * h); for (let i = 0; i < w * h; i++) f[i] = test(cls[i]) ? 1 : 0; return r ? boxMeanWH(f, w, h, r) : f; }
function modeFilter(cls, w, h, r){
  const fields = []; for (let c = 0; c < MAP_CLS; c++) fields.push(classField(cls, w, h, q => q === c, r));
  const out = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) { let b = -1, bc = cls[i]; for (let c = 0; c < MAP_CLS; c++) if (fields[c][i] > b) { b = fields[c][i]; bc = c; } out[i] = bc; }
  return out;
}
function labelComponents(mask, w, h){
  const lab = new Int32Array(w * h).fill(-1), comps = []; const st = new Int32Array(w * h);
  for (let i = 0; i < w * h; i++) { if (!mask[i] || lab[i] >= 0) continue; const id = comps.length; let sp = 0, n = 0, sx = 0, sy = 0; st[sp++] = i; lab[i] = id;
    while (sp) { const j = st[--sp], x = j % w, y = (j / w) | 0; n++; sx += x; sy += y;
      if (x > 0 && mask[j - 1] && lab[j - 1] < 0) { lab[j - 1] = id; st[sp++] = j - 1; } if (x < w - 1 && mask[j + 1] && lab[j + 1] < 0) { lab[j + 1] = id; st[sp++] = j + 1; }
      if (y > 0 && mask[j - w] && lab[j - w] < 0) { lab[j - w] = id; st[sp++] = j - w; } if (y < h - 1 && mask[j + w] && lab[j + w] < 0) { lab[j + w] = id; st[sp++] = j + w; } }
    comps.push({n, cx: sx / n, cy: sy / n}); }
  return {lab, comps};
}
// Cleans the raw classes: removes map symbols and the shadows between painted peaks, keeps lakes, finds the symbols.
function cleanMapClasses(raw, white, w, h){
  let cls = modeFilter(modeFilter(raw, w, h, 1), w, h, 1);
  const mtn = classField(cls, w, h, q => q === 4 || q === 5, 4);
  // map symbols: small white blobs away from the painted mountains
  const icons = []; { const m = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) m[i] = white[i] && mtn[i] < 0.3 ? 1 : 0; const {comps} = labelComponents(m, w, h);
    for (const c of comps) if (c.n >= 3 && c.n <= 80) icons.push({x: c.cx + 0.5, y: c.cy + 0.5, n: c.n}); }
  // desert-coloured shading inside the mountains is rock; snow-white outside the mountains is a symbol
  for (let i = 0; i < w * h; i++) { if (cls[i] === 1 && mtn[i] > 0.4) cls[i] = 4; if (cls[i] === 5 && mtn[i] < 0.3) cls[i] = 255; }
  // small grey or white blobs away from the mountain belt are symbol outlines and shadows, not peaks
  { const m = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) m[i] = cls[i] === 4 || cls[i] === 5 ? 1 : 0; const {lab, comps} = labelComponents(m, w, h);
    for (let i = 0; i < w * h; i++) if (lab[i] >= 0 && comps[lab[i]].n < 45) cls[i] = 255; }
  // water not connected to the open sea: a lake if large and not between peaks, otherwise land
  const water = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) water[i] = cls[i] === 0 ? 1 : 0;
  const core = new Uint8Array(w * h); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; core[i] = water[i] && water[i - 1] && water[i + 1] && water[i - w] && water[i + w] ? 1 : 0; }
  for (let x = 0; x < w; x++) { core[x] = water[x]; core[(h - 1) * w + x] = water[(h - 1) * w + x]; } for (let y = 0; y < h; y++) { core[y * w] = water[y * w]; core[y * w + w - 1] = water[y * w + w - 1]; }
  const {lab, comps} = labelComponents(core, w, h); const oceanIds = new Set();
  for (let x = 0; x < w; x++) { if (lab[x] >= 0) oceanIds.add(lab[x]); if (lab[(h - 1) * w + x] >= 0) oceanIds.add(lab[(h - 1) * w + x]); } for (let y = 0; y < h; y++) { if (lab[y * w] >= 0) oceanIds.add(lab[y * w]); if (lab[y * w + w - 1] >= 0) oceanIds.add(lab[y * w + w - 1]); }
  const ocean = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) if (lab[i] >= 0 && oceanIds.has(lab[i])) ocean[i] = 1;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (water[i] && !ocean[i] && (ocean[i - 1] || ocean[i + 1] || ocean[i - w] || ocean[i + w])) ocean[i] = 2; }
  for (let i = 0; i < w * h; i++) if (ocean[i] === 2) ocean[i] = 1;
  const keepLake = new Set(); comps.forEach((c, id) => { if (!oceanIds.has(id) && c.n >= 25 && mtn[Math.round(c.cy) * w + Math.round(c.cx)] < 0.25) keepLake.add(id); });
  for (let i = 0; i < w * h; i++) if (water[i] && !ocean[i] && !(lab[i] >= 0 && keepLake.has(lab[i]))) cls[i] = 255;
  // fill the removed cells from their neighbours
  for (let pass = 0; pass < 12; pass++) { let left = 0; const nx = cls.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (cls[i] !== 255) continue; const cnt = new Uint8Array(MAP_CLS);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const q = cls[yy * w + xx]; if (q !== 255 && q !== 0) cnt[q]++; }
      let b = 0, bc = 255; for (let c = 1; c < MAP_CLS; c++) if (cnt[c] > b) { b = cnt[c]; bc = c; } nx[i] = bc; if (bc === 255) left++; }
    cls = nx; if (!left) break; }
  for (let i = 0; i < w * h; i++) if (cls[i] === 255) cls[i] = 4;
  return {cls, icons};
}
// Builds a world height map + biomes from the cleaned classes. Returns everything the feature pass needs.
function* worldFromClasses(cls, w, h, opt){
  const n = opt.n, S = opt.S, mpp = S / n, g = gradNoise(opt.seed), rnd = seeded(opt.seed * 13 + 5);
  // hScale: overall height (a small map gets lower mountains), fScale: feature size of the noise; both 1 for a 100 km continent
  const hs = opt.hScale ?? 1, fs = opt.fScale ?? 1;
  const k = (n - 2 * opt.margin) / w, oy = (n - h * k) / 2, ox = opt.margin;
  const soft = (test, r) => classField(cls, w, h, test, r);
  const F = {water: soft(q => q === 0, 1), desert: soft(q => q === 1, 2), green: soft(q => q === 2 || q === 3, 2), forest: soft(q => q === 3, 2),
    mtn: soft(q => q === 4 || q === 5, 3), snow: soft(q => q === 5, 2), red: soft(q => q === 6, 2)};
  if (opt.fields) Object.assign(F, opt.fields);
  if (opt.mtnBlur) { F.mtn = soft(q => q === 4 || q === 5, opt.mtnBlur); F.snow = soft(q => q === 5, Math.max(2, opt.mtnBlur - 2)); }
  const samp = (f, sx, sy) => { if (sx < 0 || sy < 0 || sx > w - 1 || sy > h - 1) return f === F.water ? 1 : 0; const x0 = Math.floor(sx), y0 = Math.floor(sy), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), fx = sx - x0, fy = sy - y0;
    return (f[y0 * w + x0] * (1 - fx) + f[y0 * w + x1] * fx) * (1 - fy) + (f[y1 * w + x0] * (1 - fx) + f[y1 * w + x1] * fx) * fy; };
  const N2 = n * n, P = {}; for (const key of Object.keys(F)) P[key] = new Float32Array(N2);
  const land = new Uint8Array(N2);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, X = x * mpp / fs, Y = y * mpp / fs;
    // warp the picture a little so coasts and borders get natural wiggles below its resolution
    const wx = g.fbm(X / 9000 + 3.3, Y / 9000 + 1.1, 4) * 6 + g.fbm(X / 2500 + 7.1, Y / 2500 + 2.2, 3) * 2.2, wy = g.fbm(X / 9000 + 5.7, Y / 9000 + 8.4, 4) * 6 + g.fbm(X / 2500 + 4.4, Y / 2500 + 9.9, 3) * 2.2;
    const sx = (x + wx - ox) / k - 0.5, sy = (y + wy - oy) / k - 0.5;
    for (const key of Object.keys(F)) P[key][i] = samp(F[key], sx, sy);
    land[i] = 1 - P.water[i] + g.fbm(X / 1400 + 2.6, Y / 1400 + 6.2, 3) * 0.14 > 0.5 ? 1 : 0;
  }
  yield 'Береговая линия';
  const sea = new Uint8Array(N2); for (let i = 0; i < N2; i++) sea[i] = land[i] ? 0 : 1;
  const dS = distanceField(sea, n), dL = distanceField(land, n);
  const H = new Float32Array(N2);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, X = x * mpp / fs, Y = y * mpp / fs;
    if (!land[i]) { H[i] = (-(3 + 40 * (1 - Math.exp(-dL[i] / 2.5)) + 2600 * (1 - Math.exp(-dL[i] / 70))) + g.fbm(X / 6000, Y / 6000, 3) * 12) * hs; continue; }
    const coast = 1 - Math.exp(-dS[i] / 16);
    let hh = 6 + 210 * coast + g.fbm(X / 9000 + 1.2, Y / 9000 + 4.5, 5) * 110 * coast;
    // desert: table mountains and buttes, their flat tops cut by later erosion into canyons
    const de = P.desert[i] * (1 - Math.min(1, P.mtn[i] * 1.5));
    if (de > 0.01) { const n1 = g.fbm(X / 9000 + 9.1, Y / 9000 + 0.7, 4), n2 = g.fbm(X / 4800 + 2.9, Y / 4800 + 5.3, 4);
      hh += de * (120 * coast + 240 * smooth((n1 - 0.08) / 0.05) + 170 * smooth((n2 - 0.26) / 0.05) * (0.6 + 0.4 * smooth((n1 + 0.1) / 0.1))); }
    hh += P.green[i] * g.fbm(X / 6000 + 6.6, Y / 6000 + 3.1, 4) * 230 * coast;
    // foothills: an apron of ridged hills that rises toward the range (the river pass later cuts it into spurs)
    if (P.foot) { const fo = P.foot[i]; if (fo > 0.01) hh += Math.pow(fo, 1.4) * (380 + 560 * g.ridged(X / 9000 + 7.7, Y / 9000 + 2.2, 5)) * coast * (1 - 0.5 * P.mtn[i]) * (opt.footAmp ?? 1); }
    // plateaus: a high, nearly level table with a gentle swell, edged by an escarpment
    if (P.plat) { const pl = P.plat[i]; if (pl > 0.01) { const top = 1150 + 260 * g.fbm(X / 12000 + 3.1, Y / 12000 + 6.4, 4) + 45 * g.fbm(X / 2200 + 1.3, Y / 2200 + 8.1, 3); hh = hh * (1 - pl) + Math.max(hh, top) * pl; } }
    const ridge = g.ridged(X / 14000 + 1.7, Y / 14000 + 4.2, 6) * 0.6 + (g.fbm(X / 22000 + 3.9, Y / 22000 + 0.3, 4) * 0.5 + 0.5) * 0.4;
    const m = Math.pow(P.mtn[i], 1.25) * coast;
    const A = P.mtnAmp ? Math.max(0.3, P.mtnAmp[i]) : 1; // the sketch scales a mountain by how wide it was drawn
    hh += (m * (1300 + 2400 * ridge) + Math.pow(P.snow[i], 1.2) * 1500 * coast) * A;
    // peaks and saddles along a crest, so a range is not one even wall (the sketch asks for it)
    if (opt.crest && m > 0.02) hh += m * A * (g.ridged(X / 3800 + 2.3, Y / 3800 + 6.1, 4) - 0.45) * 1000 * opt.crest;
    hh += Math.pow(P.red[i], 1.1) * (900 + 900 * g.ridged(X / 7000 + 5.5, Y / 7000 + 1.9, 5)) * coast;
    if (P.hills) hh += Math.pow(Math.max(0, P.hills[i]), 1.1) * (320 + 300 * (g.fbm(X / 3500 + 4.4, Y / 3500 + 8.8, 4) + 0.5)) * coast;
    H[i] = hh * hs;
  }
  if (opt.noErosion) return {H, n, S, mpp, P, land, dS, k, ox, oy, g, rnd, srcW: w, srcH: h};
  yield 'Эрозия';
  for (let done = 0, total = Math.round(N2 * 0.55); done < total; done += 50000) { erodeCore(H, n, mpp, Math.min(50000, total - done), null, rnd, {depth: 0.5, life: 64}); if (done % 200000 < 50000) yield `Эрозия: ${Math.round(100 * done / total)}%`; }
  thermalCore(H, n, mpp, 1); softenCore(H, n, 0.3);
  return {H, n, S, mpp, P, land, dS, k, ox, oy, g, rnd, srcW: w, srcH: h};
}
// Biomes from the picture's classes, the height and the coast
function biomesFromClasses(W, southFrom){
  const {H, n, P, dS, mpp, g} = W; const B = new Uint8Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, h = H[i]; if (h < 0) continue; const X = x * mpp, Y = y * mpp;
    if (h > 3000) { B[i] = 1; continue; } if (h > 2400) { B[i] = 12; continue; }
    if (dS[i] * mpp < 260 && h < 22) { B[i] = 8; continue; }
    const moist = g.fbm(X / 12000 + 31, Y / 12000 + 17, 4);
    const top = [['desert', P.desert[i] + P.red[i]], ['green', P.green[i] - P.forest[i]], ['forest', P.forest[i]], ['mtn', P.mtn[i]]].sort((a, b) => b[1] - a[1])[0][0];
    const south = (y - W.oy) / (W.srcH * W.k) > southFrom;
    if (top === 'desert') B[i] = (P.green[i] > 0.18 || moist > 0.38) ? 9 : 8;
    else if (top === 'mtn') B[i] = P.desert[i] + P.red[i] > 0.15 ? 6 : h > 1700 ? 3 : 4;
    else if (top === 'forest') B[i] = h > 1800 ? 3 : h > 1100 ? 4 : south ? (moist > 0 ? 4 : 7) : 5;
    else B[i] = south ? (moist > 0.12 ? 4 : 7) : (dS[i] * mpp < 2500 && h < 150 ? 7 : moist > 0.18 ? 5 : 13);
  }
  return B;
}
// Zone outlines traced from the picture's colour regions
function zonesFromClasses(cls, w, h, W, southFrom){
  const out = []; const toW = (p) => [+((p[0] + 0.5) * W.k + W.ox).toFixed(2), +((p[1] + 0.5) * W.k + W.oy).toFixed(2)];
  const defs = [['desert', 'Пустыня', q => q === 1 || q === 6], ['highlands', 'Высокогорье', q => q === 4 || q === 5],
    ['valleys', 'Долины и море', (q, y) => (q === 2 || q === 3) && y / h <= southFrom], ['temperate', 'Умеренный пояс', (q, y) => (q === 2 || q === 3) && y / h > southFrom]];
  for (const [type, name, test] of defs) {
    const f = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) f[y * w + x] = test(cls[y * w + x], y) ? 1 : 0;
    const sm = boxMeanWH(boxMeanWH(f, w, h, 2), w, h, 2);
    // contourLines expects a square grid: pad into one
    const s = Math.max(w, h) + 2, sq = new Float32Array(s * s); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) sq[(y + 1) * s + x + 1] = sm[y * w + x];
    const lines = contourLines(sq, s, 0.5, () => true).filter(L => L.length > 24).sort((a, b) => b.length - a.length).slice(0, 3);
    lines.forEach((L, j) => { const pts = thinPts(L.map(([x, y]) => toW([x - 1, y - 1])), 7); if (pts.length >= 6) out.push({type, name: j ? `${name} ${j + 1}` : name, pts}); });
  }
  return out;
}


// Rivers from a drainage network: the largest basins reaching the sea, with their main tributary; carved with the editor's river tool
function drainageRivers(H, n, mpp, opt){
  const F2 = n > 512 ? 2 : 1, m = n / F2, coarse = F2 > 1 ? downsampleBox(H, n, F2) : H.slice();
  const {acc, rec} = drainage(coarse, m); const cellKm2 = Math.pow(mpp * F2 / 1000, 2);
  const minMouth = opt.minMouth ?? 30, srcA = opt.src ?? 4, tribA = opt.trib ?? 20, maxN = opt.max ?? 22, minLen = opt.minLen ?? 22;
  const ups = (i) => { const x = i % m, y = (i / m) | 0, r = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= m || yy >= m) continue; const j = yy * m + xx; if (rec[j] === i) r.push(j); } return r; };
  const traceUp = (start) => { const path = [start]; let c = start; for (;;) { const u = ups(c).filter(j => acc[j] * cellKm2 >= srcA); if (!u.length) break; u.sort((a, b) => acc[b] - acc[a]); c = u[0]; path.push(c); } return path; };
  const toReg = (cells) => cells.map(i => [(i % m + 0.5) * F2, (((i / m) | 0) + 0.5) * F2]);
  const mouths = []; for (let i = 0; i < m * m; i++) if (coarse[i] >= 0 && rec[i] >= 0 && coarse[rec[i]] < 0) mouths.push(i);
  mouths.sort((a, b) => acc[b] - acc[a]);
  const set = [], used = [];
  for (const mo of mouths) {
    if (set.length >= maxN || acc[mo] * cellKm2 < minMouth) break;
    const mx = mo % m, my = (mo / m) | 0; if (used.some(([ux, uy]) => Math.hypot(ux - mx, uy - my) < 8)) continue; used.push([mx, my]);
    const main = traceUp(mo); if (main.length < minLen) continue;
    set.push({cells: main.slice().reverse(), km2: acc[mo] * cellKm2});
    const inMain = new Set(main); const tribs = [];
    for (let q = 1; q < main.length; q++) for (const j of ups(main[q])) if (!inMain.has(j) && acc[j] * cellKm2 > tribA) tribs.push([j, main[q]]);
    tribs.sort((a, b) => acc[b[0]] - acc[a[0]]);
    for (const [j, junction] of tribs.slice(0, 1)) { const t = traceUp(j); if (t.length > minLen * 0.9) set.push({cells: t.reverse().concat([junction]), km2: acc[j] * cellKm2}); }
  }
  return set.map(r => { const rv = {pts: thinPts(chaikin(toReg(r.cells), 2), 4), width: Math.round(clamp(30 + Math.sqrt(r.km2) * 12, 50, 320))}; carveRiver(rv); return rv; });
}
/* Rivers grown from the relief itself. Every cell drains to its steepest neighbour; where enough land drains through
   a cell there is a stream. The network is cut into reaches between confluences: a reach starts at a spring or where
   two streams meet and ends at the next confluence, a lake, the sea or the map edge, so tributaries join exactly and
   the river widens step by step downstream. Width follows the drainage area (≈ 2.2 m · √km², hydraulic geometry),
   the kind follows width and gradient: brooks, fast mountain rivers, calm rivers, wide navigable ones. Calm reaches
   on a flat valley floor meander inside it. dens 0..1 — how small a basin still gets a stream. */
const RIVER_KINDS = {stream: 'ручей', mountain: 'горная, бурная', river: 'спокойная', navigable: 'судоходная'};
function riverKind(w, S, A, Amin){ return w < 12 && A < Amin * 6 ? 'stream' : S > 0.012 ? 'mountain' : (S < 0.0015 && w >= 60) ? 'navigable' : 'river'; }
// meanders: loops of ~13 river widths on top of broad bends three times longer, both with drifting phase and size so
// no two loops are alike; tapered at the reach ends (confluences stay put) and kept on the valley floor
function meanderize(pts, H, n, wPx, w, seed, ampK = 1){
  const mpx = w / Math.max(1e-6, wPx); // metres per pixel
  const lam = Math.max(13 * wPx, 8), lam2 = lam * 3.3; if (pts.length < 2) return pts;
  const st = Math.max(0.7, lam / 12), smp = [];
  for (const q of arcSamples(pts, st)) smp.push(q);
  if (smp.length < 4) return pts;
  // the normals of a polyline jump at its corners: average them along the line so the loops do not fold
  const nrm = smp.map(q => [q[2], q[3]]); for (let p = 0; p < 6; p++) for (let q = 1; q < nrm.length - 1; q++) { const x = nrm[q - 1][0] + 2 * nrm[q][0] + nrm[q + 1][0], y = nrm[q - 1][1] + 2 * nrm[q][1] + nrm[q + 1][1], l = Math.hypot(x, y) || 1; nrm[q] = [x / l, y / l]; }
  const last = pts[pts.length - 1], g = gradNoise(seed), hAt = (x, y) => H[clamp(Math.round(y), 0, n - 1) * n + clamp(Math.round(x), 0, n - 1)];
  const Ltot = smp.length * st, tol = 1.5 + w / 20, maxA = 0.3 * lam + 0.25 * lam2;
  // how far the floor reaches on each side of the line (ground no higher than tol above the river), smoothed along it
  const side = (sg) => smp.map(([x, y], q) => { const [nx, ny] = nrm[q], h0 = hAt(x, y); let d = 0; for (let t = 0.5; t <= maxA; t += 0.5) { if (hAt(x + sg * nx * t, y + sg * ny * t) - h0 > tol + 0.006 * t * mpx) break; d = t; } return d; });
  const soft = (arr) => { const R = Math.max(1, Math.round(lam / st / 2)); let a2 = arr.map((_, q) => { let m = Infinity; for (let k = Math.max(0, q - R); k <= Math.min(arr.length - 1, q + R); k++) m = Math.min(m, arr[k]); return m; }); for (let p = 0; p < 3; p++) a2 = a2.map((v, q) => (a2[Math.max(0, q - 1)] + 2 * v + a2[Math.min(a2.length - 1, q + 1)]) / 4); return a2; };
  const wR = soft(side(1)), wL = soft(side(-1)), off = smp.map((_, q) => { const s = q * st, taper = smooth(s / lam) * smooth((Ltot - s) / lam);
    const a1 = 0.3 * lam * (0.55 + 0.6 * g.n2(s / (2.5 * lam) + 5.1, 2.7)) * Math.sin(2 * Math.PI * s / lam + 2.4 * g.n2(s / (1.7 * lam) + 1.3, 7.9));
    const a2 = 0.25 * lam2 * (0.4 + 0.6 * g.n2(s / (2 * lam2) + 9.4, 4.4)) * Math.sin(2 * Math.PI * s / lam2 + 2.0 * g.n2(s / (1.5 * lam2) + 3.7, 0.6));
    return clamp((a1 + a2) * ampK * taper, -wL[q] * 0.85, wR[q] * 0.85); });
  for (let p = 0; p < 2; p++) for (let q = 1; q < off.length - 1; q++) off[q] = (off[q - 1] + 2 * off[q] + off[q + 1]) / 4;
  const out = smp.map(([x, y], q) => [x + nrm[q][0] * off[q], y + nrm[q][1] * off[q]]);
  out.push(last); return chaikin(out, 1);
}
// gentle irregular bends along a hand-drawn line (wavelength lam px), ends kept in place
function wigglePath(pts, lam, seed, ampK = 1){
  const st = Math.max(0.7, lam / 16), smp = [];
  for (const q of arcSamples(pts, st)) smp.push(q);
  if (smp.length < 4) return pts;
  const nrm = smp.map(q => [q[2], q[3]]); for (let p = 0; p < 8; p++) for (let q = 1; q < nrm.length - 1; q++) { const x = nrm[q - 1][0] + 2 * nrm[q][0] + nrm[q + 1][0], y = nrm[q - 1][1] + 2 * nrm[q][1] + nrm[q + 1][1], l = Math.hypot(x, y) || 1; nrm[q] = [x / l, y / l]; }
  const g = gradNoise(seed), Lt = smp.length * st, out = smp.map(([x, y], q) => { const s = q * st, a = lam * 0.14 * ampK * (0.5 + 0.6 * g.n2(s / (2 * lam) + 2.1, 5.5)) * Math.sin(2 * Math.PI * s / lam + 2.5 * g.n2(s / (1.5 * lam) + 7.7, 1.1)) * smooth(s / lam) * smooth((Lt - s) / lam); return [x + nrm[q][0] * a, y + nrm[q][1] * a]; });
  out.push(pts[pts.length - 1]); return chaikin(out, 1);
}
function riverNetwork(H, n, mpp, opt = {}){
  const F = n > 1024 ? n / 1024 : 1, m = n / F, Hc = F > 1 ? downsampleBox(H, n, F) : H, dx = mpp * F, cellKm2 = dx * dx / 1e6, M = m * m;
  const {acc, rec} = drainage(Hc, m);
  let land = 0; for (let i = 0; i < M; i++) if (Hc[i] >= 0) land++;
  const Amin = Math.max(12 * cellKm2, land * cellKm2 * 0.0015 * Math.pow(8, 0.5 - (opt.dens ?? 0.5)));
  const ch = new Uint8Array(M), nd = new Uint8Array(M);
  for (let i = 0; i < M; i++) if (Hc[i] >= 0 && acc[i] * cellKm2 >= Amin) ch[i] = 1;
  for (let i = 0; i < M; i++) if (ch[i] && rec[i] >= 0 && ch[rec[i]]) nd[rec[i]] = Math.min(255, nd[rec[i]] + 1);
  const out = [], toN = (c) => [(c % m + 0.5) * F, ((c / m | 0) + 0.5) * F];
  for (let s = 0; s < M; s++) {
    if (!ch[s] || nd[s] === 1) continue; // reaches start at springs (no stream above) and at confluences
    const path = [s]; let c = rec[s];
    while (c >= 0) { path.push(c); if (Hc[c] < 0 || nd[c] >= 2) break; c = rec[c]; }
    if (nd[s] === 0 && path.length < 4) continue; // a stub of a spring
    let lastLand = path.length - 1; while (lastLand > 0 && Hc[path[lastLand]] < 0) lastLand--;
    // a reach that ends at a confluence carries its own water up to the cell before it
    if (lastLand === path.length - 1 && lastLand > 0 && nd[path[lastLand]] >= 2) lastLand--;
    let L = 0; for (let k = 1; k <= lastLand; k++) { const a = path[k - 1], b = path[k]; L += (a % m !== b % m && (a / m | 0) !== (b / m | 0) ? 1.4142 : 1) * dx; }
    const A = acc[path[lastLand]] * cellKm2, S = L > 0 ? Math.max(0, Hc[path[0]] - Hc[path[lastLand]]) / L : 0;
    const w = Math.round(clamp(2.2 * Math.sqrt(A), 1.5, 2000) * (S > 0.03 ? 0.75 : 1) * 10) / 10, kind = riverKind(w, S, A, Amin);
    let pts = chaikin(path.map(toN), 2);
    if (S < 0.004) pts = meanderize(pts, H, n, w / mpp, w, (opt.seed || 1) * 131 + s % 9973, kind === 'river' || kind === 'navigable' ? 1 : 0.5);
    out.push({runoff:true,pts: thinPts(pts, 1.2), width: w, kind, km2: Math.round(A), slope: +S.toFixed(4)});
  }
  return out;
}
function greenRiverBanks(B, n, rivers){
  const idx = (x, y) => clamp(Math.round(y), 0, n - 1) * n + clamp(Math.round(x), 0, n - 1);
  for (const rv of rivers) for (let q = 0; q < rv.pts.length - 1; q++) { const [ax, ay] = rv.pts[q], [bx, by] = rv.pts[q + 1]; const L = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)));
    for (let t = 0; t <= L; t++) { const x = ax + (bx - ax) * t / L, y = ay + (by - ay) * t / L; for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { if (dx * dx + dy * dy > 9) continue; const i = idx(x + dx, y + dy); if (B[i] === 8) B[i] = 9; } } }
}
// Any colour map (painted, or made by an image model): water, desert, greens, mountains and snow become a world
function* colorMapGen(rgba, w, h, opt){
  const {cls: raw, white} = classifyMap(rgba, w, h); const {cls} = cleanMapClasses(raw, white, w, h);
  yield 'Картинка прочитана';
  const W = yield* worldFromClasses(cls, w, h, {n: opt.n, S: opt.S, seed: opt.seed, margin: Math.max(4, Math.round(opt.n * 0.014))});
  N = W.n; elev = W.H; meta.km = opt.S / 1000; meta.seed = opt.seed;
  yield 'Реки';
  const rivers = drainageRivers(W.H, W.n, W.mpp, {});
  const biome = biomesFromClasses(W, 2); greenRiverBanks(biome, W.n, rivers);
  const zones = zonesFromClasses(cls, w, h, W, 2).map(z => z.type === 'valleys' ? {...z, name: z.name.replace('Долины и море', 'Зелёные земли')} : z);
  return {H: W.H, biome, rivers, zones, ref: {x: W.ox, y: W.oy, w: w * W.k, h: h * W.k}};
}

