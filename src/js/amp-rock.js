/* ================= Detail amplifier: steep rock ================= */
// What gives steep ground its form. Rain alone cuts evenly spaced flutes into it, because drops on
// a plane face run side by side and never meet. So here water is gathered first: irregular
// buttresses, then ravines along the drainage network with side gullies that join them, then plain
// facets between, then ledges of the rock beds.
//
// All of this happens on land only. Every function runs in workers too, see ampWorkerSource; the
// numbers travel as the AMP_ROCK object.

const AMP_ROCK = {
  // tiles without any slope above this have no work here, and ravines begin to show from it on
  steepFrom: 0.25,
  // slopes (tangent) between which the ground turns into rock wall
  wallFrom: 0.5,
  wallTo: 1,
  // sideways shift of the source on walls, in source cells: hides the stairs of a cliff that is one
  // cell wide
  shift: 0.5,
  shiftFrom: 1.3,
  // roughness of walls against other ground, and how much quicker its fine octaves fade: leaves
  // plain rock
  roughness: 1.5,
  fade: 0.6,
  // forms on walls steeper than tallFrom are this many times higher than wide: the grid cannot hold
  // anything flatter
  tallFrom: 1.8,
  tall: 2.2,
  // a ravine starts where it drains about head·cell^-headPower cells, e^±headSpread times more or
  // less from place to place
  head: 30000,
  headPower: 1.9,
  headSpread: 1.2,
  // depth of ravines at cells of 90 m; fades with the cell, as fine parallel ravines look like a
  // comb
  cut: 1.3,
  cutPower: 1.5,
  cutArea: 400,
  cutPasses: 3,
  // finer grids (m) get no ravines of their own: they would be too shallow to see
  cutFrom: 12,
  // sides of ravines rest at this multiple of the slope of the source
  rest: 1.15,
  restPasses: 10,
  // beds of rock: only on grids with cells below bedsBelow (m), bedCells cells thick, bedMax metres
  // at most
  bedsBelow: 40,
  bedCells: 18,
  bedMax: 220,
};

// slope of the source around every fine cell: the steepest of 3×3 source cells, so that crests
// count as steep
function ampSteepness(job, slopes) {
  const {n, ox, oy, mOut, gOff, bx0, by0, bw, bh, m0} = job;
  const around = new Float32Array(bw * bh);
  for (let y = 0; y < bh; y++)
    for (let x = 0; x < bw; x++) {
      let most = 0;
      for (let j = Math.max(0, y - 1); j <= Math.min(bh - 1, y + 1); j++)
        for (let i = Math.max(0, x - 1); i <= Math.min(bw - 1, x + 1); i++)
          most = Math.max(most, slopes[j * bw + i]);
      around[y * bw + x] = most;
    }
  const steep = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    const v = ((oy + y + gOff) * mOut) / m0 - 0.5 - by0;
    for (let x = 0; x < n; x++)
      steep[y * n + x] = ampBilinear(around, bw, bh, ((ox + x + gOff) * mOut) / m0 - 0.5 - bx0, v);
  }
  return steep;
}

// moves the heights of walls sideways by broad noise
function ampShiftWalls(H, job, noise, slopes) {
  const {n, ox, oy, mOut, gOff, bx0, by0, bw, bh, m0} = job;
  const src = H.slice(),
    calm = ampGuideMask(job, 'calm'),
    reach = (AMP_ROCK.shift * Math.min(1, job.detail) * m0) / mOut,
    size = 2.6 * m0;
  for (let y = 0; y < n; y++) {
    const Y = (oy + y + gOff) * mOut;
    for (let x = 0; x < n; x++) {
      const X = (ox + x + gOff) * mOut,
        s = ampBilinear(slopes, bw, bh, X / m0 - 0.5 - bx0, Y / m0 - 0.5 - by0);
      const i = y * n + x;
      if (s <= AMP_ROCK.shiftFrom || src[i] <= 0) continue;
      const u = X / size,
        v = Y / size,
        far = reach * smooth((s - AMP_ROCK.shiftFrom) / 0.8) * (calm ? 1 - calm[i] : 1);
      const dx = noise(u + 61.3, v - 14.9) + 0.6 * noise(u * 2.3 - 33.1, v * 2.3 + 27.7),
        dy = noise(u - 71.9, v + 38.3) + 0.6 * noise(u * 2.3 + 19.6, v * 2.3 - 52.4);
      H[i] = ampBilinear(src, n, n, x + dx * far, y + dy * far);
    }
  }
}

