/* ================= Camera: where each view looks, linked cameras, the centre of turning, history ================= */
const CAMERA_KEY = 'kartograf.camera';
const WALK_RETURNS = {
  before: 'К прежнему виду',
  above: 'Сверху над этим местом',
  look: 'Смотреть туда же',
};
const PROJECTIONS = {perspective: 'Перспектива', parallel: 'Ортогональная'};
const TRAVEL_SECONDS = {from: 1, to: 20, usual: 4}; // between two saved views, see camera-path.js
const DIRECTION_SIGNS = {compass: 'Компас', cube: 'Куб', none: 'Без указателя'};
const HISTORY_PAUSE_MS = 500; // a camera that has stood so long becomes a step of the history
const MAX_HISTORY = 60;
const ORBIT_LIMIT = 700; // world units from the middle of the map
const TILT_LIMITS = [0.002, 1.5];
// distance of the 3D camera that shows the whole width of the map across the smaller side of the picture
const WHOLE_MAP_ORBIT = 1000 / (2 * Math.tan((42 * Math.PI) / 360));

function readCameraOptions(raw) {
  const {
    projection,
    walkReturn,
    isPanelShown,
    isViewsShown,
    sign,
    areWalkMarksShown,
    travelSeconds,
  } = asObject(raw);
  return {
    projection: pickOne(projection, Object.keys(PROJECTIONS), 'perspective'),
    walkReturn: pickOne(walkReturn, Object.keys(WALK_RETURNS), 'before'),
    isPanelShown: pickFlag(isPanelShown, false),
    isViewsShown: pickFlag(isViewsShown, false),
    sign: pickOne(sign, Object.keys(DIRECTION_SIGNS), 'compass'),
    areWalkMarksShown: pickFlag(areWalkMarksShown, true),
    travelSeconds: Number.isFinite(travelSeconds)
      ? clamp(Math.round(travelSeconds), TRAVEL_SECONDS.from, TRAVEL_SECONDS.to)
      : TRAVEL_SECONDS.usual,
  };
}

function loadCameraOptions() {
  try {
    return readCameraOptions(JSON.parse(storedText(CAMERA_KEY)));
  } catch {
    return readCameraOptions(null); // broken text: the standard choices
  }
}
const cameraOptions = loadCameraOptions();

function setCameraOptions(changes) {
  Object.assign(cameraOptions, changes);
  try {
    localStorage.setItem(CAMERA_KEY, JSON.stringify(cameraOptions));
  } catch {
    // storage is optional: the choices then last until the page closes
  }
  syncNavPanel();
  syncViewsPanel();
  syncRibbon();
}

/* ---------- a place that both views understand ---------- */

/**
 * @typedef {object} CameraPlace
 * @property {number} x of the middle of the picture, a share of the map: 0 west, 1 east
 * @property {number} y 0 north, 1 south
 * @property {number} span share of the map across the smaller side of the picture
 *
 * @typedef {CameraPlace & {view: 'map'|'scene', altitude?: number, theta?: number, phi?: number,
 *   projection?: string, isFitted?: boolean}} CameraPose the whole camera of one view; `altitude` in metres
 */

/** The 3D view can be asked for its camera and moved. */
const isSceneReady = () => hasGround3D() && built.doc === active && $('load3d').hidden;
const isCameraReady = (id) => (id === 'map' ? isFlatShown() : isSceneShown() && isSceneReady());
/** The view whose camera the commands move. */
const cameraView = () => (space === 'scene' || space === 'caves' ? 'scene' : 'map');
const narrowSide = () => Math.min(1, T3.camera.aspect || 1);

/** @returns {CameraPlace} */
function cameraPlace(id) {
  if (id === 'map') {
    const {width, height} = stageFree();
    const [x, y] = toMap(width / 2, height / 2);
    return {x: x / N, y: y / N, span: Math.min(width, height) / (cam.zoom * N)};
  }
  return {
    x: orbit.tx / 1000 + 0.5,
    y: orbit.tz / 1000 + 0.5,
    span: (orbit.r * narrowSide()) / WHOLE_MAP_ORBIT,
  };
}

/** Height of the ground at a place in the numbers of `orbit`. */
function orbitGround(x, y) {
  const pixel = (share) => clamp(share * N, 0, N - 1e-6);
  return (surfaceAt(pixel(x), pixel(y)) - built.baseH) * built.upm;
}

/** Moves a view to a place; its own limits of the zoom hold, and 3D keeps its direction and tilt. */
function putCamera(id, {x, y, span}) {
  if (id === 'map') {
    const {width, height} = stageFree();
    const zoom = clamp(Math.min(width, height) / (span * N), 0.1, maxMapZoom());
    showFlatPlace({x: x * N, y: y * N, zoom});
    return;
  }
  orbit.tx = clamp((x - 0.5) * 1000, -ORBIT_LIMIT, ORBIT_LIMIT);
  orbit.tz = clamp((y - 0.5) * 1000, -ORBIT_LIMIT, ORBIT_LIMIT);
  orbit.ty = orbitGround(x, y);
  orbit.r = clamp((span * WHOLE_MAP_ORBIT) / narrowSide(), minOrbit(), R_MAX);
  applyOrbit();
}

