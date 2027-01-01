/* ================= Walk mode: going down to the map and back, mouse and keys ================= */
const WALKING = {
  pending: null, // {x, y, height, doc}: start there when the whole map is built
  facing: null, // direction asked for at the start, until the first key or look around
  last: 0, // time of the last step
  hudAt: 0,
  frame: 0, // drawn so far
  pose: '',
  ruler: null, // the pole: {mesh, x, z, floor, …}
  groundSerial: -1, // of the ground that the pole was put on
  isManual: false, // a test moves the time
  canLock: null, // whether the browser gives the pointer away, null: not known yet
  isLocked: false,
  isEditing: false, // the walker stands still and the tools work, see walk-editing.js
  drag: null, // {id, x, y}: looking around without the lock
  press: null, // of the click that starts the walk
  before: null, // the camera to come back to: the numbers of `orbit` and the pinned centre
};

/**
 * Starts at a point of the map (pixels), looking the way the view from above looks.
 * @param {number} [height] shown height of what was pointed at, m; without it a bridge there counts
 */
function startWalk(x, y, height) {
  if (!T3 || !built || !isSceneShown()) return;
  setAiming(false);
  if (built.window) {
    // an inspection window is a small piece of the raw map
    WALKING.pending = {x, y, height, doc: active};
    scheduleView3D({changeArea: true});
    return;
  }
  const isFirst = !WALK.isOn;
  if (isFirst) {
    const {tx, ty, tz, r, theta, phi} = orbit;
    WALKING.before = {orbit: {tx, ty, tz, r, theta, phi}, pin: orbitPin};
    WALK.yaw = ((((-orbit.theta * 180) / Math.PI) % 360) + 360) % 360;
    WALK.pitch = 0;
  }
  WALK.keys.clear();
  WALK.isOn = true;
  cutSceneForCaves(); // somebody inside sees the whole ground
  chooseLens3D(); // a walk needs the perspective; the choice of the view waits for its end
  boreLamp.value ||= new T3.THREE.Vector4();
  placeWalker((x / N - 0.5) * meta.km * 1000, (y / N - 0.5) * meta.km * 1000, height);
  WALKING.facing = isFirst ? WALK.yaw : null;
  if (isFirst) faceOpenGround(WALK.yaw);
  Object.assign(WALKING, {last: performance.now(), hudAt: 0, pose: ''});
  T3.camera.fov = WALK_FOV;
  clearHover3D();
  drawCaves3D(); // without marks and lines through the ground
  if (!WALK.isFlying) placeRuler();
  updateScale3D(); // hides the bar
  showWalking(true);
  document.activeElement?.blur?.();
  applyOrbit();
}

/** Where the 3D camera stands after the walk, by the choice of the person. @returns {object} numbers of `orbit` */
function orbitAfterWalk() {
  const {upm, baseH} = built;
  const theta = (-WALK.yaw * Math.PI) / 180;
  if (cameraOptions.walkReturn === 'above')
    return {tx: WALK.x * upm, tz: WALK.z * upm, ty: (toAltitude(WALK.y) - baseH) * upm, theta};
  if (cameraOptions.walkReturn === 'before') return {};
  // the camera takes the place of the eye and turns round what it looks at
  const phi = clamp(Math.PI / 2 + (WALK.pitch * Math.PI) / 180, ...TILT_LIMITS);
  const seen = aimDistance(rayInMetres(0, 0)) * upm;
  const r = clamp(Number.isFinite(seen) ? seen : SKY_RETURN_M * upm, minOrbit(), R_MAX);
  return {
    tx: WALK.x * upm - r * Math.sin(phi) * Math.sin(theta),
    tz: WALK.z * upm - r * Math.sin(phi) * Math.cos(theta),
    ty: ((WALK.y + WALK.eye) * upm - r * Math.cos(phi)) / vExag(),
    r,
    theta,
    phi,
  };
}
const SKY_RETURN_M = 200; // to the centre of turning when the walker looked at the sky

/** Back to the 3D view, where the settings ask for; a start that still waits is forgotten too. */
function leaveWalk() {
  WALKING.pending = null;
  endWalk();
}

