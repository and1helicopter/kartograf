/* ================= Placed objects: what stands in the way of what ================= */
// The list is worked out when somebody asks for it and is never stored; only the pairs that a person has found right
// are. Nothing here stops a map from being saved.

const LEAST_OVERLAP_M = 0.05;
const ENTRANCE_DEPTH_M = 1.5;
const MOST_TROUBLES = 2000;
const SEVERITIES = ['К сведению', 'Проверить', 'Исправить'];
const TROUBLE_TYPES = {
  cross: 'Объекты пересекаются',
  near: 'Слишком близко',
  plant: 'Растение в здании',
  gap: 'Зазор под объектом',
  sunk: 'Объект заглублён',
  road: 'Стоит на дороге',
  water: 'Стоит в воде',
  slope: 'Крутой склон',
  entrance: 'Закрыт вход',
  cave: 'Над пещерой или в ней',
  border: 'На границе области',
};

/**
 * @typedef {{list: string, record: object, part?: number}} TroubleSide `part`: a building of a settlement
 * @typedef {{kind: 'ground'|'move'|'plant', record: object, shift?: number[], plant?: object}} TroubleFix
 * @typedef {object} Trouble
 * @property {string} id @property {string} type of TROUBLE_TYPES
 * @property {number} severity
 * @property {TroubleSide[]} sides the first one is the placed object, or the zone of a plant
 * @property {number[]} at in cells
 * @property {string} text
 * @property {TroubleFix} [fix]
 */

/* ---------- two outlines ---------- */

/** How two convex outlines lie along a direction: below zero they are apart. */
function depthAlong(a, b, way) {
  const reach = (ring) => {
    let [from, to] = [Infinity, -Infinity];
    for (const [x, y] of ring) {
      const at = x * way[0] + y * way[1];
      from = Math.min(from, at);
      to = Math.max(to, at);
    }
    return [from, to];
  };
  const [[a0, a1], [b0, b1]] = [reach(a), reach(b)];
  // b leaves to the side where less of it is in a
  return a1 - b0 <= b1 - a0 ? {depth: a1 - b0, way} : {depth: b1 - a0, way: way.map((v) => -v)};
}
/** @returns {{depth: number, way: number[]}} the shortest way for `b` out of `a`, in cells; below zero: the gap */
function shortestWayOut(a, b) {
  let best = {depth: Infinity, way: [1, 0]};
  for (const ring of [a, b])
    ring.forEach((p, k) => {
      const q = ring[(k + 1) % ring.length];
      const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (!length) return;
      const one = depthAlong(a, b, [(q[1] - p[1]) / length, (p[0] - q[0]) / length]);
      if (one.depth < best.depth) best = one;
    });
  if (best.depth >= 0) return best;
  const gap = Math.min(
    ...a.map(([x, y]) => distToPolyEdge(x, y, b)),
    ...b.map(([x, y]) => distToPolyEdge(x, y, a)),
  );
  return {depth: -gap, way: best.way};
}
const reachOfPlaced = (record) => {
  const [x0, z0, x1, z1] = shapeOfPlaced(record).box;
  const far = Math.hypot(Math.max(-x0, x1), Math.max(-z0, z1));
  return (far * record.scale) / mppNow();
};
/** Whether the grounds of two placed objects share a place. */
function hullMeeting(a, b) {
  const reach = reachOfPlaced(a) + reachOfPlaced(b);
  if (Math.hypot(a.x - b.x, a.y - b.y) > reach) return false;
  return shortestWayOut(placedOutline(a), placedOutline(b)).depth * mppNow() > LEAST_OVERLAP_M;
}

/* ---------- pairs that are right ---------- */

const sideKey = ({record, part}) =>
  (record.id || record.uid || '') + (part === undefined ? '' : `/${part}`);
