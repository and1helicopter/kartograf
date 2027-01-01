/* ================= Placed objects: the built-in models and the bodies they are made of ================= */
// A model is a set of upright bodies with flat tops, sometimes under a pitched roof. The 2D map, the 3D view, walking,
// contact and cuts all take the same bodies, so they agree. Metres of the object itself: x to the right, z to the back,
// heights above its base.

/**
 * @typedef {object} ObjectModel in the terms of the draft contract for the external editor
 * @property {string} name
 * @property {string} icon in RIBBON_ICONS
 * @property {number[]} size width, height, depth
 * @property {'upright'|'normal'} axis
 * @property {number} foundation metres that it may reach down to uneven ground; 0: it has none
 * @property {string} colour on the 2D map
 *
 * @typedef {object} ObjectBody
 * @property {number[][]} ring the outside lies on the right of the way along it
 * @property {number[][][]} [holes]
 * @property {number} low @property {number} high
 * @property {'stone'|'plaster'|'wood'} look
 * @property {string} [colour]
 * @property {boolean} [isFoundation] it goes down to the ground
 * @property {boolean} [isSmall] battlements: the plan leaves them out
 * @property {number} [storeys] with windows
 * @property {{ring: number[][], rise: number, kind: string}} [roof] a pitched one over the body
 * @property {boolean} [isRock]
 */

/** @type {Record<string, ObjectModel>} */
const MODELS = {
  house: {
    ...{name: 'Дом', icon: 'modelHouse', size: [9, 7.5, 7], axis: 'upright', foundation: 12},
    colour: '#c98f63',
  },
  tower: {
    ...{name: 'Башня', icon: 'modelTower', size: [9, 14, 9], axis: 'upright', foundation: 12},
    colour: '#a89c88',
  },
  wall: {
    ...{name: 'Стена', icon: 'modelWall', size: [14, 7.5, 3], axis: 'upright', foundation: 12},
    colour: '#9c917f',
  },
  gate: {
    ...{name: 'Ворота', icon: 'modelGate', size: [12, 9.5, 5], axis: 'upright', foundation: 12},
    colour: '#b0a48e',
  },
  rock: {
    ...{name: 'Скала', icon: 'modelRock', size: [6, 4.5, 5], axis: 'normal', foundation: 2},
    colour: '#8d8a83',
  },
};
const PLINTH_M = 0.3;

/** The outside on the right, as `BuildSketch` wants it. */
const outwards = (ring) => (signedArea(ring) > 0 ? [...ring].reverse() : ring);
const boxRing = (x0, z0, x1, z1) =>
  outwards([[x0, z0], [x1, z0], [x1, z1], [x0, z1]]); // prettier-ignore
const roundRing = (halfWidth, halfDepth, parts) =>
  outwards(
    Array.from({length: parts}, (_, k) => {
      const angle = ((k + 0.5) / parts) * Math.PI * 2;
      return [Math.cos(angle) * halfWidth, Math.sin(angle) * halfDepth];
    }),
  );

/** Merlons along an edge, a little inside of it. @returns {ObjectBody[]} */
function merlonsAlong([ax, az], [bx, bz], top, look) {
  const length = Math.hypot(bx - ax, bz - az);
  const count = Math.max(1, Math.round(length / 2.4));
  const [dx, dz] = [(bx - ax) / length, (bz - az) / length];
  // along such a ring the inside lies on the left
  const at = (along, depth) => [
    ax + dx * along + dz * 0.5 * depth,
    az + dz * along - dx * 0.5 * depth,
  ];
  const box = (from, to, low, high) => ({
    ring: outwards([at(from, 0), at(to, 0), at(to, 1), at(from, 1)]),
    ...{low, high, look, isSmall: true},
  });
  const pitch = length / count;
  return [
    box(0, length, top, top + PARAPET_M * 0.5),
    ...Array.from({length: count}, (_, k) =>
      box((k + 0.22) * pitch, (k + 0.78) * pitch, top + PARAPET_M * 0.5, top + PARAPET_M + 0.6),
    ),
  ];
}

