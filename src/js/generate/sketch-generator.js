/* ================= Generator by a sketch: stages that work on their own state and never on the open map ================= */
// Every stage takes the state of one run. `carveRiver` is shared with the tools of the map and reads `N`, `elev` and
// `meta.km`, so a run goes only through `isolatedRun`, which puts these back before anything else can work.
// Heights inside a run are counted from the sea level, whatever it is in the project.

const ZONE_OF_AREA = {
  ...{mountains: 'highlands', highmtn: 'highlands', hills: 'highlands', snow: 'highlands'},
  ...{plateau: 'highlands', desert: 'desert', meadow: 'temperate', forest: 'temperate'},
  ...{swamp: 'custom', lake: 'custom'},
};
const RASTER_SIDE = 512; // cells of the grid that the sketch is read on

/**
 * @typedef {object} GenRun
 * @property {object} sk the sketch as the generator reads it, see `sketchForGenerator`
 * @property {number} n cells of the side of the result
 * @property {number} Nsk cells of the grid that the sketch is drawn in
 * @property {number} S metres of the side
 * @property {number} seed
 * @property {Float32Array} H
 * @property {?Uint8Array} B
 * @property {object[]} rivers
 * @property {object[]} roads
 * @property {object[]} pois
 * @property {object[]} zones
 * @property {Map<object, string>} origins a record of the result → id of the element it comes from
 */

/** @returns {GenRun} */
function newGenRun({sk, n, Nsk, S, seed, values}) {
  const {foot = 0.55, valleys = 0.6} = values;
  // heights and feature sizes follow the map size: a 100 km continent keeps the full range, a 10 km island gets
  // hills and modest peaks
  const hs = clamp(Math.pow(S / 100000, 0.6), 0.16, 1) * (values.hMul || 1);
  const fs = clamp(Math.pow(S / 100000, 0.8), 0.1, 1);
  return {
    ...{sk, n, Nsk, S, seed, values, foot, valleys, hs, fs},
    ...{sc: n / Nsk, mpp: S / n, W: null, R: null, H: null, B: null},
    ...{rivers: [], roads: [], pois: [], zones: [], riverLabels: [], gorges: new Map()},
    origins: new Map(),
  };
}
const runPoints = (run, pts) => pts.map(([x, y]) => [x * run.sc, y * run.sc]);
const heightIn = ({H, n}, x, y) =>
  H[clamp(Math.round(y), 0, n - 1) * n + clamp(Math.round(x), 0, n - 1)];
const gorgeNoise = ({seed}) => gradNoise(seed * 31 + 7);

/** What the sketch says about every place: the base of the relief and of the biomes. */
function* genClasses(run) {
  if (run.W) return;
  const {sk, Nsk, S, seed, n, hs, fs, foot} = run;
  const w = RASTER_SIDE;
  const read = {...sk, opt: {...sk.opt, rough: run.values.rough, foot}};
  const R = sketchRaster(read, Nsk, w, seed, S);
  run.R = R;
  yield 'Эскиз прочитан';
  run.W = yield* worldFromClasses(R.cls, w, w, {
    n,
    S,
    seed,
    margin: 0,
    hScale: hs,
    fScale: fs,
    mtnBlur: 5 + Math.round(4 * foot),
    footAmp: 0.6 + 0.9 * foot,
    crest: 1,
    noErosion: true,
    fields: {
      hills: boxMeanWH(R.hills, w, w, 2),
      mtnAmp: boxMeanWH(R.amp, w, w, 4),
      swamp: boxMeanWH(R.swamp, w, w, 1),
      meadow: boxMeanWH(R.meadow, w, w, 1),
      foot: boxMeanWH(R.foot, w, w, 2),
      plat: boxMeanWH(R.plat, w, w, 2),
    },
  });
}