/** What must stay the same for a pair to stay accepted. */
function sideModel({list, record, part}) {
  if (part !== undefined) return JSON.stringify(record.buildings[part].pts[0]);
  if (list !== 'placed') return list;
  const {model, size, parts, component, version, overrides} = record;
  return JSON.stringify([model, size, parts, component, version, overrides]);
}
function isAccepted({type, sides}) {
  const [first, second] = sides;
  const key = second ? sideKey(second) : type;
  return active.accepted.some(
    ({pair, models, type: known}) =>
      known === type &&
      pair[0] === sideKey(first) &&
      pair[1] === key &&
      models[0] === sideModel(first) &&
      models[1] === (second ? sideModel(second) : ''),
  );
}
/** «Намеренно»: one step for all of them. */
function acceptTroubles(troubles) {
  const good = troubles.filter(({sides}) => sides[0].list === 'placed');
  if (!good.length || !mayEdit()) return;
  if (active.accepted.length + good.length > MAX_ACCEPTED) {
    showBlock(null, {reason: ID_LISTS.accepted.over});
    return;
  }
  pushUndo();
  for (const {type, sides} of good) {
    const [first, second] = sides;
    if (second && !second.record.id) giveUid(second.record);
    active.accepted.push({
      ...{id: newStructureId(), type},
      pair: [sideKey(first), second ? sideKey(second) : type],
      models: [sideModel(first), second ? sideModel(second) : ''],
    });
  }
  saveActive();
  objectsChanged();
  toast(`${tr('Отмечены как намеренные')}: ${good.length}`);
}

/* ---------- looking for them ---------- */

const rangeOfPlaced = (record) => {
  const base = baseOfPlaced(record);
  return [base, base + shapeOfPlaced(record).height * record.scale];
};
const moveFix = (record, way, cells) =>
  isRecordLocked('placed', record)
    ? undefined
    : {kind: 'move', record, shift: way.map((v) => v * cells)};
const troubleSide = (record, list = 'placed') => ({list, record});

/** Two objects beside or inside each other. @returns {?Trouble} */
function troubleOfPair(a, b, outlines, limits) {
  const mpp = mppNow();
  const {depth, way} = shortestWayOut(outlines.get(a), outlines.get(b));
  const metres = depth * mpp;
  if (metres < -limits.near) return null;
  const [[a0, a1], [b0, b1]] = [rangeOfPlaced(a), rangeOfPlaced(b)];
  const tall = Math.min(a1, b1) - Math.max(a0, b0);
  if (tall < LEAST_OVERLAP_M) return null;
  const isCross = metres > LEAST_OVERLAP_M;
  if (isCross ? isCutPair(a, b) : a.array && a.array === b.array) return null;
  const free = depth + (limits.near + 0.05) / mpp;
  const back = way.map((v) => -v);
  return {
    ...{
      type: isCross ? 'cross' : 'near',
      severity: isCross ? 2 : 0,
      sides: [troubleSide(a), troubleSide(b)],
    },
    at: [(a.x + b.x) / 2, (a.y + b.y) / 2],
    text: isCross
      ? `${tr('Глубина')} ${metresText(Math.min(metres, tall))}`
      : `${tr('Между ними')} ${metresText(Math.max(0, -metres))}`,
    fix: moveFix(b, way, free) || moveFix(a, back, free),
  };
}

/** Buildings of the settlements near an object. */
function troublesWithTowns(record, outline, limits) {
  const found = [];
  const mpp = mppNow();
  const reach = reachOfPlaced(record);
  for (const town of towns)
    town.buildings.forEach(({pts}, part) => {
      const {x, y, span} = townBounds(pts);
      if (Math.hypot(x - record.x, y - record.y) > reach + span) return;
      const {depth, way} = shortestWayOut(hullOf(pts), outline);
      if (depth * mpp <= LEAST_OVERLAP_M) return;
      found.push({
        ...{type: 'cross', severity: 2, at: [record.x, record.y]},
        sides: [troubleSide(record), {list: 'towns', record: town, part}],
        text: `${tr('Здание поселения')} «${town.name}», ${metresText(depth * mpp)}`,
        fix: moveFix(record, way, depth + (limits.near + 0.05) / mpp),
      });
    });
  return found;
}

