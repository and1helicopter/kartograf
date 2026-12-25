/* ================= Detail amplifier: one tile ================= */
// One square tile of a finer grid: bicubic from its source grid, plus the relief that is smaller
// than a source cell (fractal noise whose strength follows the local slope: ridged in mountains,
// gentle on plains, quiet at the coast), then rain and scree at the fine scale. Steep ground has
// rules of its own, see amp-rock.js. What erosion added or removed on average is given back, so
// that the tile stays true to its source; plots, roads and rivers keep their level.
//
// The functions of AMP_TILE_PARTS run in workers as well: they are sent there as source text and
// may use only each other and clamp / smooth.
//
// job: n (tile side), ox, oy (tile origin in fine-grid cells, may be fractional), mOut (m per fine
// cell), gOff (0.5 when fine cells are pixel centres, 0 when they are vertices), base (Float32Array
// bw×bh window of the source grid from cell bx0,by0), m0 (m per source cell), map ({data, x0, y0,
// w, h, m}: the same window of the heights of the map), guide ({x0, y0, w, h, m, calm, keep}:
// window of the map rasters or null), strokes (Float64Array, AMP_STROKE numbers per road or river
// segment), seed, detail (×), erosion (×).

// Numbers per stroke segment: kind (0 road, 1 river), ax, ay, bx, by (m), half width (m), water
// level at a and b (m).
const AMP_STROKE = 8;
// How far a tile may rise above / sink below the source around a point, in source cells. The export
// range relies on it (see ampReliefRange).
const AMP_RISE = 1;
const AMP_SINK = 1.5;

function ampRandom(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

// gradient noise, as gradNoise() in the editor
function ampNoise(seed) {
  const random = ampRandom(seed * 9301 + 49297);
  const order = Array.from({length: 256}, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const perm = new Uint8Array(512);
  for (let i = 0; i < 512; i++) perm[i] = order[i & 255];
  const gradX = new Float32Array(16),
    gradY = new Float32Array(16);
  for (let k = 0; k < 16; k++) {
    const angle = ((k + 0.37) / 16) * Math.PI * 2;
    gradX[k] = Math.cos(angle);
    gradY[k] = Math.sin(angle);
  }
  return (x, y) => {
    const xi = Math.floor(x),
      yi = Math.floor(y),
      xf = x - xi,
      yf = y - yi,
      X = xi & 255,
      Y = yi & 255;
    const h00 = perm[X + perm[Y]] & 15,
      h10 = perm[X + 1 + perm[Y]] & 15,
      h01 = perm[X + perm[Y + 1]] & 15,
      h11 = perm[X + 1 + perm[Y + 1]] & 15;
    const a = gradX[h00] * xf + gradY[h00] * yf,
      b = gradX[h10] * (xf - 1) + gradY[h10] * yf,
      c = gradX[h01] * xf + gradY[h01] * (yf - 1),
      d = gradX[h11] * (xf - 1) + gradY[h11] * (yf - 1);
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10),
      v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 1.4;
  };
}

function ampBilinear(data, w, h, u, v) {
  u = clamp(u, 0, w - 1.0001);
  v = clamp(v, 0, h - 1.0001);
  const xi = u | 0,
    yi = v | 0,
    fx = u - xi,
    fy = v - yi,
    i = yi * w + xi;
  return (
    (data[i] * (1 - fx) + data[i + 1] * fx) * (1 - fy) +
    (data[i + w] * (1 - fx) + data[i + w + 1] * fx) * fy
  );
}

// slope of the source (tan) per window cell
function ampSlopes({base, bw, bh, m0}) {
  const slopes = new Float32Array(bw * bh);
  for (let y = 0; y < bh; y++) {
    const up = Math.max(0, y - 1) * bw,
      down = Math.min(bh - 1, y + 1) * bw;
    for (let x = 0; x < bw; x++) {
      const row = y * bw;
      const gx = (base[row + Math.min(bw - 1, x + 1)] - base[row + Math.max(0, x - 1)]) / (2 * m0),
        gy = (base[down + x] - base[up + x]) / (2 * m0);
      slopes[row + x] = Math.sqrt(gx * gx + gy * gy);
    }
  }
  return slopes;
}

// the source between its cells: Catmull-Rom
function ampSmoothBase({n, ox, oy, mOut, gOff, base, bx0, by0, bw, bh, m0}) {
  const cubic = (p0, p1, p2, p3, t) =>
    p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
  const out = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    const v = ((oy + y + gOff) * mOut) / m0 - 0.5 - by0,
      yi = Math.floor(v),
      ty = v - yi;
    const r0 = clamp(yi - 1, 0, bh - 1) * bw,
      r1 = clamp(yi, 0, bh - 1) * bw,
      r2 = clamp(yi + 1, 0, bh - 1) * bw,
      r3 = clamp(yi + 2, 0, bh - 1) * bw;
    for (let x = 0; x < n; x++) {
      const u = ((ox + x + gOff) * mOut) / m0 - 0.5 - bx0,
        xi = Math.floor(u),
        tx = u - xi;
      const c0 = clamp(xi - 1, 0, bw - 1),
        c1 = clamp(xi, 0, bw - 1),
        c2 = clamp(xi + 1, 0, bw - 1),
        c3 = clamp(xi + 2, 0, bw - 1);
      out[y * n + x] = cubic(
        cubic(base[r0 + c0], base[r0 + c1], base[r0 + c2], base[r0 + c3], tx),
        cubic(base[r1 + c0], base[r1 + c1], base[r1 + c2], base[r1 + c3], tx),
        cubic(base[r2 + c0], base[r2 + c1], base[r2 + c2], base[r2 + c3], tx),
        cubic(base[r3 + c0], base[r3 + c1], base[r3 + c2], base[r3 + c3], tx),
        ty,
      );
    }
  }
  return out;
}

