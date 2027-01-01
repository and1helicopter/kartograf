/* ================= Walk mode: the picture from the eyes of the walker ================= */
const WALK_FOV = 60;
const WALK_NEAR_M = 0.1;
const WALK_SPLIT_M = 250; // the picture is drawn in two depth ranges that meet here
const WALK_FAR = 20000; // world units, as from above
const WALK_AROUND_M = 1500; // chunks behind the walker keep their detail up to here
const WALK_SHADOW_M = 45; // half the side of the shadow map
const WALK_LAMP = 3; // strength inside a tunnel
const WALK_AIM_STEP = 0.4; // of a ray inside a tunnel, m

/** Puts the camera into the eyes of the walker. */
function lookFromWalk3D() {
  const {camera} = T3,
    {upm} = built,
    yaw = (WALK.yaw * Math.PI) / 180,
    pitch = (WALK.pitch * Math.PI) / 180;
  camera.position.set(WALK.x * upm, (WALK.y + WALK.eye) * upm, WALK.z * upm);
  camera.rotation.set(pitch, -yaw, 0, 'YXZ');
  setWalkRange(WALK_NEAR_M * upm, WALK_FAR);
  lookFromHere3D();
  aimSun3D(sunTarget(camera.position, WALK_SHADOW_M * upm), WALK_SHADOW_M * upm);
  const eye = toAltitude(WALK.y + WALK.eye),
    isAtBore = WALK.isInside || !!boreAround(WALK.bores, WALK.x, eye, WALK.z); // or in its cutting
  boreLamp.value.set(WALK.x, eye, WALK.z, isAtBore ? WALK_LAMP : 0);
  cameraMoved3D();
}

function setWalkRange(near, far) {
  const {camera} = T3;
  camera.near = near;
  camera.far = far;
  camera.updateProjectionMatrix();
}

/** The place moved to a whole texel of the shadow map, or the edges of shadows would crawl. */
function sunTarget(place, extent) {
  const {THREE, dir} = T3,
    texel = (2 * extent) / dir.shadow.mapSize.x;
  const sun = new THREE.Vector3(
      ...(v3.look === 'natural' ? sunOf() : [-650, 900, -450]),
    ).normalize(),
    aside = new THREE.Vector3(0, 1, 0).cross(sun).normalize(),
    above = sun.clone().cross(aside);
  const target = sun.clone().multiplyScalar(place.dot(sun));
  for (const axis of [aside, above])
    target.addScaledVector(axis, Math.round(place.dot(axis) / texel) * texel);
  return target;
}

/**
 * From 0.1 m to beyond the map is too much for one depth range: ground and water far away would
 * fight. The far part is drawn first, then the near one over it with a clear depth. The marks of the selection come last
 * and over the whole range: the near ground would cover the ring of a place far away, which no relief hides.
 */
function renderWalk3D() {
  const {renderer, scene, camera, sky} = T3,
    {upm} = built,
    {info, shadowMap} = renderer,
    {background} = scene,
    isSkyShown = sky?.visible,
    hasGrass = !!GRASS.group?.visible;
  info.autoReset = false;
  info.reset();
  // the shadow map lies wholly within the near part
  shadowMap.autoUpdate = false;
  if (PLANTS.near) PLANTS.near.visible = GRASS.group.visible = false;
  if (T3.marks) T3.marks.visible = false;
  showPlotsBetween(WALK_SPLIT_M, Infinity);
  setWalkRange(WALK_SPLIT_M * upm * 0.999, WALK_FAR);
  renderer.render(scene, camera);
  // most shadows lie still: a map every third frame is enough, and each keeps its own matrix
  shadowMap.autoUpdate = WALKING.frame++ % 3 === 0 || !WALK.keys.size;
  if (PLANTS.near) {
    PLANTS.near.visible = true;
    GRASS.group.visible = hasGrass;
  }
  showPlotsBetween(0, WALK_SPLIT_M);
  renderer.autoClear = false;
  scene.background = null;
  if (sky) sky.visible = false;
  renderer.clearDepth();
  setWalkRange(WALK_NEAR_M * upm, WALK_SPLIT_M * upm);
  renderer.render(scene, camera);
  showPlotsBetween(0, Infinity);
  setWalkRange(WALK_NEAR_M * upm, WALK_FAR);
  shadowMap.autoUpdate = false;
  renderWalkMarks3D();
  if (sky) sky.visible = isSkyShown;
  scene.background = background;
  renderer.autoClear = info.autoReset = shadowMap.autoUpdate = true;
}

/** The marks alone, over the finished picture. */
function renderWalkMarks3D() {
  if (!T3.marks?.children.length || !areMarksShown3D()) return;
  const {renderer, scene, camera, marks} = T3;
  marks.visible = true;
  camera.layers.set(MARKS_LAYER);
  renderer.render(scene, camera);
  camera.layers.set(0);
}

/** The coast may turn out to be land when the ground gets finer: then the walk begins on foot. */
function landOnShore() {
  if (WALK.keys.size) WALK.isHovering = false;
  if (!WALK.isHovering) return;
  const ground = groundAtM(WALK.x, WALK.z);
  if (waterAtM(WALK.x, WALK.z, ground) > ground) return;
  placeWalker(WALK.x, WALK.z);
  placeRuler();
}

