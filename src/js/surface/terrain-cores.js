/* ================= Terrain cores (shared by brushes and the island example) ================= */
function seeded(seed){ let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
// Gradient noise with quintic fade and per-octave rotation: no grid-aligned streaks in ridges.
function gradNoise(seed){
  const rnd = seeded(seed * 9301 + 49297);
  const p = Array.from({length: 256}, (_, i) => i); for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
  const perm = new Uint8Array(512); for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const GX = new Float32Array(16), GY = new Float32Array(16); for (let k = 0; k < 16; k++) { const a = (k + 0.37) / 16 * Math.PI * 2; GX[k] = Math.cos(a); GY[k] = Math.sin(a); }
  function n2(x, y){
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi; const X = xi & 255, Y = yi & 255;
    const h00 = perm[X + perm[Y]] & 15, h10 = perm[X + 1 + perm[Y]] & 15, h01 = perm[X + perm[Y + 1]] & 15, h11 = perm[X + 1 + perm[Y + 1]] & 15;
    const a = GX[h00] * xf + GY[h00] * yf, b = GX[h10] * (xf - 1) + GY[h10] * yf, c = GX[h01] * xf + GY[h01] * (yf - 1), d = GX[h11] * (xf - 1) + GY[h11] * (yf - 1);
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 1.4;
  }
  const CA = Math.cos(0.6), SA = Math.sin(0.6);
  function fbm(x, y, oct){ let s = 0, amp = 1, norm = 0; for (let o = 0; o < oct; o++) { s += n2(x, y) * amp; norm += amp; amp *= 0.5; const nx = (x * CA - y * SA) * 2.03 + 3.7; y = (x * SA + y * CA) * 2.03 + 1.9; x = nx; } return s / norm; }
  function ridged(x, y, oct){ let s = 0, amp = 1, norm = 0, w = 1; for (let o = 0; o < oct; o++) { let r = 1 - Math.abs(n2(x, y)); r *= r; r *= w; w = r * 1.7 > 1 ? 1 : r * 1.7; s += r * amp; norm += amp; amp *= 0.5; const nx = (x * CA - y * SA) * 2.03 + 3.7; y = (x * SA + y * CA) * 2.03 + 1.9; x = nx; } return s / norm; }
  return {n2, fbm, ridged};
}
// Particle hydraulic erosion on any height array. Heights are handled in cell units (metres / pixel)
// so the same settings behave alike on a 78 m world pixel and a 1 m region pixel. Returns the touched bbox.
// `opt.sea`: the level of the sea in the same metres, 0 when missing.
const ERO_BRUSH = (() => { const r = 3, offs = [], w = []; let sum = 0;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const d = Math.hypot(dx, dy); if (d <= r) { const wt = 1 - d / r; offs.push(dx, dy); w.push(wt); sum += wt; } }
  return {offs: Int8Array.from(offs), w: Float32Array.from(w.map(v => v / sum))}; })();
