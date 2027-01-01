/* ================= Walk mode: houses, walls, bridges and trees in the way ================= */
// Whatever a town is built of is noted while its mesh is made (see BuildSketch.note), so that the
// walker and the crosshair meet exactly what is drawn. Metres from the middle of the map, heights as
// they are shown.
const SOLIDS_M = 40; // around the walker, where buildings are looked at
const SOLID_GRIP_M = 0.5; // whoever is on a deck or a roof stays on it over a difference of this height
const BRIDGE_RAIL_M = 0.95;
const BRIDGE_EDGE_M = 0.4; // width of a parapet
const AIM_TREES_M = 400; // the crosshair meets trees up to here
const AIM_SHRUBS_M = 60;

/** Calls `visit` for everything built whose bounds come near a point. */
const builtMeshes = () => [...(T3.towns || []), ...(T3.placed?.items.values() || [])];
function eachSolidNear(x, z, reach, visit) {
  for (const {mesh} of builtMeshes()) {
    const solids = mesh?.userData.solids;
    if (!solids || !isInBounds(mesh.userData.bounds, x, z, reach)) continue;
    for (const solid of solids) if (isInBounds(solid.bounds, x, z, reach)) visit(solid);
  }
}

const isInBounds = ([west, , north, east, , south], x, z, reach) =>
  x > west - reach && x < east + reach && z > north - reach && z < south + reach;

/** @returns {{blocks: object[], bridges: object[], lanes: object[]}} what stands near a point */
function nearSolids(x, z, reach) {
  const found = {blocks: [], bridges: [], lanes: []};
  eachSolidNear(x, z, reach, (solid) => {
    if (solid.bridge) found.bridges.push(solid);
    else if (solid.lane) found.lanes.push(solid.lane);
    else found.blocks.push(solid);
  });
  for (const {mesh} of ROADS.pieces)
    for (const solid of mesh?.userData.solids || []) {
      if (!isInBounds(solid.bounds, x, z, reach)) continue;
      if (solid.bridge) found.bridges.push(solid);
      else if (solid.lane) found.lanes.push(solid.lane);
    }
  return found;
}

/** Height of the roof or of the crest over a point, -Infinity beside it. */
function solidTop(solid, x, z) {
  const down = {origin: [x, solid.bounds[4] + 1, z], way: [0, -1, 0]},
    distance = rayToTriangles(down, solid);
  return Number.isFinite(distance) ? down.origin[1] - distance : -Infinity;
}

/** Whether a body of the usual width touches an outline. */
function isAtBlock({outline, bounds}, x, z) {
  if (!isInBounds(bounds, x, z, WALK_BODY)) return false;
  return obstacleDistance({outline, half: 0}, x, z) < WALK_BODY;
}

/**
 * The deck of a bridge over or under a point.
 * @returns {{aside: number, across: number[], level: number, low: number}|null} metres from the
 *   middle line and the direction they are counted in, heights of the deck and of the vault under it
 */
function bridgeAt({bridge: {rows, half}, bounds}, x, z) {
  if (!isInBounds(bounds, x, z, 0)) return null;
  for (let k = 1; k < rows.length; k++) {
    const [p, q] = [rows[k - 1], rows[k]],
      dx = q.at[0] - p.at[0],
      dz = q.at[1] - p.at[1],
      length = Math.hypot(dx, dz) || 1;
    const along = ((x - p.at[0]) * dx + (z - p.at[1]) * dz) / length,
      aside = ((z - p.at[1]) * dx - (x - p.at[0]) * dz) / length;
    if (along < -0.02 || along > length + 0.02 || Math.abs(aside) > half + BRIDGE_EDGE_M) continue;
    const t = along / length;
    return {
      aside,
      across: [-dz / length, dx / length],
      level: lerp(p.level, q.level, t),
      low: lerp(p.low, q.low, t),
    };
  }
  return null;
}

/** How much a street or a road lies above the ground at a point. */
function pavingAt(lanes, x, z) {
  let lift = 0;
  for (const {line, half, lift: high} of lanes)
    for (let k = 1; k < line.length; k++) {
      const away = segmentDistance(line[k - 1], line[k], x, z);
      if (away < half + 0.2) lift = Math.max(lift, high * clamp((half + 0.2 - away) / 0.3, 0, 1));
    }
  return lift;
}

/**
 * How high an edge the feet get onto without a jump. The setting belongs to walking among obstacles: neither a flight
 * nor a walk through walls takes steps.
 */
const climbHeight = () =>
  walkOptions.passage === 'solid' && !WALK.isFlying ? walkOptions.step : SOLID_GRIP_M;

/** The same for a deck. A sloping one must not be lost by whoever is on a bridge, however small their step is. */
const deckReach = () =>
  WALK.deck === null ? climbHeight() : Math.max(climbHeight(), SOLID_GRIP_M);

