/* ================= Travel: the camera goes along the saved views, one after another ================= */
// The path is the list of the saved views without those that are left out. The travel only moves the camera: as soon as
// anything else moves it (the mouse, a key, a command), the travel waits and gives the camera away.
const TRAVEL_STEP_S = 0.1; // the longest step of a frame: a page that was hidden does not jump ahead

/**
 * @typedef {object} Travel
 * @property {object} doc
 * @property {'map'|'scene'} view the one whose camera travels
 * @property {CameraPose[]} points with the direction of 3D in each of them
 * @property {string[]} ids of the saved views
 * @property {number} at seconds from the start
 * @property {number} last time of the last frame, ms
 * @property {boolean} isPlaying
 * @property {?number[]} mark the camera as the travel has left it
 */
/** @type {?Travel} */
let travel = null;
let travelText = ''; // what has become of the last travel

const travelViews = () => savedViews().filter(({isSkipped}) => !isSkipped);

/** @returns {?Block} */
function travelBlock() {
  if (WALK.isOn) return {reason: 'Сначала закончите прогулку'};
  const count = travelViews().length;
  return count > 1
    ? null
    : {reason: `Для пролёта нужны хотя бы два отмеченных вида, сейчас ${count}`};
}

/* ---------- the path ---------- */

/** A place that was saved on the 2D map gets the direction of the point before it. */
function travelPoints(views, id) {
  let {theta, phi} = orbit;
  return views.map((saved) => {
    const {x, y, span} = saved;
    if (id === 'map') return {view: 'map', x, y, span};
    if (saved.view === 'scene') ({theta, phi} = saved);
    const pixel = (share) => clamp(share * N, 0, N - 1e-6);
    const altitude = saved.altitude ?? surfaceAt(pixel(x), pixel(y));
    const projection = saved.projection || cameraOptions.projection;
    return {view: 'scene', x, y, span, altitude, theta, phi, projection};
  });
}

/** The shorter way round between two directions, radians. */
const turnBetween = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** The camera between two points; it slows down at each of them. @param {number} share of the way, 0…1 */
function poseBetween(from, to, share) {
  const t = smooth(share);
  const pose = {
    view: from.view,
    x: lerp(from.x, to.x, t),
    y: lerp(from.y, to.y, t),
    span: Math.exp(lerp(Math.log(from.span), Math.log(to.span), t)),
  };
  if (from.view === 'map') return pose;
  return {
    ...pose,
    altitude: lerp(from.altitude, to.altitude, t),
    theta: from.theta + turnBetween(from.theta, to.theta) * t,
    phi: lerp(from.phi, to.phi, t),
    projection: t < 0.5 ? from.projection : to.projection,
  };
}

/** Number of the point that the camera goes to, from 1. */
const travelTarget = () =>
  Math.min(travel.points.length - 1, Math.floor(travel.at / cameraOptions.travelSeconds) + 1);

function showTravelPose() {
  const {points, at, view: id} = travel;
  const leg = travelTarget() - 1;
  const share = clamp(at / cameraOptions.travelSeconds - leg, 0, 1);
  showPose(poseBetween(points[leg], points[leg + 1], share));
  travel.mark = cameraMark(id);
}

/* ---------- play, pause, stop ---------- */

function startTravel() {
  const block = travelBlock();
  if (block) {
    travelText = block.reason;
    syncTravel();
    return;
  }
  const id = cameraView();
  if (!isHome() || !isCameraReady(id)) return;
  const views = travelViews();
  if (id === 'scene') orbitPin = null;
  travel = {
    doc: active,
    view: id,
    points: travelPoints(views, id),
    ids: views.map((saved) => saved.id),
    at: 0,
    last: performance.now(),
    isPlaying: true,
    mark: null,
  };
  if (!cameraOptions.isViewsShown) setCameraOptions({isViewsShown: true});
  syncTravel();
}