/** The picture gives the envelope; the rivers then grow the real relief inside it. */
function* genRelief(run) {
  yield* genClasses(run);
  const {sk, n, seed, W, foot, valleys, Nsk, sc, hs} = run;
  // drawn valleys, rivers and gorges steer the network: the ground along them goes down and erodes easier
  const relLines = [];
  for (const l of sk.lines) {
    if (l.pts.length < 2) continue;
    const pts = runPoints(run, l.pts);
    if (l.kind === 'valley') {
      const hw = Math.max(1.5, ((l.w || Nsk * 0.05) * sc) / 2);
      relLines.push({pts, hw, floor: hw * 0.3, depth: 0.5 + 0.4 * valleys});
    } else if (l.kind === 'river')
      relLines.push({pts, hw: Math.max(2, n * 0.012), floor: 0, depth: 0.3});
    else if (l.kind === 'gorge')
      relLines.push({pts, hw: Math.max(1.5, (l.w || Nsk * 0.012) * sc), floor: 0, depth: 0.3});
  }
  const H = yield* evolveRelief(W.H, n, W.mpp, {
    seed,
    resist: W.P.plat,
    sMass: 0.2 - 0.13 * foot,
    kW: 12 + 34 * valleys,
    lines: relLines,
  });
  // the relief is capped at the editor's height limit (9 km) after the river pass
  for (let i = 0; i < H.length; i++) H[i] = clamp(H[i], -H_MAX, H_MAX);
  run.H = H;
  // gorges last, cut into the finished relief so their walls stay steep
  const gn = gorgeNoise(run);
  for (const l of sk.lines) {
    if (l.kind !== 'gorge' || l.pts.length < 2) continue;
    const hw = Math.max(1.2, ((l.w || Nsk * 0.012) * sc) / 2);
    const floorAt = (h, lo) =>
      Math.max(
        h - Math.max(50 * hs, 0.55 * Math.max(0, h - 0.5 * Math.max(0, lo))),
        Math.min(h, 2),
      );
    run.gorges.set(
      l,
      carveTrench(H, n, runPoints(run, l.pts), {
        hw,
        fw: hw * 0.22,
        jag: 0.45,
        gn,
        floorAt,
        profile: (u) => stepProfile(u, 1),
      }),
    );
  }
  yield 'Рельеф';
}

const DROPS_PER_CELL = 0.5; // of rain at the full strength
/** Rain over the finished relief: gullies and screes. May stand in a recipe several times. */
function* genErosion(run, {strength = 0.5}) {
  const {H, n, mpp, seed} = run;
  const total = Math.round(n * n * DROPS_PER_CELL * strength);
  const rnd = seeded(seed * 53 + 11);
  for (let done = 0; done < total; done += 20000) {
    erodeCore(H, n, mpp, Math.min(20000, total - done), null, rnd, {depth: 0.5, life: 48});
    yield {text: 'Эрозия', share: Math.min(1, (done + 20000) / total)};
  }
}

/** Softens the whole relief a little. */
function* genSoften(run, {strength = 0.5}) {
  const {H, n} = run;
  const passes = Math.max(1, Math.round(strength * 6));
  for (let pass = 0; pass < passes; pass++) {
    const mean = boxMeanWH(H, n, n, 1);
    for (let i = 0; i < H.length; i++) H[i] += (mean[i] - H[i]) * 0.5;
    yield {text: 'Сглаживание', share: (pass + 1) / passes};
  }
}

/* ---------- rivers ---------- */

/** Distance from lines on a grid of at most 1024 cells. */
function lineDistances(n, lines) {
  const Fm = n > 1024 ? n / 1024 : 1;
  const mm = n / Fm;
  const mask = new Uint8Array(mm * mm);
  const cell = (v) => clamp(Math.floor(v / Fm), 0, mm - 1);
  for (const pts of lines)
    for (let k = 0; k < pts.length - 1; k++) {
      const [[ax, ay], [bx, by]] = [pts[k], pts[k + 1]];
      const L = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / Fm));
      for (let t = 0; t <= L; t++)
        mask[cell(ay + ((by - ay) * t) / L) * mm + cell(ax + ((bx - ax) * t) / L)] = 1;
    }
  const d = distanceField(mask, mm);
  return (x, y) => d[cell(y) * mm + cell(x)] * Fm;
}

