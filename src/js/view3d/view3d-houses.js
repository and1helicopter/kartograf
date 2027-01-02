/* ================= 3D buildings: houses, walls and towers of a town ================= */
// The towns of the GLB are made in view3d-towns.js. Here they get what one sees from the street:
// foundations, eaves, chimneys, battlements and a skin for every face, see view3d-skins.js.
const WALL_PANEL_M = 4.8; // a town wall steps with the ground from panel to panel
const TOWN_WALL_M = 7.5;
const PARAPET_M = 1.1;

/** Collects faces of a building. Places are metres from `origin` (east, height, south). */
class BuildSketch {
  constructor(origin) {
    this.origin = origin; // [east, south], metres from the middle of the map
    this.position = [];
    this.normal = [];
    this.colour = [];
    this.skin = [];
    this.solids = []; // what stands in the way of a walker, see walk-solids.js
  }

  /** Notes the faces added since a vertex as one solid; `about` says what it is. */
  note(first, about) {
    const {position} = this,
      [ox, oz] = this.origin,
      bounds = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let k = first * 3; k < position.length; k++) {
      const v = position[k] + [ox, 0, oz][k % 3];
      bounds[k % 3] = Math.min(bounds[k % 3], v);
      bounds[(k % 3) + 3] = Math.max(bounds[(k % 3) + 3], v);
    }
    this.solids.push({first, last: position.length / 3, bounds, ...about});
  }

  get count() {
    return this.position.length / 3;
  }

  vertex(p, n, colour, u, v, kind, bay = 0) {
    this.position.push(...p);
    this.normal.push(...n);
    this.colour.push(...colour);
    this.skin.push(u, v, kind, bay);
  }

  /**
   * A flat face of four corners, counter-clockwise from outside; `at` gives its corners in metres on
   * the face.
   */
  quad(corners, at, {colour, kind, bay = 0, house = 0}) {
    const [a, b, , d] = corners,
      n = unit3(cross3(minus3(b, a), minus3(d, a)));
    for (const k of [0, 1, 2, 0, 2, 3])
      this.vertex(corners[k], n, colour, at[k][0], at[k][1], kind + skinHouse(house), bay);
  }

  triangle(corners, at, {colour, kind, house = 0}) {
    const n = unit3(cross3(minus3(corners[1], corners[0]), minus3(corners[2], corners[0])));
    corners.forEach((p, k) =>
      this.vertex(p, n, colour, at[k][0], at[k][1], kind + skinHouse(house)),
    );
  }

  /** An upright face over the line a→b, seen from its right side. */
  wall(a, b, low, high, look, from = 0) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    this.quad(
      [
        [a[0], low, a[1]],
        [b[0], low, b[1]],
        [b[0], high, b[1]],
        [a[0], high, a[1]],
      ],
      [
        [from, low - high],
        [from + length, low - high],
        [from + length, 0],
        [from, 0],
      ].map(([u, v]) => (look.isFromBelow ? [u, v + high] : [u, -v])),
      look,
    );
  }

  /** A closed prism; the outline runs so that its outside lies on the right. */
  block(outline, low, high, look, topLook = look) {
    let from = 0;
    outline.forEach((a, k) => {
      const b = outline[(k + 1) % outline.length];
      this.wall(a, b, low, high, look, from);
      from += Math.hypot(b[0] - a[0], b[1] - a[1]);
    });
    this.lid(outline, high, topLook);
  }

  lid(outline, high, look) {
    const {THREE} = window, // the GLB is built without the 3D view
      points = outline.map(([x, z]) => new THREE.Vector2(x, z));
    for (const face of THREE.ShapeUtils.triangulateShape(points, [])) {
      const [a, b, c] = face.map((k) => outline[k]);
      const isUp = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0,
        corners = isUp ? [a, b, c] : [a, c, b];
      this.triangle(
        corners.map(([x, z]) => [x, high, z]),
        corners,
        look,
      );
    }
  }

  /** @returns {THREE.Mesh|null} */
  mesh() {
    if (!this.position.length) return null;
    const {THREE} = T3,
      {upm} = built,
      geometry = new THREE.BufferGeometry();
    const position = Float32Array.from(this.position, (v) => v * upm);
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colour, 3));
    geometry.setAttribute('skin', new THREE.Float32BufferAttribute(this.skin, 4));
    const mesh = new THREE.Mesh(geometry, sharedSkin3D(THREE));
    mesh.position.set(this.origin[0] * upm, 0, this.origin[1] * upm);
    mesh.castShadow = mesh.receiveShadow = true;
    for (const solid of this.solids) solid.mesh = mesh;
    const reach = (axis, pick) =>
      this.solids.reduce((v, {bounds}) => pick(v, bounds[axis]), pick === Math.min ? 1e9 : -1e9);
    mesh.userData = {
      solids: this.solids,
      bounds: [0, 1, 2, 3, 4, 5].map((axis) => reach(axis, axis < 3 ? Math.min : Math.max)),
    };
    return mesh;
  }
}