function erodeCore(H, n, mpp, count, area, rnd, opt = {}){
  const inv = 1 / mpp, sea = (opt.sea || 0) * inv; const depth = opt.depth ?? 0.5, life = opt.life || 48;
  const inertia = opt.inertia ?? 0.05, capF = 4, minCap = 0.01, erodeS = 0.15 + depth * 0.5, depS = opt.depS ?? 0.3, evap = 0.012, grav = 4;
  const {offs, w} = ERO_BRUSH; const nb = w.length;
  let bx0 = n, by0 = n, bx1 = 0, by1 = 0;
  for (let d = 0; d < count; d++) {
    let px, py;
    if (area && area.w) { px = area.x0 + rnd() * area.w; py = area.y0 + rnd() * area.h; }
    else if (area) { const a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * area.r; px = area.cx + Math.cos(a) * rr; py = area.cy + Math.sin(a) * rr; }
    else { px = rnd() * (n - 2); py = rnd() * (n - 2); }
    if (px < 0 || py < 0 || px >= n - 1 || py >= n - 1) continue;
    let dirX = 0, dirY = 0, speed = 1, water = 1, sed = 0;
    for (let s = 0; s < life; s++) {
      const nx = px | 0, ny = py | 0; const fx = px - nx, fy = py - ny; const i = ny * n + nx;
      const hNW = H[i] * inv, hNE = H[i + 1] * inv, hSW = H[i + n] * inv, hSE = H[i + n + 1] * inv;
      if (hNW < sea && hNE < sea && hSW < sea && hSE < sea) break; // reached the sea
      const gx = (hNE - hNW) * (1 - fy) + (hSE - hSW) * fy, gy = (hSW - hNW) * (1 - fx) + (hSE - hNE) * fx;
      const h0 = hNW * (1 - fx) * (1 - fy) + hNE * fx * (1 - fy) + hSW * (1 - fx) * fy + hSE * fx * fy;
      dirX = dirX * inertia - gx * (1 - inertia); dirY = dirY * inertia - gy * (1 - inertia);
      const len = Math.hypot(dirX, dirY); if (len < 1e-9) break; dirX /= len; dirY /= len;
      px += dirX; py += dirY;
      if (px < 0 || py < 0 || px >= n - 1 || py >= n - 1) break;
      const mx = px | 0, my = py | 0, ox = px - mx, oy = py - my, j = my * n + mx;
      const h1 = (H[j] * (1 - ox) * (1 - oy) + H[j + 1] * ox * (1 - oy) + H[j + n] * (1 - ox) * oy + H[j + n + 1] * ox * oy) * inv;
      const dh = h1 - h0;
      const cap = Math.max(-dh * speed * water * capF, minCap);
      if (sed > cap || dh > 0) {
        const amt = dh > 0 ? Math.min(dh, sed) : (sed - cap) * depS; sed -= amt; const a = amt * mpp;
        H[i] += a * (1 - fx) * (1 - fy); H[i + 1] += a * fx * (1 - fy); H[i + n] += a * (1 - fx) * fy; H[i + n + 1] += a * fx * fy;
      } else {
        // never cut below sea level: rivers grade down to the coast, not under it
        const amt = Math.min((cap - sed) * erodeS, -dh, Math.max(0, h0 - sea - 0.3 * inv));
        for (let k = 0; k < nb; k++) {
          const xx = nx + offs[k * 2], yy = ny + offs[k * 2 + 1]; if (xx < 0 || yy < 0 || xx >= n || yy >= n) continue;
          const wa = amt * w[k]; H[yy * n + xx] -= wa * mpp; sed += wa;
        }
      }
      speed = Math.sqrt(Math.max(0, speed * speed - dh * grav)); water *= 1 - evap;
      if (nx < bx0) bx0 = nx; if (ny < by0) by0 = ny; if (nx > bx1) bx1 = nx; if (ny > by1) by1 = ny;
    }
  }
  return bx1 >= bx0 ? [bx0, by0, bx1, by1] : null;
}
// Thermal erosion: slopes steeper than the talus angle shed material downhill (scree)
function thermalCore(H, n, mpp, iter, x0 = 0, y0 = 0, x1 = n - 1, y1 = n - 1, talusK = 0.85){
  const talus = talusK * mpp, rate = 0.25;
  for (let it = 0; it < iter; it++) for (let y = Math.max(0, y0); y < Math.min(n - 1, y1); y++) for (let x = Math.max(0, x0); x < Math.min(n - 1, x1); x++) {
    const i = y * n + x;
    // high up, rock walls hold steeper than scree does lower down
    const tal = H[i] > 2400 ? talus * (1 + Math.min(0.7, (H[i] - 2400) / 2500)) : talus;
    for (let q = 0; q < 2; q++) {
      const j = q ? i + n : i + 1; const d = H[i] - H[j]; const ad = d < 0 ? -d : d;
      if (ad > tal) { const mv = (ad - tal) * rate; if (d > 0) { H[i] -= mv; H[j] += mv; } else { H[i] += mv; H[j] -= mv; } }
    }
  }
}
// light 3×3 blend that removes single-pixel spikes left by droplets
function softenCore(H, n, k){
  softenRows(H, H.slice(), n, k, 0, n - 1);
}
/** The same for some of the rows; `src` holds the heights from before the first one. */
function softenRows(H, src, n, k, y0, y1) {
  for (let y = Math.max(1, y0); y < Math.min(n - 1, y1); y++) for (let x = 1; x < n - 1; x++) {
    const i = y * n + x;
    const avg = (src[i - 1] + src[i + 1] + src[i - n] + src[i + n]) * 0.125 + (src[i - n - 1] + src[i - n + 1] + src[i + n - 1] + src[i + n + 1]) * 0.0625 + src[i] * 0.25;
    H[i] = src[i] + (avg - src[i]) * k;
  }
}
function resampleCubic(H, n, m){
  const out = new Float32Array(m * m); const k = n / m;
  const cub = (p0, p1, p2, p3, t) => p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
  for (let y = 0; y < m; y++) { const fy = (y + 0.5) * k - 0.5; const yi = Math.floor(fy), ty = fy - yi;
    const r0 = clamp(yi - 1, 0, n - 1) * n, r1 = clamp(yi, 0, n - 1) * n, r2 = clamp(yi + 1, 0, n - 1) * n, r3 = clamp(yi + 2, 0, n - 1) * n;
    for (let x = 0; x < m; x++) { const fx = (x + 0.5) * k - 0.5; const xi = Math.floor(fx), tx = fx - xi;
      const c0 = clamp(xi - 1, 0, n - 1), c1 = clamp(xi, 0, n - 1), c2 = clamp(xi + 1, 0, n - 1), c3 = clamp(xi + 2, 0, n - 1);
      out[y * m + x] = cub(cub(H[r0 + c0], H[r0 + c1], H[r0 + c2], H[r0 + c3], tx), cub(H[r1 + c0], H[r1 + c1], H[r1 + c2], H[r1 + c3], tx),
        cub(H[r2 + c0], H[r2 + c1], H[r2 + c2], H[r2 + c3], tx), cub(H[r3 + c0], H[r3 + c1], H[r3 + c2], H[r3 + c3], tx), ty); } }
  return out;
}
function downsampleBox(H, n, f){ const m = n / f, out = new Float32Array(m * m), k = 1 / (f * f);
  for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) { let s = 0; for (let yy = 0; yy < f; yy++) for (let xx = 0; xx < f; xx++) s += H[(y * f + yy) * n + x * f + xx]; out[y * m + x] = s * k; }
  return out; }