// how much of the slope of each source cell points east or west, 0..1
function ampEastward({base, bw, bh}) {
  const out = new Float32Array(bw * bh);
  for (let y = 0; y < bh; y++)
    for (let x = 0; x < bw; x++) {
      const row = y * bw,
        dx = base[row + Math.min(bw - 1, x + 1)] - base[row + Math.max(0, x - 1)],
        dy = base[Math.min(bh - 1, y + 1) * bw + x] - base[Math.max(0, y - 1) * bw + x];
      out[row + x] = Math.abs(dx) / (Math.sqrt(dx * dx + dy * dy) + 1e-9);
    }
  return out;
}

/**
 * Roughness of rock walls. Its noise is measured along the wall and up the wall instead of in plan,
 * where it would be drawn out into streaks down the face.
 * @returns {(X: number, Y: number, h: number, s: number) => number} metres to add at a point of slope s
 */
function ampWallRoughness(job, noise, slopes, octaves) {
  const {mOut, bx0, by0, bw, bh, m0} = job;
  const longest = octaves[0],
    weights = octaves.map((l) => Math.pow(l / longest, 0.85 * (1 + AMP_ROCK.fade)));
  // forms as wide as l and `tall` times higher; 0 where the grid is too coarse for them
  const form = (k, tall, X, Y, h, s, east) => {
    const l = octaves[k],
      fit = clamp((l * tall) / Math.max(1, s) / mOut / 2 - 1, 0, 1);
    if (fit === 0) return 0;
    const u = X / l,
      v = Y / l,
      z = h / (l * tall);
    const north = Math.sqrt(1 - east * east);
    let sum = 0;
    if (east > 0.1) sum += east * noise(v + k * 5.7 + 40.1 + tall, z - k * 3.3 + 0.35 * u);
    if (north > 0.1) sum += north * noise(u - k * 7.9 - 20.6 + tall, z + k * 4.1 + 0.35 * v);
    return fit * sum;
  };
  const eastward = ampEastward(job);
  return (X, Y, h, s) => {
    const east = ampBilinear(eastward, bw, bh, X / m0 - 0.5 - bx0, Y / m0 - 0.5 - by0);
    const tall = smooth((s - AMP_ROCK.tallFrom) / 1.4);
    let sum = 0;
    for (let k = 0; k < octaves.length; k++) {
      let value = 0;
      if (tall < 1) value += (1 - tall) * form(k, 1, X, Y, h, s, east);
      if (tall > 0) value += tall * form(k, AMP_ROCK.tall, X, Y, h, s, east);
      const r = 1 - Math.abs(value);
      sum += weights[k] * (r * r * 2 - 0.85);
    }
    // whole faces are rougher or plainer than others
    const patch = clamp(
      1.1 + 1.1 * noise(X / (1.7 * longest) + 31.7, Y / (1.7 * longest) - 12.3),
      0.35,
      1.8,
    );
    return (0.075 * Math.min(s, 3.5) + 0.004) * longest * AMP_ROCK.roughness * patch * sum;
  };
}

// cells from low to high
function ampByHeight(H, {order, level, count}) {
  let lo = Infinity,
    hi = -Infinity;
  for (let i = 0; i < H.length; i++) {
    if (H[i] < lo) lo = H[i];
    if (H[i] > hi) hi = H[i];
  }
  const scale = 65535 / (hi - lo + 1e-6);
  count.fill(0);
  for (let i = 0; i < H.length; i++) {
    level[i] = (H[i] - lo) * scale;
    count[level[i] + 1]++;
  }
  for (let k = 0; k < 65536; k++) count[k + 1] += count[k];
  for (let i = 0; i < H.length; i++) order[count[level[i]]++] = i;
}