/** The lines that ask for a river: rivers themselves, valleys and gorges with water at the bottom. */
function drawnRivers(run) {
  const {sk, n, S, Nsk, sc} = run;
  const lines = [];
  for (const l of sk.lines) {
    if (l.pts.length < 2) continue;
    const pts = runPoints(run, l.pts);
    const common = {id: l.id, isExact: l.follow === 'exact'};
    if (l.kind === 'river')
      lines.push({
        ...common,
        pts,
        w: l.w,
        snap: Math.max(2, n * 0.012),
        label: l.label,
        drawn: true,
      });
    if (l.kind === 'valley' && l.river !== false)
      lines.push({
        ...common,
        pts,
        w: l.rw || Math.round(clamp(S / 600, 10, 300)),
        snap: Math.max(1.5, ((l.w || Nsk * 0.05) * sc) / 2) * 0.9,
      });
    if (l.kind === 'gorge' && l.river !== false)
      lines.push({
        ...common,
        pts: run.gorges.get(l) || pts,
        w: l.rw || Math.round(clamp(S / 900, 6, 160)),
      });
  }
  return lines;
}

/** Puts a bed into the ground of the run with the tool of the map; `isolatedRun` takes the globals back. */
function carveInRun(run, river) {
  N = run.n;
  elev = run.H;
  meta.km = run.S / 1000;
  carveRiver(river);
}

function nameRiver(run, river, label) {
  river.name = label;
  const [x, y] = river.pts[river.pts.length >> 1];
  run.riverLabels.push({name: label, x, y});
}

/** A drawn river that the network already follows names those reaches and sets their width. */
function adoptReaches(run, line, {net, pts, reach}) {
  const near = lineDistances(run.n, [pts]);
  // the trunk is what drains the most along the line; side streams in the same valley stay as they are
  const reaches = net.filter(
    (rv) => rv.pts.filter(([x, y]) => near(x, y) <= reach).length >= 0.6 * rv.pts.length,
  );
  const Amax = reaches.reduce((a, rv) => Math.max(a, rv.km2), 1);
  let best = null;
  for (const rv of reaches) {
    if (rv.km2 < 0.2 * Amax) continue;
    if (line.drawn && line.w) {
      const w = Math.round(line.w * Math.sqrt(rv.km2 / Amax));
      if (w > rv.width) Object.assign(rv, {width: w, kind: riverKind(w, rv.slope, rv.km2, 0)});
    }
    if (line.label) rv.name = line.label;
    run.origins.set(rv, line.id);
    if (!best || rv.pts.length > best.pts.length) best = rv;
  }
  if (line.label && best) nameRiver(run, best, line.label);
}

/** One drawn elsewhere is kept as drawn, moved onto the nearest valley floor. */
function keepDrawnRiver(run, line, given) {
  const {n, H, S, mpp, seed, rivers} = run;
  const at = (x, y) => heightIn(run, x, y);
  let pts = given;
  if (at(...pts[0]) < at(...pts[pts.length - 1])) pts.reverse();
  const width = line.w || Math.round(clamp(S / 800, 8, 220));
  if (!line.isExact) {
    // a stroke drawn on past the coast stops at the shore
    while (pts.length > 2 && at(...pts[pts.length - 1]) < 0 && at(...pts[pts.length - 2]) < 0)
      pts.pop();
    // a river that stops just short of the sea runs on to it
    const [ax, ay] = pts[pts.length - 2],
      [bx, by] = pts[pts.length - 1],
      len = Math.hypot(bx - ax, by - ay) || 1;
    if (at(bx, by) >= 0) {
      let x = bx,
        y = by;
      for (let q = 0; q < 30; q++) {
        x += ((bx - ax) / len) * 1.5;
        y += ((by - ay) / len) * 1.5;
        if (x < 0 || y < 0 || x >= n || y >= n) break;
        pts.push([x, y]);
        if (at(x, y) < 0) break;
      }
    }
    // a ruler-straight stroke gets the bends of a real river first, then meanders where the ground is flat
    pts = wigglePath(pts, Math.max(24, n * 0.04), seed * 7 + rivers.length);
    const length = polyLength(pts) * mpp;
    const fall = length > 0 ? Math.abs(at(...pts[0]) - at(...pts[pts.length - 1])) / length : 0;
    if (fall < 0.004)
      pts = meanderize(chaikin(pts, 2), H, n, width / mpp, width, seed * 7 + rivers.length);
  }
  // where the relief has no valley for it, it cuts its own: a gorge through a ridge in its way, never flowing uphill
  const hw = Math.max(1.5, width / mpp + 2.5);
  const floorAt = (h) => h - Math.min(8, 0.3 * Math.max(0, h));
  const bed = carveTrench(H, n, pts, {
    hw: hw * 2.2,
    fw: hw * 0.5,
    jag: line.isExact ? 0 : 0.2,
    gn: gorgeNoise(run),
    floorAt,
    profile: (u) => Math.pow(smooth(u), 0.8),
  });
  const river = {
    pts: line.isExact ? thinPts(pts, 0.5) : thinPts(chaikin(bed, 1), 1.5),
    width,
    kind: 'river',
  };
  if (line.label) nameRiver(run, river, line.label);
  run.origins.set(river, line.id);
  carveInRun(run, river);
  rivers.push(river);
}