// a map raster ('calm' or 'keep') at every fine cell, 0..1; null when the map has none
function ampGuideMask(job, name) {
  const {n, ox, oy, mOut, gOff, guide} = job;
  if (!guide) return null;
  const mask = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    const v = ((oy + y + gOff) * mOut) / guide.m - 0.5 - guide.y0;
    for (let x = 0; x < n; x++) {
      const u = ((ox + x + gOff) * mOut) / guide.m - 0.5 - guide.x0;
      mask[y * n + x] = ampBilinear(guide[name], guide.w, guide.h, u, v) / 255;
    }
  }
  return mask;
}

function ampRoughen(H, job, noise, slopes) {
  const {n, ox, oy, mOut, gOff, bx0, by0, bw, bh, m0} = job;
  const longest = 3 * m0,
    octaves = [];
  for (let l = longest; l >= 2.4 * mOut && octaves.length < 8; l /= 2) octaves.push(l);
  if (!octaves.length || job.detail <= 0) return;
  const weights = octaves.map((l) => Math.pow(l / longest, 0.85));
  const calm = ampGuideMask(job, 'calm'),
    wallRoughness = ampWallRoughness(job, noise, slopes, octaves);
  for (let y = 0; y < n; y++) {
    const Y = (oy + y + gOff) * mOut,
      v = Y / m0 - 0.5 - by0;
    for (let x = 0; x < n; x++) {
      const X = (ox + x + gOff) * mOut,
        i = y * n + x,
        h = H[i];
      const s = ampBilinear(slopes, bw, bh, X / m0 - 0.5 - bx0, v),
        ridge = smooth((s - 0.18) / 0.35),
        strength = (0.075 * Math.min(s, 1.6) + 0.004) * longest;
      // rock rises out of the water softly
      const wall =
        h <= 0
          ? 0
          : smooth((s - AMP_ROCK.wallFrom) / (AMP_ROCK.wallTo - AMP_ROCK.wallFrom)) *
            Math.min(1, h / 30);
      let d = 0;
      for (let k = 0; wall < 1 && k < octaves.length; k++) {
        const value = noise(X / octaves[k] + k * 17.13, Y / octaves[k] - k * 9.71),
          r = 1 - Math.abs(value);
        d += strength * weights[k] * ((1 - ridge) * value + ridge * (r * r * 2 - 0.85));
      }
      if (wall > 0) d += (wallRoughness(X, Y, h, s) - d) * wall;
      let amp = job.detail * (calm ? 1 - calm[i] : 1);
      if (h < 0) amp *= 0.35;
      // coastlines stay where they were drawn
      amp *= clamp(Math.abs(h) / (strength * 1.6 + 1), 0.15, 1);
      H[i] = h + d * amp;
    }
  }
}