/** Whether the walker stood on this very building at the end of the last step. */
function isUnderWalker(solid) {
  const {isStanding, ground, y} = WALK;
  if (!isStanding || !ground || !isInBounds(solid.bounds, ground.x, ground.z, 0)) return false;
  return Math.abs(y - solidTop(solid, ground.x, ground.z)) < SOLID_GRIP_M;
}

/** Whether feet at a height get onto the top of a building: by a step, or along its roof. */
function isWithinStep(solid, feet, top) {
  if (feet >= top - climbHeight()) return true;
  return feet >= top - SOLID_GRIP_M && isUnderWalker(solid);
}

/** The room of somebody in the open, with what is built there. Heights as they are shown. */
function roomAmong({blocks, bridges, lanes}, x, feet, z, floor) {
  const room = {floor, ceiling: Infinity};
  if (lanes.length) room.floor = Math.max(floor, standAt(x, z) + pavingAt(lanes, x, z));
  for (const solid of bridges) {
    const at = bridgeAt(solid, x, z);
    if (!at) continue;
    if (feet >= at.level - deckReach()) {
      const isRail = Math.abs(at.aside) > solid.bridge.half;
      room.floor = Math.max(
        room.floor,
        at.level + (isRail && feet >= at.level + BRIDGE_RAIL_M - deckReach() ? BRIDGE_RAIL_M : 0),
      );
    } else room.ceiling = Math.min(room.ceiling, at.low);
  }
  for (const solid of blocks) {
    if (!isInBounds(solid.bounds, x, z, 0)) continue;
    const top = solidTop(solid, x, z);
    if (isWithinStep(solid, feet, top)) room.floor = Math.max(room.floor, top);
  }
  return room;
}

/** Whether a body with its feet at a height cannot be at a place. */
function isBlocked({blocks, bridges}, x, feet, z) {
  for (const solid of blocks) {
    if (feet >= solid.bounds[4] || feet + walkEye() < solid.bounds[1]) continue;
    if (!isAtBlock(solid, x, z)) continue;
    // over a roof one may be, inside the walls not
    if (!isWithinStep(solid, feet, Math.max(solidTop(solid, x, z), solid.eaves))) return true;
  }
  for (const solid of bridges) {
    const at = bridgeAt(solid, x, z);
    if (!at) continue;
    const isOver = feet >= at.level - deckReach();
    if (isOver) {
      const isAtRail = Math.abs(at.aside) > solid.bridge.half - WALK_BODY;
      if (isAtRail && feet < at.level + BRIDGE_RAIL_M - 0.05) return true;
    } else if (at.low - feet < 1) return true; // a pier, or the vault comes down to the ground
  }
  return false;
}

/** Height of the deck that carries somebody with their feet at a height, null when none does. */
function deckUnder({bridges}, x, feet, z) {
  for (const solid of bridges) {
    const at = bridgeAt(solid, x, z);
    // from below it carries exactly those whom it lifts, see roomAmong
    if (at && feet >= at.level - deckReach() && feet < at.level + SOLID_GRIP_M) return at.level;
  }
  return null;
}

/**
 * The place on the deck of a bridge for a start at a point.
 * @param {number} [height] shown height of what was pointed at
 * @returns {{x: number, z: number, level: number}|null} null when no deck lies there, or above it
 */
function placeOnDeck(x, z, height = Infinity) {
  for (const solid of nearSolids(x, z, 0).bridges) {
    const at = bridgeAt(solid, x, z);
    if (!at || height < at.level - SOLID_GRIP_M) continue;
    // away from the parapet
    const room = solid.bridge.half - WALK_BODY - 0.05,
      shift = clamp(at.aside, -room, room) - at.aside;
    return {x: x + at.across[0] * shift, z: z + at.across[1] * shift, level: at.level};
  }
  return null;
}

/** The free place nearest to a point, the point itself when nothing stands there. */
function freePlace(x, z) {
  const REACH_M = 40,
    around = nearSolids(x, z, REACH_M + 2);
  const isFree = (px, pz) => {
    const ground = groundAtM(px, pz);
    return !isBlocked(around, px, toShown(ground), pz) && waterAtM(px, pz, ground) <= ground;
  };
  if (!isBlocked(around, x, toShown(groundAtM(x, z)), z)) return [x, z];
  for (let away = 0.5; away < REACH_M; away += 0.5)
    for (let k = 0; k < 16; k++) {
      const [dx, , dz] = turnedBy((k / 16) * Math.PI * 2, away);
      if (isFree(x + dx, z + dz)) return [x + dx, z + dz];
    }
  return [x, z];
}

/* ---------- what the crosshair meets ---------- */