// Where the water of every cell goes (0..7, 255 nowhere) and how many cells drain through it.
function ampDrainage(H, {n, ox, oy}, flow) {
  const {order, next, area, steps, lengths} = flow,
    left = Math.round(ox),
    top = Math.round(oy);
  // a neighbour's appeal varies by chance, or all water on a plane face would run in the eight
  // directions of the grid
  const chance = (x, y, k) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(k + 1, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1103515245);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  next.fill(255);
  area.fill(1);
  for (let y = 1; y < n - 1; y++)
    for (let x = 1; x < n - 1; x++) {
      const i = y * n + x;
      let best = 0;
      for (let k = 0; k < 8; k++) {
        const fall = (H[i] - H[i + steps[k]]) / lengths[k];
        if (fall * 1.25 <= best) continue;
        const appeal = fall * (0.75 + 0.5 * chance(left + x, top + y, k));
        if (appeal <= best) continue;
        best = appeal;
        next[i] = k;
      }
    }
  for (let q = order.length - 1; q >= 0; q--) {
    const i = order[q];
    if (next[i] < 8) area[i + steps[next[i]]] += area[i];
  }
}

// how much water a ravine needs to start (square root of cells) and how fast it cuts, for every
// cell
function ampRavineRules(H, job, noise, steep) {
  const {n, ox, oy, mOut, gOff} = job;
  const start = new Float32Array(n * n),
    power = new Float32Array(n * n),
    calm = ampGuideMask(job, 'calm');
  const head = AMP_ROCK.head / Math.pow(mOut, AMP_ROCK.headPower),
    cut = AMP_ROCK.cut * job.erosion * Math.min(1, Math.pow(mOut / 90, AMP_ROCK.cutPower)),
    size = 30 * mOut;
  for (let y = 0; y < n; y++) {
    const v = ((oy + y + gOff) * mOut) / size;
    for (let x = 0; x < n; x++) {
      const i = y * n + x,
        u = ((ox + x + gOff) * mOut) / size;
      if (H[i] <= 0 || steep[i] <= AMP_ROCK.steepFrom) continue;
      const vary = noise(u + 3.7, v - 8.2) + 0.5 * noise(u * 2.3 - 1.1, v * 2.3 + 4.4);
      start[i] = Math.sqrt(head * Math.exp(AMP_ROCK.headSpread * clamp(vary * 1.6, -1, 1)));
      power[i] = cut * smooth((steep[i] - AMP_ROCK.steepFrom) / 0.5) * (calm ? 1 - calm[i] : 1);
    }
  }
  return {start, power};
}

// Ravines along the drainage network: every cell is lowered towards the one its water goes to, the
// more so the more water it carries (stream power law, solved from the valley upwards, so that any
// strength is stable).
function ampRavines(H, job, noise, steep) {
  if (job.mOut < AMP_ROCK.cutFrom) return;
  const {n} = job,
    {start, power} = ampRavineRules(H, job, noise, steep);
  const flow = {
    order: new Int32Array(n * n),
    level: new Uint16Array(n * n),
    count: new Int32Array(65537),
    next: new Uint8Array(n * n),
    area: new Float32Array(n * n),
    steps: [-n - 1, -n, -n + 1, -1, 1, n - 1, n, n + 1],
    lengths: [Math.SQRT2, 1, Math.SQRT2, 1, 1, Math.SQRT2, 1, Math.SQRT2],
  };
  const {order, next, area, steps, lengths} = flow;
  for (let pass = 0; pass < AMP_ROCK.cutPasses; pass++) {
    ampByHeight(H, flow);
    ampDrainage(H, job, flow);
    for (let q = 0; q < order.length; q++) {
      const i = order[q],
        k = next[i];
      if (k > 7 || power[i] === 0) continue;
      const below = H[i + steps[k]],
        water = Math.sqrt(Math.min(area[i], AMP_ROCK.cutArea)) - start[i];
      if (water <= 0 || H[i] <= below) continue;
      const share = (power[i] * water) / lengths[k];
      H[i] = (H[i] + share * below) / (1 + share);
    }
  }
}