// Rain at the fine scale: droplets in cell units, so the result does not depend on metres per cell.
function ampRain(H, job, steep) {
  const {n, ox, oy, mOut, seed} = job;
  const inv = 1 / mOut,
    life = 44,
    capacity = 4,
    minCapacity = 0.01,
    erodeShare = 0.4,
    depositShare = 0.3,
    evaporation = 0.012,
    gravity = 4,
    inertia = 0.05;
  // Drops dig by the water they gather, not by the fall alone: without these limits a drop digs
  // many times more on a steep face than on a slope, and faces turn into parallel flutes. Ravines
  // there are the work of ampRavines.
  const maxFall = 0.55,
    maxSpeed = 1.6,
    rockShare = 0.15;
  const random = ampRandom(
    (Math.floor(ox * 7.31) * 73856093) ^ (Math.floor(oy * 3.17) * 19349663) ^ (seed * 83492791),
  );
  // a drop digs in the cells less than two away, most in its own
  const offsets = [],
    share = [];
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      offsets.push(j * n + i);
      share.push(1 - Math.hypot(i, j) / 2);
    }
  const total = share.reduce((a, b) => a + b, 0);
  for (let k = 0; k < share.length; k++) share[k] /= total;
  const count = Math.round(n * n * 0.32 * job.erosion);
  for (let drop = 0; drop < count; drop++) {
    let px = 1 + random() * (n - 3),
      py = 1 + random() * (n - 3),
      dirX = 0,
      dirY = 0,
      speed = 1,
      water = 1,
      sediment = 0;
    // On rock most drops would run off without a trace. The number is always drawn: otherwise one
    // more steep cell would move all later drops, and an edit would change the whole tile.
    const chance = random();
    if (chance < 0.7 && steep[(py | 0) * n + (px | 0)] > 1.1) continue;
    for (let step = 0; step < life; step++) {
      const nx = px | 0,
        ny = py | 0,
        fx = px - nx,
        fy = py - ny,
        i = ny * n + nx;
      const hNW = H[i] * inv,
        hNE = H[i + 1] * inv,
        hSW = H[i + n] * inv,
        hSE = H[i + n + 1] * inv;
      if (hNW < 0 && hNE < 0 && hSW < 0 && hSE < 0) break;
      const gx = (hNE - hNW) * (1 - fy) + (hSE - hSW) * fy,
        gy = (hSW - hNW) * (1 - fx) + (hSE - hNE) * fx;
      const h0 =
        hNW * (1 - fx) * (1 - fy) + hNE * fx * (1 - fy) + hSW * (1 - fx) * fy + hSE * fx * fy;
      const fall = gx * gx + gy * gy,
        onRock = fall > 0.36 ? smooth((Math.sqrt(fall) - 0.6) / 0.5) : 0;
      dirX = dirX * inertia - gx * (1 - inertia);
      dirY = dirY * inertia - gy * (1 - inertia);
      const len = Math.sqrt(dirX * dirX + dirY * dirY);
      if (len < 1e-9) break;
      dirX /= len;
      dirY /= len;
      px += dirX;
      py += dirY;
      if (px < 1 || py < 1 || px >= n - 2 || py >= n - 2) break;
      const mx = px | 0,
        my = py | 0,
        qx = px - mx,
        qy = py - my,
        j = my * n + mx;
      const h1 =
        (H[j] * (1 - qx) * (1 - qy) +
          H[j + 1] * qx * (1 - qy) +
          H[j + n] * (1 - qx) * qy +
          H[j + n + 1] * qx * qy) *
        inv;
      const dh = h1 - h0,
        carried = Math.min(-dh, maxFall) * Math.min(speed, maxSpeed) * water * capacity,
        limit = Math.max(carried * (1 - (1 - rockShare) * onRock), minCapacity);
      if (sediment > limit || dh > 0) {
        const amount = dh > 0 ? Math.min(dh, sediment) : (sediment - limit) * depositShare,
          metres = amount * mOut;
        sediment -= amount;
        H[i] += metres * (1 - fx) * (1 - fy);
        H[i + 1] += metres * fx * (1 - fy);
        H[i + n] += metres * (1 - fx) * fy;
        H[i + n + 1] += metres * fx * fy;
      } else {
        const amount = Math.min((limit - sediment) * erodeShare, -dh, Math.max(0, h0 - 0.3 * inv));
        const metres = amount * mOut;
        for (let k = 0; k < 9; k++) H[i + offsets[k]] -= metres * share[k];
        sediment += amount;
      }
      speed = Math.sqrt(Math.max(0, speed * speed - dh * gravity));
      water *= 1 - evaporation;
    }
  }
}