// the shader reads the number of a house from the fraction around the kind
const skinHouse = (dice) => (dice - 0.5) * 0.96;

// what is built is darker than its paint on the map: the light of the 3D view is that of a clear noon
// (other looks keep the colours of the map)
const BUILT_TONE = 0.7;
const linearRgb = (colour) => {
  const tone = hasRichLook3D() && !isModelLook ? BUILT_TONE : 1; // a model brings no light of its own
  return lin(window.THREE, colour)
    .toArray()
    .map((v) => v * tone);
};
/** The colour of a skin, or the one it has on the map in the looks without skins. */
const builtRgb = (colour, onMap, path = 'buildings.walls') =>
  hasRichLook3D() ? shiftedRgb(colour, path) : linearRgb(onMap);
/** A colour of the 3D view, moved as far as the style has moved the colour at a path. */
const shiftedRgb = (colour, path) => times(linearRgb(colour), colourShift(path));
const PLASTERS = ['#e6dcc6', '#dccaa6', '#d8bd92', '#e4dfd3', '#d3c3b0', '#cdb79c'];
const STONES = ['#a89c88', '#9c917f', '#b0a48e'];

/** Shown height in metres of the ground, or of the water over it, at metres on the map. */
const standAt = (x, z) => toShown(Math.max(groundAtM(x, z), seaLevel()));

/** Lowest and highest ground along an outline in metres of the map. */
function groundUnder(outline) {
  let low = Infinity,
    high = -Infinity;
  outline.forEach((a, k) => {
    const b = outline[(k + 1) % outline.length],
      steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.5));
    for (let s = 0; s < steps; s++) {
      const y = standAt(lerp(a[0], b[0], s / steps), lerp(a[1], b[1], s / steps));
      low = Math.min(low, y);
      high = Math.max(high, y);
    }
  });
  return {low, high};
}

const signedArea = (outline) =>
  outline.reduce((sum, a, k) => {
    const b = outline[(k + 1) % outline.length];
    return sum + a[0] * b[1] - b[0] * a[1];
  }, 0);

/** The outline moved inwards by some metres, corner by corner towards the middle. */
function shrunk(outline, by) {
  const cx = outline.reduce((sum, p) => sum + p[0], 0) / outline.length,
    cz = outline.reduce((sum, p) => sum + p[1], 0) / outline.length;
  return outline.map(([x, z]) => {
    const away = Math.hypot(x - cx, z - cz) || 1;
    return [x - ((x - cx) / away) * by * 1.4, z - ((z - cz) / away) * by * 1.4];
  });
}

const PITCHED = {gable: 0, hip: 0.24, 'thatch-round': 0.42};

function addHouse(sketch, building, details) {
  const [ox, oz] = sketch.origin,
    first = sketch.count;
  let outline = building.pts.map(([x, y]) => [fromMapPx(x), fromMapPx(y)]);
  if (outline.length < 3) return;
  if (signedArea(outline) > 0) outline = [outline[0], ...outline.slice(1).reverse()];
  const [dice, other] = cellDice(outline[0][0] * 10, outline[0][1] * 10, 31),
    {low, high} = groundUnder(outline),
    here = outline.map(([x, z]) => [x - ox, z - oz]);
  const isPitched = here.length === 4 && building.roof in PITCHED,
    isStone = building.kind === 'landmark' || !isPitched;
  const rise = isPitched ? Math.min(3.4, building.h * 0.34) : 0,
    floor = high + 0.3,
    eaves = high + building.h - rise;
  const onMap = STYLE.buildings.walls,
    stone = builtRgb(STONES[Math.floor(other * STONES.length)], onMap, 'palette.rock');
  sketch.block(here, low - 0.5, floor, {colour: stone, kind: SKIN.masonry});
  const isWood = building.material === 'wood';
  const wall = {
    colour: isStone ? stone : isWood ? builtRgb('#8a6a48', onMap) : linearRgb(onMap),
    kind: isStone ? SKIN.masonry : isWood ? SKIN.boards : SKIN.plaster,
    house: other,
  };
  const body = shrunk(here, 0.1);
  body.forEach((a, k) => {
    const b = body[(k + 1) % body.length],
      length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const bays = Math.min(8, Math.floor(length / 2.7)),
      hasWindows = details && bays && building.storeys;
    sketch.wall(a, b, floor, eaves, {...wall, bay: hasWindows ? length / bays : 0});
    if (!hasRichLook3D()) {
      if (hasWindows && isPitched) addPanels(sketch, a, b, eaves, building.storeys, !k);
    } else if (!k && details) addDoor(sketch, a, b, floor, isWood);
  });
  if (isPitched) addPitchedRoof(sketch, body, {eaves, rise, building, wall, dice, details});
  else if (building.roof === 'dome' && here.length === 4) addDome(sketch, body, eaves, wall);
  else addFlatRoof(sketch, body, eaves, wall, roofColor(building));
  sketch.note(first, {outline, eaves});
}

