// All plan coordinates are in document pixels. Dimensions and setbacks are in metres.
const townDefaults = {radius: 210, density: 78, angle: -18, layout: 'old', walls: true};

function townBounds(pts) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return {x0, y0, x1, y1, x: (x0 + x1) / 2, y: (y0 + y1) / 2, span: Math.max(x1 - x0, y1 - y0)};
}

function townOutline(x, y, o) {
  const rnd = seeded(o.seed);
  return Array.from({length: 16}, (_, j) => {
    const a = (j * Math.PI) / 8,
      r = (o.radius * (0.89 + 0.11 * rnd())) / mppNow();
    return [x + r * Math.cos(a), y + 0.86 * r * Math.sin(a)];
  });
}

/** @param {?Float32Array} [levels] water of the lakes that count, see `lakeLevels`; null: there are none */
function dryGround(x, y, levels = lakeLvl) {
  if (x < 0 || y < 0 || x >= N || y >= N) return false;
  const i = Math.floor(y) * N + Math.floor(x);
  return elev[i] > seaLevel() && !(levels && levels[i] > elev[i]);
}

function nearbySegments(lines, box, mpp) {
  const segments = [];
  for (const l of lines) {
    const pad = (widestOf(l) / 2 + 10) / mpp;
    for (let k = 1; k < l.pts.length; k++) {
      const a = l.pts[k - 1],
        b = l.pts[k];
      if (
        Math.min(a[0], b[0]) > box.x1 + pad ||
        Math.max(a[0], b[0]) < box.x0 - pad ||
        Math.min(a[1], b[1]) > box.y1 + pad ||
        Math.max(a[1], b[1]) < box.y0 - pad
      )
        continue;
      segments.push([...a, ...b, Math.max(widthAt(l, k - 1), widthAt(l, k)) / 2]);
    }
  }
  const near = (x, y, gap) =>
    segments.some(([ax, ay, bx, by, w]) => distToSeg(x, y, ax, ay, bx, by) * mpp < gap + w);
  near.segments = segments;
  return near;
}

// A perturbed street lattice keeps neighbouring blocks connected. Bilinear subdivision
// keeps individual lots inside their own block even along skewed streets.
/**
 * @param {number[][]} outline @param {string} name @param {object} options
 * @param {{kept?: object, isWanted?: (pts: number[][]) => boolean}} [room] `kept`: buildings, streets and walls that stay and
 *   that the plan goes round; `isWanted`: whether a new part may stand there
 */