const MODEL_BODIES = {
  house([w, h, d]) {
    const ring = boxRing(-w / 2, -d / 2, w / 2, d / 2);
    const rise = Math.min(3.4, h * 0.34);
    const storeys = Math.max(1, Math.round((h - rise) / 2.8));
    // the ridge runs along the longer side: the roof takes the ring from a corner of that side
    const along = w >= d ? ring : [...ring.slice(1), ring[0]];
    const isLongFirst =
      Math.hypot(along[0][0] - along[1][0], along[0][1] - along[1][1]) >= Math.max(w, d) - 1e-6;
    const roofRing = isLongFirst ? along : [...along.slice(1), along[0]];
    return [
      {ring, low: 0, high: PLINTH_M, look: 'stone', isFoundation: true},
      {
        ...{ring: shrunk(ring, 0.1), low: PLINTH_M, high: h - rise, look: 'plaster', storeys},
        roof: {ring: shrunk(roofRing, 0.1), rise, kind: 'gable'},
      },
    ];
  },
  tower([w, h, d]) {
    const ring = (share) => roundRing((w / 2) * share, (d / 2) * share, 14);
    const crown = ring(1);
    return [
      {ring: ring(0.99), low: 0, high: Math.min(1.2, h / 4), look: 'stone', isFoundation: true},
      {ring: ring(0.88), low: Math.min(1.2, h / 4), high: h - 1.2, look: 'stone'},
      {ring: crown, low: h - 1.2, high: h, look: 'stone'},
      ...crown.flatMap((a, k) => merlonsAlong(a, crown[(k + 1) % crown.length], h, 'stone')),
    ];
  },
  wall([w, h, d]) {
    const ring = boxRing(-w / 2, -d / 2, w / 2, d / 2);
    return [
      {ring, low: 0, high: h, look: 'stone', isFoundation: true},
      ...merlonsAlong([w / 2, -d / 2], [-w / 2, -d / 2], h, 'stone'),
    ];
  },
  gate([w, h, d]) {
    const half = Math.min(2.5, w * 0.22);
    const arch = h * 0.58;
    const pier = (x0, x1) => ({
      ...{ring: boxRing(x0, -d / 2, x1, d / 2), low: 0, high: arch},
      ...{look: 'stone', isFoundation: true},
    });
    return [
      pier(-w / 2, -half),
      pier(half, w / 2),
      {ring: boxRing(-w / 2, -d / 2, w / 2, d / 2), low: arch, high: h, look: 'stone'},
      ...merlonsAlong([w / 2, -d / 2], [-w / 2, -d / 2], h, 'stone'),
    ];
  },
  rock([w, h, d]) {
    const ring = Array.from({length: 11}, (_, k) => {
      const angle = (k / 11) * Math.PI * 2;
      const reach = 0.82 + 0.18 * Math.sin(k * 4.1 + 1);
      return [(Math.cos(angle) * w * reach) / 2, (Math.sin(angle) * d * reach) / 2];
    });
    return [{ring: outwards(ring), low: 0, high: h, look: 'stone', isRock: true}];
  },
};

/* ---------- an object as one set of bodies ---------- */

const MAX_NESTING = 8; // of series inside series
const turnOf = (degrees) => {
  const angle = (degrees * Math.PI) / 180;
  return [Math.cos(angle), Math.sin(angle)];
};
const turnedPoint = ([x, z], [cos, sin]) => [x * cos - z * sin, x * sin + z * cos];

/** @returns {object[]} the plain models of some parts, each with its place in the object */
function flatParts(parts, overrides = {}, doc = active, depth = 0) {
  if (depth > MAX_NESTING) return [];
  return parts.flatMap((part) => {
    const own = overrides[part.id] || {};
    if (own.isHidden) return [];
    const {component, version} = part;
    if (!component) {
      const size = own.size || part.size || MODELS[part.model].size;
      const colour = own.colour || part.colour;
      return [{...part, size, ...(colour && {colour})}];
    }
    const way = turnOf(part.turn);
    return flatParts(componentParts(component, version, doc), {}, doc, depth + 1).map((inner) => {
      const [x, z] = turnedPoint([inner.x, inner.z], way);
      const colour = own.colour || inner.colour;
      return {
        ...{...inner, id: `${part.id}/${inner.id}`, x: part.x + x, z: part.z + z},
        ...{y: part.y + inner.y, turn: part.turn + inner.turn, ...(colour && {colour})},
      };
    });
  });
}
/** The parts of an object, whatever gives them. @param {PlacedObject} record @returns {ObjectPart[]} */
function partsOfPlaced(record, doc = active) {
  const {model, size, colour, parts, component, version, overrides} = record;
  if (component) return flatParts(componentParts(component, version, doc), overrides, doc);
  if (parts) return flatParts(parts, {}, doc);
  const own = {id: 'body', model, x: 0, y: 0, z: 0, turn: 0, size: size || MODELS[model].size};
  return [colour ? {...own, colour} : own];
}