/** Windows and a door as flat panels, where no skin draws them. */
function addPanels(sketch, a, b, top, storeys, hasDoor) {
  const position = [],
    colour = [],
    n = unit3([a[1] - b[1], 0, b[0] - a[0]]);
  facadePanels(b, a, top, storeys, hasDoor, 1, position, colour);
  // backwards, so that the faces look outwards
  for (let k = position.length - 3; k >= 0; k -= 3)
    sketch.vertex(position.slice(k, k + 3), n, colour.slice(k, k + 3), 0, 0, SKIN.plain);
}

function addDoor(sketch, a, b, floor, isWood) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (length < 2) return;
  const way = [(b[0] - a[0]) / length, (b[1] - a[1]) / length],
    out = [-way[1] * 0.05, way[0] * 0.05];
  const at = (s) => [a[0] + way[0] * s + out[0], a[1] + way[1] * s + out[1]],
    middle = length / Math.max(1, Math.floor(length / 2.7)) || length / 2;
  const frame = {colour: linearRgb(isWood ? '#5a4330' : '#b7ab95'), kind: SKIN.plain},
    leaf = {colour: linearRgb('#4d3421'), kind: SKIN.boards};
  sketch.wall(at(middle - 0.68), at(middle + 0.68), floor - 0.3, floor + 2.32, frame);
  for (const v of [0, 1]) out[v] *= 1.6;
  sketch.wall(at(middle - 0.52), at(middle + 0.52), floor - 0.3, floor + 2.16, leaf);
}

/** The style names the colour of tiles; the other roofs move with it. */
const roofRgb = (building) =>
  building.roof === 'gable'
    ? linearRgb(STYLE.buildings.roofs)
    : shiftedRgb(roofColor(building), 'buildings.roofs');