// Slopes steeper than ~42° shed material, rock stands as steep as its source; then a light
// smoothing takes the grain of single droplets away, hardly any on rock, whose crests stay sharp.
function ampScree(H, {n, mOut}, rock, steep) {
  for (let pass = 0; pass < 2; pass++)
    for (let y = 0; y < n - 1; y++)
      for (let x = 0; x < n - 1; x++) {
        const i = y * n + x,
          talus = Math.max(0.9 + rock[i], 1.3 * steep[i]) * mOut;
        for (let q = 0; q < 2; q++) {
          const j = q ? i + n : i + 1,
            d = H[i] - H[j],
            drop = d < 0 ? -d : d;
          if (drop <= talus) continue;
          const moved = (drop - talus) * (d > 0 ? 0.25 : -0.25);
          H[i] -= moved;
          H[j] += moved;
        }
      }
  const src = H.slice();
  for (let y = 1; y < n - 1; y++)
    for (let x = 1; x < n - 1; x++) {
      const i = y * n + x;
      const mean =
        (src[i - 1] + src[i + 1] + src[i - n] + src[i + n]) * 0.125 +
        (src[i - n - 1] + src[i - n + 1] + src[i + n - 1] + src[i + n + 1]) * 0.0625 +
        src[i] * 0.25;
      H[i] = src[i] + (mean - src[i]) * (0.3 - 0.25 * smooth((steep[i] - 0.5) / 0.4));
    }
}

// box mean of radius r in both directions; the border repeats
function ampBoxBlur(src, n, r) {
  const across = new Float32Array(n * n),
    out = new Float32Array(n * n),
    size = 2 * r + 1;
  for (let y = 0; y < n; y++) {
    const row = y * n;
    let sum = 0;
    for (let x = -r; x <= r; x++) sum += src[row + clamp(x, 0, n - 1)];
    for (let x = 0; x < n; x++) {
      across[row + x] = sum / size;
      sum += src[row + Math.min(n - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
    }
  }
  const sums = new Float64Array(n);
  for (let y = -r; y <= r; y++) {
    const row = clamp(y, 0, n - 1) * n;
    for (let x = 0; x < n; x++) sums[x] += across[row + x];
  }
  for (let y = 0; y < n; y++) {
    const next = Math.min(n - 1, y + r + 1) * n,
      last = Math.max(0, y - r) * n;
    for (let x = 0; x < n; x++) {
      out[y * n + x] = sums[x] / size;
      sums[x] += across[next + x] - across[last + x];
    }
  }
  return out;
}

// Keep the relief true to its source: what the tile gained or lost on average around a point is
// given back. Ravines and ridges are narrower than the averaging radius (twice 6 cells) and stay.
// Done twice, as one pass leaves too much behind beside high cliffs.
function ampHold(H, source, {n}) {
  const drift = new Float32Array(n * n),
    held = H.slice();
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < drift.length; i++) drift[i] = held[i] - source[i];
    const mean = ampBoxBlur(ampBoxBlur(drift, n, 6), n, 6);
    for (let i = 0; i < held.length; i++) held[i] -= mean[i];
  }
  // the correction never turns land into sea or sea into land
  for (let i = 0; i < H.length; i++) {
    const h = H[i];
    H[i] = h >= 0 ? Math.max(held[i], Math.min(h, 1)) : Math.min(held[i], Math.max(h, -1));
  }
}