// separable box blur (running sums), radius r
function boxBlur(src, n, r){
  const tmp = new Float32Array(n * n), out = new Float32Array(n * n), inv = 1 / (2 * r + 1);
  for (let y = 0; y < n; y++) { const row = y * n; let s = 0; for (let k = -r; k <= r; k++) s += src[row + clamp(k, 0, n - 1)];
    for (let x = 0; x < n; x++) { tmp[row + x] = s * inv; s += src[row + Math.min(n - 1, x + r + 1)] - src[row + Math.max(0, x - r)]; } }
  for (let x = 0; x < n; x++) { let s = 0; for (let k = -r; k <= r; k++) s += tmp[clamp(k, 0, n - 1) * n + x];
    for (let y = 0; y < n; y++) { out[y * n + x] = s * inv; s += tmp[Math.min(n - 1, y + r + 1) * n + x] - tmp[Math.max(0, y - r) * n + x]; } }
  return out;
}
// exact Euclidean distance (pixels) from every cell to the nearest cell where mask = 1 (Felzenszwalb)
function distanceField(mask, n){
  const INF = 1e12, f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  const g = new Float64Array(n * n); for (let i = 0; i < n * n; i++) g[i] = mask[i] ? 0 : INF;
  const pass = (get, set) => {
    for (let q = 0; q < n; q++) f[q] = get(q);
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < n; q++) { let s; while (true) { s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); if (s <= z[k]) { k--; if (k < 0) { k = 0; break; } } else break; } k++; v[k] = q; z[k] = s; z[k + 1] = INF; }
    k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; set(q, d[q]); }
  };
  for (let x = 0; x < n; x++) pass(q => g[q * n + x], (q, val) => { g[q * n + x] = val; });
  for (let y = 0; y < n; y++) pass(q => g[y * n + q], (q, val) => { g[y * n + q] = val; });
  const out = new Float32Array(n * n); for (let i = 0; i < n * n; i++) out[i] = Math.sqrt(g[i]); return out;
}
// Priority-flood fill + steepest descent + flow accumulation (cells)
function drainage(H, n, fillOnly=false, sea=0){
  const N2 = n * n; const Z = Float64Array.from(H); const seen = new Uint8Array(N2);
  const hk = new Float64Array(N2 + 1), hi = new Int32Array(N2 + 1); let hs = 0;
  const push = (k, i) => { let c = ++hs; while (c > 1) { const p = c >> 1; if (hk[p] <= k) break; hk[c] = hk[p]; hi[c] = hi[p]; c = p; } hk[c] = k; hi[c] = i; };
  const pop = () => { const top = hi[1]; const k = hk[hs], i = hi[hs--]; let c = 1; for (;;) { let m = c << 1; if (m > hs) break; if (m + 1 <= hs && hk[m + 1] < hk[m]) m++; if (hk[m] >= k) break; hk[c] = hk[m]; hi[c] = hi[m]; c = m; } hk[c] = k; hi[c] = i; return top; };
  for (let i = 0; i < N2; i++) { const x = i % n, y = (i / n) | 0; if (H[i] < sea || x === 0 || y === 0 || x === n - 1 || y === n - 1) { seen[i] = 1; push(Z[i], i); } }
  const DX = [1, -1, 0, 0, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1], DL = [1, 1, 1, 1, 1.4142, 1.4142, 1.4142, 1.4142];
  const order = new Int32Array(N2); let oc = 0;
  while (hs) {
    const i = pop();
    order[oc++] = i;
    const x = i % n,
      y = (i / n) | 0;
    for (let k = 0; k < 8; k++) {
      const xx = x + DX[k],
        yy = y + DY[k];
      if (xx < 0 || yy < 0 || xx >= n || yy >= n) continue;
      const j = yy * n + xx;
      if (seen[j]) continue;
      seen[j] = 1;
      if (Z[j] <= Z[i]) Z[j] = Z[i] + (fillOnly ? 0 : 1e-4 * DL[k]);
      push(Z[j], j);
    }
  }
  if (fillOnly) return Z;
  const rec = new Int32Array(N2).fill(-1);
  for (let i = 0; i < N2; i++) { if (H[i] < sea) continue; const x = i % n, y = (i / n) | 0; let best = 0, bj = -1;
    for (let k = 0; k < 8; k++) { const xx = x + DX[k], yy = y + DY[k]; if (xx < 0 || yy < 0 || xx >= n || yy >= n) continue; const j = yy * n + xx; const s = (Z[i] - Z[j]) / DL[k]; if (s > best) { best = s; bj = j; } }
    rec[i] = bj; }
  const acc = new Float32Array(N2).fill(1);
  for (let k = oc - 1; k >= 0; k--) { const i = order[k]; const r = rec[i]; if (r >= 0) acc[r] += acc[i]; }
  return {acc, rec, order, oc};
}
/* River valleys over the whole relief: stream-power incision (implicit, Braun & Willett) with a minimum channel slope
   that falls with drainage area, so rivers get concave profiles instead of draining flat to the sea; between the
   iterations scree keeps the valley sides at a natural angle. Runs on a ≤512 copy and adds the change back, so the
   fine detail stays. The result is the dendritic pattern of real ranges: spurs between valleys, gorges where rivers
   leave the mountains, foothills cut into ridges. */