/** Two or four slopes with eaves that stand out over the walls. */
function addPitchedRoof(sketch, body, {eaves, rise, building, wall, dice, details}) {
  const isThatch = building.roof === 'thatch-round',
    inset = PITCHED[building.roof],
    over = isThatch ? 0.7 : 0.45;
  const worn = hasRichLook3D() ? 0.62 + 0.4 * dice : 1,
    colour = roofRgb(building).map((v) => v * worn),
    look = {colour, kind: isThatch ? SKIN.thatch : SKIN.tiles},
    under = {colour: linearRgb('#4c3a29'), kind: SKIN.boards};
  const middle = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  const [a, b, c, d] = body,
    left = middle(a, d),
    right = middle(b, c);
  const ridge = [0, 1].map((k) =>
    left.map((v, axis) => lerp(v, right[axis], k ? 1 - inset : inset)),
  );
  // the slopes go on beyond the walls: out and down
  const half = Math.hypot(a[0] - d[0], a[1] - d[1]) / 2 || 1,
    along = unit3([right[0] - left[0], 0, right[1] - left[1]]),
    aside = unit3([a[0] - d[0], 0, a[1] - d[1]]);
  const drop = (rise / half) * over,
    low = eaves - drop + 0.12,
    top = eaves + rise + 0.12;
  const out = (p, s, t) => [
    p[0] + along[0] * over * s + aside[0] * over * t,
    p[1] + along[2] * over * s + aside[2] * over * t,
  ];
  const [A, B, C, D] = [out(a, -1, 1), out(b, 1, 1), out(c, 1, -1), out(d, -1, -1)];
  const ends = inset ? ridge : [out(ridge[0], -1, 0), out(ridge[1], 1, 0)];
  const p3 = ([x, z], y) => [x, y, z],
    slope = Math.hypot(half + over, rise + drop);
  const run = (p) => p[0] * along[0] + p[1] * along[2];
  const slopeQuad = (p, q, r, s, lookNow, lift) =>
    sketch.quad(
      [p3(p, low - lift), p3(q, low - lift), p3(r, top - lift), p3(s, top - lift)],
      [
        [run(p), 0],
        [run(q), 0],
        [run(r), slope],
        [run(s), slope],
      ],
      lookNow,
    );
  const thick = isThatch ? 0.3 : 0.14;
  slopeQuad(A, B, ends[1], ends[0], look, 0);
  slopeQuad(C, D, ends[0], ends[1], look, 0);
  slopeQuad(B, A, ends[0], ends[1], under, thick);
  slopeQuad(D, C, ends[1], ends[0], under, thick);
  const edge = {
    colour: isThatch ? colour : under.colour,
    kind: isThatch ? SKIN.thatch : SKIN.plain,
  };
  sketch.wall(A, B, low - thick, low, edge);
  sketch.wall(C, D, low - thick, low, edge);
  for (const [p, q, end, wallA, wallB] of [
    [D, A, 0, d, a],
    [B, C, 1, b, c],
  ]) {
    if (inset) {
      const length = Math.hypot(p[0] - q[0], p[1] - q[1]);
      sketch.triangle(
        [p3(p, low), p3(q, low), p3(ends[end], top)],
        [
          [0, 0],
          [length, 0],
          [length / 2, slope],
        ],
        look,
      );
      sketch.wall(p, q, low - thick, low, edge);
      continue;
    }
    // the gable closes the wall up to the ridge, and the edge of the roof runs along it
    const peak = ridge[end];
    sketch.triangle(
      [p3(wallA, eaves), p3(wallB, eaves), p3(peak, eaves + rise)],
      [
        [0, -0.01],
        [2 * half, -0.01],
        [half, -rise],
      ],
      wall,
    );
    for (const [from, to] of [
      [p, ends[end]],
      [ends[end], q],
    ]) {
      const isRising = from === p,
        [y0, y1] = isRising ? [low, top] : [top, low];
      sketch.quad(
        [p3(from, y0 - thick), p3(to, y1 - thick), p3(to, y1), p3(from, y0)],
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
        edge,
      );
    }
  }
  if (details && !isThatch && dice > 0.3) {
    const at = ridge[0].map(
        (v, axis) => lerp(v, ridge[1][axis], 0.2 + 0.5 * dice) + aside[axis * 2] * 0.9,
      ),
      size = 0.42;
    const corners = [
      [-1, 1],
      [1, 1],
      [1, -1],
      [-1, -1],
    ].map(([s, t]) => [
      at[0] + (along[0] * s + aside[0] * t) * size,
      at[1] + (along[2] * s + aside[2] * t) * size,
    ]);
    const isRight = signedArea(corners) < 0;
    sketch.block(isRight ? corners : corners.reverse(), top - rise * 0.8, top + 0.75, {
      colour: linearRgb('#8f6c58'),
      kind: SKIN.masonry,
    });
  }
}

/** A low wall around a flat roof. */
function addFlatRoof(sketch, body, eaves, wall, colour) {
  const inner = shrunk(body, 0.3);
  sketch.lid(inner, eaves, {
    colour: shiftedRgb(colour, 'buildings.roofs'),
    kind: SKIN.earth,
  });
  body.forEach((a, k) => {
    const next = (k + 1) % body.length;
    sketch.wall(a, body[next], eaves, eaves + 0.6, {...wall, bay: 0});
    sketch.wall(inner[next], inner[k], eaves, eaves + 0.6, {...wall, bay: 0});
    sketch.quad(
      [a, body[next], inner[next], inner[k]].map(([x, z]) => [x, eaves + 0.6, z]),
      [a, body[next], inner[next], inner[k]],
      {...wall, bay: 0},
    );
  });
}