/** @returns {CameraPose} */
function cameraPose(id) {
  const place = cameraPlace(id);
  if (id === 'map') return {view: 'map', ...place, isFitted: !camMoved};
  const {ty, theta, phi} = orbit;
  const altitude = ty / built.upm + built.baseH;
  return {view: 'scene', ...place, altitude, theta, phi, projection: cameraOptions.projection};
}

/** @param {CameraPose} pose of the view that it was taken from */
function showPose(pose) {
  if (pose.view === 'map') {
    if (pose.isFitted) fit();
    else putCamera('map', pose);
    return;
  }
  if (pose.projection) setProjection(pose.projection);
  putCamera('scene', pose);
  orbit.theta = pose.theta;
  orbit.phi = clamp(pose.phi, ...TILT_LIMITS);
  orbit.ty = (pose.altitude - built.baseH) * built.upm;
  applyOrbit();
}

/** Puts a place of the map (pixels) into the middle of the active view without changing its zoom. */
function centreView(x, y) {
  const id = cameraView();
  if (isCameraReady(id)) putCamera(id, {...cameraPlace(id), x: x / N, y: y / N});
}

function zoomView(factor) {
  if (cameraView() === 'map') centerZoom(factor);
  else if (isSceneReady() && !WALK.isOn) zoomScene(1 / factor);
}

/** The whole map in the active view. */
function showWholeMap() {
  if (cameraView() === 'scene') resetOrbit(false);
  else fit();
}

/* ---------- the centre that 3D turns round ---------- */

/** @type {?{x: number, y: number, z: number}} a chosen centre, world units before the vertical scale; null: adaptive */
let orbitPin = null;

/**
 * Before a turn the centre slides along the line of sight to the ground in the middle of the picture: the view turns
 * round what is seen there, and the picture does not jump.
 */
function slideCentre() {
  if (space === 'caves' || WALK.isOn || !isSceneReady()) return;
  const box = $('view3d').getBoundingClientRect();
  const hit = terrainHit3D((box.left + box.right) / 2, (box.top + box.bottom) / 2);
  if (!hit) return;
  const {position} = T3.camera;
  const [x, y] = hit;
  const ground = {x: (x / N - 0.5) * 1000, z: (y / N - 0.5) * 1000};
  const level = orbitGround(x / N, y / N) * vExag();
  // near the ground the centre stands on the water, which the ray has passed through
  if (closeViewHeight(ground.x, ground.z) > level + 0.01) return;
  const distance = Math.hypot(ground.x - position.x, level - position.y, ground.z - position.z);
  if (!isParallel3D() && (distance < minOrbit() || distance > R_MAX)) return;
  Object.assign(orbit, {tx: ground.x, tz: ground.z, ty: level / vExag()});
  // among parallel rays the distance is only the scale of the picture
  if (!isParallel3D()) orbit.r = distance;
}

function startOrbit() {
  if (!orbitPin) slideCentre();
}

function togglePin() {
  if (orbitPin) orbitPin = null;
  else {
    slideCentre();
    applyOrbit();
    orbit.ty = orbitTarget3D.y / vExag();
    orbitPin = {x: orbit.tx, y: orbit.ty, z: orbit.tz};
  }
  applyOrbit();
  syncNavPanel();
}

/** Turns what the camera looks at round the pinned centre, as the camera itself turns. */
function carryRoundPin(turn, tilt) {
  const stretch = vExag();
  let east = orbit.tx - orbitPin.x;
  let up = (orbit.ty - orbitPin.y) * stretch;
  let south = orbit.tz - orbitPin.z;
  [east, south] = [
    east * Math.cos(turn) + south * Math.sin(turn),
    south * Math.cos(turn) - east * Math.sin(turn),
  ];
  // the tilt turns in the plane of the line of sight
  const facing = [Math.sin(orbit.theta + turn), Math.cos(orbit.theta + turn)];
  const along = east * facing[0] + south * facing[1];
  const moved = along * Math.cos(tilt) + up * Math.sin(tilt) - along;
  up = up * Math.cos(tilt) - along * Math.sin(tilt);
  east += facing[0] * moved;
  south += facing[1] * moved;
  Object.assign(orbit, {
    tx: orbitPin.x + east,
    ty: orbitPin.y + up / stretch,
    tz: orbitPin.z + south,
  });
}

/** Turns the 3D camera round its centre, radians. */
function turnOrbit(turn, tilt) {
  const phi = clamp(orbit.phi + tilt, ...TILT_LIMITS);
  if (orbitPin) carryRoundPin(turn, phi - orbit.phi);
  orbit.theta += turn;
  orbit.phi = phi;
}

