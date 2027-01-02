/* ================= Export: what stands across the edge of the exported ground ================= */
// Every kind of object has a rule for the edge, and a single object may have its own one. Only what the geometry of the
// kind supports is offered: a line and a flat area can be cut, a building cannot. Records are never changed here: what
// is cut is a copy.

/** @typedef {'keep'|'cut'|'drop'} BoundaryRule */
/** @type {Record<BoundaryRule, string>} */
const BOUNDARY_RULES = {
  keep: 'Оставить целиком',
  cut: 'Обрезать по границе',
  drop: 'Не брать',
};
/** @type {Record<string, {name: string, lists: string[], rules: BoundaryRule[], note?: string}>} */
const BOUNDARY_TYPES = {
  roads: {name: 'Дороги и мосты', lists: ['roads'], rules: ['keep', 'cut', 'drop']},
  rivers: {name: 'Реки', lists: ['rivers'], rules: ['keep', 'cut', 'drop']},
  towns: {
    ...{name: 'Поселения', lists: ['towns'], rules: ['keep', 'drop']},
    note: 'Поселение нельзя обрезать: разрезать здание нечем',
  },
  placed: {
    ...{name: 'Размещённые объекты', lists: ['placed'], rules: ['keep', 'drop']},
    note: 'Объект нельзя обрезать: у него нет плоского контура',
  },
  areas: {
    ...{name: 'Области, рощи и озёра', lists: ['zones', 'vegZones', 'lakes']},
    rules: ['keep', 'cut', 'drop'],
  },
  land: {
    ...{name: 'Участки, обрывы и каньоны', lists: ['plots', 'cliffs', 'canyons']},
    rules: ['keep', 'drop'],
    note: 'Их форма уже в рельефе, поэтому обрезать их нельзя',
  },
};
const boundaryTypeOf = (list) =>
  Object.keys(BOUNDARY_TYPES).find((id) => BOUNDARY_TYPES[id].lists.includes(list));
const isBoundaryRule = (type, rule) => !!BOUNDARY_TYPES[type]?.rules.includes(rule);

/**
 * @typedef {{shapes: {pts: number[][], holes?: number[][][]}[], edges: number[][][], isFrame: boolean}} ExportBorder in cells
 *   of the open map; `isFrame`: the side of a region, where what lies beyond has always come along
 */

/** @returns {ExportBorder} */
function makeBorder(shapes, isFrame = false) {
  const edges = shapes.flatMap(({pts, holes = []}) =>
    [pts, ...holes].flatMap((ring) => ring.map((point, k) => [point, ring[(k + 1) % ring.length]])),
  );
  return {shapes, edges, isFrame};
}
const FRAME_SLACK = 0.5; // cells: what ends at the very edge of a region does not cross it
/** The edge of the open region. */
function frameBorder() {
  const [low, high] = [-FRAME_SLACK, N + FRAME_SLACK];
  return makeBorder([{pts: [[low, low], [high, low], [high, high], [low, high]]}], true); // prettier-ignore
}
const isInBorder = ({shapes}, x, y) => shapes.some((shape) => isInArea(x, y, shape));

/* ---------- a line at the edge ---------- */

// A place on a line is a «station»: the number of the point before it and the share of the way to the next one.

const placeAtStation = (pts, station) => {
  const k = Math.min(pts.length - 2, Math.floor(station));
  return [0, 1].map((axis) => lerp(pts[k][axis], pts[k + 1][axis], station - k));
};
function stationOf(pts, place) {
  const {k, t = 0} = nearestOnLine(pts, place);
  return k + t;
}

/** Where a stretch meets the edge. @returns {number[]} shares of its length */
function edgeCrossings({edges}, [ax, ay], [bx, by]) {
  const [dx, dy] = [bx - ax, by - ay];
  const found = [];
  for (const [[px, py], [qx, qy]] of edges) {
    const [ex, ey] = [qx - px, qy - py];
    const across = dx * ey - dy * ex;
    if (!across) continue;
    const along = ((px - ax) * ey - (py - ay) * ex) / across;
    const beside = ((px - ax) * dy - (py - ay) * dx) / across;
    if (along > 0 && along < 1 && beside >= 0 && beside <= 1) found.push(along);
  }
  return found;
}

/**
 * Takes a line apart where something changes from «in» to «out».
 * @param {number[][]} pts
 * @param {(place: number[], station: number) => boolean} isIn asked in the middle of every stretch
 * @param {ExportBorder} border
 * @param {number[]} [marks] more stations where the answer may change
 * @returns {{isIn: boolean, stations: number[]}[]}
 */
