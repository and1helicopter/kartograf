/* ================= Kinds of the grid: squares, hexagons, rings, isometric lines, lines at any angle ================= */
// Every kind but the rings is a lattice: two directions, and lines through its crossings. «Step» is the distance between
// two neighbours on a line; for hexagons it is the width of a cell. Angles are in degrees, counted against the clock from
// the east; y of the map grows to the south.

const GRID_KINDS = {
  square: 'Прямоугольная',
  hex: 'Шестиугольная',
  iso: 'Изометрическая',
  polar: 'Полярная',
  custom: 'Под углом',
};
/** The numbers of a kind, with their limits. */
const GRID_NUMBERS = {
  turn: {min: -180, max: 180, usual: 0},
  between: {min: 15, max: 165, usual: 90}, // closer directions would make needles of the cells
  rays: {min: 2, max: 72, usual: 12},
};
const HEX_SIDE = 1 / Math.sqrt(3); // of a hexagon as wide as 1

const gridAngle = (value, {min, max, usual}) =>
  typeof value === 'number' && Number.isFinite(value) ? clamp(value, min, max) : usual;
/** A number of the grid as it may be kept. @param {'turn'|'between'|'rays'} field */
const gridNumberOf = (field, value) => {
  const number = gridAngle(value, GRID_NUMBERS[field]);
  return field === 'rays' ? Math.round(number) : number;
};

const towards = (degrees) => {
  const angle = (degrees * Math.PI) / 180;
  return [Math.cos(angle), -Math.sin(angle)];
};

/** The two directions of the lattice of a kind, each 1 long. @returns {number[][]} */
function gridDirections({kind, turn, between} = mapGrid) {
  if (kind === 'hex') return [towards(0), towards(-60)];
  if (kind === 'iso') return [towards(-30), towards(30)];
  if (kind === 'custom') return [towards(turn), towards(turn + between)];
  return [
    [1, 0],
    [0, 1],
  ];
}
/** What gives the two numbers of a place in a lattice: [u, v] = [place · rows[0], place · rows[1]]. */
function latticeRows([[ax, ay], [bx, by]]) {
  const size = ax * by - ay * bx;
  return [
    [by / size, -bx / size],
    [-ay / size, ax / size],
  ];
}
const inLattice = ([row, other], [x, y]) => [x * row[0] + y * row[1], x * other[0] + y * other[1]];
const fromLattice = ([[ax, ay], [bx, by]], [u, v]) => [u * ax + v * bx, u * ay + v * by];

/** The crossing of a lattice that is nearest to a place; both are counted from a crossing, in steps. */
function latticeNodeNear(directions, place) {
  const [u, v] = inLattice(latticeRows(directions), place).map(Math.floor);
  // the nearest one is a corner of the cell around the place, or of a neighbour when the cell leans
  let best = null;
  let bestAway = Infinity;
  for (let i = u - 1; i <= u + 2; i++)
    for (let j = v - 1; j <= v + 2; j++) {
      const node = fromLattice(directions, [i, j]);
      const away = Math.hypot(node[0] - place[0], node[1] - place[1]);
      if (away >= bestAway) continue;
      best = node;
      bestAway = away;
    }
  return best;
}

/** Corners and middles of the hexagons are together a lattice of their own, with a step as long as their side. */
function hexPlaceNear(place) {
  const directions = [towards(-30), towards(-90)];
  return latticeNodeNear(
    directions,
    place.map((v) => v / HEX_SIDE),
  ).map((v) => v * HEX_SIDE);
}
/** Where the nearest ring and the nearest ray cross. */
function polarPlaceNear([x, y], rays) {
  const ring = Math.round(Math.hypot(x, y));
  const turn = (2 * Math.PI) / rays;
  const angle = Math.round(Math.atan2(y, x) / turn) * turn;
  return [ring * Math.cos(angle), ring * Math.sin(angle)];
}
/** @param {number[]} place from the origin, in steps @returns {number[]} the nearest crossing of the grid */
function gridCrossingNear(place) {
  if (mapGrid.kind === 'hex') return hexPlaceNear(place);
  if (mapGrid.kind === 'polar') return polarPlaceNear(place, mapGrid.rays);
  return latticeNodeNear(gridDirections(), place);
}
/** Whether the cells of the kind can be divided into smaller ones of the same kind. */
const hasFineLines = () => !['hex', 'polar'].includes(mapGrid.kind);

/* ---------- 2D map ---------- */

/** The part of the lattice that covers the visible map. @returns {{u: number[], v: number[]}} in pixels */
function latticeSpan({left, right, top, bottom, x, y}, rows) {
  const corners = [
    [left, top],
    [right, top],
    [left, bottom],
    [right, bottom],
  ].map(([atX, atY]) => inLattice(rows, [atX - x, atY - y]));
  const span = (k) => [
    Math.min(...corners.map((one) => one[k])),
    Math.max(...corners.map((one) => one[k])),
  ];
  return {u: span(0), v: span(1)};
}

/**
 * Lines along the directions of a lattice; the isometric kind has a third family through the same crossings.
 * @param {number} skipped every line with a number divisible by it belongs to the coarser grid
 */