/** The same in stages, for a job that can be stopped between them: `H` gets the change only at the end. */
function* fluvialStages(H, n, mpp, strength = 0.6, {resist, sea = 0} = {}){
  if (strength <= 0) return;
  const f = Math.max(1, n / 512 | 0), m = n / f, Hm = f > 1 ? downsampleBox(H, n, f) : H.slice(), H0 = Hm.slice(), dx = mpp * f;
  const Rm = resist ? (f > 1 ? downsampleBox(resist, n, f) : resist) : null; // hard ground (plateau lava) erodes slowly
  const iters = Math.round(8 + 22 * strength), Kf = 0.05 + 0.3 * strength, Ac = 10;
  for (let it = 0; it < iters; it++) {
    const {acc, rec, order, oc} = drainage(Hm, m, false, sea);
    for (let k = 0; k < oc; k++) {
      const i = order[k], r = rec[i]; if (r < 0 || Hm[i] <= sea) continue;
      const diag = (i % m !== r % m) && ((i / m | 0) !== (r / m | 0)), L = (diag ? 1.4142 : 1) * dx, A = acc[i] / Ac;
      // lowlands stay lowlands: incision fades out toward sea level, so plains near the coast are not cut into gullies
      const F = Kf * Math.sqrt(A) * (dx / L) * clamp((Hm[i] - sea - 40) / 500, 0.06, 1) * (Rm ? 1 - 0.85 * Rm[i] : 1);
      let h = (Hm[i] + F * Hm[r]) / (1 + F);
      const smin = clamp(0.05 * Math.pow(A, -0.4), 0.0008, 0.08); // headwaters steeper, big rivers gentle
      h = Math.max(h, Hm[r] + smin * L);
      if (h < Hm[i]) Hm[i] = h;
    }
    thermalCore(Hm, m, dx, 2, 0, 0, m - 1, m - 1, 0.7);
    yield (it + 1) / iters;
  }
  const D = new Float32Array(m * m); for (let i = 0; i < m * m; i++) D[i] = Hm[i] - H0[i];
  const Dn = f > 1 ? resampleCubic(D, m, n) : D;
  for (let i = 0; i < n * n; i++) H[i] += Dn[i];
}
function fluvialCarve(H, n, mpp, strength, sea = 0) {
  const stages = fluvialStages(H, n, mpp, strength, {sea});
  while (!stages.next().done);
}
/* ================= Natural relief: rivers grow the mountains =================
   The sketch gives only the envelope: where the land is high and where it is low. Real ranges are not raised walls
   but a tree of valleys: every slope belongs to a stream, ridges are where two basins meet, a main valley goes deep
   into the range with a gentle floor, spurs and saddles between the side valleys. evolveRelief builds exactly that:
   the steady state of uplift against river incision (stream power, n = 1: a channel's slope is E/√A, A its drainage
   area), solved straight along the flow tree from the sea and the map edges upward, with the slope capped at the
   threshold angle of rock slopes (~33°). E is tuned until the relief, seen at the scale of a few valleys, has the
   envelope's heights. Then the rivers widen their floors (flat strips for fields and villages), creep rounds the
   facets, and the result is resampled to the map. Coarse to fine: 128 → 256 → 512 cells. */