function addDome(sketch, body, eaves, wall) {
  addFlatRoof(sketch, body, eaves, wall, '#b8a888');
  const [cx, cz] = [0, 1].map((axis) => body.reduce((sum, p) => sum + p[axis], 0) / 4),
    side = Math.min(
      Math.hypot(body[0][0] - body[1][0], body[0][1] - body[1][1]),
      Math.hypot(body[1][0] - body[2][0], body[1][1] - body[2][1]),
    ),
    radius = side * 0.36,
    parts = 20;
  const ring = (r, y) =>
    Array.from({length: parts}, (_, k) => {
      const [x, , z] = turnedBy((-k / parts) * Math.PI * 2, r);
      return [cx + x, y, cz + z];
    });
  const drum = eaves + 1.8;
  sketch.block(
    ring(radius * 1.04, 0).map(([x, , z]) => [x, z]),
    eaves,
    drum,
    {...wall, bay: 0},
  );
  const look = {colour: linearRgb('#c9c0ac'), kind: SKIN.tiles};
  for (let level = 0; level < 7; level++) {
    const [t0, t1] = [level, level + 1].map((n) => (n / 7) * Math.PI * 0.5),
      low = ring(radius * Math.cos(t0), drum + radius * Math.sin(t0)),
      high = ring(Math.max(0.05, radius * Math.cos(t1)), drum + radius * Math.sin(t1));
    for (let k = 0; k < parts; k++) {
      const next = (k + 1) % parts,
        corners = [low[k], low[next], high[next], high[k]],
        at = [
          [k, t0 * 2],
          [k + 1, t0 * 2],
          [k + 1, t1 * 2],
          [k, t1 * 2],
        ].map(([u, v]) => [(u / parts) * radius * 6.28, v * radius * 0.5]);
      for (const n of [0, 1, 2, 0, 2, 3]) {
        const p = corners[n],
          out = unit3([p[0] - cx, p[1] - drum, p[2] - cz]);
        sketch.vertex(p, out, look.colour, at[n][0], at[n][1], look.kind);
      }
    }
  }
}

/** Merlons on a straight edge a→b, which has the outside on its left. */
function addBattlements(sketch, a, b, top, look) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]),
    count = Math.max(1, Math.round(length / 2.4)),
    way = [(b[0] - a[0]) / length, (b[1] - a[1]) / length],
    inward = [-way[1] * 0.55, way[0] * 0.55];
  const at = (s, depth) => [
    a[0] + way[0] * s + inward[0] * depth,
    a[1] + way[1] * s + inward[1] * depth,
  ];
  const strip = (from, to, low, high) =>
    sketch.block([at(from, 0), at(to, 0), at(to, 1), at(from, 1)], low, high, look);
  strip(0, length, top, top + PARAPET_M * 0.5);
  for (let k = 0; k < count; k++) {
    const pitch = length / count;
    strip((k + 0.22) * pitch, (k + 0.78) * pitch, top + PARAPET_M * 0.5, top + PARAPET_M + 0.7);
  }
}

/** One stretch of a town wall as panels, each level on its own ground. */
function addTownWall(sketch, a, b, half, middle) {
  const [ox, oz] = sketch.origin,
    length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (length < 0.1) return;
  const count = Math.max(1, Math.round(length / WALL_PANEL_M)),
    way = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  // the outside is where the town is not
  const right = [-way[1], way[0]],
    isOutRight = right[0] * (a[0] - middle[0]) + right[1] * (a[1] - middle[1]) > 0;
  const look = {
    colour: builtRgb(STONES[1], '#8a7a66', 'palette.rock'),
    kind: SKIN.masonry,
    isFromBelow: true,
  };
  const point = (s, side) => [
    a[0] + way[0] * s + right[0] * half * side,
    a[1] + way[1] * s + right[1] * half * side,
  ];
  for (let k = 0; k < count; k++) {
    const [from, to] = [(k * length) / count, ((k + 1) * length) / count];
    const outline = [point(from, 1), point(from, -1), point(to, -1), point(to, 1)],
      {low, high} = groundUnder(outline),
      here = outline.map(([x, z]) => [x - ox, z - oz]);
    const ring = signedArea(here) < 0 ? here : here.slice().reverse(),
      top = Math.round((high + TOWN_WALL_M) / 0.6) * 0.6, // steps, not a slant
      first = sketch.count;
    sketch.block(ring, low - 0.6, top, look);
    const [outerA, outerB] = isOutRight ? [here[3], here[0]] : [here[1], here[2]];
    addBattlements(sketch, outerA, outerB, top, look);
    sketch.note(first, {outline, eaves: top});
  }
}