/** The network the relief itself drains through: springs on the heights, tributaries, rivers to the lakes and the sea. */
function* genRivers(run, {density = 0.5}) {
  yield 'Реки';
  const {H, n, mpp, seed} = run;
  const net = riverNetwork(H, n, mpp, {dens: density, seed});
  const netDist = net.length
    ? lineDistances(
        n,
        net.map((r) => r.pts),
      )
    : () => Infinity;
  for (const line of drawnRivers(run)) {
    const pts =
      line.snap && !line.isExact
        ? snapToValley(H, n, line.pts.slice(), line.snap)
        : line.pts.slice();
    const reach = Math.max(3, (line.snap || 4) * 1.2);
    const samples = denseLine(pts, 2);
    const cover = samples.filter(([x, y]) => netDist(x, y) <= reach).length / samples.length;
    if (cover >= 0.6 && !line.isExact) adoptReaches(run, line, {net, pts, reach});
    else keepDrawnRiver(run, line, pts);
  }
  for (const river of net) {
    carveInRun(run, river);
    run.rivers.push(river);
  }
  yield 'Русла врезаны';
}

/* ---------- biomes, places, roads, areas ---------- */

/** Ice and alpine meadows by height; flat valley floors in the mountains are meadows — the places for villages. */
function heightBiomes({H, W, n, mpp}, B) {
  let hMax = 1;
  for (let i = 0; i < n * n; i++) if (H[i] > hMax) hMax = H[i];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = y * n + x,
        h = H[i];
      if (h < 0) continue;
      const sn = W.P.snow[i],
        mt = W.P.mtn[i];
      if (sn > 0.15 && h > hMax * 0.6) {
        B[i] = 1;
        continue;
      }
      if ((sn > 0.15 && h > hMax * 0.45) || (mt > 0.5 && h > hMax * 0.62)) {
        B[i] = 12;
        continue;
      }
      if (mt > 0.25 && x > 0 && y > 0 && x < n - 1 && y < n - 1 && B[i] !== 8 && B[i] !== 6) {
        const gx = (H[i + 1] - H[i - 1]) / (2 * mpp),
          gy = (H[i + n] - H[i - n]) / (2 * mpp);
        if (gx * gx + gy * gy < 0.012) B[i] = 13;
      }
    }
}
function* genBiomes(run) {
  yield* genClasses(run);
  yield 'Биомы';
  const {n, rivers} = run;
  const W = {...run.W, H: run.H};
  const B = biomesFromClasses(W, 2);
  greenRiverBanks(
    B,
    n,
    rivers.filter((r) => r.kind !== 'stream'),
  );
  heightBiomes({...run, W}, B);
  // swamps and meadows from the sketch, with the same ragged edges as on the map of points
  for (let i = 0; i < n * n; i++) {
    if (W.H[i] < 0 || B[i] === 1 || B[i] === 12) continue;
    if (W.P.swamp[i] > 0.5) B[i] = 11;
    else if ((W.P.meadow[i] > 0.5 || W.P.plat[i] > 0.6) && B[i] !== 8) B[i] = 13;
  }
  run.B = B;
}

