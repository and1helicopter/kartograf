/* ================= Walk mode: where the walker is and how they move ================= */
// Everything is in metres from the middle of the map (x east, z south). `y` is the height of the
// feet as it is shown: stretched by the vertical scale of the view, 0 at the base height of the
// terrain. A step depends only on the time and the keys, so that a test can drive it.
const WALK = {
  isOn: false,
  isAiming: false, // the next click on the ground is where the walk starts
  isFlying: false,
  isInside: false, // a bore
  isInPit: false, // the open cutting where a bore comes out of the ground
  isBeforePortal: false, // in the stretch between a portal and the open air
  isStanding: true,
  isHovering: false, // over the sea where the walk began, no key pressed yet
  x: 0,
  y: 0,
  z: 0,
  speedX: 0,
  speedY: 0,
  speedZ: 0,
  yaw: 0, // degrees, 0 looks north, 90 east
  pitch: 0,
  eye: 1.7, // height of the eye above the feet now: less under a low ceiling
  walkSpeed: 5,
  flySpeed: 120,
  keys: new Set(), // codes of the keys that are down
  deck: null, // height of the bridge under the feet, or of the one that new ground has covered
  drift: 0, // the shown ground is this much above the new one that replaces it
  driftAge: 0,
  ground: null, // {x, z, height} of the last step, to notice a new shape under the feet
  bores: [], // stretches of tunnels near the walker, see nearBores
  solids: {blocks: [], bridges: [], lanes: []}, // buildings and roads near the walker
  dug: [], // all bores of the map as they were in the last step
  boresFrom: null, // the place both were looked up at
};
/** The eye above the feet of somebody who stands upright, m. */
const walkEye = () => walkOptions.eye;
const WALK_TICK = 1 / 60; // longest step of the simulation, s
const WALK_RUN = 6; // times faster with Shift, as in KartografWalker.cs
const WALK_FLY_RUN = 4;
const WALK_JUMP = 6; // m/s
const WALK_GRAVITY = 20; // m/s²
const WALK_GIVE = 0.06; // seconds to reach a new speed
const WALK_CLIMB = 0.05; // the least that the feet may rise in one step, m
const WALK_BODY = 0.35; // half the width of the walker
const WALK_WAIST = 1.2; // ground higher than this over the feet is a wall for who comes out of a bore
const NEAR_BORE_EDGE = 2; // half widths from the middle of a bore: its wall and the rock behind it
const WALK_WADE = 1; // the feet go no deeper under water
const SHAFT_LOOK_M = 5; // more than one falls in a step
const WALK_BORES_M = 30; // around the walker, where tunnels are looked at
const SLIDES = [0, 25, -25, 50, -50, 72, -72]; // degrees off the way along a wall

const walkHalf = () => meta.km * 500;
const toAltitude = (y) => y / vExag() + built.baseH;
const toShown = (altitude) => (altitude - built.baseH) * vExag();
const walkPixel = (metres) => clamp((metres / (meta.km * 1000) + 0.5) * N, 0, N - 1e-6);
const groundAtM = (x, z) => surfaceAt(walkPixel(x), walkPixel(z));

/** Level of the sea or of a lake over a point, -Infinity on land. */
function waterAtM(x, z, ground) {
  if (!v3.water) return -Infinity;
  const i = Math.floor(walkPixel(z)) * N + Math.floor(walkPixel(x)),
    lake = lakeLvl ? lakeLvl[i] : NaN;
  if (lake > ground) return lake;
  return ground < seaLevel() ? seaLevel() : -Infinity;
}

/** Stretches of the tunnels that pass within `reach` metres of a point, as short bores. */
function nearBores(x, z, reach) {
  const found = [];
  for (const {bore} of BORES.solids.values()) {
    const {rings, radius, marks, isChamber} = bore,
      portals = isChamber ? [-Infinity, Infinity] : [marks[0], marks.at(-1)],
      limit = reach + 2 * radius;
    let first = -1;
    for (let k = 1; k <= rings.length; k++) {
      const isNear = k < rings.length && spanDistance(rings[k - 1].at, rings[k].at, x, z) < limit;
      if (isNear && first < 0) first = k - 1;
      if (!isNear && first >= 0) {
        found.push({rings: rings.slice(first, k), radius, portals});
        first = -1;
      }
    }
  }
  return found;
}