// Highest and lowest source cell around every fine cell.
function ampExtremes(job) {
  const {n, ox, oy, mOut, gOff, base, bx0, by0, bw, bh, m0} = job;
  const high = new Float32Array(bw * bh),
    low = new Float32Array(bw * bh);
  for (let y = 0; y < bh; y++)
    for (let x = 0; x < bw; x++) {
      let hi = -Infinity,
        lo = Infinity;
      for (let j = Math.max(0, y - 1); j <= Math.min(bh - 1, y + 1); j++)
        for (let i = Math.max(0, x - 1); i <= Math.min(bw - 1, x + 1); i++) {
          const h = base[j * bw + i];
          if (h > hi) hi = h;
          if (h < lo) lo = h;
        }
      high[y * bw + x] = hi;
      low[y * bw + x] = lo;
    }
  const top = new Float32Array(n * n),
    bottom = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    const v = ((oy + y + gOff) * mOut) / m0 - 0.5 - by0;
    for (let x = 0; x < n; x++) {
      const u = ((ox + x + gOff) * mOut) / m0 - 0.5 - bx0;
      top[y * n + x] = ampBilinear(high, bw, bh, u, v);
      bottom[y * n + x] = ampBilinear(low, bw, bh, u, v);
    }
  }
  return {top, bottom};
}

// A point may leave the heights of the source around it only so far. Up to half the limit it is
// free, from there it approaches the limit softly: no plateau.
function ampLimit(H, {top, bottom}, {m0}) {
  const soft = (over, limit) => {
    const free = limit / 2,
      rest = over - free;
    return rest <= 0 ? over : free + (rest * free) / (rest + free);
  };
  for (let i = 0; i < H.length; i++) {
    const over = H[i] - top[i],
      under = bottom[i] - H[i];
    if (over > 0) H[i] = top[i] + soft(over, AMP_RISE * m0);
    else if (under > 0) H[i] = bottom[i] - soft(under, AMP_SINK * m0);
  }
}

// plots, town grounds and lakes stay at the level of the source
function ampKeepLevel(H, source, job) {
  const keep = ampGuideMask(job, 'keep');
  if (!keep) return;
  for (let i = 0; i < H.length; i++) H[i] += (source[i] - H[i]) * keep[i];
}

// For every cell near a stroke of one kind: distance to the nearest one minus its half width, and
// its level there.
function ampNearestStroke(job, kind, reach) {
  const {n, ox, oy, mOut, gOff, strokes} = job;
  const gap = new Float32Array(n * n).fill(Infinity),
    level = new Float32Array(n * n),
    half = new Float32Array(n * n);
  let found = false;
  for (let s = 0; s < strokes.length; s += AMP_STROKE) {
    if (strokes[s] !== kind) continue;
    // segment in fine cells of this tile
    const ax = strokes[s + 1] / mOut - ox - gOff,
      ay = strokes[s + 2] / mOut - oy - gOff,
      bx = strokes[s + 3] / mOut - ox - gOff,
      by = strokes[s + 4] / mOut - oy - gOff;
    const w = strokes[s + 5],
      far = (w + reach(w)) / mOut;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx) - far)),
      x1 = Math.min(n - 1, Math.floor(Math.max(ax, bx) + far)),
      y0 = Math.max(0, Math.ceil(Math.min(ay, by) - far)),
      y1 = Math.min(n - 1, Math.floor(Math.max(ay, by) + far));
    const dx = bx - ax,
      dy = by - ay,
      lengthSq = dx * dx + dy * dy || 1;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const t = clamp(((x - ax) * dx + (y - ay) * dy) / lengthSq, 0, 1),
          d = Math.hypot(x - ax - t * dx, y - ay - t * dy) * mOut - w,
          i = y * n + x;
        if (d >= gap[i]) continue;
        gap[i] = d;
        half[i] = w;
        level[i] = strokes[s + 6] + (strokes[s + 7] - strokes[s + 6]) * t;
        found = true;
      }
  }
  return found ? {gap, level, half} : null;
}

