/* ================= Climate & biome ================= */
function latAt(y){ return meta.latN + (meta.latS - meta.latN) * (y + 0.5) / N; }
const seaTempAt = (latitude) => 27 - 35 * Math.pow(Math.abs(latitude) / 90, 1.4);
const seaTemp = (y) => seaTempAt(latAt(y));
/** Temperature and rain of a place by its latitude, metres above the sea and moisture, also of a map that is not open. */
const climateOfPlace = (latitude, height, moisture) => [
  seaTempAt(latitude) - (6.5 * Math.max(0, height)) / 1000,
  150 + Math.pow(moisture, 1.3) * 2000 * (height > 2500 ? 0.75 : 1),
];
const autoClimate = (i, y) => climateOfPlace(latAt(y), elev[i] - seaLevel(), moist[i]);
function classify(T, P, h){
  if (T < -6) return 1; if (T < -1) return 2; if (h > 2200 && T < 7) return 12;
  if (T < 4) return P < 300 ? 2 : 3;
  if (T < 13) { if (P < 420) return 6; if (P > 1500) return 11; return T < 9 ? 4 : 5; }
  if (T < 20) { if (P < 280) return 8; if (P < 650) return 7; return 5; }
  if (P < 350) return 8; if (P < 1400) return 9; return 10;
}
function resolvedBiome(i) {
  return lakeLvl && lakeLvl[i] > elev[i] ? 0 : groundBiome(i);
}
// Keep the terrain below a lake available for editing and for the separate 3D water surface.
function groundBiome(i) {
  const height = elev[i] - seaLevel();
  if (height < 0) return 0;
  if (biome[i]) return biome[i];
  const c = autoClimate(i, (i / N) | 0);
  return classify(c[0], c[1], height);
}
/* Soft biome borders. bioIdx caches ground biomes (0 = sea). A blended field samples it through a
   noise warp (borders interfinger instead of running along a ruler) and box-blurs it, averaging land pixels only. */