function spanDistance(a, b, x, z) {
  const dx = b[0] - a[0],
    dz = b[2] - a[2],
    t = clamp(((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(a[0] + dx * t - x, a[2] + dz * t - z);
}

/** The bore around a point, null in the open or in the rock (further from its middle than `edge`). */
function boreAround(bores, x, altitude, z, edge = 1) {
  for (const bore of bores) {
    const at = boreAt(bore, x, altitude, z);
    if (at && at.edge < edge) return at;
  }
  return null;
}

/**
 * The bore around somebody whose feet are at a height. Where two spans of a steep bore meet, the
 * floor differs by up to a decimetre with the height one looks from: from the upper value one sees
 * the lower one and back. The middle of both does not depend on where the feet were.
 */
function boreUnderFeet(bores, x, feet, z) {
  const lookFrom = (at) => boreAround(bores, x, at.floor + 1, z) || at;
  const first = boreAround(bores, x, feet + 1, z);
  if (!first) return null;
  if (first.round > 0.05)
    return {...first, floor: rockBelow(bores, [x, feet + 1, z], SHAFT_LOOK_M)};
  const second = lookFrom(first),
    third = lookFrom(second),
    floor = (second.floor + third.floor) / 2;
  // a dead end is closed above the plane of its floor
  const lowest = rockBelow(bores, [x, feet + 1, z], clamp(feet + 1 - floor, 0, SHAFT_LOOK_M));
  return {...third, floor: Math.max(floor, lowest - 0.3)};
}

/**
 * A shaft has no floor of its own: one stands where the bore ends below, at a dead end or a corner.
 * @param {number[]} from a place inside the bore
 * @param {number} depth how far down to look
 * @returns {number} height of the rock below, or the deepest that was looked at
 */
function rockBelow(bores, [x, y, z], depth) {
  const isOpen = (height) => !!boreAround(bores, x, height, z);
  let open = y;
  while (open > y - depth && isOpen(open - 0.25)) open -= 0.25;
  if (open <= y - depth) return open;
  let rock = open - 0.25;
  for (let k = 0; k < 6; k++) {
    const middle = (rock + open) / 2;
    if (isOpen(middle)) open = middle;
    else rock = middle;
  }
  return open;
}

/**
 * What is under and over somebody whose feet are at a height.
 * @returns {{floor: number, ceiling: number, isInside: boolean, isInPit: boolean, isRock: boolean,
 *   ground: number}} altitudes in metres; isRock: the place is taken by the ground
 */
function walkRoom(x, feet, z, {bores, solids} = WALK) {
  const ground = groundAtM(x, z),
    inside = bores.length ? boreUnderFeet(bores, x, feet, z) : null;
  if (inside && ground >= inside.floor) {
    const ceiling = ground > inside.ceiling ? inside.ceiling : Infinity;
    return {floor: inside.floor, ceiling, isInside: true, isInPit: false, isRock: false, ground};
  }
  // the ground is cut away where a bore comes out of it
  const cut = bores.length ? boreAround(bores, x, ground, z) : null;
  if (cut) {
    const floor = Math.min(cut.floor, ground);
    return {
      floor,
      ceiling: Infinity,
      isInside: false,
      isInPit: ground > feet + WALK_WAIST,
      isRock: floor > feet + WALK_WAIST,
      ground,
    };
  }
  const open = Math.max(ground, waterAtM(x, z, ground) - WALK_WADE),
    {floor, ceiling} = roomAmong(solids, x, toShown(feet), z, toShown(open));
  return {
    floor: toAltitude(floor),
    ceiling: toAltitude(ceiling),
    isInside: false,
    isInPit: false,
    isRock: ground > feet + WALK_WAIST,
    ground,
  };
}

/** Whether the walker is in a tunnel or in the open pit where one begins: rock is all around. */
const isInHole = () => WALK.isInside || WALK.isInPit;

/**
 * Altitude of the feet. While they still follow a ground that has got finer, it is the height they
 * are going to: the new ground must not be taken for rock around them.
 */
const feetAltitude = () => toAltitude(WALK.y - (isInHole() ? 0 : driftNow()));

/** Feet on open ground: neither in the air, on a bridge nor in a tunnel. */
const isOnGround = () => !WALK.isFlying && WALK.deck === null && !isInHole();

const SLOPE_LOOKS_M = [0.5, 2]; // the ground is measured so far ahead

/** Whether the ground ahead rises more than the settings let the walker climb; down one may always go. */
function isTooSteep(x, z, way) {
  const {slope, step} = walkOptions;
  const length = Math.hypot(...way);
  if (slope >= WALK_RANGES.slope.to || !isOnGround() || !length) return false;
  const from = toShown(groundAtM(x, z));
  const grade = Math.tan((slope * Math.PI) / 180);
  return SLOPE_LOOKS_M.some((ahead) => {
    const [east, south] = way.map((part) => (part / length) * ahead);
    return toShown(groundAtM(x + east, z + south)) - from > step + ahead * grade;
  });
}

/** Whether a step ends in the wall of a tunnel or of a building. */
function isWalled(x, z, way) {
  if (walkOptions.passage === 'free') return false;
  if (isTooSteep(x, z, way)) return true;
  if (!isInHole()) return isBuiltUp(x, z, way);
  const length = Math.hypot(...way) || 1;
  return walkRoom(
    x + way[0] + (way[0] / length) * WALK_BODY,
    toAltitude(WALK.y),
    z + way[1] + (way[1] / length) * WALK_BODY,
  ).isRock;
}

/** Whether something built lies on the way; a fast flight must not jump over a wall. */
function isBuiltUp(x, z, way) {
  const {blocks, bridges} = WALK.solids;
  if (!blocks.length && !bridges.length) return false;
  // whoever is inside already, because a house has moved, finds the way out
  if (isBlocked(WALK.solids, x, WALK.y, z)) return false;
  const steps = clamp(Math.ceil(Math.hypot(...way) / 0.6), 1, 60);
  for (let k = 1; k <= steps; k++)
    if (isBlocked(WALK.solids, x + (way[0] * k) / steps, WALK.y, z + (way[1] * k) / steps))
      return true;
  return false;
}

/** Moves along the ground; along the wall where a tunnel or a building does not let through. */
function walkAlong(dx, dz) {
  const half = walkHalf();
  for (const degrees of SLIDES) {
    const angle = (degrees * Math.PI) / 180,
      c = Math.cos(angle),
      s = Math.sin(angle);
    const way = [(dx * c - dz * s) * c, (dx * s + dz * c) * c];
    if (isWalled(WALK.x, WALK.z, way)) continue;
    WALK.x = clamp(WALK.x + way[0], -half, half);
    WALK.z = clamp(WALK.z + way[1], -half, half);
    return;
  }
}

/** The ground may get finer under the feet: they go to the new height as the picture does. */
function followNewGround(dt) {
  const last = WALK.ground;
  WALK.driftAge += dt;
  if (!last || isInHole() || WALK.deck !== null) return; // those go with the bore or the bridge
  const change = toShown(last.height) - toShown(groundAtM(last.x, last.z));
  if (Math.abs(change) < 1e-4) return;
  WALK.drift = driftNow() + change;
  WALK.driftAge = 0;
}
/** A bridge is built anew when the ground gets finer: whoever stands on it goes with it. */
function followNewDeck() {
  if (WALK.deck === null) return;
  const deck = placeOnDeck(WALK.x, WALK.z);
  if (deck && deck.level !== WALK.deck) WALK.y = deck.level;
}
/**
 * Height of the bridge that the walker stands on. Ground that rises above the deck lifts them off it,
 * but the bridge follows only some frames later: until then they still belong to it.
 */
function deckHere(ground) {
  if (!WALK.isStanding) return null;
  const level = deckUnder(WALK.solids, WALK.x, WALK.y, WALK.z);
  if (level !== null || WALK.deck === null) return level;
  const covered = placeOnDeck(WALK.x, WALK.z);
  return covered && covered.level < toShown(ground) ? covered.level : null;
}
const driftNow = () => WALK.drift * (1 - smooth(WALK.driftAge / CHUNK_BLEND));

/** Speed that the keys ask for, m/s: east, up, south. */
function wantedSpeed() {
  const {keys, isFlying} = WALK,
    down = (...codes) => +codes.some((code) => keys.has(code));
  let ahead = down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown'),
    aside = down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft');
  const length = Math.hypot(ahead, aside);
  if (length > 1) [ahead, aside] = [ahead / length, aside / length];
  const yaw = (WALK.yaw * Math.PI) / 180,
    pitch = isFlying ? (WALK.pitch * Math.PI) / 180 : 0,
    speed = walkPace(),
    flat = ahead * Math.cos(pitch);
  const climb = isFlying ? (down('Space') - down('KeyC')) * WALK.flySpeed : 0;
  return [
    (Math.sin(yaw) * flat + Math.cos(yaw) * aside) * speed,
    ahead * Math.sin(pitch) * speed + climb,
    (-Math.cos(yaw) * flat + Math.sin(yaw) * aside) * speed,
  ];
}

const isRunning = () => WALK.keys.has('ShiftLeft') || WALK.keys.has('ShiftRight');

/** The speed that is set now, with Shift, m/s. */
const walkPace = () =>
  WALK.isFlying
    ? WALK.flySpeed * (isRunning() ? WALK_FLY_RUN : 1)
    : WALK.walkSpeed * (isRunning() ? WALK_RUN : 1);

function stepFeet(floor, dt, run) {
  // steep ground is followed; a step up or down is taken within a few frames
  const reach = WALK_CLIMB + 3 * run,
    gap = floor - WALK.y;
  if (WALK.isStanding && gap <= 0 && gap > -0.3 - 1.5 * run) {
    WALK.y += Math.max(gap, -reach);
    WALK.speedY = 0;
    return;
  }
  if (gap < 0) {
    WALK.isStanding = false;
    WALK.y = Math.max(floor, WALK.y + WALK.speedY * dt - (WALK_GRAVITY * dt * dt) / 2);
    WALK.speedY -= WALK_GRAVITY * dt;
    if (WALK.y > floor) return;
  } else {
    const isCarried = WALK.drift !== 0 && WALK.driftAge < CHUNK_BLEND + dt; // the ground itself rises
    WALK.y = gap > 1 || isCarried ? floor : Math.min(floor, WALK.y + reach);
  }
  WALK.isStanding = true;
  WALK.speedY = 0;
}

/** Nobody stands on the roughness of the wall of a shaft: they slip off it and fall on. */
function slipOffWall() {
  const feet = toAltitude(WALK.y),
    at = boreAround(WALK.bores, WALK.x, feet + 1, WALK.z, 1.4);
  if (!at?.isShaft) return;
  const away = Math.hypot(...at.aside);
  if (away < WALK_BODY) return;
  const inwards = (metres) => [
    WALK.x - (at.aside[0] / away) * metres,
    WALK.z - (at.aside[1] / away) * metres,
  ];
  const drop = ([x, z]) => feet - rockBelow(WALK.bores, [x, feet + 1, z], SHAFT_LOOK_M),
    isOnLedge = () =>
      drop([WALK.x, WALK.z]) < 0.5 && [1, 2, 4].some((k) => drop(inwards(k * WALK_BODY)) > 1.5);
  if (at.edge < 1 && !isOnLedge()) return;
  [WALK.x, WALK.z] = inwards(Math.min(WALK_BODY, away));
}

/** The room of the walker. Nobody inside a tunnel gets to the surface through the rock. */
function roomHere() {
  const feet = feetAltitude(),
    room = walkRoom(WALK.x, feet, WALK.z);
  if (!room.isRock || !isInHole()) return room;
  // rock alone does not make a tunnel: when the bore is gone, the way is up to the ground
  const hasBore = !!boreAround(WALK.bores, WALK.x, feet + 1, WALK.z, NEAR_BORE_EDGE);
  return hasBore ? {...room, floor: feet, isInside: true} : room;
}

function tickWalk(dt) {
  const [east, up, south] = wantedSpeed(),
    ease = 1 - Math.exp(-dt / WALK_GIVE);
  WALK.speedX += (east - WALK.speedX) * ease;
  WALK.speedZ += (south - WALK.speedZ) * ease;
  const from = WALK.boresFrom;
  const run = Math.hypot(WALK.speedX, WALK.speedZ) * dt;
  if (Math.hypot(WALK.x - from.x, WALK.z - from.z) + run > WALK_BORES_M / 3) lookUpBores(run);
  if (run > 1e-7) walkAlong(WALK.speedX * dt, WALK.speedZ * dt);
  if (isInHole() && !WALK.isFlying) slipOffWall();
  if (!WALK.isFlying && WALK.isStanding && WALK.keys.has('Space')) {
    WALK.speedY = WALK_JUMP;
    WALK.isStanding = false;
  }
  const room = roomHere(),
    floor = toShown(room.floor) + (room.isInside ? 0 : driftNow());
  Object.assign(WALK, {isInside: room.isInside, isInPit: room.isInPit});
  if (WALK.isInside) WALK.drift = 0;
  if (WALK.isFlying) {
    WALK.speedY += (up - WALK.speedY) * ease;
    WALK.y = Math.max(floor, WALK.y + WALK.speedY * dt);
    WALK.isStanding = false;
  } else if (WALK.speedY > 0) {
    WALK.y = Math.max(floor, WALK.y + WALK.speedY * dt - (WALK_GRAVITY * dt * dt) / 2);
    WALK.speedY -= WALK_GRAVITY * dt;
  } else stepFeet(floor, dt, run);
  keepHead(toShown(room.ceiling));
  WALK.ground = {x: WALK.x, z: WALK.z, height: room.ground};
  WALK.deck = deckHere(room.ground);
  if (WALK.deck !== null) WALK.drift = 0;
}

/** Under a ceiling the walker comes to a stop, and stoops where it is low. */
function keepHead(ceiling) {
  WALK.eye = walkEye();
  if (!Number.isFinite(ceiling)) return;
  const room = ceiling - 0.2 - WALK.y;
  if (room >= walkEye()) return;
  const isLeaping = WALK.isFlying || !WALK.isStanding;
  if (isLeaping) {
    const floor = toShown(roomHere().floor);
    WALK.y = Math.max(floor, WALK.y - (walkEye() - room));
    WALK.speedY = Math.min(0, WALK.speedY);
  }
  WALK.eye = clamp(ceiling - 0.2 - WALK.y, 0.4, walkEye());
}

function lookUpBores(run = 0) {
  WALK.boresFrom = {x: WALK.x, z: WALK.z};
  WALK.solids = nearSolids(WALK.x, WALK.z, SOLIDS_M + run);
  WALK.bores = nearBores(WALK.x, WALK.z, WALK_BORES_M);
}

/**
 * A portal stands on the ground, so a tunnel moves when the ground gets finer.
 * @returns {number} altitude of the floor for somebody who was inside, or the old one
 */
function floorAfterDigging(bores, x, altitude, z) {
  const REACH_M = 120;
  for (let away = 0; away <= REACH_M; away += 1)
    for (const sign of [1, -1]) {
      const at = boreAround(bores, x, altitude + 1 + sign * away, z);
      if (at) return at.floor;
    }
  return altitude;
}

/** Whether somebody in a tunnel or its cutting is still outside the portal. */
function isBeforePortal() {
  if (!isInHole()) return false;
  const y = toAltitude(WALK.y) + 1;
  for (const bore of WALK.bores) {
    const at = boreAt(bore, WALK.x, y, WALK.z);
    if (at && at.edge < 1) return at.s < bore.portals[0] || at.s > bore.portals[1];
  }
  return false;
}

/**
 * Before a portal the ground and the cutting through it take a new shape when the ground gets finer.
 * Whoever was there has not gone into the tunnel yet and goes on from the new ground.
 */
function surfaceBeforePortal() {
  WALK.y = Math.max(WALK.y, toShown(groundAtM(WALK.x, WALK.z)));
  Object.assign(WALK, {isInside: false, isInPit: false, ground: null, drift: 0});
}

/** Moves the walker for a time with the keys that are down. */
function stepWalk(seconds) {
  lookUpBores(); // the tunnels may have been dug anew
  const altitude = toAltitude(WALK.y),
    dug = [...BORES.solids.values()].map(({bore}) => bore),
    hasMoved = dug.length !== WALK.dug.length || dug.some((bore, k) => bore !== WALK.dug[k]);
  WALK.dug = dug;
  const {ground} = WALK,
    hasNewGround = !!ground && Math.abs(groundAtM(ground.x, ground.z) - ground.height) > 0.5;
  if (WALK.isBeforePortal && (hasMoved || hasNewGround)) surfaceBeforePortal();
  if (hasMoved && isInHole() && !boreAround(WALK.bores, WALK.x, altitude + 1, WALK.z))
    WALK.y = toShown(floorAfterDigging(WALK.bores, WALK.x, altitude, WALK.z));
  followNewGround(seconds);
  followNewDeck();
  const ticks = Math.max(1, Math.ceil(seconds / WALK_TICK - 1e-6));
  for (let k = 0; k < ticks; k++) tickWalk(seconds / ticks);
  WALK.isBeforePortal = isBeforePortal();
}

/**
 * Puts the walker down at a point, metres from the middle of the map, or beside the house there.
 * @param {number} [height] shown height of what was pointed at: a bridge or the ground under it
 */
function placeWalker(east, south, height = Infinity) {
  Object.assign(WALK, {isFlying: false, deck: null, ground: null}); // nothing of the last place helps up here
  const half = walkHalf(),
    deck = placeOnDeck(east, south, height),
    [x, z] = deck ? [deck.x, deck.z] : freePlace(east, south);
  Object.assign(WALK, {x: clamp(x, -half, half), z: clamp(z, -half, half)});
  Object.assign(WALK, {speedX: 0, speedY: 0, speedZ: 0, drift: 0, eye: walkEye()});
  Object.assign(WALK, {isInPit: false, isBeforePortal: false, deck: deck?.level ?? null});
  lookUpBores();
  const ground = groundAtM(WALK.x, WALK.z),
    water = waterAtM(WALK.x, WALK.z, ground),
    cut = boreAround(WALK.bores, WALK.x, ground, WALK.z);
  WALK.isFlying = !cut && !deck && water > ground;
  WALK.isStanding = !WALK.isFlying;
  WALK.isHovering = WALK.isFlying;
  WALK.isInside = !!cut && cut.floor < ground;
  WALK.y = toShown(WALK.isFlying ? water : WALK.isInside ? cut.floor : ground);
  if (WALK.isFlying) WALK.y += 30;
  if (deck) WALK.y = deck.level;
  WALK.ground = {x: WALK.x, z: WALK.z, height: ground};
}

const FACING_M = [2, 3.5, 5, 7, 9]; // ground at these distances may hide the view

/** Turns a view that begins with the nose to a slope along it or down, as little as it takes. */
function faceOpenGround(yaw) {
  WALK.yaw = yaw;
  if (WALK.isInside || WALK.isFlying) return;
  const eye = WALK.y + walkEye();
  const isOpen = (turn) => {
    const [east, , south] = turnedBy(((yaw + turn - 90) * Math.PI) / 180, 1);
    return FACING_M.every((m) => toShown(groundAtM(WALK.x + east * m, WALK.z + south * m)) < eye);
  };
  const turn = [0, 30, -30, 60, -60, 90, -90, 120, -120, 150, -150, 180].find(isOpen);
  if (turn) WALK.yaw = (yaw + turn + 360) % 360;
}

/** The vertical scale of the view changes: the walker stays at the same altitude. */
function stretchWalk(times) {
  for (const key of ['y', 'speedY', 'drift']) WALK[key] *= times;
  if (WALK.deck !== null) WALK.deck *= times;
}

function switchFlight() {
  WALK.isHovering = false;
  WALK.isFlying = !WALK.isFlying;
  WALK.isStanding = false;
  WALK.speedY = 0;
}

/** The wheel changes the speed as in KartografWalker.cs. */
function changePace(isFaster) {
  if (WALK.isFlying) WALK.flySpeed = clamp(WALK.flySpeed * (isFaster ? 1.25 : 0.8), 5, 3000);
  else WALK.walkSpeed = clamp(WALK.walkSpeed * (isFaster ? 1.2 : 0.83), 1, 60);
  keepWalkSpeeds();
}

function turnWalker(dx, dy) {
  const DEGREES = 0.12; // per pixel
  WALK.yaw = (((WALK.yaw + dx * DEGREES) % 360) + 360) % 360;
  WALK.pitch = clamp(WALK.pitch - dy * DEGREES, -88, 88);
}