/** The way over roads and rivers: the nearest stretch of a line that an object stands on. */
function lineUnder(record, outline, lines, room) {
  const mpp = mppNow();
  const reach = reachOfPlaced(record);
  let worst = null;
  for (const line of lines)
    for (let k = 1; k < line.pts.length; k++) {
      const [a, b] = [line.pts[k - 1], line.pts[k]];
      const half = Math.max(widthAt(line, k - 1), widthAt(line, k)) / 2 / mpp + room / mpp;
      if (distToSeg(record.x, record.y, ...a, ...b) > reach + half) continue;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!length) continue;
      const side = [(-(b[1] - a[1]) / length) * half, ((b[0] - a[0]) / length) * half];
      const strip = [
        [a[0] + side[0], a[1] + side[1]],
        [b[0] + side[0], b[1] + side[1]],
        [b[0] - side[0], b[1] - side[1]],
        [a[0] - side[0], a[1] - side[1]],
      ];
      const out = shortestWayOut(strip, outline);
      if (out.depth * mpp <= LEAST_OVERLAP_M || out.depth < (worst?.depth || 0)) continue;
      // out over the side of the line, not over its end
      const across = depthAlong(strip, outline, [side[0] / half, side[1] / half]);
      worst = {...across, line};
    }
  return worst;
}
function troublesWithLines(record, outline, limits) {
  const found = [];
  const road = lineUnder(record, outline, roads, limits.road);
  if (road)
    found.push({
      ...{type: 'road', severity: 1, at: [record.x, record.y]},
      sides: [troubleSide(record), troubleSide(road.line, 'roads')],
      text: `${tr('До края дороги нужно ещё')} ${metresText(road.depth * mppNow())}`,
      fix: moveFix(record, road.way, road.depth + 0.05 / mppNow()),
    });
  const isWet = contactPlaces(record).some(([x, y]) => !dryGround(x, y));
  const river = !isWet && lineUnder(record, outline, rivers, 0);
  if (isWet || river)
    found.push({
      ...{type: 'water', severity: 1, at: [record.x, record.y], sides: [troubleSide(record)]},
      text: isWet ? 'Под объектом вода' : 'Под объектом русло реки',
      fix: river ? moveFix(record, river.way, river.depth + 1 / mppNow()) : undefined,
    });
  return found;
}

function troublesWithGround(record, limits) {
  const found = [];
  const side = {sides: [troubleSide(record)], at: [record.x, record.y]};
  const {gap, sunk} = contactOf(record);
  const isHeld = isRecordLocked('placed', record);
  const isLifted = Math.abs(liftOfPlaced(record)) > CONTACT_SLACK;
  const fix = isLifted && !isHeld ? {kind: 'ground', record} : undefined;
  if (gap > limits.gap) found.push({...side, type: 'gap', severity: 1, text: metresText(gap), fix});
  if (sunk > limits.sink && record.axis !== 'pad')
    found.push({...side, type: 'sunk', severity: 1, text: metresText(sunk), fix});
  if (record.axis !== 'upright') return found;
  const slope = (Math.atan(Math.hypot(...groundTiltUnder(record))) * 180) / Math.PI;
  if (slope > limits.slope)
    found.push({
      ...{...side, type: 'slope', severity: 1},
      text: `${Math.round(slope)}°: ${tr('подготовьте площадку или поставьте ось по наклону')}`,
    });
  return found;
}

/** The strips before the doors of houses and on both sides of gates, in cells. @returns {number[][][]} */
function entrancesOf(record) {
  const toCells = cellsOfObject(record);
  const before = ([ax, az], [bx, bz], width) => {
    const length = Math.hypot(bx - ax, bz - az) || 1;
    const [dx, dz] = [(bx - ax) / length, (bz - az) / length];
    const half = Math.min(width, length) / 2;
    const middle = [(ax + bx) / 2, (az + bz) / 2];
    const depth = ENTRANCE_DEPTH_M / record.scale;
    // the outside lies on the right of the way along an edge
    const at = (along, out) =>
      toCells([middle[0] + dx * along - dz * out, middle[1] + dz * along + dx * out]);
    return [at(-half, 0.05), at(half, 0.05), at(half, depth), at(-half, depth)];
  };
  return shapeOfPlaced(record).bodies.flatMap(({ring, storeys, model, low, isSmall}) => {
    if (storeys) return [before(ring[0], ring[1], 1.4)];
    if (model !== 'gate' || low < 0.5 || isSmall) return [];
    const isLong = (k) => {
      const [a, b] = [ring[k], ring[(k + 1) % 4]];
      const [c] = [ring[(k + 2) % 4]];
      return Math.hypot(b[0] - a[0], b[1] - a[1]) > Math.hypot(c[0] - b[0], c[1] - b[1]);
    };
    return [0, 1, 2, 3].filter(isLong).map((k) => before(ring[k], ring[(k + 1) % 4], 3));
  });
}
function troublesAtEntrance(record, others, outlines) {
  const found = [];
  for (const strip of entrancesOf(record))
    for (const other of others) {
      if (Math.hypot(other.x - record.x, other.y - record.y) > reachOfPlaced(record) + reachOfPlaced(other) + 3 / mppNow()) continue; // prettier-ignore
      const {depth, way} = shortestWayOut(hullOf(strip), outlines.get(other));
      if (depth * mppNow() <= LEAST_OVERLAP_M) continue;
      found.push({
        ...{
          type: 'entrance',
          severity: 1,
          at: strip[0],
          sides: [troubleSide(record), troubleSide(other)],
        },
        text: 'Перед входом нужно полтора метра',
        fix: moveFix(other, way, depth + 0.05 / mppNow()),
      });
    }
  return found;
}