/** The same while the scene is built anew, perhaps for the start that waits. */
function endWalk() {
  setAiming(false);
  if (!WALK.isOn) return;
  const returned = orbitAfterWalk(); // asks where the walker looks, so it comes first
  WALK.isOn = false;
  WALKING.isEditing = false;
  WALK.keys.clear();
  WALKING.drag = null;
  WALKING.isLocked = false;
  if (document.pointerLockElement) document.exitPointerLock();
  dropRuler();
  showWalking(false);
  boreLamp.value.w = 0;
  const {camera} = T3;
  camera.fov = LENS_FOV;
  camera.far = WALK_FAR;
  camera.rotation.order = 'XYZ';
  chooseLens3D();
  Object.assign(orbit, WALKING.before.orbit, returned);
  orbitPin = cameraOptions.walkReturn === 'before' ? WALKING.before.pin : null;
  drawCaves3D();
  applyOrbit();
}

function showWalking(isOn) {
  $('walkHud').hidden = !isOn;
  $('paneScene').classList.toggle('walking', isOn);
  studio.classList.toggle('walking', isOn);
  $('walkHud').classList.remove('editing');
  $('walkEditBar').hidden = true;
  syncWalkMarks();
  syncNavPanel();
  syncViewsPanel();
  syncRibbon();
}

function setAiming(isAiming) {
  if (WALK.isAiming === isAiming) return;
  WALK.isAiming = isAiming;
  WALKING.press = null;
  $('paneScene').classList.toggle('aiming', isAiming);
  $('walkAsk').hidden = !isAiming;
  syncRibbon();
}

/** The first press asks for a place, the second takes the middle of the view. */
function askForWalk() {
  if (WALK.isOn || !built || !$('load3d').hidden) return;
  if (!WALK.isAiming) {
    setAiming(true);
    return;
  }
  const {x, z} = orbitTarget3D,
    pixel = (v) => clamp((v / 1000 + 0.5) * N, 0, N - 1e-6);
  startWalk(pixel(x), pixel(z));
  lockPointer();
}

/* ---------- mouse ---------- */

/** Asks for the pointer. Without it the view turns by dragging. */
function lockPointer() {
  const canvas = $('view3d');
  // while the start waits for the whole map there is nothing to look around in yet
  // beside the 2D map the pointer stays free, so that the map can be moved too
  if (!isWalkMoving() || isPairShown() || WALKING.canLock === false || !canvas.requestPointerLock)
    return;
  const refused = () => {
    WALKING.canLock ??= false;
  };
  try {
    canvas.requestPointerLock()?.catch?.(refused);
  } catch {
    refused(); // a sandboxed frame
  }
}

document.addEventListener('pointerlockerror', () => {
  WALKING.canLock ??= false;
});
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === $('view3d')) {
    WALKING.canLock = true;
    WALKING.isLocked = WALK.isOn; // a lock that the page gives back does not end the next walk
    WALKING.drag = null;
    if (!WALK.isOn) document.exitPointerLock();
    return;
  }
  if (!WALKING.isLocked) return;
  WALKING.isLocked = false;
  // The browser takes the pointer back on Esc, but also when another window comes to the front.
  setTimeout(() => {
    if (document.hasFocus() && !document.querySelector('.modal:not([hidden])')) leaveWalk();
  }, 100);
});

function pressWalk(event) {
  if (WALK.isAiming) {
    WALKING.press = event.button === 0 ? {x: event.clientX, y: event.clientY} : null;
    return;
  }
  if (!isWalkMoving()) return;
  event.preventDefault();
  document.activeElement?.blur?.();
  if (WALKING.isLocked) return;
  WALKING.drag = {id: event.pointerId, x: event.clientX, y: event.clientY};
  $('view3d').setPointerCapture(event.pointerId);
  lockPointer();
}

function moveWalk(event) {
  if (!isWalkMoving()) return;
  const {drag, isLocked} = WALKING;
  if (isLocked || drag) WALKING.facing = null;
  if (isLocked) {
    // some systems report a jump when the pointer is taken
    if (Math.hypot(event.movementX, event.movementY) < 600)
      turnWalker(event.movementX, event.movementY);
  } else if (drag?.id === event.pointerId) {
    turnWalker(event.clientX - drag.x, event.clientY - drag.y);
    Object.assign(drag, {x: event.clientX, y: event.clientY});
  }
}