let bioIdx = null;
function bioUpdate(x0, y0, x1, y1){
  if (!bioIdx || bioIdx.length !== N * N) { bioIdx = new Uint8Array(N * N); x0 = 0; y0 = 0; x1 = N; y1 = N; }
  for (let y = Math.max(0, y0); y < Math.min(N, y1); y++)
    for (let x = Math.max(0, x0); x < Math.min(N, x1); x++) {
      const i = y * N + x;
      bioIdx[i] = groundBiome(i);
    }
}
/** @param {number} [metres] 0 for «авто» @returns {number} cells */
function blendPx(metres = mapBlend()){ const m = mppNow(); return metres > 0 ? clamp(metres / m, 0, 160) : clamp(350 / m, 2.5, 40); }
const reachOfBlend = (R) => R < 0.75 ? 0 : Math.ceil(R * 0.6 + R * 0.9 + 2);
/** How far a change of a biome shows, over the widest border of the map. */
const blendReach = () => Math.max(...borderLooks().list.map(({reach}) => reachOfBlend(reach)));
let blendGN = null, blendGNseed = -1, blendBuf = null;
function boxBlurWH(src, w, h, r, tmp, out){
  if (r < 1) return src; tmp = tmp || new Float32Array(w * h); out = out || new Float32Array(w * h); const inv = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) { const row = y * w; let s = 0; for (let k = -r; k <= r; k++) s += src[row + (k < 0 ? 0 : k >= w ? w - 1 : k)];
    for (let x = 0; x < w; x++) { tmp[row + x] = s * inv; const a = x + r + 1, b = x - r; s += src[row + (a >= w ? w - 1 : a)] - src[row + (b < 0 ? 0 : b)]; } }
  // vertical pass row by row with a running row of sums: contiguous memory instead of column strides
  const acc = new Float32Array(w);
  for (let k = -r; k <= r; k++) { const rr = (k < 0 ? 0 : k >= h ? h - 1 : k) * w; for (let x = 0; x < w; x++) acc[x] += tmp[rr + x]; }
  for (let y = 0; y < h; y++) { const row = y * w; for (let x = 0; x < w; x++) out[row + x] = acc[x] * inv;
    const a = (y + r + 1 >= h ? h - 1 : y + r + 1) * w, b = (y - r < 0 ? 0 : y - r) * w; for (let x = 0; x < w; x++) acc[x] += tmp[a + x] - tmp[b + x]; }
  return out;
}
// → Float32Array(w*h*4): per pixel of the rect the blended 4-vector valueOf(biome, gridIndex) over the land around it,
// all borders drawn in one way; `biomeBlendRect` chooses among them
function blendPass([x0, y0, x1, y1], valueOf, {reach: R, isWarped}){
  const w = x1 - x0, h = y1 - y0, out = new Float32Array(w * h * 4);
  if (R < 0.75) { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const j = y * N + x, b = bioIdx[j]; if (!b) continue; const v = valueOf(b, j), o = ((y - y0) * w + x - x0) * 4; out[o] = v[0]; out[o + 1] = v[1]; out[o + 2] = v[2]; out[o + 3] = v[3]; } return out; }
  if (blendGNseed !== meta.seed) { blendGN = gradNoise(meta.seed * 17 + 3); blendGNseed = meta.seed; }
  const Ri = Math.max(1, Math.round(R * 0.6)), A = isWarped ? R * 0.9 : 0, M = reachOfBlend(R), f = 1 / (R * 2.4);
  const ex0 = Math.max(0, x0 - M), ey0 = Math.max(0, y0 - M), ex1 = Math.min(N, x1 + M), ey1 = Math.min(N, y1 + M), ew = ex1 - ex0, eh = ey1 - ey0;
  const nn = ew * eh; if (!blendBuf || blendBuf.n < nn) blendBuf = {n: nn, C: [0, 1, 2, 3, 4].map(() => new Float32Array(nn)), T: new Float32Array(nn), O: [0, 1, 2, 3, 4].map(() => new Float32Array(nn))};
  const C = blendBuf.C.map(c => { c.fill(0, 0, nn); return c; }), gn = blendGN;
  // the palette as a table (one call per biome, not per pixel); the 4th channel may depend on the pixel (painted or not)
  const NB = BIOMES.length, LUT = new Float32Array(NB * 4); for (let b = 1; b < NB; b++) { const v = valueOf(b, -1); LUT[b * 4] = v[0]; LUT[b * 4 + 1] = v[1]; LUT[b * 4 + 2] = v[2]; LUT[b * 4 + 3] = v[3]; }
  const perPix = valueOf.perPixel || null, C0 = C[0], C1 = C[1], C2 = C[2], C3 = C[3], C4 = C[4];
  // warp sampled every 4th pixel along a row and interpolated: the noise is smooth at this scale
  const nw = Math.ceil(ew / 4) + 2, WX = new Float32Array(nw), WY = new Float32Array(nw);
  for (let y = ey0; y < ey1; y++) {
    for (let q = 0; q < nw; q++) { const x = ex0 + q * 4; WX[q] = A * gn.n2(x * f, y * f); WY[q] = A * gn.n2(x * f + 31.7, y * f + 17.3); }
    const row = (y - ey0) * ew;
    for (let x = ex0; x < ex1; x++) {
      const t = (x - ex0) * 0.25, q = t | 0, fr = t - q;
      const wx = clamp(Math.round(x + WX[q] + (WX[q + 1] - WX[q]) * fr), 0, N - 1), wy = clamp(Math.round(y + WY[q] + (WY[q + 1] - WY[q]) * fr), 0, N - 1);
      const j = wy * N + wx, b = bioIdx[j]; if (!b) continue; const k = row + x - ex0, o = b * 4;
      C0[k] = LUT[o]; C1[k] = LUT[o + 1]; C2[k] = LUT[o + 2]; C3[k] = perPix ? perPix(b, j) : LUT[o + 3]; C4[k] = 1;
    }
  }
  const B = C.map((c, q) => boxBlurWH(c, ew, eh, Ri, blendBuf.T, blendBuf.O[q]));
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const k = (y - ey0) * ew + x - ex0, o = ((y - y0) * w + x - x0) * 4, m = B[4][k];
    if (m > 1e-4) { const im = 1 / m; out[o] = B[0][k] * im; out[o + 1] = B[1][k] * im; out[o + 2] = B[2][k] * im; out[o + 3] = B[3][k] * im; }
    else { const j = y * N + x, b = bioIdx[j]; if (b) { const v = valueOf(b, j); out[o] = v[0]; out[o + 1] = v[1]; out[o + 2] = v[2]; out[o + 3] = v[3]; } }
  }
  return out;
}
const blendMap = (b, j) => { const c = BIOME_RGB[b]; return [c[0], c[1], c[2], j >= 0 && biome[j] ? 1 : 0]; };
blendMap.perPixel = (b, j) => biome[j] ? 1 : 0;
const blendNat = (b) => { const c = NAT_RGB[b] || NAT_RGB[7]; return [c[0], c[1], c[2], FOREST.has(b) ? 1 : 0]; };
function climateAt(i){
  const y = (i / N) | 0; const h = elev[i] - seaLevel();
  if (h < 0) return [seaTemp(y), 4, 900, 25];
  if (biome[i]) { const b = BIOMES[biome[i]]; return [b.T, b.Tstd, b.P, b.Pcv]; }
  const [T, P] = autoClimate(i, y); const b = BIOMES[classify(T, P, h)]; return [T, b.Tstd, P, b.Pcv];
}