// a mountain is a massif, not a wall: every height spreads outward as a cone of gentle slope s (max-plus dilation,
// two raster passes each way), so a ridge gets the broad flanks its rivers need to grow long valleys
function coneSpread(T, m, dx, sOf){
  const F = T.slice(), D8 = [[-1, 0, 1], [-1, -1, 1.4142], [0, -1, 1], [1, -1, 1.4142]];
  for (let rep = 0; rep < 2; rep++) for (const fw of [true, false]) {
    for (let yy = 0; yy < m; yy++) { const y = fw ? yy : m - 1 - yy; for (let xx = 0; xx < m; xx++) { const x = fw ? xx : m - 1 - xx, i = y * m + x; if (T[i] <= 0) continue; let v = F[i];
      for (const [ox0, oy0, c] of D8) { const X = x + (fw ? ox0 : -ox0), Y = y + (fw ? oy0 : -oy0); if (X < 0 || Y < 0 || X >= m || Y >= m) continue; const w = F[Y * m + X] - sOf[i] * c * dx; if (w > v) v = w; }
      F[i] = v; } } }
  return F;
}
function upBilinear(F, m, k){ // m×m → (m·k)², cell-centred
  const M2 = m * k, out = new Float32Array(M2 * M2);
  for (let y = 0; y < M2; y++) { const fy = (y + 0.5) / k - 0.5, y0 = clamp(Math.floor(fy), 0, m - 1), y1 = Math.min(m - 1, y0 + 1), ty = clamp(fy - y0, 0, 1);
    for (let x = 0; x < M2; x++) { const fx = (x + 0.5) / k - 0.5, x0 = clamp(Math.floor(fx), 0, m - 1), x1 = Math.min(m - 1, x0 + 1), tx = clamp(fx - x0, 0, 1);
      out[y * M2 + x] = (F[y0 * m + x0] * (1 - tx) + F[y0 * m + x1] * tx) * (1 - ty) + (F[y1 * m + x0] * (1 - tx) + F[y1 * m + x1] * tx) * ty; } }
  return out;
}
// drawn valleys and rivers as fields on an m-grid: G — how strongly the ground is lowered (0..1), Wf — floor half-width (cells)
function reliefLineField(lines, m, k){
  const G = new Float32Array(m * m), Wf = new Float32Array(m * m);
  for (const l of lines) {
    const pts = l.pts.map(p => [p[0] * k, p[1] * k]), R = Math.max(1.5, l.hw * k * 1.25), fw = Math.min(R * 0.7, (l.floor || 0) * k);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    for (let y = clamp(Math.floor(y0 - R), 0, m - 1); y <= clamp(Math.ceil(y1 + R), 0, m - 1); y++) for (let x = clamp(Math.floor(x0 - R), 0, m - 1); x <= clamp(Math.ceil(x1 + R), 0, m - 1); x++) {
      const px = x + 0.5, py = y + 0.5; let d = Infinity;
      for (let q = 0; q < pts.length - 1; q++) { const [ax, ay] = pts[q], [bx, by] = pts[q + 1], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy; const t = l2 > 1e-9 ? clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1) : 0; d = Math.min(d, Math.hypot(px - ax - dx * t, py - ay - dy * t)); }
      if (d >= R) continue; const i = y * m + x, v = l.depth * (d <= fw ? 1 : smooth(1 - (d - fw) / (R - fw)));
      if (v > G[i]) G[i] = v; if (fw > 0 && d <= Math.max(fw, 1.5) && fw > Wf[i]) Wf[i] = fw;
    }
  }
  return {G, Wf};
}
// one steady-state solve along the flow tree (receivers before donors). A in km²; below Ahill a hillside is planar,
// so lowland hills stay gentle; map-edge outlets sit lower than the envelope, as if the valley went on outside
function reliefSolve(h, T, E, SM, cap, m, dx, dr, Lout, Ahill, fixedEdge){
  const {acc, rec, order, oc} = dr, cellKm2 = dx * dx / 1e6;
  for (let k = 0; k < oc; k++) {
    const i = order[k];
    if (T[i] <= 0) { h[i] = T[i]; continue; }
    let S = E[i] / Math.sqrt(Math.max(acc[i] * cellKm2, Ahill)); if (S > SM[i]) S = SM[i];
    const r = rec[i]; let v;
    if (r < 0) v = fixedEdge ? T[i] : Math.min(T[i], 0.45 * T[i] + S * Lout);
    else { const diag = (i % m !== r % m) && ((i / m | 0) !== (r / m | 0)); v = Math.max(0, h[r]) + S * (diag ? 1.4142 : 1) * dx; }
    if (cap && v > cap[i]) v = cap[i];
    h[i] = v;
  }
}
// hillslope creep: rounds the facets left by the flow grid; less on the high crests so they stay sharp
function reliefCreep(h, m, k, iters){
  for (let it = 0; it < iters; it++) { const s = h.slice();
    for (let y = 1; y < m - 1; y++) for (let x = 1; x < m - 1; x++) { const i = y * m + x; if (s[i] <= 0) continue;
      const a = (s[i - 1] + s[i + 1] + s[i - m] + s[i + m]) * 0.125 + (s[i - m - 1] + s[i - m + 1] + s[i + m - 1] + s[i + m + 1]) * 0.0625 + s[i] * 0.25;
      h[i] = Math.max(0.3, s[i] + (a - s[i]) * k * (1 - 0.5 * smooth((s[i] - 1500) / 2000))); } }
  return h;
}
// flat valley floors: the rivers plane their floors sideways; width ∝ √A, wider on gentle reaches and along the
// valleys drawn in the sketch; beyond the floor a concave footslope joins the valley side
function floodplains(h, m, dx, kW, Wline){
  const {acc, rec} = drainage(h, m), cellKm2 = dx * dx / 1e6, M = m * m, Amin = Math.max(4, 30 * cellKm2);
  const src = new Int32Array(M).fill(-1), d = new Float32Array(M).fill(1e9), W = new Float32Array(M);
  for (let i = 0; i < M; i++) { if (h[i] <= 0) continue; const A = acc[i] * cellKm2, wl = Wline ? Wline[i] : 0; if (A < Amin && !(wl > 0 && A > Amin * 0.2)) continue; const r = rec[i];
    const S = r >= 0 ? Math.max(1e-4, (h[i] - Math.max(0, h[r])) / dx) : 0.002;
    W[i] = Math.max(kW * Math.sqrt(A) * clamp(Math.sqrt(0.01 / S), 0.8, 2.5) / dx, wl); src[i] = i; d[i] = 0; }
  const NBF = [[-1, 0], [-1, -1], [0, -1], [1, -1]];
  for (let rep = 0; rep < 2; rep++) for (const fw of [true, false]) {
    for (let yy = 0; yy < m; yy++) { const y = fw ? yy : m - 1 - yy; for (let xx = 0; xx < m; xx++) { const x = fw ? xx : m - 1 - xx, i = y * m + x;
      for (const [ox0, oy0] of NBF) { const X = x + (fw ? ox0 : -ox0), Y = y + (fw ? oy0 : -oy0); if (X < 0 || Y < 0 || X >= m || Y >= m) continue; const s = src[Y * m + X]; if (s < 0) continue;
        const dd = Math.hypot(x - s % m, y - (s / m | 0)); if (dd < d[i]) { d[i] = dd; src[i] = s; } } } } }
  const g = gradNoise(77), out = h.slice(), tanW = Math.tan(26 * Math.PI / 180);
  for (let i = 0; i < M; i++) { const s = src[i]; if (s < 0 || h[i] <= 0) continue; const w = W[s]; if (w <= 0.3) continue;
    const x = i % m, y = i / m | 0, wm = w * (0.85 + 0.3 * (g.n2(x * 0.09, y * 0.09) + 0.5)) * dx;
    const hc = Math.max(0, h[s]), dd = d[i] * dx, u = Math.max(0, dd - wm), tgt = hc + 0.004 * dd + tanW * u * u / (u + 0.6 * wm + dx);
    // soft minimum: no crease where the floor meets the slope
    const a = out[i], kk = 0.25 * Math.max(0, a - hc) + 4, q = Math.max(kk - Math.abs(a - tgt), 0) / kk; out[i] = Math.min(a, tgt) - q * q * kk * 0.25; }
  return out;
}
/* Ht: the envelope (n×n, metres, water ≤ 0). opt: seed, resist (plateau field n×n: a cap keeps the table flat),
   sMass (massif flank slope), kW (floor width factor, m per √km²), lines (drawn valleys/rivers in n-cells), res. */