function playTravel() {
  if (!travel) {
    startTravel();
    return;
  }
  Object.assign(travel, {isPlaying: !travel.isPlaying, last: performance.now(), mark: null});
  syncTravel();
}

function pauseTravel() {
  if (!travel?.isPlaying) return;
  travel.isPlaying = false;
  syncTravel();
}

/** The camera stays where it is. */
function stopTravel(text = 'Пролёт остановлен') {
  if (!travel) return;
  travel = null;
  travelText = text;
  syncTravel();
}

const isTravelBroken = () =>
  travel.doc !== active ||
  !isHome() ||
  WALK.isOn ||
  !(travel.view === 'map' ? isFlatShown() : isSceneShown());

/** Whether something else has moved the camera since the last frame of the travel. */
function isCameraTaken() {
  const {mark, view: id} = travel;
  return !!mark && cameraMark(id).some((value, k) => Math.abs(value - mark[k]) > 1e-6);
}

function stepTravel(now) {
  if (!travel) return;
  if (isTravelBroken()) {
    stopTravel();
    return;
  }
  if (!travel.isPlaying || !isCameraReady(travel.view)) return;
  if (isCameraTaken()) {
    pauseTravel();
    return;
  }
  travel.at += Math.min(TRAVEL_STEP_S, Math.max(0, (now - travel.last) / 1000));
  travel.last = now;
  const isOver = travel.at >= (travel.points.length - 1) * cameraOptions.travelSeconds;
  showTravelPose();
  if (isOver) stopTravel('Пролёт закончен');
  else syncTravel();
}

/**
 * A press in the view that travels takes the camera back. With a tool in hand it does nothing else: nobody aims while
 * the ground is moving.
 * @returns {boolean} whether the press is used up
 */
function interruptTravel(e, id) {
  if (!travel?.isPlaying || travel.view !== id) return false;
  pauseTravel();
  return pressAction(e, id) === 'tool';
}

/* ---------- the controls under the list of views ---------- */

function travelStatus() {
  if (!travel) return travelText;
  if (!travel.isPlaying) return 'Пауза: камера свободна. «Продолжить» вернёт её на путь.';
  return `Вид ${travelTarget() + 1} из ${travel.points.length}`;
}

function syncTravel() {
  if ($('viewsPanel').hidden) return;
  const {travelSeconds} = cameraOptions;
  setText($('travelPlay'), !travel ? 'Начать пролёт' : travel.isPlaying ? 'Пауза' : 'Продолжить');
  setAttribute($('travelPlay'), 'aria-disabled', String(!travel && !!travelBlock()));
  setHidden($('travelStop'), !travel);
  setText($('travelNote'), travelStatus());
  const length = travel ? (travel.points.length - 1) * travelSeconds : 1;
  setHidden($('travelBar'), !travel);
  $('travelBar').value = travel ? travel.at / length : 0;
  $('travelSeconds').value = travelSeconds;
  setText($('travelSecondsText'), `${travelSeconds} с`);
  const next = travel?.ids[travelTarget()];
  for (const row of $('viewsList').children)
    row.classList.toggle('next', row.dataset.saved === next);
}

$('travelPlay').onclick = playTravel;
$('travelStop').onclick = () => stopTravel();
$('travelSeconds').oninput = (e) => {
  const travelSeconds = e.target.valueAsNumber;
  // the camera stays at the same place of the path
  if (travel) travel.at *= travelSeconds / cameraOptions.travelSeconds;
  setCameraOptions({travelSeconds});
};

addCommands([
  {
    id: 'travel',
    name: 'Пролёт по видам',
    desc: 'Провести камеру по сохранённым видам в порядке списка. Второй вызов ставит на паузу.',
    spaces: HOME_SPACES,
    keepsPause: true,
    run: playTravel,
    isOn: () => !!travel?.isPlaying,
    block: () => blockOutsideMap() || (travel ? null : travelBlock()),
  },
]);