/** Where a ray enters a box [west, low, north, east, high, south], Infinity beside it. */
function rayToBox({origin, way}, box) {
  let near = 0,
    far = Infinity;
  for (let axis = 0; axis < 3; axis++) {
    if (Math.abs(way[axis]) < 1e-9) {
      if (origin[axis] < box[axis] || origin[axis] > box[axis + 3]) return Infinity;
      continue;
    }
    const a = (box[axis] - origin[axis]) / way[axis],
      b = (box[axis + 3] - origin[axis]) / way[axis];
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  return near <= far ? near : Infinity;
}

/** Distance to the faces of one building. */
function rayToTriangles({origin, way}, {first, last, mesh}) {
  const {array} = mesh.geometry.attributes.position,
    {upm} = built;
  const at = origin.map((v, axis) => v - mesh.position.getComponent(axis) / upm);
  let nearest = Infinity;
  const corner = (k) => [array[k] / upm, array[k + 1] / upm, array[k + 2] / upm];
  for (let k = first * 3; k < last * 3; k += 9) {
    const a = corner(k),
      ab = minus3(corner(k + 3), a),
      ac = minus3(corner(k + 6), a),
      p = cross3(way, ac),
      det = dot3(ab, p);
    if (Math.abs(det) < 1e-9) continue;
    const from = minus3(at, a),
      u = dot3(from, p) / det;
    if (u < 0 || u > 1) continue;
    const q = cross3(from, ab),
      v = dot3(way, q) / det;
    if (v < 0 || u + v > 1) continue;
    const t = dot3(ac, q) / det;
    if (t > 0 && t < nearest) nearest = t;
  }
  return nearest;
}

/** Metres along a ray to a building, a town wall or a bridge nearer than `limit`. */
function rayToSolids(ray, limit) {
  let nearest = limit;
  for (const {mesh} of builtMeshes()) {
    const {solids, bounds} = mesh?.userData || {};
    if (!solids || rayToBox(ray, bounds) >= nearest) continue;
    for (const solid of solids) {
      if (solid.lane || rayToBox(ray, solid.bounds) >= nearest) continue;
      nearest = Math.min(nearest, rayToTriangles(ray, solid));
    }
  }
  return nearest;
}

/** Metres along a ray to a trunk or a crown nearer than `limit`; both are taken as simple volumes. */
function rayToTrees(ray, limit) {
  if (!PLANTS.group) return limit;
  const {origin, way} = ray,
    most = Math.min(limit, AIM_TREES_M * plantSwitches.uReach.value),
    flat = Math.hypot(way[0], way[2]) || 1e-6;
  let nearest = most;
  for (const {i, j, data} of PLANTS.plots.values()) {
    if (!data) continue;
    const dx = i * PLOT_M - origin[0],
      dz = j * PLOT_M - origin[2],
      box = [dx - 8, -1e5, dz - 8, dx + PLOT_M + 8, 1e5, dz + PLOT_M + 8];
    if (rayToBox({origin: [0, 0, 0], way}, box) >= nearest) continue;
    for (let k = 0; k < data.length; k += PLANT_NUMBERS) {
      const east = data[k] + dx,
        south = data[k + 2] + dz,
        along = (east * way[0] + south * way[2]) / flat,
        aside = Math.abs(east * way[2] - south * way[0]) / flat;
      if (along < 0 || along / flat > nearest + 8 || aside > 9) continue;
      const foot = toShown(data[k + 1]) - origin[1];
      nearest = Math.min(nearest, rayToTree({along, aside, foot}, data, k, way[1], flat));
    }
  }
  return nearest < most ? nearest : limit;
}

function rayToTree({along, aside, foot}, data, k, up, flat) {
  const species = Math.floor(data[k + 5] / PLANT_VARIANTS),
    size = data[k + 4],
    isShrub = species === SHRUB_KIND,
    {height, crown} = PLANT_KINDS[species],
    [width, low] = crown;
  if (isShrub && along > AIM_SHRUBS_M) return Infinity;
  const tall = height * size,
    trunk = 0.17 * size;
  if (!isShrub && aside < trunk) {
    const t = (along - Math.sqrt(trunk * trunk - aside * aside)) / flat,
      y = t * up - foot;
    if (t > 0 && y > 0 && y < tall * 0.8) return t;
  }
  // the crown: an ellipsoid from its lowest leaves to the top
  const wide = width * size,
    half = (tall * (1 - low)) / 2,
    middle = foot + tall - half;
  const a = (flat / wide) ** 2 + (up / half) ** 2,
    b = (along * flat) / wide ** 2 + (middle * up) / half ** 2,
    c = (along / wide) ** 2 + (aside / wide) ** 2 + (middle / half) ** 2 - 1,
    root = b * b - a * c;
  if (root < 0 || c < 0) return Infinity;
  const t = (b - Math.sqrt(root)) / a;
  return t > 0 ? t : Infinity;
}

/** Metres to what the crosshair covers: like rayDistance, and trees nearby. */
const aimDistance = (ray) => rayToTrees(ray, rayDistance(ray));