function releaseWalk(event) {
  if (WALKING.drag?.id === event.pointerId) WALKING.drag = null;
  const {press} = WALKING;
  WALKING.press = null;
  if (!WALK.isAiming || !press || !$('load3d').hidden) return;
  if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > 4) return; // turned the map
  const place = placeUnder(event.clientX, event.clientY);
  if (!place) return;
  const metres = meta.km * 1000;
  startWalk((place.x / metres + 0.5) * N, (place.z / metres + 0.5) * N, place.height);
  lockPointer();
}
$('view3d').addEventListener('pointerdown', pressWalk);
$('view3d').addEventListener('pointermove', moveWalk);
$('view3d').addEventListener('pointerup', releaseWalk);
$('view3d').addEventListener('pointercancel', () => {
  WALKING.drag = WALKING.press = null;
});
$('sceneBody').addEventListener(
  'wheel',
  (event) => {
    if (!isWalkMoving() || !event.deltaY) return;
    event.preventDefault();
    changePace(event.deltaY < 0);
  },
  {passive: false},
);

/** Gives the pointer back to the page; the walk stays. */
function freePointer() {
  if (!WALKING.isLocked) return;
  WALKING.isLocked = false;
  document.exitPointerLock();
}

/* ---------- keys ---------- */

const isTyping = ({target}) =>
  target instanceof HTMLElement &&
  (target.matches('select, textarea') ||
    (target.matches('input') && !target.matches('[type=checkbox], [type=radio], [type=range]')));

/** Whether a key is for somebody else while walking: a dialog, a field, saving, the guide. */
function isForeignKey(event) {
  if (document.querySelector('.modal:not([hidden])') || isTyping(event)) return true;
  if (event.code === 'F1') freePointer(); // the guide needs it
  return /^F\d+$/.test(event.code) || ((event.ctrlKey || event.metaKey) && event.code === 'KeyS');
}

// Keys are told by their place (`code`), so that any layout works. The shortcuts of the editor do
// not get them: this listener comes first.
function walkKeyDown(event) {
  if (WALK.isAiming && !event.repeat && ['Escape', 'Enter'].includes(event.key)) {
    if (document.querySelector('.modal:not([hidden])')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.key === 'Enter') askForWalk();
    else setAiming(false);
    return;
  }
  if (isWalkEditing()) {
    pressWalkEditingKey(event);
    return;
  }
  if (!WALK.isOn || isForeignKey(event)) return;
  event.stopImmediatePropagation();
  if (event.ctrlKey || event.metaKey) return;
  if (event.code !== 'Tab') event.preventDefault();
  if (event.key === 'Escape') leaveWalk();
  else if (event.code === 'KeyF') {
    if (!event.repeat) switchFlight();
  } else if (event.code === 'KeyE') {
    startWalkEditing();
  } else if (event.code === 'KeyH') {
    if (!event.repeat) toggleWalkMarks();
  } else if (event.code === 'KeyP') {
    if (!event.repeat) openWalkSettings();
  } else if (!mapGridKey(event)) {
    WALK.keys.add(event.code);
    WALKING.facing = null;
    WALK.isHovering = false;
  }
}
window.addEventListener('keydown', walkKeyDown, true);
window.addEventListener('keyup', ({code}) => WALK.keys.delete(code), true);

/** State of the walk and its controls, for scripts and tests. */
function walkInfo() {
  const {isOn, isAiming, isFlying, isInside, yaw, pitch, eye} = WALK;
  const state = {isOn, isAiming, isFlying, isInside, yaw, pitch, eye};
  if (isOn)
    Object.assign(state, walkValues(), {
      x: walkPixel(WALK.x),
      y: walkPixel(WALK.z),
      isStanding: WALK.isStanding,
      isLocked: WALKING.isLocked,
    });
  return {...state, start: startWalk, leave: leaveWalk, step: stepWalkBy};
}

/** Moves the walker for a simulated time, at 60 steps a second, with the given keys down. */
function stepWalkBy(seconds, codes = []) {
  WALKING.isManual = true;
  WALKING.facing = null;
  WALK.keys = new Set(codes);
  for (let left = seconds; left > 1e-9; left -= WALK_TICK) stepWalk(Math.min(left, WALK_TICK));
  WALK.keys.clear();
  WALKING.isManual = false;
  lookFromWalk3D();
}