function addTower(sketch, [x, y, scale = 1], isSquare) {
  const centre = [fromMapPx(x), fromMapPx(y)],
    radius = 4 * scale,
    parts = isSquare ? 4 : 14;
  const [ox, oz] = sketch.origin,
    ring = (r) =>
      Array.from({length: parts}, (_, k) => {
        const [dx, , dz] = turnedBy((-(k + 0.5) / parts) * Math.PI * 2, r);
        return [centre[0] + dx, centre[1] + dz];
      });
  const {low, high} = groundUnder(ring(radius)),
    top = high + 12.4,
    look = {
      colour: builtRgb(STONES[0], '#7d6d5a', 'palette.rock'),
      kind: SKIN.masonry,
      isFromBelow: true,
    };
  const first = sketch.count,
    here = (r) => ring(r).map(([px, pz]) => [px - ox, pz - oz]);
  sketch.block(here(radius * 1.12), low - 0.6, high + 1.2, look);
  sketch.block(here(radius), high + 1, top - 1.1, look);
  const crown = here(radius * 1.13);
  sketch.block(crown, top - 1.2, top, look);
  crown.forEach((a, k) => addBattlements(sketch, crown[(k + 1) % parts], a, top, look));
  sketch.note(first, {outline: ring(radius * 1.12), eaves: top});
}

/* ---------- towns in blocks ---------- */

const BLOCK_M = 70; // a town is built block by block: a whole one takes many frames

/**
 * Cuts a town into blocks that are built one by one.
 * @returns {{town: object, middle: number[], part: object, box: number[]}[]} middle: of the town, m;
 *   part: what stands in the block; box: in map pixels
 */
function townBlocks(town) {
  const blocks = new Map();
  const blockAt = ([x, y]) => {
    const [i, j] = [x, y].map((px) => Math.floor(fromMapPx(px) / BLOCK_M)),
      key = plotKey(i, j);
    if (!blocks.has(key))
      blocks.set(key, {buildings: [], walls: [], towers: [], streets: [], bridges: []});
    return blocks.get(key);
  };
  const centre = (pts) =>
    [0, 1].map((axis) => pts.reduce((sum, p) => sum + p[axis], 0) / pts.length);
  for (const building of town.buildings)
    if (building.pts.length) blockAt(centre(building.pts)).buildings.push(building);
  for (const {pts, closed, thick, square, towers} of town.walls) {
    const last = pts.length - (closed ? 0 : 1);
    for (let k = 0; k < last; k++) {
      const ends = [pts[k], pts[(k + 1) % pts.length]];
      blockAt(centre(ends)).walls.push({pts: ends, half: thick || 2.5});
    }
    for (const tower of towers) blockAt(tower).towers.push({pts: [tower], tower, isSquare: square});
  }
  for (const street of town.streets)
    if (!street.bridge && street.pts.length) blockAt(centre(street.pts)).streets.push(street);
  for (const bridge of bridgeLines(town)) blockAt(centre(bridge.pts)).bridges.push(bridge);
  const middle = [fromMapPx(town.x), fromMapPx(town.y)];
  return [...blocks.values()].map((part) => ({town, middle, part, box: partBox(part)}));
}

/** Bounds of a block in map pixels, with room for the width of what lies in it. */
function partBox(part) {
  const pts = Object.values(part).flatMap((list) => list.flatMap((one) => one.pts)),
    edge = 8 / mppNow();
  const reach = (axis, pick) =>
    pts.reduce((v, p) => pick(v, p[axis]), pick === Math.min ? 1e9 : -1);
  return [
    reach(0, Math.min) - edge,
    reach(1, Math.min) - edge,
    reach(0, Math.max) + edge,
    reach(1, Math.max) + edge,
  ];
}

/** One block of a town as one mesh, null when nothing of it can be drawn. */
function blockMesh3D({middle, part, box}, hasDetails) {
  const sketch = new BuildSketch([
    fromMapPx((box[0] + box[2]) / 2),
    fromMapPx((box[1] + box[3]) / 2),
  ]);
  for (const building of part.buildings) addHouse(sketch, building, hasDetails);
  for (const {pts, half} of part.walls) {
    const [a, b] = pts.map((p) => p.map(fromMapPx));
    addTownWall(sketch, a, b, half, middle);
  }
  for (const {tower, isSquare} of part.towers) addTower(sketch, tower, isSquare);
  addStreets(sketch, part.streets);
  addBridges(sketch, part.bridges);
  return sketch.mesh();
}