/** An object of a series as one that has all its parts itself. @returns {object} the fields that change */
function bakedSeries(record, doc = active) {
  if (!record.component) return {};
  const parts = partsOfPlaced(record, doc).map((part) => ({...part, id: newStructureId()}));
  return {parts, component: undefined, version: undefined, overrides: undefined};
}

/**
 * @typedef {{bodies: ObjectBody[], box: number[], height: number, foundation: number, outline: number[][], key: string}} ObjectShape
 *   `box`: west, north, east and south of the object in its own metres
 */
const shapeCache = new Map(); // the text of the parts → their shape
const MOST_SHAPES = 400;

function makeShape(parts, key) {
  const bodies = parts.flatMap((part) => {
    const way = turnOf(part.turn);
    const move = (ring) =>
      ring.map((point) => {
        const [x, z] = turnedPoint(point, way);
        return [x + part.x, z + part.z];
      });
    return MODEL_BODIES[part.model](part.size).map((body) => ({
      ...body,
      ring: move(body.ring),
      low: body.low + part.y,
      high: body.high + part.y,
      ...(part.colour && {colour: part.colour}),
      ...(body.isFoundation && part.y > 0.5 && {isFoundation: false}),
      ...(body.roof && {roof: {...body.roof, ring: move(body.roof.ring)}}),
      ...{model: part.model, part: part.id},
    }));
  });
  const standing = bodies.filter(({low, isSmall}) => low < 0.5 && !isSmall);
  const points = (standing.length ? standing : bodies).flatMap(({ring}) => ring);
  const outline = points.length ? hullOf(points) : boxRing(-0.5, -0.5, 0.5, 0.5);
  const [xs, zs] = [0, 1].map((axis) => outline.map((point) => point[axis]));
  return {
    ...{bodies, outline, key},
    box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)],
    height: Math.max(0.5, ...bodies.map(({high, roof}) => high + (roof?.rise || 0))),
    foundation: Math.max(0, ...parts.map(({model}) => MODELS[model].foundation)),
  };
}
/** @param {PlacedObject} record @returns {ObjectShape} */
function shapeOfPlaced(record) {
  const parts = partsOfPlaced(record);
  const key = JSON.stringify(parts);
  if (!shapeCache.has(key)) {
    if (shapeCache.size >= MOST_SHAPES) shapeCache.clear();
    shapeCache.set(key, makeShape(parts, key));
  }
  return shapeCache.get(key);
}

/** The convex outline of some points, with the outside on the right. */
function hullOf(points) {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const chain = [];
    for (const point of list) {
      while (chain.length > 1 && cross(chain.at(-2), chain.at(-1), point) <= 1e-9) chain.pop();
      chain.push(point);
    }
    return chain.slice(0, -1);
  };
  return outwards([...half(sorted), ...half([...sorted].reverse())]);
}

/* ---------- on the map ---------- */

/** From metres of an object to cells of the map. @returns {(point: number[]) => number[]} */
function cellsOfObject({x, y, turn, scale, isMirrored}) {
  const way = turnOf(turn);
  const mpp = mppNow();
  return ([atX, atZ]) => {
    const point = [(isMirrored ? -atX : atX) * scale, atZ * scale];
    const [east, south] = turnedPoint(point, way);
    return [x + east / mpp, y + south / mpp];
  };
}
/** The way back. @returns {(place: number[]) => number[]} */
function objectOfCells({x, y, turn, scale, isMirrored}) {
  const way = turnOf(-turn);
  const mpp = mppNow();
  return ([atX, atY]) => {
    const [east, south] = turnedPoint([(atX - x) * mpp, (atY - y) * mpp], way);
    return [((isMirrored ? -1 : 1) * east) / scale, south / scale];
  };
}
/** The ground that an object covers, in cells. */
const placedOutline = (record) => shapeOfPlaced(record).outline.map(cellsOfObject(record));

const placedKind = ({component, parts, model}) => {
  if (component) return componentById(component)?.name || 'Экземпляр серии';
  return parts ? 'Сборка' : MODELS[model].name;
};