/** Looks at the same place from another side. */
function lookFrom(theta, phi) {
  leaveWalk();
  startOrbit();
  turnOrbit(theta - orbit.theta, phi - orbit.phi);
  applyOrbit();
}

/* ---------- linked cameras ---------- */

let isLinked = false;
let linkLeader = ''; // the view that was moved last
let linkSeen = null; // the cameras as they were after the last move, by view

/** What tells a move of the camera from a change of the size of its pane. */
function cameraMark(id) {
  if (id === 'scene') {
    const {tx, ty, tz, r, theta, phi} = orbit;
    return [tx, ty, tz, r, theta, phi, +isParallelChosen()];
  }
  const {x, y} = cameraPlace('map');
  return [x, y, cam.zoom];
}

/** The other view takes the place of this one; what it could not reach does not come back. */
function leadCamera(id) {
  linkLeader = id;
  putCamera(otherView(id), cameraPlace(id));
  linkSeen = {map: cameraMark('map'), scene: cameraMark('scene')};
}

function followLinked() {
  const canFollow = isLinked && isPairShown() && !WALK.isOn && isSceneReady();
  if (!canFollow) {
    linkSeen = null;
    return;
  }
  if (!linkSeen) {
    leadCamera(linkLeader || space);
    return;
  }
  const hasMoved = (id) => cameraMark(id).some((v, i) => Math.abs(v - linkSeen[id][i]) > 1e-9);
  const leader = [space, otherView(space)].find(hasMoved);
  if (leader) leadCamera(leader);
}

function setLinked(isOn) {
  isLinked = isOn;
  linkLeader = space;
  linkSeen = null;
  syncPanes();
  syncRibbon();
}

/** A pane has got another size: the view that led goes on leading. */
const panesResized = () => (linkSeen = null);

/* ---------- history: back and ahead, for each view, for the session ---------- */

const freshHistory = () => ({poses: [], at: -1, mark: '', since: 0, isSettled: false});
const cameraHistory = {map: freshHistory(), scene: freshHistory()};

/** Another document: nothing of the cameras of the old one stays. */
function forgetCameras() {
  cameraHistory.map = freshHistory();
  cameraHistory.scene = freshHistory();
  orbitPin = null;
  linkSeen = null;
  dropPlaceDrafts();
}

function keepPose(history, pose) {
  const last = history.poses[history.at];
  // a map that nobody has moved is fitted into every new pane: that is the same view
  if (last?.isFitted && pose.isFitted) return;
  history.poses.length = history.at + 1;
  history.poses.push(pose);
  if (history.poses.length > MAX_HISTORY) history.poses.shift();
  history.at = history.poses.length - 1;
}

/** A camera that has come to rest is a step to come back to. @returns {boolean} whether the list has changed */
function recordCamera(id, now) {
  const history = cameraHistory[id];
  const mark = cameraMark(id).join();
  if (mark !== history.mark) {
    Object.assign(history, {mark, since: now, isSettled: false});
    return false;
  }
  const isHeld = id === 'map' ? !!panning : orbit.ptrs.size > 0;
  if (history.isSettled || isHeld || now - history.since < HISTORY_PAUSE_MS) return false;
  history.isSettled = true;
  keepPose(history, cameraPose(id));
  return true;
}

const canStepCamera = (step) =>
  !!cameraHistory[cameraView()].poses[cameraHistory[cameraView()].at + step];

/** @param {-1|1} step */
function stepCamera(step) {
  const id = cameraView();
  const history = cameraHistory[id];
  if (!canStepCamera(step)) return;
  leaveWalk();
  history.at += step;
  showPose(history.poses[history.at]);
  Object.assign(history, {mark: cameraMark(id).join(), isSettled: true});
  syncNavPanel();
  syncRibbon();
}

/* ---------- once a frame ---------- */

let shownCamera = ''; // the camera that the navigation panel shows

function watchCameras(now) {
  if (!active) return;
  showAwaitedView();
  showAwaitedCameras();
  stepTravel(now);
  followLinked();
  let hasNewStep = false;
  for (const id of ['map', 'scene'])
    if (isHome() && isCameraReady(id) && !WALK.isOn)
      hasNewStep = recordCamera(id, now) || hasNewStep;
  if (hasNewStep) syncRibbon();
  const id = cameraView();
  if (!cameraOptions.isPanelShown || !isCameraReady(id)) return;
  const {width, height} = stageFree();
  const mark = `${id}:${cameraMark(id)}:${width}:${height}:${hasNewStep ? now : ''}`;
  if (mark === shownCamera && !isOverviewStale()) return;
  shownCamera = mark;
  syncNavPanel();
}

/** Another view is active now: the panel belongs to it. */
function cameraFocusChanged() {
  shownCamera = '';
  syncNavPanel();
  syncViewsPanel();
}