function troublesWithCaves(record) {
  const mpp = mppNow();
  const [low] = rangeOfPlaced(record);
  const reach = reachOfPlaced(record) * mpp;
  for (const cave of active.caves || [])
    for (let k = 1; k < cave.points.length; k++) {
      const [a, b] = [cave.points[k - 1], cave.points[k]];
      const [ax, ay, bx, by] = [a.x, a.y, b.x, b.y].map((v) => (v * N) / 1000);
      const away = distToSeg(record.x, record.y, ax, ay, bx, by);
      const radius = Math.max(a.radius || cave.radius || 1, b.radius || cave.radius || 1);
      if (away * mpp > reach + radius) continue;
      const along = Math.hypot(record.x - ax, record.y - ay) / (Math.hypot(bx - ax, by - ay) || 1);
      const roof = lerp(caveHeight(a), caveHeight(b), clamp(along, 0, 1)) + radius;
      const deep = low - roof;
      if (deep > 2) continue;
      return [
        {
          ...{
            type: 'cave',
            severity: deep < 0 ? 2 : 1,
            sides: [troubleSide(record)],
            at: [record.x, record.y],
          },
          text:
            deep < 0
              ? 'Ход пещеры проходит через объект'
              : `${tr('До свода пещеры')} ${metresText(deep)}`,
        },
      ];
    }
  return [];
}
function troublesAtBorders(record, outline) {
  return zones
    .filter(({pts}) => {
      const inside = outline.filter(([x, y]) => pointInPoly(x, y, pts)).length;
      return inside > 0 && inside < outline.length;
    })
    .map((zone) => ({
      ...{type: 'border', severity: 0, sides: [troubleSide(record), troubleSide(zone, 'zones')]},
      ...{at: [record.x, record.y], text: `«${zone.name || tr('область')}»`},
    }));
}

/** Plants put by hand and stones of a grove keep no distance by themselves. */
function troublesOfPlants(outlines) {
  const found = [];
  const mpp = mppNow();
  const blocks = [
    ...[...outlines].map(([record, ring]) => ({ring, side: troubleSide(record)})),
    ...towns.flatMap((town) =>
      town.buildings.map(({pts}, part) => ({ring: pts, side: {list: 'towns', record: town, part}})),
    ),
  ].map((one) => ({...one, box: townBounds(one.ring)}));
  for (const zone of vegZones) {
    const edits = groveOf(zone)?.edits.added || [];
    const filled = filledRecords(zone).filter(({spot}) => !spot.added);
    const plants = [
      ...edits.map(({x, y, size, kind}) => ({x, y, size, kind, zone, added: {x, y, kind}})),
      ...filled.map(({x, y, spot}) => ({x, y, kind: 'fill', zone, key: plantKey(spot)})),
    ];
    for (const plant of plants) {
      const {x, y} = plant;
      const block = blocks.find(
        ({ring, box}) =>
          x > box.x0 && x < box.x1 && y > box.y0 && y < box.y1 && pointInPoly(x, y, ring),
      );
      if (!block) continue;
      const deep = distToPolyEdge(x, y, block.ring) * mpp;
      found.push({
        ...{
          type: 'plant',
          severity: 1,
          at: [x, y],
          sides: [troubleSide(zone, 'vegZones'), block.side],
        },
        text: `${tr('От стены внутрь')} ${metresText(deep)}`,
        fix: isRecordLocked('vegZones', zone) ? undefined : {kind: 'plant', record: zone, plant},
      });
    }
  }
  return found;
}