function* evolveRelief(Ht, n, mpp, opt = {}){
  const g = gradNoise((opt.seed || 1) * 17 + 3);
  const levels = []; for (let m = Math.min(n, opt.res || 512); m >= 64; m >>= 1) levels.unshift(m);
  while (levels.length > 3) levels.shift();
  const iters = [10, 6, 4].slice(3 - levels.length), total = iters.reduce((a, b) => a + b, 0);
  const tgtK = opt.tgtK ?? 0.85, Emax = opt.Emax ?? 0.7, Emin = 0.0015, Ahill = 0.4;
  let E = null, h = null, mPrev = 0, m = 0, dx = 0, Wline = null, done = 0;
  for (let li = 0; li < levels.length; li++) {
    m = levels[li]; const f = n / m, M = m * m; dx = mpp * f;
    const T = f > 1 ? downsampleBox(Ht, n, f) : Ht.slice(), T0 = T.slice();
    { const sm = new Float32Array(M), s0 = opt.sMass ?? 0.16; for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) sm[y * m + x] = s0 * Math.exp(0.5 * g.fbm(x / (m / 12) + 5.5, y / (m / 12) + 1.5, 3));
      const Tc = opt.noCone ? T : coneSpread(T, m, dx, sm), rT = Math.max(1, Math.round(m * 0.008)), Tb = boxBlur(boxBlur(Tc, m, rT), m, rT);
      for (let i = 0; i < M; i++) if (T[i] > 0) T[i] = Math.max(0.5, Tb[i]); }
    const LF = opt.lines && opt.lines.length ? reliefLineField(opt.lines, m, m / n) : null; Wline = LF ? LF.Wf : null;
    if (LF) for (let i = 0; i < M; i++) if (T[i] > 0 && LF.G[i] > 0) T[i] = Math.max(0.5, T[i] * (1 - 0.55 * LF.G[i]));
    const R = opt.resist ? (f > 1 ? downsampleBox(opt.resist, n, f) : opt.resist) : null;
    // threshold slope 28–40° and an erodibility that varies over the map, so no two valleys are alike
    const SM = new Float32Array(M), KN = new Float32Array(M);
    for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) { const i = y * m + x, X = x * dx, Y = y * dx;
      // high-alpine ground is steeper: glaciers carve walls, rock above ~2500 m stands at 45° and more
      SM[i] = Math.tan((33 + 6 * g.fbm(X / 7000 + 3.1, Y / 7000 + 7.7, 3) + 5 * g.n2(x * 0.71 + 0.3, y * 0.71 + 0.8) + 14 * clamp((T[i] - 2200) / 2000, 0, 1)) * Math.PI / 180);
      KN[i] = Math.exp(0.5 * g.fbm(x / 40 + 1.3, y / 40 + 2.9, 4) + 0.3 * g.fbm(x / 9 + 6.1, y / 9 + 0.4, 3)) * (LF ? 1 - 0.5 * LF.G[i] : 1); }
    let cap = null; if (R) { cap = new Float32Array(M); for (let i = 0; i < M; i++) cap[i] = R[i] > 0.3 ? Math.min(T[i], T0[i]) + (1 - R[i]) * 2000 : 1e9; }
    if (!E) { E = new Float32Array(M); for (let i = 0; i < M; i++) E[i] = clamp(Math.max(0.01, T[i]) * 0.0004, Emin, Emax); }
    else E = upBilinear(E, mPrev, m / mPrev);
    let Z;
    if (!h) { Z = new Float32Array(M); for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) { const i = y * m + x;
      Z[i] = T[i] > 0 ? (T[i] * (1 + 0.4 * g.fbm(x / (m / 9) + 9.1, y / (m / 9) + 4.4, 3) + 0.12 * g.fbm(x / (m / 40) + 2.2, y / (m / 40) + 7.3, 3)) + 10 * g.fbm(x / 4 + 1.7, y / 4 + 3.3, 2)) * (LF ? 1 - 0.85 * LF.G[i] : 1) : T[i]; } }
    else { Z = resampleCubic(h, mPrev, m); for (let i = 0; i < M; i++) if (T[i] <= 0) Z[i] = T[i]; else if (Z[i] < 0.01) Z[i] = 0.01; }
    const Lout = 10 * dx, Tp = new Float32Array(M); for (let i = 0; i < M; i++) Tp[i] = Math.max(0, T[i]) * (cap && cap[i] < 1e8 ? 1.25 : tgtK);
    const Rb = opt.rb ? Math.max(2, Math.round(opt.rb * m / 512)) : 7, TpB = boxBlur(boxBlur(Tp, m, Rb), m, Rb), hN = new Float32Array(M), EK = new Float32Array(M), hp = new Float32Array(M);
    for (let it = 0; it < iters[li]; it++) {
      for (let i = 0; i < M; i++) EK[i] = E[i] * KN[i];
      reliefSolve(hN, T, EK, SM, cap, m, dx, drainage(Z, m), Lout, Ahill, opt.fixedEdge);
      // match the envelope's heights at the scale of a few valleys
      for (let i = 0; i < M; i++) hp[i] = Math.max(0, hN[i]);
      const hB = boxBlur(boxBlur(hp, m, Rb), m, Rb);
      // high ranges need fast uplift to stand: the cap on it grows with the height asked for
      for (let i = 0; i < M; i++) if (T[i] > 0) E[i] = clamp(E[i] * clamp((TpB[i] + 30) / (hB[i] + 30), 0.6, 1.8), Emin, Emax * Math.max(1, TpB[i] / 2200));
      Z = hN.slice(); done++;
      yield `Долины и хребты: ${Math.round(90 * done / total)}%`;
    }
    h = hN; mPrev = m;
  }
  reliefCreep(h, m, 0.6, 3);
  yield 'Днища долин';
  h = floodplains(h, m, dx, opt.kW ?? 30, Wline);
  reliefCreep(h, m, 0.5, 1);
  const f = n / m, H = f > 1 ? resampleCubic(h, m, n) : h;
  for (let i = 0; i < n * n; i++) if (Ht[i] <= 0) H[i] = Ht[i]; else if (H[i] < 0.5) H[i] = 0.5;
  return H;
}
/* A trench along a line on any height array: the floor only goes down from the higher end to the lower one,
   walls from the floor edge to the rim, smooth or in ledges; it only cuts. floorAt(h) gives the floor under a point
   of the line whose ground is h. Returns the line oriented downstream. */