// sides of ravines slide down until they rest: plain facets between sharp crests
function ampFacets(H, {n, mOut}, steep) {
  const steps = [1, n, n + 1, n - 1],
    lengths = [1, 1, Math.SQRT2, Math.SQRT2],
    // the finest grids have no ravines of their own, only sides to tidy up
    passes = mOut < AMP_ROCK.cutFrom ? 3 : AMP_ROCK.restPasses;
  for (let pass = 0; pass < passes; pass++)
    for (let y = 1; y < n - 1; y++)
      for (let x = 1; x < n - 1; x++) {
        const i = y * n + x;
        if (H[i] <= 0) continue;
        const rest = Math.max(0.8, AMP_ROCK.rest * steep[i]) * mOut;
        for (let q = 0; q < 4; q++) {
          const j = i + steps[q],
            d = H[i] - H[j],
            over = (d < 0 ? -d : d) - rest * lengths[q];
          if (over <= 0) continue;
          const moved = d > 0 ? over * 0.2 : over * -0.2;
          H[i] -= moved;
          H[j] += moved;
        }
      }
}

// Where rock stands out: steepness of the source at every fine cell, 0 up to 29° .. 1 from 49° on.
// Coarse grids have none: ravines and crests of hundreds of metres are cut by water.
function ampRockMask(job, slopes) {
  const {n, ox, oy, mOut, gOff, bx0, by0, bw, bh, m0} = job;
  const mask = new Float32Array(n * n),
    share = smooth((AMP_ROCK.bedsBelow - mOut) / (0.6 * AMP_ROCK.bedsBelow));
  if (share <= 0) return mask;
  for (let y = 0; y < n; y++) {
    const v = ((oy + y + gOff) * mOut) / m0 - 0.5 - by0;
    for (let x = 0; x < n; x++) {
      const u = ((ox + x + gOff) * mOut) / m0 - 0.5 - bx0;
      mask[y * n + x] = share * smooth((ampBilinear(slopes, bw, bh, u, v) - 0.55) / 0.6);
    }
  }
  return mask;
}

// Beds of rock on steep ground: a hard bed stands as a step, a soft one lies back as a ledge that
// crosses the face. Beds dip, bend, thin out and differ in thickness, so they never run around a
// mountain as contour lines.
function ampRockBeds(H, job, noise, rock) {
  const {n, ox, oy, mOut, gOff} = job;
  const thickness = Math.min(AMP_ROCK.bedCells * mOut, AMP_ROCK.bedMax);
  if (thickness < 5 * mOut || job.detail <= 0) return;
  const strength = Math.min(1, job.detail);
  for (let y = 0; y < n; y++) {
    const v = ((oy + y + gOff) * mOut) / thickness;
    for (let x = 0; x < n; x++) {
      const i = y * n + x,
        h = H[i];
      if (rock[i] <= 0 || h <= 0) continue;
      const u = ((ox + x + gOff) * mOut) / thickness;
      const present = smooth(1.6 * noise(u / 4 - 3.1, v / 4 + 6.7) + 0.35);
      if (present === 0) continue;
      const uneven = noise(h / (3.7 * thickness) + 11.3, u / 40 + 4.7) * 1.3,
        bend = noise(u / 9 + 5.3, v / 9 + 1.7) * 1.6,
        crumble = noise(u / 1.6 + 8.1, v / 1.6 - 4.9) * 0.7;
      const phase = h / thickness + uneven + bend + crumble + 0.21 * u + 0.13 * v;
      const bed = Math.floor(phase),
        t = phase - bed;
      // every bed has its own share of ledge
      const ledge = 0.35 + 0.4 * Math.abs(noise(bed * 0.73 + 0.41, bed * 1.37 + 0.29));
      // height inside the bed: slow over the ledge, fast over the step
      const shaped = t < ledge ? (t / ledge) * 0.3 : 0.3 + ((t - ledge) / (1 - ledge)) * 0.7;
      // low rock at the shore stays above the water
      const dry = Math.min(1, h / (4 * mOut));
      H[i] = h + (shaped - t) * thickness * present * rock[i] * strength * dry;
    }
  }
}

const AMP_ROCK_PARTS = [
  ampSteepness,
  ampShiftWalls,
  ampEastward,
  ampWallRoughness,
  ampByHeight,
  ampDrainage,
  ampRavineRules,
  ampRavines,
  ampFacets,
  ampRockMask,
  ampRockBeds,
];
