/* ================= Roads: how a line is led — by hand, as a curve, over the relief with a limit of the grade ================= */
const ROAD_WAYS = {hand: 'От руки', curve: 'Плавно', route: 'По рельефу'};
const ROAD_WAY_HINTS = {
  hand: 'Щелчки ставят точки, между ними прямые. Можно вести мышью. Двойной щелчок или Enter — закончить.',
  curve:
    'Щелчки ставят точки, дорога проходит через них плавно. Двойной щелчок или Enter — закончить.',
  route:
    'Поставьте начало и конец, при желании точки между ними, и закончите двойным щелчком или Enter. Дорога сама найдёт путь с уклоном не больше заданного и обойдёт воду, где сможет.',
};
const ROAD_PRESETS = {
  path: {name: 'Тропа', values: {roadW: 2, roadSurface: 'earth', roadLanes: 1, roadMarked: false}},
  country: {
    name: 'Просёлок',
    values: {roadW: 5, roadSurface: 'gravel', roadLanes: 1, roadMarked: false},
  },
  street: {
    name: 'Улица',
    values: {roadW: 7, roadSurface: 'cobbles', roadLanes: 2, roadMarked: false},
  },
  highway: {
    name: 'Шоссе',
    values: {roadW: 9, roadSurface: 'asphalt', roadLanes: 2, roadMarked: true},
  },
};
const roadPresetInHand = () =>
  Object.keys(ROAD_PRESETS).find((id) =>
    Object.entries(ROAD_PRESETS[id].values).every(([key, value]) => brush[key] === value),
  );

const ROUTE_SIDE = 260; // cells of the search grid along its longer side
const WET_COST = 40; // of a metre over water, in metres of dry way
const STEEP_COST = 25;
/** Steps to the neighbours and like a knight: eight directions alone could not go up a slope at a small grade. */
const ROUTE_STEPS = [-2, -1, 0, 1, 2].flatMap((dx) =>
  [-2, -1, 0, 1, 2]
    .filter(
      (dy) => (dx || dy) && (Math.max(Math.abs(dx), Math.abs(dy)) === 1 || Math.abs(dx * dy) === 2),
    )
    .map((dy) => [dx, dy]),
);

/** The part of the map that a way may use, as a grid of heights. */
function routeGrid(from, to, isWide) {
  const span = Math.max(Math.abs(from[0] - to[0]), Math.abs(from[1] - to[1]), 4);
  const margin = span * (isWide ? 1.2 : 0.7) + 6;
  const [x0, y0] = [0, 1].map((axis) => Math.max(0, Math.min(from[axis], to[axis]) - margin));
  const [x1, y1] = [0, 1].map((axis) =>
    Math.min(N - 1e-3, Math.max(from[axis], to[axis]) + margin),
  );
  const side = Math.max(x1 - x0, y1 - y0) / ROUTE_SIDE;
  const width = Math.max(2, Math.floor((x1 - x0) / side));
  const tall = Math.max(2, Math.floor((y1 - y0) / side));
  const box = {x0: x0, y0: y0, x1, y1};
  const isRiver = nearbySegments(rivers, box, mppNow());
  const heights = new Float32Array(width * tall);
  const isWet = new Uint8Array(width * tall);
  const placeOf = (cell) => [
    x0 + ((cell % width) + 0.5) * side,
    y0 + (Math.floor(cell / width) + 0.5) * side,
  ];
  for (let cell = 0; cell < heights.length; cell++) {
    const [x, y] = placeOf(cell);
    heights[cell] = mapGroundAt(x - 0.5, y - 0.5);
    if (!dryGround(x, y) || isRiver(x, y, 0)) isWet[cell] = 1;
  }
  const cellAtPlace = ([x, y]) =>
    clamp(Math.floor((y - y0) / side), 0, tall - 1) * width +
    clamp(Math.floor((x - x0) / side), 0, width - 1);
  return {heights, isWet, width, tall, side, placeOf, cellAtPlace};
}
/**
 * The cheapest way for a road between two places.
 * @param {number[]} from cells of the map @param {number[]} to
 * @param {{grade: number, isDry?: boolean}} wanted `grade` in per cent; `isDry`: never over water
 * @returns {?number[][]} null when there is no way
 */