/** The nearest dry cell, or the place itself when there is none. */
function snapToLand(run, x, y, reach) {
  const {n} = run;
  if (heightIn(run, x, y) >= 0) return [x, y];
  for (let r = 1; r <= reach; r++)
    for (let q = 0; q < 16; q++) {
      const turn = (q / 16) * Math.PI * 2;
      const [px, py] = [x + Math.cos(turn) * r, y + Math.sin(turn) * r];
      if (px >= 0 && py >= 0 && px < n && py < n && heightIn(run, px, py) >= 0) return [px, py];
    }
  return [x, y];
}
function peakNear({H, n}, x, y, reach) {
  let best = {x, y, h: -Infinity};
  for (
    let py = Math.max(0, Math.floor(y - reach));
    py <= Math.min(n - 1, Math.ceil(y + reach));
    py++
  )
    for (
      let px = Math.max(0, Math.floor(x - reach));
      px <= Math.min(n - 1, Math.ceil(x + reach));
      px++
    ) {
      const h = H[py * n + px];
      if (h > best.h) best = {x: px + 0.5, y: py + 0.5, h};
    }
  return [best.x, best.y];
}
function* genPlaces(run) {
  yield 'Места';
  const {sk, sc, pois, origins} = run;
  const count = {};
  const put = (place, id) => {
    place.x = +place.x.toFixed(2);
    place.y = +place.y.toFixed(2);
    pois.push(place);
    if (id) origins.set(place, id);
  };
  for (const label of run.riverLabels) put({type: 'label', ...label});
  for (const m of sk.marks) {
    if (skIsArea(m.kind)) continue;
    const [x, y] = [m.x * sc, m.y * sc];
    if (m.kind === 'text') {
      put({type: 'label', name: m.label || tr('Подпись'), x, y}, m.id);
      continue;
    }
    let spot = [x, y];
    if (m.follow !== 'exact')
      spot = m.kind === 'peak' ? peakNear(run, x, y, 14 * sc) : snapToLand(run, x, y, 30);
    count[m.kind] = (count[m.kind] || 0) + 1;
    const name = m.label || `${tr(skKind(m.kind).name)} ${count[m.kind]}`;
    put({type: m.kind, name, x: spot[0], y: spot[1], ...(POI_DEFAULTS[m.kind] || {})}, m.id);
  }
}
function* genRoads(run) {
  yield 'Дороги';
  for (const l of run.sk.lines) {
    if (l.kind !== 'road' || l.pts.length < 2) continue;
    const pts = runPoints(run, l.pts).map(([x, y]) => [+x.toFixed(2), +y.toFixed(2)]);
    const road = {pts, width: 6, ...(l.label && {name: l.label})};
    run.roads.push(road);
    run.origins.set(road, l.id);
  }
}
/** A labelled area or ridge becomes an area of the map whose outline follows what was actually painted. */
function* genZones(run) {
  yield* genClasses(run);
  yield 'Области';
  const {n, R, zones, origins} = run;
  const w = RASTER_SIDE;
  const [kw, n2] = [n / w, w + 2];
  for (const {m, l, mask} of R.masks) {
    const framed = new Float32Array(n2 * n2);
    for (let y = 0; y < w; y++)
      for (let x = 0; x < w; x++) framed[(y + 1) * n2 + x + 1] = mask[y * w + x];
    const loops = contourLines(boxMeanWH(framed, n2, n2, 1), n2, 0.5, () => true)
      .filter((loop) => loop.length > 8)
      .sort((a, b) => b.length - a.length);
    if (!loops.length) continue;
    const pts = thinPts(
      loops[0].map(([x, y]) => [(x - 0.5) * kw, (y - 0.5) * kw]),
      3,
    ).map(([x, y]) => [+clamp(x, 0, n).toFixed(2), +clamp(y, 0, n).toFixed(2)]);
    if (pts.length < 4) continue;
    const zone = {
      type: l ? 'highlands' : ZONE_OF_AREA[m.kind] || 'custom',
      name: (l || m).label,
      pts,
    };
    zones.push(zone);
    origins.set(zone, (l || m).id);
  }
}