function carveTrench(H, n, pts, o){
  const nseg = pts.length - 1; if (nseg < 1) return pts;
  const hAt = (p) => H[clamp(Math.floor(p[1]), 0, n - 1) * n + clamp(Math.floor(p[0]), 0, n - 1)];
  if (hAt(pts[0]) < hAt(pts[nseg])) pts = pts.slice().reverse();
  const hw = Math.max(1.2, o.hw), fw = Math.max(0.35, Math.min(hw * 0.85, o.fw));
  const cum = [0]; for (let k = 0; k < nseg; k++) cum.push(cum[k] + Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]));
  const L = cum[nseg]; if (L < 1) return pts;
  const at = (s) => { let k = 0; while (k < nseg - 1 && cum[k + 1] < s) k++; const t = clamp((s - cum[k]) / Math.max(1e-6, cum[k + 1] - cum[k]), 0, 1); return [pts[k][0] + (pts[k + 1][0] - pts[k][0]) * t, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * t]; };
  // ground along the line, averaged across the trench width so a single spike does not set the floor, and the lowest
  // ground around it: a valley through mountains goes down toward the plain beside them, one across a plain stays shallow
  const ns = Math.max(2, Math.ceil(L / 0.5)), fl = new Float32Array(ns + 1), r0 = Math.max(1, Math.round(hw * 0.5)), rr = Math.max(3, Math.round(hw * 2.2)), st = Math.max(1, Math.round(rr / 4));
  let loPrev = Infinity;
  for (let q = 0; q <= ns; q++) { const [x, y] = at(q / ns * L); let s0 = 0, c0 = 0, lo = Infinity;
    for (let dy = -r0; dy <= r0; dy += Math.max(1, r0 >> 1)) for (let dx = -r0; dx <= r0; dx += Math.max(1, r0 >> 1)) { s0 += hAt([x + dx, y + dy]); c0++; }
    // lakes and the sea do not count: the base level is the lowest dry ground around
    if (q % 4 === 0 || q === ns) { for (let dy = -rr; dy <= rr; dy += st) for (let dx = -rr; dx <= rr; dx += st) { const v = hAt([x + dx, y + dy]); if (v > 0 && v < lo) lo = v; } if (!isFinite(lo)) lo = 0; }
    else lo = loPrev;
    loPrev = lo; fl[q] = o.floorAt(s0 / c0, Math.min(lo, s0 / c0), q / ns * L, L); }
  for (let q = 1; q <= ns; q++) fl[q] = Math.min(fl[q], fl[q - 1]);
  let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity; for (const p of pts) { minx = Math.min(minx, p[0]); miny = Math.min(miny, p[1]); maxx = Math.max(maxx, p[0]); maxy = Math.max(maxy, p[1]); }
  const pad = hw * 1.35 + 2, jagA = (o.jag || 0) * (hw - fw) * 0.5, gn = o.gn;
  const x0 = clamp(Math.floor(minx - pad), 0, n - 1), x1 = clamp(Math.ceil(maxx + pad), 0, n - 1), y0 = clamp(Math.floor(miny - pad), 0, n - 1), y1 = clamp(Math.ceil(maxy + pad), 0, n - 1);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const px = x + 0.5, py = y + 0.5; let best = Infinity, arc = 0;
    for (let k = 0; k < nseg; k++) {
      const [ax, ay] = pts[k], [bx, by] = pts[k + 1], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy; if (l2 < 1e-6) continue;
      const tc = clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1), dist = Math.hypot(px - ax - dx * tc, py - ay - dy * tc);
      if (dist < best) { best = dist; arc = cum[k] + tc * Math.sqrt(l2); }
    }
    const i = y * n + x, d = best + (gn && jagA ? gn.n2(x * 0.11, y * 0.11) * jagA : 0); if (d >= hw) continue;
    const F = fl[clamp(Math.round(arc / L * ns), 0, ns)], orig = H[i]; if (orig <= F) continue;
    const g = d <= fw ? 0 : o.profile((d - fw) / (hw - fw)), tgt = F + (orig - F) * g;
    if (tgt < orig) H[i] = tgt;
  }
  return pts;
}
// a hand-drawn river line moved onto the valley floor the relief actually has: every few pixels the lowest ground
// across the line within ±r, the offsets smoothed so the river bends with the valley instead of zigzagging
function snapToValley(H, n, pts, r){
  const nseg = pts.length - 1; if (nseg < 1 || r < 1) return pts;
  const st = Math.max(1, r / 3), smp = [];
  for (const q of arcSamples(pts, st)) smp.push(q);
  const last = pts[nseg], pl = smp.length ? smp[smp.length - 1] : [last[0], last[1], 0, 0]; smp.push([last[0], last[1], pl[2], pl[3]]);
  const hAt = (x, y) => H[clamp(Math.round(y), 0, n - 1) * n + clamp(Math.round(x), 0, n - 1)];
  const off = smp.map(([x, y, nx, ny]) => { let bt = 0, bh = Infinity; for (let t = -r; t <= r; t += 0.5) { const v = hAt(x + nx * t, y + ny * t) + Math.abs(t) * 0.02; if (v < bh) { bh = v; bt = t; } } return bt; });
  for (let p = 0; p < 4; p++) for (let q = 1; q < off.length - 1; q++) off[q] = (off[q - 1] + 2 * off[q] + off[q + 1]) / 4;
  return smp.map(([x, y, nx, ny], q) => [clamp(x + nx * off[q], 0, n - 1), clamp(y + ny * off[q], 0, n - 1)]);
}
// points every st along a polyline — spacing carried across its vertices, so dense input samples like sparse — with the
// normal of the local direction: [x, y, nx, ny]
function arcSamples(pts, st){
  const out = []; let carry = 0;
  for (let k = 0; k < pts.length - 1; k++) { const [ax, ay] = pts[k], [bx, by] = pts[k + 1], L = Math.hypot(bx - ax, by - ay); if (L < 1e-9) continue; const tx = (bx - ax) / L, ty = (by - ay) / L;
    let d = carry; for (; d < L; d += st) out.push([ax + tx * d, ay + ty * d, -ty, tx]); carry = d - L; }
  return out;
}
function chaikin(pts, it){ for (let t = 0; t < it; t++) { if (pts.length < 3) return pts; const o = [pts[0]]; for (let k = 0; k < pts.length - 1; k++) { const [ax, ay] = pts[k], [bx, by] = pts[k + 1]; o.push([ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25], [ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75]); } o.push(pts[pts.length - 1]); pts = o; } return pts; }
function thinPts(pts, minD){ const o = [pts[0]]; for (let k = 1; k < pts.length - 1; k++) { const l = o[o.length - 1]; if (Math.hypot(pts[k][0] - l[0], pts[k][1] - l[1]) >= minD) o.push(pts[k]); } o.push(pts[pts.length - 1]); return o.map(p => [+p[0].toFixed(2), +p[1].toFixed(2)]); }
// marching squares: iso-lines of a grid at `level`, chained into polylines (grid-vertex coordinates)
function contourLines(G, n, level, keep){
  const segs = [], lerpL = (a, b, va, vb) => a + (level - va) / (vb - va) * (b - a);
  for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) {
    const a = G[y * n + x], b = G[y * n + x + 1], c = G[(y + 1) * n + x + 1], d = G[(y + 1) * n + x];
    const k = (a > level ? 8 : 0) | (b > level ? 4 : 0) | (c > level ? 2 : 0) | (d > level ? 1 : 0);
    if (k === 0 || k === 15 || !keep(x, y)) continue;
    const T = [lerpL(x, x + 1, a, b), y], R = [x + 1, lerpL(y, y + 1, b, c)], B = [lerpL(x, x + 1, d, c), y + 1], L = [x, lerpL(y, y + 1, a, d)];
    const cases = {1: [[L, B]], 2: [[B, R]], 3: [[L, R]], 4: [[T, R]], 5: [[L, T], [B, R]], 6: [[T, B]], 7: [[L, T]], 8: [[L, T]], 9: [[T, B]], 10: [[L, B], [T, R]], 11: [[T, R]], 12: [[L, R]], 13: [[B, R]], 14: [[L, B]]}[k];
    for (const sg of cases) segs.push(sg);
  }
  const key = (p) => Math.round(p[0] * 64) + ',' + Math.round(p[1] * 64);
  const ends = new Map(); segs.forEach((sg, i) => { for (const e of sg) { const kk = key(e); if (!ends.has(kk)) ends.set(kk, []); ends.get(kk).push(i); } });
  const used = new Uint8Array(segs.length), lines = [];
  for (let i = 0; i < segs.length; i++) { if (used[i]) continue; used[i] = 1; const line = [segs[i][0], segs[i][1]];
    for (const atEnd of [true, false]) for (;;) { const tip = atEnd ? line[line.length - 1] : line[0]; const j = (ends.get(key(tip)) || []).find(q => !used[q]); if (j == null) break; used[j] = 1; const sg = segs[j]; const nx = key(sg[0]) === key(tip) ? sg[1] : sg[0]; if (atEnd) line.push(nx); else line.unshift(nx); }
    lines.push(line); }
  return lines;
}
// least-cost path on a height grid: penalises steep grades, forbids water and cliffs
function roadPath(H, n, mpp, from, to, extraCost){
  const N2 = n * n; const dist = new Float64Array(N2).fill(Infinity), prev = new Int32Array(N2).fill(-1);
  const hk = new Float64Array(N2 * 4 + 8), hi = new Int32Array(N2 * 4 + 8); let hs = 0;
  const push = (k, i) => { let c = ++hs; while (c > 1) { const p = c >> 1; if (hk[p] <= k) break; hk[c] = hk[p]; hi[c] = hi[p]; c = p; } hk[c] = k; hi[c] = i; };
  const pop = () => { const top = hi[1], topk = hk[1]; const k = hk[hs], i = hi[hs--]; let c = 1; for (;;) { let m = c << 1; if (m > hs) break; if (m + 1 <= hs && hk[m + 1] < hk[m]) m++; if (hk[m] >= k) break; hk[c] = hk[m]; hi[c] = hi[m]; c = m; } hk[c] = k; hi[c] = i; return [top, topk]; };
  const s = from[1] * n + from[0], t = to[1] * n + to[0]; dist[s] = 0; push(0, s);
  const DX = [1, -1, 0, 0, 1, 1, -1, -1, 2, 2, -2, -2, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1, 1, -1, 1, -1, 2, -2, 2, -2];
  while (hs) { const [i, k] = pop(); if (k > dist[i]) continue; if (i === t) break; const x = i % n, y = (i / n) | 0;
    for (let q = 0; q < 16; q++) { const xx = x + DX[q], yy = y + DY[q]; if (xx < 1 || yy < 1 || xx >= n - 1 || yy >= n - 1) continue; const j = yy * n + xx;
      if (H[j] < 0.6) continue; const len = Math.hypot(DX[q], DY[q]) * mpp; const grade = Math.abs(H[j] - H[i]) / len; if (grade > 0.22) continue;
      const c = len * (1 + Math.pow(grade / 0.07, 2) * 3) + (extraCost ? extraCost[j] * len : 0); const nd = dist[i] + c;
      if (nd < dist[j]) { dist[j] = nd; prev[j] = i; push(nd, j); } } }
  if (prev[t] < 0) return null; const pts = []; for (let i = t; i >= 0; i = prev[i]) { pts.push([i % n + 0.5, ((i / n) | 0) + 0.5]); if (i === s) break; }
  return pts.reverse();
}