function partsOfLine(pts, isIn, border, marks = []) {
  const parts = [];
  for (let k = 0; k + 1 < pts.length; k++) {
    const own = marks.filter((mark) => mark > k && mark < k + 1).map((mark) => mark - k);
    const shares = [0, ...edgeCrossings(border, pts[k], pts[k + 1]), ...own, 1];
    shares.sort((a, b) => a - b);
    for (let n = 1; n < shares.length; n++) {
      if (shares[n] - shares[n - 1] < 1e-9) continue;
      const middle = k + (shares[n] + shares[n - 1]) / 2;
      const answer = isIn(placeAtStation(pts, middle), middle);
      if (parts.at(-1)?.isIn !== answer) parts.push({isIn: answer, stations: [k + shares[n - 1]]});
      parts.at(-1).stations.push(k + shares[n]);
    }
  }
  return parts;
}
const partsAtBorder = (border, pts) =>
  partsOfLine(pts, ([x, y]) => isInBorder(border, x, y), border);
const metresOfParts = (pts, parts) =>
  parts.reduce(
    (sum, {stations}) =>
      sum + metresOfLine(stations.map((station) => placeAtStation(pts, station))),
    0,
  );

/** A copy of a line that has only some of its stretches. */
function lineOfStations(line, stations) {
  const own = withoutFields(line, 'ctrl'); // the points that a person drags belong to the whole line
  const pts = stations.map((station) => placeAtStation(line.pts, station));
  const next = {...own, pts};
  if (widthsOf(line))
    next.widths = stations.map((station) => {
      const k = Math.min(line.pts.length - 2, Math.floor(station));
      return lerp(line.widths[k], line.widths[k + 1], station - k);
    });
  if (line.falls)
    next.falls = stations
      .slice(1)
      .map((to, k) => (line.falls.includes(Math.floor((stations[k] + to) / 2)) ? k : -1))
      .filter((k) => k >= 0);
  if (line.spans) {
    next.spans = line.spans
      .map((span) => clippedSpan(line.pts, span, stations))
      .filter((span) => span !== null);
    if (!next.spans.length) delete next.spans;
  }
  return next;
}
function clippedSpan(pts, span, stations) {
  const [from, to] = stationsOfSpan(pts, span);
  const [first, last] = [Math.max(from, stations[0]), Math.min(to, stations.at(-1))];
  if (last - first < 1e-6) return null;
  if (first === from && last === to) return span;
  return {...span, pts: [first, last].map((station) => placeAtStation(pts, station))};
}
const stationsOfSpan = (pts, span) =>
  [span.pts[0], span.pts.at(-1)].map((place) => stationOf(pts, place)).sort((a, b) => a - b);

/* ---------- where an object stands ---------- */

/** All rings or lines of an object that tell where it is. */
function tracesOf(list, record) {
  if (list === 'pois') return [[[record.x, record.y]]];
  if (list === 'placed') return [placedOutline(record)];
  if (list === 'towns') {
    const parts = [...record.buildings, ...record.streets, ...record.walls].map(({pts}) => pts);
    return [...(record.outline ? [record.outline] : []), ...parts];
  }
  return [(list === 'canyons' ? record.course : record.pts) || []];
}
const OPEN_LISTS = ['roads', 'rivers', 'cliffs', 'canyons'];

/** @returns {'in'|'out'|'cross'} */
function standAtBorder(border, list, record) {
  const isLine = OPEN_LISTS.includes(list);
  let [hasIn, hasOut] = [false, false];
  for (const trace of tracesOf(list, record)) {
    const line = isLine ? trace : [...trace, trace[0]];
    const answers =
      trace.length === 1
        ? [isInBorder(border, ...trace[0])]
        : partsAtBorder(border, line).map(({isIn}) => isIn);
    hasIn ||= answers.includes(true);
    hasOut ||= answers.includes(false);
    if (hasIn && hasOut) return 'cross';
  }
  if (hasIn) return 'in';
  const isAround =
    COVERING_LISTS.includes(list) &&
    border.shapes.some(({pts}) => isInArea(...pts[0], {...record, holes: record.holes || []}));
  return isAround ? 'cross' : 'out';
}

/* ---------- a bridge at the edge ---------- */

/** @typedef {{road: object, span: object, key: string, total: number, outside: number, banks: boolean[]}} BorderBridge */
const spanKey = (road, span) => `${exportKey('roads', road)}/${textHash(JSON.stringify(span.pts))}`;