/**
 * Everything that is wrong with some placed objects, or with all of them and the plants.
 * @param {?PlacedObject[]} [only] @returns {Trouble[]} the worst first, without the accepted pairs
 */
function findTroubles(only = null) {
  const limits = objectLimits();
  const all = active.placed;
  const outlines = new Map(all.map((record) => [record, placedOutline(record)]));
  const gap = (limits.near + 1) / mppNow();
  const asked = new Set(only || all);
  const found = [];
  const row = all
    .map((record) => ({record, reach: reachOfPlaced(record) + gap}))
    .sort((a, b) => a.record.x - a.reach - (b.record.x - b.reach));
  row.forEach(({record: a, reach}, k) => {
    for (let n = k + 1; n < row.length; n++) {
      const {record: b, reach: other} = row[n];
      if (b.x - other > a.x + reach) break;
      if (Math.abs(a.y - b.y) > reach + other || !(asked.has(a) || asked.has(b))) continue;
      const trouble = troubleOfPair(a, b, outlines, limits);
      if (trouble) found.push(trouble);
    }
  });
  const neighbours = (record) => {
    const reach = reachOfPlaced(record) + 3 / mppNow();
    return all.filter(
      (one) => one !== record && Math.hypot(one.x - record.x, one.y - record.y) < reach * 4,
    );
  };
  for (const record of asked) {
    if (found.length > MOST_TROUBLES) break;
    const outline = outlines.get(record);
    if (!outline) continue;
    found.push(
      ...troublesWithGround(record, limits),
      ...troublesWithTowns(record, outline, limits),
      ...troublesWithLines(record, outline, limits),
      ...troublesAtEntrance(record, neighbours(record), outlines),
      ...troublesWithCaves(record),
      ...troublesAtBorders(record, outline),
    );
  }
  if (!only) found.push(...troublesOfPlants(outlines));
  const open = found.filter((trouble) => !isAccepted(trouble)).slice(0, MOST_TROUBLES);
  for (const one of open)
    one.id = `${one.type}:${one.sides.map((side) => sideKey(side) || listPlace(side)).join(':')}:${one.at.map((v) => v.toFixed(2)).join()}`;
  return open.sort((a, b) => b.severity - a.severity);
}
const listPlace = ({list, record}) => `${list}${objectLists()[list].indexOf(record)}`;

/* ---------- putting it right ---------- */

/** The object as a fix would leave it. */
function afterFix({kind, record, shift}) {
  const next = structuredClone(record);
  if (kind === 'ground') putOnGround(next);
  if (kind === 'move') shiftByFix(next, shift);
  return next;
}
function shiftByFix(record, [dx, dy]) {
  const edge = N - POI_EDGE;
  record.x = roundPlace(clamp(record.x + dx, 0, edge));
  record.y = roundPlace(clamp(record.y + dy, 0, edge));
}
/** One step for the chosen ones; an object is moved once, and what is left shows in the next list. */
function fixTroubles(troubles) {
  const fixes = new Map();
  const plants = [];
  for (const {fix} of troubles) {
    if (fix?.kind === 'plant') plants.push(fix);
    else if (fix && !fixes.has(fix.record)) fixes.set(fix.record, fix);
  }
  const zonesOfPlants = [...new Set(plants.map(({record}) => record))];
  const refs = [
    ...placedRefs([...fixes.keys()]),
    ...zonesOfPlants.map((record) => ({list: 'vegZones', record})),
  ];
  const changed = changeRefs(refs, {
    ...{action: 'move', label: 'Исправить', done: 'Исправлено объектов'},
    apply(free) {
      const moved = [];
      for (const {record} of free) {
        const fix = fixes.get(record);
        if (fix?.kind === 'ground') putOnGround(record);
        if (fix?.kind === 'move') {
          shiftByFix(record, fix.shift);
          moved.push(record);
        }
        const gone = plants.filter((one) => one.record === record);
        if (!gone.length) continue;
        record.edits = gone.reduce(
          (edits, {plant}) => withoutMember(edits, plant),
          readGroveEdits(record.edits),
        );
      }
      followArrays(placedRefs(moved), null);
    },
  });
  if (changed.length) followPlaced3D();
  return changed.length;
}