/** The slope beside the start may show only when the ground gets finer. */
function keepViewOpen() {
  if (WALKING.facing === null) return;
  const {yaw} = WALK;
  faceOpenGround(WALKING.facing);
  if (yaw !== WALK.yaw && WALKING.ruler) placeRuler();
}

/** One frame of the walk. */
function stepWalk3D(now) {
  const {pending} = WALKING;
  if (pending && $('load3d').hidden && !built?.window) {
    WALKING.pending = null;
    if (pending.doc === active) startWalk(pending.x, pending.y, pending.height);
  }
  if (!WALK.isOn || !$('load3d').hidden) return;
  const dt = Math.min(0.1, Math.max(0, (now - WALKING.last) / 1000));
  WALKING.last = now;
  if (dt && !WALKING.isManual && !isWalkEditing()) stepWalk(dt);
  const pose = [WALK.x, WALK.y, WALK.z, WALK.yaw, WALK.pitch, WALK.eye].join();
  if (pose !== WALKING.pose) {
    WALKING.pose = pose;
    lookFromWalk3D();
  }
  // an edited ground is taken over when the walk goes on
  if (WALKING.groundSerial !== CHUNKS.serial && !isWalkEditing()) {
    WALKING.groundSerial = CHUNKS.serial;
    landOnShore();
    keepViewOpen();
    standRuler();
  }
  updateWalkHud(now);
}

/* ---------- what a ray from the eye or from the pointer meets ---------- */

/** @returns {{origin: number[], way: number[]}} metres from the middle of the map, heights shown */
function rayInMetres(ndcX, ndcY) {
  const {origin, direction} = rayThrough3D({x: ndcX, y: ndcY}).ray,
    scale = 1 / built.upm;
  return {origin: origin.toArray().map((v) => v * scale), way: direction.toArray()};
}

const alongRay = ({origin, way}, t) => origin.map((v, axis) => v + way[axis] * t);

/** Distance along a ray to the ground as if it had no tunnels, or to the water over it. */
function rayToGround(ray, from) {
  const {THREE} = T3,
    {upm} = built,
    [x, y, z] = alongRay(ray, from),
    [dx, dy, dz] = ray.way;
  const local = new THREE.Ray(
    new THREE.Vector3(x * upm, (y * upm) / vExag(), z * upm),
    new THREE.Vector3(dx, dy / vExag(), dz),
  );
  const stretch = local.direction.length();
  local.direction.normalize();
  const start = local.origin.clone(),
    hit = intersectSurface3D(local);
  const ground = hit ? hit.distanceTo(start) / upm / stretch : Infinity;
  if (dy >= 0 || !v3.water) return from + ground;
  const at = alongRay({origin: [x, y, z], way: ray.way}, Number.isFinite(ground) ? ground : 0);
  const level = hit ? waterAtM(at[0], at[2], toAltitude(at[1])) : T3.ocean ? 0 : -Infinity,
    water = (toShown(level) - y) / dy;
  return from + (water >= 0 ? Math.min(ground, water) : ground);
}

/** Goes on inside a tunnel until the ray meets its wall or comes out into the open. */
function rayInBore(ray, from) {
  const [x, , z] = alongRay(ray, from),
    bores = nearBores(x, z, 120),
    isOpen = (t) => {
      const [px, py, pz] = alongRay(ray, t);
      return !!boreAround(bores, px, toAltitude(py), pz);
    };
  let t = from;
  while (t < from + 120) {
    const next = t + WALK_AIM_STEP;
    if (!isOpen(next)) {
      let [low, high] = [t, next];
      for (let k = 0; k < 8; k++) {
        const middle = (low + high) / 2;
        if (isOpen(middle)) low = middle;
        else high = middle;
      }
      const [px, py, pz] = alongRay(ray, high);
      return {t: high, isOut: toAltitude(py) > groundAtM(px, pz)};
    }
    t = next;
  }
  return {t, isOut: false};
}

/** Metres to the ground, the water, a tunnel wall or a building on a ray, Infinity for the sky. */
const rayDistance = (ray) => rayToSolids(ray, rayToLand(ray));

function rayToLand(ray) {
  const [x, y, z] = ray.origin;
  let t = 0,
    isInside = !!boreAround(nearBores(x, z, 5), x, toAltitude(y), z);
  for (let k = 0; k < 4; k++) {
    if (isInside) {
      const wall = rayInBore(ray, t);
      if (!wall.isOut) return wall.t;
      t = wall.t;
    }
    t = rayToGround(ray, t);
    if (!Number.isFinite(t) || !BORES.solids.size) return t;
    // the ground may be cut away there
    const [px, py, pz] = alongRay(ray, t + 0.05);
    isInside = !!boreAround(nearBores(px, pz, 5), px, toAltitude(py), pz);
    if (!isInside) return t;
    t += 0.05;
  }
  return t;
}

/**
 * The place under a point of the screen, null for the sky.
 * @returns {{x: number, z: number, height: number}|null} metres from the middle of the map, height
 *   as it is shown
 */
function placeUnder(clientX, clientY) {
  const bounds = $('view3d').getBoundingClientRect(),
    ray = rayInMetres(
      (2 * (clientX - bounds.left)) / bounds.width - 1,
      1 - (2 * (clientY - bounds.top)) / bounds.height,
    );
  const distance = rayDistance(ray);
  if (!Number.isFinite(distance)) return null;
  const [x, height, z] = alongRay(ray, distance);
  return Math.max(Math.abs(x), Math.abs(z)) <= walkHalf() ? {x, z, height} : null;
}