function roadOverRelief(from, to, {grade, isDry = false}) {
  const {heights, isWet, width, tall, side, placeOf, cellAtPlace} = routeGrid(from, to, isDry);
  const metres = side * mppNow();
  const limit = grade / 100;
  const costs = new Float64Array(heights.length).fill(Infinity);
  const before = new Int32Array(heights.length).fill(-1);
  const [start, goal] = [cellAtPlace(from), cellAtPlace(to)];
  const heap = cellHeap();
  costs[start] = 0;
  heap.push(start, 0);
  while (heap.size()) {
    const [cell, cost] = heap.pop();
    if (cell === goal) break;
    if (cost > costs[cell]) continue;
    const [x, y] = [cell % width, Math.floor(cell / width)];
    for (const [dx, dy] of ROUTE_STEPS) {
      const [nx, ny] = [x + dx, y + dy];
      if (nx < 0 || ny < 0 || nx >= width || ny >= tall) continue;
      const next = ny * width + nx;
      if (isDry && isWet[next] && next !== goal) continue;
      const way = Math.hypot(dx, dy) * metres;
      const steep = Math.abs(heights[next] - heights[cell]) / way / limit;
      const factor =
        (steep > 1 ? 1 + STEEP_COST * steep * steep : 1 + 0.3 * steep) + isWet[next] * WET_COST;
      const total = cost + way * factor;
      if (total >= costs[next]) continue;
      costs[next] = total;
      before[next] = cell;
      heap.push(next, total);
    }
  }
  if (!Number.isFinite(costs[goal])) return null;
  const cells = [];
  for (let cell = goal; cell >= 0; cell = before[cell]) cells.push(cell);
  const middle = cells.reverse().slice(1, -1).map(placeOf);
  return thinPts(chaikin([from, ...middle, to], 2), Math.max(0.4, side * 0.8)).map((place) =>
    place.map(roundCell),
  );
}

/** A finished line of the tool as a road. @param {number[][]} places @returns {RoadRecord} */
function drawnRoad(places) {
  const {roadWay, roadW, roadGrade, roadSurface, roadLanes, roadMarked} = brush;
  const look = {
    ...{width: roadW, surface: roadSurface, lanes: roadLanes},
    ...(roadMarked && {isMarked: true}),
  };
  const ctrl = ctrlOf(places.map(([x, y]) => ({x, y})));
  const isFew = places.length <= MAX_RIVER_POINTS;
  if (roadWay === 'route') {
    const pts = places
      .slice(1)
      .reduce(
        (way, place, k) => [
          ...way,
          ...(roadOverRelief(places[k], place, {grade: roadGrade}) || [places[k], place]).slice(1),
        ],
        [places[0]],
      );
    const road = withPoints({...look, pts}, 1);
    road.profile = {...usualProfile, grade: roadGrade};
    return road;
  }
  if (roadWay === 'curve') {
    const road = {...look, pts: thinPts(smoothPath(places), 1.1)};
    return isFew ? Object.assign(road, {ctrl}) : withPoints(road);
  }
  const road = {...look, pts: places, isStraight: true};
  return isFew ? Object.assign(road, {ctrl}) : withPoints(road, 0.6);
}
/** What a new road is like, told once it is there. */
function tellRoad(road) {
  const {length, grade} = measureRoad(road);
  toast(`${tr('Дорога')}: ${fmtLen(length)}, ${tr('наибольший уклон')} ${grade.toFixed(1)} %`);
}

/** «Свойства» of the tool. */
function roadWayRows(parts, binds, body, add) {
  const names = Object.fromEntries(Object.entries(ROAD_PRESETS).map(([id, {name}]) => [id, name]));
  parts.push(
    choiceButtons('Как вести дорогу', 'roadway', ROAD_WAYS, brush.roadWay),
    choiceButtons('Образец дороги', 'roadset', names, roadPresetInHand()),
    `<p class="hint">${ROAD_WAY_HINTS[brush.roadWay]}</p>`,
  );
  if (brush.roadWay === 'route')
    add(
      sliderRow(
        ...['Уклон не больше', 'dGrade', 1, 30, 0.5, brush.roadGrade],
        (v) => `${v} %`,
        (v) => (brush.roadGrade = v),
      ),
    );
  binds.push(() => {
    bindChoice(body, 'roadway', (way) => (brush.roadWay = way));
    bindChoice(body, 'roadset', (id) => Object.assign(brush, ROAD_PRESETS[id].values));
  });
}