/** The bridges of a road that go over the edge. @returns {BorderBridge[]} */
function bridgesAtBorder(border, road) {
  return (road.spans || [])
    .filter(({kind}) => kind === 'bridge')
    .map((span) => {
      const parts = partsAtBorder(border, span.pts);
      const outside = metresOfParts(
        span.pts,
        parts.filter(({isIn}) => !isIn),
      );
      const banks = [span.pts[0], span.pts.at(-1)].map(([x, y]) => isInBorder(border, x, y));
      return {road, span, key: spanKey(road, span), total: metresOfLine(span.pts), outside, banks};
    })
    .filter(({outside, total}) => outside > 0.01 && outside < total - 0.01);
}
/** What each decision makes of a bridge, from its own lengths. @returns {Record<BoundaryRule, string>} */
function bridgeOutcomes({total, outside}) {
  const [all, over, left] = [total, outside, total - outside].map(metresText);
  return {
    keep: `Настил останется целым, ${all}: ${over} уйдёт за край земли`,
    cut: `Настил обрежется у края: останется ${left} из ${all}`,
    drop: `Моста не будет: в дороге останется разрыв ${all}`,
  };
}

/* ---------- the lists of an export ---------- */

/** @typedef {{rules: Record<string, BoundaryRule>, decisions: Record<string, BoundaryRule>}} BoundaryPlan */
/** @returns {BoundaryRule} */
function ruleAtBorder({rules, decisions}, list, record) {
  const type = boundaryTypeOf(list);
  const own = decisions[exportKey(list, record)];
  if (isBoundaryRule(type, own)) return own;
  return isBoundaryRule(type, rules[type]) ? rules[type] : 'keep';
}

function roadAtBorder(road, border, plan) {
  const rule = ruleAtBorder(plan, 'roads', road);
  if (rule === 'drop') return [];
  const bridges = bridgesAtBorder(border, road)
    .map((bridge) => ({
      rule: plan.decisions[bridge.key],
      range: stationsOfSpan(road.pts, bridge.span),
    }))
    .filter((bridge) => isBoundaryRule('roads', bridge.rule));
  if (rule === 'keep' && !bridges.some((bridge) => bridge.rule !== 'keep')) return [road];
  const isIn = ([x, y], station) => {
    const bridge = bridges.find(({range: [from, to]}) => station > from && station < to);
    const isInside = isInBorder(border, x, y);
    if (bridge) return bridge.rule === 'keep' || (bridge.rule === 'cut' && isInside);
    return rule === 'keep' || isInside;
  };
  const marks = bridges.flatMap(({range}) => range);
  return partsOfLine(road.pts, isIn, border, marks)
    .filter((part) => part.isIn)
    .map(({stations}) => lineOfStations(road, stations));
}
function areaAtBorder(record, border) {
  if (record.outline) return [record]; // the frame of a planned region
  const pieces = combineShapes(
    [{pts: record.pts, holes: record.holes || []}, ...border.shapes],
    ([isArea, ...grounds]) => isArea && grounds.some(Boolean),
  );
  if (!pieces) return [record]; // too complex to cut: the check says so
  return pieces.map(({pts, holes}) => {
    const own = withoutFields(record, 'holes');
    return {...own, pts, ...(holes?.length && {holes})};
  });
}
const isTooComplex = (record, border) =>
  !record.outline &&
  !combineShapes([{pts: record.pts, holes: record.holes || []}, ...border.shapes], ([isArea]) => isArea); // prettier-ignore

/** One record as it goes into the package. @returns {object[]} the record itself when nothing happens to it */
function recordAtBorder(list, record, border, plan) {
  const stand = standAtBorder(border, list, record);
  if (stand === 'out') return border.isFrame ? [record] : [];
  if (stand === 'in' || list === 'pois') return [record];
  if (list === 'roads') return roadAtBorder(record, border, plan);
  const rule = ruleAtBorder(plan, list, record);
  if (rule === 'drop') return [];
  if (rule === 'keep') return [record];
  if (list !== 'rivers') return areaAtBorder(record, border);
  return partsAtBorder(border, record.pts)
    .filter((part) => part.isIn)
    .map(({stations}) => lineOfStations(record, stations));
}
/** @param {Record<string, object[]>} lists of `exportedLists` @returns {Record<string, object[]>} */
const listsAtBorder = (lists, border, plan) =>
  Object.fromEntries(
    Object.entries(lists).map(([list, records]) => [
      list,
      records.flatMap((record) => recordAtBorder(list, record, border, plan)),
    ]),
  );