// The curve between the cells of the source swings past the edge of a cliff. Roads and rivers are
// laid on it after ampLimit, so it has to stay within the heights of the cells around.
function ampWithinExtremes(source, {top, bottom}) {
  return source.map((h, i) => Math.min(top[i], Math.max(bottom[i], h)));
}

// Roads, streets and rivers too narrow for this grid keep the level of the source, with shoulders
// into the relief.
function ampKeepStrokes(H, source, job, kind) {
  const {mOut} = job;
  const core = kind === 0 ? Math.max(3, 0.75 * mOut) : 0.75 * mOut,
    shoulder = Math.max(6, 1.5 * mOut);
  const near = ampNearestStroke(job, kind, () => core + shoulder);
  if (!near) return;
  for (let i = 0; i < H.length; i++) {
    const d = near.gap[i];
    if (d >= core + shoulder) continue;
    H[i] += (source[i] - H[i]) * (1 - smooth((d - core) / shoulder));
  }
}

// A shallow bed with level water across, for rivers at least two cells wide; banks rise into the
// relief.
function ampRiverChannel(H, job) {
  const {mOut} = job;
  const bank = (half) => Math.max(half * 0.6, 2 * mOut);
  const near = ampNearestStroke(job, 1, bank);
  if (!near) return;
  for (let i = 0; i < H.length; i++) {
    const half = near.half[i],
      d = near.gap[i];
    if (half < mOut || d >= bank(half)) continue;
    const level = near.level[i];
    if (d > 0) {
      H[i] = level + (H[i] - level) * smooth(d / bank(half));
      continue;
    }
    const depth = Math.min(2, 0.1 * half);
    // rounded bed: full depth over the middle half, zero at the water's edge
    const bed = level - depth * smooth((-d / half) * 2);
    H[i] = level > 0.3 ? Math.max(0.3, bed) : level;
  }
}

/**
 * Lowest ground beside land that stays land: from its border into a cell of the coast it falls to the
 * waterline at a share of the cell that changes from place to place, so the border does not show.
 * @param {number} along share of a map cell from the border
 * @param {number} reach where the waterline lies at the latest, a share of a cell
 */
function ampShoreFloor(along, reach) {
  const past = along - reach;
  return past < 0 ? Math.min(0.5, -8 * past) : -8 * past - 200 * past * past;
}

/** Share of a cell from the place (fx, fy) in it to the nearest neighbour of this side. */
function ampAwayFrom(sides, w, at, side, fx, fy) {
  let best = 1;
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      if (sides[at + j * w + i] !== side) continue;
      const dx = i < 0 ? fx : i > 0 ? 1 - fx : 0,
        dy = j < 0 ? fy : j > 0 ? 1 - fy : 0;
      best = Math.min(best, Math.hypot(dx, dy));
    }
  return best;
}

