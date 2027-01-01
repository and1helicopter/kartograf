/* ================= Colors ================= */
const LAND_STOPS = [[0,'#e8dca7'],[60,'#b9c187'],[210,'#82a565'],[480,'#62895c'],[860,'#a5a26f'],[1280,'#c6ac7e'],[1800,'#9f907a'],[2360,'#b8b4a9'],[2840,'#f6f5ee'],[H_MAX,'#ffffff']];
const SEA_STOPS = [[-H_MAX,'#102e3b'],[-2700,'#102e3b'],[-1550,'#174355'],[-850,'#1b5869'],[-450,'#287384'],[-190,'#449c9f'],[-55,'#84c9ba'],[0,'#c5e4cf']];
const LUT_MIN = -H_MAX, LUT_STEP = 5, LUT_LEN = 2 * H_MAX / 5 + 1;
const HYPSO = new Uint8Array(LUT_LEN * 3);
(function(){
  for (let k = 0; k < LUT_LEN; k++) {
    const h = LUT_MIN + k * LUT_STEP; const stops = h < 0 ? SEA_STOPS : LAND_STOPS;
    let j = 0; while (j < stops.length - 2 && h > stops[j + 1][0]) j++;
    const [h0, c0] = stops[j], [h1, c1] = stops[j + 1]; const t = clamp((h - h0) / (h1 - h0), 0, 1);
    const a = hex(c0), b = hex(c1);
    HYPSO[k*3] = lerp(a[0], b[0], t); HYPSO[k*3+1] = lerp(a[1], b[1], t); HYPSO[k*3+2] = lerp(a[2], b[2], t);
  }
})();
/** @param {number} h metres above the sea */
function hypsoIndex(h){ return clamp(Math.round((h - LUT_MIN) / LUT_STEP), 0, LUT_LEN - 1) * 3; }
// hypsometric ramp of the «Высоты» view, stretched to the map's own height range (rounded to a nice number); all of it in
// metres from the sea level, which is not always 0
const HR = {top: 1000, deep: 1000}; const HB = new Uint8Array((1024 + 256) * 3);
const HB_LAND = [[0, '#4a8c55'], [0.07, '#78a85a'], [0.18, '#b2c26b'], [0.32, '#e4d68b'], [0.47, '#e2b46c'], [0.62, '#c98a55'], [0.77, '#a26b4d'], [0.88, '#958b85'], [1, '#f5f4f1']];
const HB_SEA = [[0, '#b4def1'], [0.12, '#86c1e4'], [0.35, '#5596cc'], [0.65, '#2f66a6'], [1, '#163c6e']];
(function(){ const fill = (stops, off, n) => { for (let k = 0; k < n; k++) { const t = k / (n - 1); let j = 0; while (j < stops.length - 2 && t > stops[j + 1][0]) j++;
  const [ta, ca] = stops[j], [tb, cb] = stops[j + 1], u = clamp((t - ta) / (tb - ta), 0, 1), A = hex(ca), B = hex(cb);
  for (let q = 0; q < 3; q++) HB[(off + k) * 3 + q] = Math.round(A[q] + (B[q] - A[q]) * u); } };
  fill(HB_LAND, 0, 1024); fill(HB_SEA, 1024, 256); })();
function hypsoAt(h){ return h >= 0 ? Math.min(1023, Math.round(h / HR.top * 1023)) * 3 : (1024 + Math.min(255, Math.round(-h / HR.deep * 255))) * 3; }
const NICE_H = [50, 100, 200, 300, 500, 750, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 6000, 8000, 10000];
function updHRange(){ const sea = seaLevel(); let hi = 0, lo = 0; for (let i = 0; i < elev.length; i += 7) { const v = elev[i] - sea; if (v > hi) hi = v; if (v < lo) lo = v; }
  const top = NICE_H.find(v => v >= hi) || 10000, deep = NICE_H.find(v => v >= -lo) || 10000; const ch = top !== HR.top || deep !== HR.deep; HR.top = top; HR.deep = deep; return ch; }
/** @param {number} metres of the map */
function terrainSwatch(metres){ const k = hypsoIndex(metres - seaLevel()); return `rgb(${HYPSO[k]},${HYPSO[k+1]},${HYPSO[k+2]})`; }