function planTown(outline, name, options, {kept = null, isWanted = () => true} = {}) {
  const box = townBounds(outline),
    mpp = mppNow(),
    size = box.span * mpp;
  if (size > 2000 || outline.length > 512)
    return {error: 'Слишком большой контур. Выберите квартал до 2 км и 512 вершин.'};
  const village = options.layout === 'village',
    regular = options.layout === 'grid',
    radial = options.layout === 'radial',
    linear = options.layout === 'linear';
  const rnd = seeded(options.seed + 29),
    angle = (options.angle * Math.PI) / 180;
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const t = {
    source: 'kartograf',
    name,
    options: {...options},
    outline: outline.map((p) => p.slice()),
    x: box.x,
    y: box.y,
    buildings: kept ? [...kept.buildings] : [],
    streets: kept ? [...kept.streets] : [],
    walls: kept ? [...kept.walls] : [],
    population: kept
      ? kept.buildings.reduce(
          (sum, {kind, storeys}) => sum + (kind === 'house' ? storeys * 4 : 0),
          0,
        )
      : 0,
  };
  const keptStreets = new Set(t.streets);
  const {isFree} = kept ? roomAroundKept(kept) : {isFree: () => true};
  const wet = nearbySegments(rivers, box, mpp),
    busy = nearbySegments(roads, box, mpp);
  const inside = ([x, y], gap = 0) =>
    pointInPoly(x, y, outline) && (!gap || distToPolyEdge(x, y, outline) * mpp >= gap);
  const dry = ([x, y], pad = 2) => dryGround(x, y) && !wet(x, y, pad);
  const between = (a, b, f) => [lerp(a[0], b[0], f), lerp(a[1], b[1], f)];
  const clear = (a, b, pad) => {
    const n = Math.max(1, Math.ceil((Math.hypot(a[0] - b[0], a[1] - b[1]) * mpp) / 3));
    for (let k = 0; k <= n; k++) if (!dry(between(a, b, k / n), pad)) return false;
    return true;
  };
  const pitch = Math.max(village ? 58 : 46, size / 19),
    limit = Math.ceil((size * 0.72) / pitch) + 1;
  const nodes = new Map();
  function node(i, j) {
    const key = i + ',' + j;
    if (!nodes.has(key)) {
      const jitter = () => (regular ? 0 : (rnd() - 0.5) * (radial || linear ? 0.12 : 0.32));
      // a square ring of the lattice becomes a circle: its streets run round the centre and away from it
      const round = radial && (i || j) ? Math.max(Math.abs(i), Math.abs(j)) / Math.hypot(i, j) : 1;
      const u = ((i * round + jitter()) * pitch) / mpp,
        v = ((j * round + jitter()) * pitch) / mpp;
      nodes.set(key, [box.x + c * u - s * v, box.y + s * u + c * v]);
    }
    return nodes.get(key);
  }
  // Clip roads to the parcel, including re-entrant corners on hand-drawn plots.
  const gates = [];
  function street(a, b, main) {
    const width = main ? 7 : 3.6,
      cuts = [0, 1],
      dx = b[0] - a[0],
      dy = b[1] - a[1];
    for (let j = 0; j < outline.length; j++) {
      const p = outline[j],
        q = outline[(j + 1) % outline.length],
        ex = q[0] - p[0],
        ey = q[1] - p[1],
        det = dx * ey - dy * ex;
      if (Math.abs(det) < 1e-12) continue;
      const x = p[0] - a[0],
        y = p[1] - a[1],
        f = (x * ey - y * ex) / det,
        g = (x * dy - y * dx) / det;
      if (f > 0 && f < 1 && g >= 0 && g <= 1) cuts.push(f);
    }
    cuts.sort((a, b) => a - b);
    for (let k = 1; k < cuts.length; k++) {
      const l = cuts[k - 1],
        r = cuts[k];
      if (!inside(between(a, b, (l + r) / 2)) || (r - l) * Math.hypot(dx, dy) * mpp < 3) continue;
      const p = between(a, b, l),
        q = between(a, b, r);
      const bridge = !clear(p, q, width / 2);
      const crosses = () =>
        wet.segments.some(([ax, ay, bx, by, w]) => {
          const tangent = Math.hypot(bx - ax, by - ay);
          return (
            Math.abs(dx * (by - ay) - dy * (bx - ax)) > 0.52 * Math.hypot(dx, dy) * tangent &&
            Math.min(
              distToSeg(...p, ax, ay, bx, by),
              distToSeg(...q, ax, ay, bx, by),
              distToSeg(ax, ay, ...p, ...q),
              distToSeg(bx, by, ...p, ...q),
            ) *
              mpp <
              w + width
          );
        });
      if (
        bridge &&
        (!main ||
          !crosses() ||
          !dryGround(...p) ||
          !dryGround(...q) ||
          !dryGround(...between(p, q, 0.5)))
      )
        continue;
      if (!isWanted([p, q]) || !isFree([p, q], true)) continue;
      t.streets.push({pts: [p, q], width, rank: main ? 1 : 2, bridge});
      if (main) {
        if (l > 0) gates.push(p);
        if (r < 1) gates.push(q);
      }
    }
  }
  let distance = Infinity;
  // a linear settlement is one street with houses on both sides
  const rowsFrom = linear ? -1 : -limit,
    rowsTo = linear ? 1 : limit;
  for (let i = -limit; i < limit; i++)
    for (let j = rowsFrom; j < rowsTo; j++) {
      const a = node(i, j),
        b = node(i + 1, j),
        d = node(i, j + 1),
        e = node(i + 1, j + 1);
      street(a, b, j === 0);
      if (!linear || i % 3 === 0) street(a, d, i === 0 && !linear);
      const lot = (u, v) => between(between(a, b, u), between(d, e, u), v);
      const landmark = i === 0 && j === 0;
      const cols = landmark ? 1 : village ? 2 : 3,
        rows = landmark ? 1 : 2;
      for (let col = 0; col < cols; col++)
        for (let row = 0; row < rows; row++) {
          if (!landmark && rnd() * 100 > options.density * (village ? 0.67 : 1)) continue;
          const u = (col + 0.5) / cols,
            v = (row + 0.5) / rows;
          const du = (0.25 + rnd() * 0.15) / cols,
            dv = (0.22 + rnd() * 0.15) / rows;
          const pts = [
            lot(Math.max(0.14, u - du), Math.max(0.14, v - dv)),
            lot(Math.min(0.86, u + du), Math.max(0.14, v - dv)),
            lot(Math.min(0.86, u + du), Math.min(0.86, v + dv)),
            lot(Math.max(0.14, u - du), Math.min(0.86, v + dv)),
          ];
          const mid = lot(u, v);
          if (!inside(mid) || !dry(mid) || busy(...mid, 5)) continue;
          if (!isWanted(pts) || !isFree(pts)) continue;
          if (
            pts.some(
              (p, k) =>
                !inside(p, options.walls ? 7 : 2) ||
                busy(...p, 2) ||
                !clear(p, pts[(k + 1) % 4], 2),
            )
          )
            continue;
          const heights = pts.map(([x, y]) => sampleCubic(elev, N, x - 0.5, y - 0.5));
          if (Math.max(...heights) - Math.min(...heights) > 5) continue;
          const storeys = landmark ? 4 : village ? 1 : 1 + Math.floor(3 * rnd());
          t.buildings.push({
            pts,
            kind: landmark ? 'landmark' : 'house',
            storeys,
            h: storeys * 3.2 + 2,
            roof: landmark ? 'dome' : village ? 'thatch-round' : rnd() < 0.7 ? 'gable' : 'hip',
            material: village ? 'wood' : 'stone',
          });
          if (!landmark) t.population += storeys * 4;
          const dist = Math.hypot(mid[0] - box.x, mid[1] - box.y);
          if (dist < distance) {
            [t.x, t.y] = mid;
            distance = dist;
          }
        }
    }
  // A crossing needs a landing on each bank. Prune dangling spans in a chain.
  const connections = new Map();
  const key = (p) => p.map((v) => v.toFixed(6)).join(',');
  for (const st of t.streets)
    for (const p of st.pts) connections.set(key(p), (connections.get(key(p)) || 0) + 1);
  let removed;
  do {
    removed = false;
    t.streets = t.streets.filter((st) => {
      if (!st.bridge || keptStreets.has(st) || st.pts.every((p) => connections.get(key(p)) > 1))
        return true;
      for (const p of st.pts) connections.set(key(p), connections.get(key(p)) - 1);
      removed = true;
      return false;
    });
  } while (removed);
  if (!t.buildings.length)
    return {error: 'Нет места для домов. Выберите сухой пологий участок или выровняйте площадку.'};
  if (options.walls) {
    // Split at gates and water. Join contiguous spans so towers only mark real corners.
    let span = null;
    for (let j = 0; j < outline.length; j++) {
      const a = outline[j],
        b = outline[(j + 1) % outline.length];
      const n = Math.ceil((Math.hypot(b[0] - a[0], b[1] - a[1]) * mpp) / 4);
      for (let k = 0; k < n; k++) {
        const p = between(a, b, k / n),
          q = between(a, b, (k + 1) / n);
        if (
          !dry(p) ||
          !dry(q) ||
          busy(...p, 3) ||
          !isWanted([p, q]) ||
          !isFree([p, q], true) ||
          gates.some((g) => distToSeg(...g, ...p, ...q) * mpp < 6)
        ) {
          span = null;
          continue;
        }
        if (!span) {
          span = {pts: [p], closed: false, thick: 2.5, square: regular, towers: [[...p, 1]]};
          t.walls.push(span);
        }
        if (k === 0 || span.pts.length === 1) span.pts.push(q);
        else span.pts[span.pts.length - 1] = q;
        const last = span.towers.at(-1);
        if (
          (k === n - 1 || Math.hypot(q[0] - last[0], q[1] - last[1]) * mpp > 54) &&
          Math.hypot(q[0] - last[0], q[1] - last[1]) * mpp > 10
        )
          span.towers.push([...q, 1]);
      }
    }
  }
  return t;
}