// The coast may move within the map cells it runs through: a cell of the map with nothing but land
// around it stays land and one with nothing but water around it stays water, at every level.
function ampKeepCoast(H, {n, ox, oy, mOut, gOff, map, seed}) {
  const {data, x0, y0, w, h, m} = map,
    noise = ampNoise(seed + 77),
    sides = new Int8Array(w * h).fill(2); // 1 land, -1 water, 0 coast
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      let land = 0;
      for (let k = 0; k < 9; k++)
        if (data[(y - 1 + Math.floor(k / 3)) * w + x - 1 + (k % 3)] > 0) land++;
      sides[y * w + x] = land === 9 ? 1 : land === 0 ? -1 : 0;
    }
  // a vertex on the border of two cells belongs to the second one, whatever the rounding
  const place = (fine) => ((fine + gOff) * mOut) / m + 1e-6;
  for (let y = 0; y < n; y++) {
    const Y = place(oy + y),
      row = clamp(Math.floor(Y) - y0, 0, h - 1) * w;
    for (let x = 0; x < n; x++) {
      const X = place(ox + x),
        i = y * n + x,
        at = row + clamp(Math.floor(X) - x0, 0, w - 1),
        side = sides[at];
      if (side === 1) H[i] = Math.max(H[i], 0.5);
      else if (side === -1) H[i] = Math.min(H[i], -0.5);
      if (side || Math.abs(H[i]) > 60) continue;
      const fx = X - Math.floor(X),
        fy = Y - Math.floor(Y),
        reach = clamp(
          0.25 + 0.3 * noise(X * 1.9, Y * 1.9) + 0.12 * noise(X * 6.1, Y * 6.1),
          0.07,
          0.45,
        );
      const toLand = ampAwayFrom(sides, w, at, 1, fx, fy),
        toWater = ampAwayFrom(sides, w, at, -1, fx, fy);
      if (toLand < 0.5 && toLand <= toWater) H[i] = Math.max(H[i], ampShoreFloor(toLand, reach));
      else if (toWater < 0.5) H[i] = Math.min(H[i], -ampShoreFloor(toWater, reach));
    }
  }
}

function ampTile(job) {
  const source = ampSmoothBase(job),
    H = source.slice();
  const noise = ampNoise(job.seed),
    slopes = ampSlopes(job);
  const steep = ampSteepness(job, slopes),
    isSteep = steep.some((slope, i) => slope > AMP_ROCK.steepFrom && source[i] > 0);
  if (isSteep && job.detail > 0) ampShiftWalls(H, job, noise, slopes);
  ampRoughen(H, job, noise, slopes);
  const rock = ampRockMask(job, slopes);
  if (job.erosion > 0) {
    if (isSteep) {
      ampRavines(H, job, noise, steep);
      ampFacets(H, job, steep);
    }
    ampRain(H, job, steep);
    ampScree(H, job, rock, steep);
  }
  if (isSteep) ampRockBeds(H, job, noise, rock);
  const extremes = ampExtremes(job);
  ampHold(H, source, job);
  ampKeepLevel(H, source, job);
  ampLimit(H, extremes, job);
  const ground = ampWithinExtremes(source, extremes);
  ampKeepStrokes(H, ground, job, 0);
  ampKeepStrokes(H, ground, job, 1);
  ampRiverChannel(H, job);
  ampKeepCoast(H, job);
  return H;
}

const AMP_TILE_PARTS = [
  ...AMP_ROCK_PARTS,
  ampRandom,
  ampNoise,
  ampBilinear,
  ampSlopes,
  ampSmoothBase,
  ampGuideMask,
  ampRoughen,
  ampRain,
  ampScree,
  ampBoxBlur,
  ampHold,
  ampExtremes,
  ampLimit,
  ampWithinExtremes,
  ampKeepLevel,
  ampShoreFloor,
  ampAwayFrom,
  ampKeepCoast,
  ampNearestStroke,
  ampKeepStrokes,
  ampRiverChannel,
  ampTile,
];
const ampWorkerSource = () =>
  [
    `const clamp = ${clamp}, smooth = ${smooth};`,
    `const AMP_STROKE = ${AMP_STROKE}, AMP_RISE = ${AMP_RISE}, AMP_SINK = ${AMP_SINK};`,
    `const AMP_ROCK = ${JSON.stringify(AMP_ROCK)};`,
    ...AMP_TILE_PARTS.map(String),
    'onmessage = (e) => { const H = ampTile(e.data); postMessage(H, [H.buffer]); };',
  ].join('\n');
