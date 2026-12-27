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
  drag: null, // {id, x, y}: looking around without the lock
  press: null, // of the click that starts the walk
  orbit: null, // {r, phi} to come back to
  fov: 42, // of the view from above
};

/**
 * Starts at a point of the map (pixels), looking the way the view from above looks.
 * @param {number} [height] shown height of what was pointed at, m; without it a bridge there counts
 */
function startWalk(x, y, height) {
  if (!T3 || !built || view !== '3d') return;
  setAiming(false);
  if (built.window) {
    // an inspection window is a small piece of the raw map
    WALKING.pending = {x, y, height, doc: active};
    scheduleView3D({changeArea: true});
    return;
  }
  const isFirst = !WALK.isOn;
  if (isFirst) {
    WALKING.orbit = {r: orbit.r, phi: orbit.phi};
    WALKING.fov = T3.camera.fov;
    WALK.yaw = ((((-orbit.theta * 180) / Math.PI) % 360) + 360) % 360;
    WALK.pitch = 0;
  }
  WALK.keys.clear();
  WALK.isOn = true;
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

/** Back to the view from above, over the same place; a start that still waits is forgotten too. */
function leaveWalk() {
  WALKING.pending = null;
  endWalk();
}

/** The same while the scene is built anew, perhaps for the start that waits. */
function endWalk() {
  setAiming(false);
  if (!WALK.isOn) return;
  WALK.isOn = false;
  WALK.keys.clear();
  WALKING.drag = null;
  WALKING.isLocked = false;
  if (document.pointerLockElement) document.exitPointerLock();
  dropRuler();
  showWalking(false);
  boreLamp.value.w = 0;
  const {camera} = T3;
  camera.fov = WALKING.fov;
  camera.far = WALK_FAR;
  camera.rotation.order = 'XYZ';
  const {upm, baseH} = built;
  Object.assign(orbit, WALKING.orbit, {
    tx: WALK.x * upm,
    tz: WALK.z * upm,
    ty: (toAltitude(WALK.y) - baseH) * upm,
    theta: (-WALK.yaw * Math.PI) / 180,
  });
  drawCaves3D();
  applyOrbit();
}

function showWalking(isOn) {
  $('walkHud').hidden = !isOn;
  $('stage').classList.toggle('walking', isOn);
  $('hudHint').textContent = isOn
    ? 'Esc — вернуться к виду сверху'
    : 'Перетаскивание — вращать, колёсико — масштаб';
  syncDock();
  syncLayout();
}

function setAiming(isAiming) {
  if (WALK.isAiming === isAiming) return;
  WALK.isAiming = isAiming;
  WALKING.press = null;
  $('stage').classList.toggle('aiming', isAiming);
  $('walkAsk').hidden = !isAiming;
  for (const button of walkButtons())
    button.lastChild.textContent = isAiming ? 'Спуститься в центр вида' : 'Спуститься на карту';
  syncDock();
}
const walkButtons = () => [$('v3Walk'), $('caveWalk')].filter(Boolean);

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
$('v3Walk').onclick = askForWalk;

/* ---------- mouse ---------- */

/** Asks for the pointer. Without it the view turns by dragging. */
function lockPointer() {
  const canvas = $('view3d');
  // while the start waits for the whole map there is nothing to look around in yet
  if (!WALK.isOn || WALKING.canLock === false || !canvas.requestPointerLock) return;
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
  if (!WALK.isOn) return;
  event.preventDefault();
  document.activeElement?.blur?.();
  if (WALKING.isLocked) return;
  WALKING.drag = {id: event.pointerId, x: event.clientX, y: event.clientY};
  $('view3d').setPointerCapture(event.pointerId);
  lockPointer();
}

function moveWalk(event) {
  if (!WALK.isOn) return;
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
$('stage').addEventListener(
  'wheel',
  (event) => {
    if (!WALK.isOn || !event.deltaY) return;
    event.preventDefault();
    changePace(event.deltaY < 0);
  },
  {passive: false},
);

/* ---------- keys ---------- */

const isTyping = ({target}) =>
  target instanceof HTMLElement &&
  (target.matches('select, textarea') ||
    (target.matches('input') && !target.matches('[type=checkbox], [type=radio], [type=range]')));

/** Whether a key is for somebody else while walking: a dialog, a field, saving, the guide. */
function isForeignKey(event) {
  if (document.querySelector('.modal:not([hidden])') || isTyping(event)) return true;
  if (event.code === 'F1' && WALKING.isLocked) {
    WALKING.isLocked = false; // the guide needs the pointer, the walk stays
    document.exitPointerLock();
  }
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
  if (!WALK.isOn || isForeignKey(event)) return;
  event.stopImmediatePropagation();
  if (event.ctrlKey || event.metaKey) return;
  if (event.code !== 'Tab') event.preventDefault();
  if (event.key === 'Escape') leaveWalk();
  else if (event.code === 'KeyF') {
    if (!event.repeat) switchFlight();
  } else if (!mapGridKey(event)) {
    WALK.keys.add(event.code);
    WALKING.facing = null;
    WALK.isHovering = false;
  }
}
window.addEventListener('keydown', walkKeyDown, true);
window.addEventListener('keyup', ({code}) => WALK.keys.delete(code), true);
window.addEventListener('blur', () => WALK.keys.clear());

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