function strokeLattice(frame, step, skipped, colour) {
  const pixels = step / frame.mpp;
  const directions = gridDirections();
  const {u, v} = latticeSpan(frame, latticeRows(directions));
  const isDrawn = (k) => !skipped || k % skipped !== 0;
  const line = (from, to) => {
    for (const [k, place] of [from, to].entries()) {
      const [x, y] = fromLattice(directions, place);
      ctx[k ? 'lineTo' : 'moveTo'](frame.x + x, frame.y + y);
    }
  };
  ctx.beginPath();
  for (const k of gridMarks(...u, pixels).filter(isDrawn))
    line([k * pixels, v[0]], [k * pixels, v[1]]);
  for (const k of gridMarks(...v, pixels).filter(isDrawn))
    line([u[0], k * pixels], [u[1], k * pixels]);
  if (mapGrid.kind === 'iso')
    for (const k of gridMarks(u[0] + v[0], u[1] + v[1], pixels).filter(isDrawn))
      line([k * pixels - v[0], v[0]], [k * pixels - v[1], v[1]]);
  ctx.strokeStyle = colour;
  ctx.lineWidth = 1;
  ctx.stroke();
}

/** Three sides of each hexagon: the other three belong to its neighbours. */
function strokeHexagons(frame, step) {
  const pixels = step / frame.mpp;
  const directions = gridDirections();
  const {u, v} = latticeSpan(frame, latticeRows(directions));
  const corners = [-30, 30, 90, 150].map((angle) =>
    towards(angle).map((part) => part * HEX_SIDE * pixels),
  );
  const [firstU, lastU] = gridRange(u[0] - pixels, u[1] + pixels, pixels);
  const [firstV, lastV] = gridRange(v[0] - pixels, v[1] + pixels, pixels);

  ctx.beginPath();
  for (let j = firstV; j <= lastV; j++)
    for (let i = firstU; i <= lastU; i++) {
      const [east, south] = fromLattice(directions, [i * pixels, j * pixels]);
      const [x, y] = [frame.x + east, frame.y + south];
      if (x < frame.left - pixels || x > frame.right + pixels) continue;
      if (y < frame.top - pixels || y > frame.bottom + pixels) continue;
      corners.forEach(([dx, dy], k) => ctx[k ? 'lineTo' : 'moveTo'](x + dx, y + dy));
    }
  ctx.strokeStyle = GRID_INK.major;
  ctx.lineWidth = 1;
  ctx.stroke();
}

function strokeRings(frame, step) {
  const {left, right, top, bottom, x, y, mpp} = frame;
  const pixels = step / mpp;
  const beside = [Math.max(left - x, x - right, 0), Math.max(top - y, y - bottom, 0)];
  const far = Math.hypot(
    Math.max(Math.abs(left - x), Math.abs(right - x)),
    Math.max(Math.abs(top - y), Math.abs(bottom - y)),
  );
  ctx.beginPath();
  for (const k of gridMarks(Math.hypot(...beside), far, pixels).filter(Boolean)) {
    ctx.moveTo(x + k * pixels, y);
    ctx.arc(x, y, k * pixels, 0, Math.PI * 2);
  }
  for (let k = 0; k < mapGrid.rays; k++) {
    const angle = (k * 2 * Math.PI) / mapGrid.rays;
    ctx.moveTo(x, y);
    ctx.lineTo(x + far * Math.cos(angle), y + far * Math.sin(angle));
  }
  ctx.strokeStyle = GRID_INK.major;
  ctx.lineWidth = 1;
  ctx.stroke();
}

/** The lines of a grid that is not made of squares. */
function strokeGridKind(frame, {major, minor, parts}) {
  if (mapGrid.kind === 'hex') strokeHexagons(frame, major);
  else if (mapGrid.kind === 'polar') strokeRings(frame, major);
  else {
    if (minor) strokeLattice(frame, minor, parts, GRID_INK.minor);
    strokeLattice(frame, major, 0, GRID_INK.major);
  }
}

/** A direction or its opposite, whichever goes the way of the axis; one across the axis stays. */
function orientedTo(direction, part, sign) {
  const way = direction[part] * sign;
  return way < -ACROSS ? direction.map((v) => -v) : direction;
}
const ACROSS = 1e-9; // what is left of a right angle after rounding

/**
 * Leaning lines do not stand on round coordinates, so their labels are distances from the origin along the two directions:
 * positive to the east, and to the side where y of the grid grows.
 * @returns {{axis: string, k: number, place: number[]}[]} places from the origin in steps
 */
function gridDistances(nearest, aside) {
  const isPolar = mapGrid.kind === 'polar';
  const [first, second] = isPolar ? [[1, 0], null] : gridDirections();
  const along = (axis, direction) => {
    if (!direction) return [];
    const middle = Math.round(nearest[0] * direction[0] + nearest[1] * direction[1]);
    return Array.from({length: 2 * aside + 1}, (_, k) => middle - aside + k)
      .filter((k) => k && (!isPolar || k > 0))
      .map((k) => ({axis, k, place: direction.map((part) => part * k)}));
  };
  return [
    ...along('x', orientedTo(first, 0, 1)),
    ...along('y', second && orientedTo(second, 1, mapGridNorth())),
  ];
}
/** @param {(label: object) => void} write see `writeGridLabels` */
function writeGridDistances({left, right, top, bottom, x, y, mpp}, step, write) {
  const pixels = step / mpp;
  const middle = [(left + right) / 2 - x, (top + bottom) / 2 - y].map((v) => v / pixels);
  const aside = Math.ceil(Math.hypot(right - left, bottom - top) / pixels);
  for (const {axis, k, place} of gridDistances(middle, aside)) {
    const [atX, atY] = [x + place[0] * pixels + 5, y + place[1] * pixels + 10];
    write({axis, value: k * step, atX, atY, colour: GRID_INK[`${axis}Text`]});
  }
}
