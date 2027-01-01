/* ================= Navigation panel: direction, overview, standard views, history and coordinates ================= */
// It stands in the active view and moves with the focus. Hidden until it is asked for.
const OVERVIEW_SIZE = 116; // CSS px
const CUBE_SIDES = [
  {id: 'topView', name: 'Верх', corners: [4, 5, 6, 7]},
  {id: 'southView', name: 'Ю', corners: [2, 3, 7, 6]},
  {id: 'northView', name: 'С', corners: [0, 1, 5, 4]},
  {id: 'eastView', name: 'В', corners: [1, 2, 6, 5]},
  {id: 'westView', name: 'З', corners: [3, 0, 4, 7]},
];
// east, south, up
const CUBE_CORNERS = [
  [-1, -1, -1],
  [1, -1, -1],
  [1, 1, -1],
  [-1, 1, -1],
  [-1, -1, 1],
  [1, -1, 1],
  [1, 1, 1],
  [-1, 1, 1],
];

const CUBE_LETTER = 11; // a face narrower than its letter stays without it

const overviewPicture = document.createElement('canvas'); // the map itself, drawn again only after an edit
let overviewKey = '';
const overviewNow = () => `${editVer}:${mode2d}:${N}:${lakesPainted}:${analysesMade}`;
const isOverviewStale = () => !stroke && overviewKey !== overviewNow();

/** The colours of the 2D map are brought up to date in its own mode, whichever view is active. */
function flushAsMap() {
  const shown = view;
  view = mode2d;
  flushBase();
  view = shown;
}

function drawOverviewPicture() {
  if (!isOverviewStale()) return;
  overviewKey = overviewNow();
  const size = OVERVIEW_SIZE * 2;
  overviewPicture.width = overviewPicture.height = size;
  flushAsMap();
  const picture = overviewPicture.getContext('2d');
  picture.imageSmoothingQuality = 'high';
  picture.drawImage(base, 0, 0, size, size);
  putBaseAnalysis(picture, mode2d, {x: 0, y: 0, size});
  overviewKey = overviewNow(); // the picture may just have been made
}

/** Parallel rays show a rectangle, the longer the lower the camera looks. */
function parallelOutline({x, y, span}) {
  const {theta, phi} = orbit;
  const across = span / narrowSide() / 2;
  const along = across / Math.max(0.2, Math.cos(phi));
  const [sin, cos] = [Math.sin(theta), Math.cos(theta)];
  const at = (back, aside) => [x + sin * back + cos * aside, y + cos * back - sin * aside];
  const side = across * T3.camera.aspect;
  return [at(along, side), at(-along, side), at(-along, -side), at(along, -side)];
}

/** The outline of what the active view shows, in shares of the map. */
function shownOutline() {
  const id = cameraView();
  const {x, y, span} = cameraPlace(id);
  if (id === 'map') {
    const {width, height} = stageFree();
    const narrow = Math.min(width, height);
    const [halfX, halfY] = [(span * width) / narrow / 2, (span * height) / narrow / 2];
    return [
      [x - halfX, y - halfY],
      [x + halfX, y - halfY],
      [x + halfX, y + halfY],
      [x - halfX, y + halfY],
    ];
  }
  if (isParallel3D()) return parallelOutline({x, y, span});
  // a wedge from the camera through the middle of the picture: it tells the direction as well
  const {theta, phi} = orbit;
  const away = Math.max(span * 0.55, (span / narrowSide()) * 1.2 * Math.sin(phi));
  const side = (span / narrowSide()) * T3.camera.aspect * 0.5;
  const [backX, backY] = [Math.sin(theta), Math.cos(theta)];
  const at = (back, aside) => [x + backX * back + backY * aside, y + backY * back - backX * aside];
  return [
    at(away, side * 0.15),
    at(-away * 0.7, side),
    at(-away * 0.7, -side),
    at(away, -side * 0.15),
  ];
}

function drawOverview() {
  drawOverviewPicture();
  const canvas = $('navOverview');
  const ratio = canvas.ownerDocument.defaultView?.devicePixelRatio || 1;
  const size = Math.round(OVERVIEW_SIZE * ratio);
  if (canvas.width !== size) canvas.width = canvas.height = size;
  const picture = canvas.getContext('2d');
  picture.drawImage(overviewPicture, 0, 0, size, size);
  const outline = shownOutline();
  for (const [colour, width] of [
    ['#000b', 4],
    ['#fff', 2],
  ]) {
    picture.beginPath();
    for (const [x, y] of outline) picture.lineTo(x * size, y * size);
    picture.closePath();
    Object.assign(picture, {strokeStyle: colour, lineWidth: width * ratio, lineJoin: 'round'});
    picture.stroke();
  }
}

/* ---------- compass and cube ---------- */

const SVG_NAME = 'http://www.w3.org/2000/svg';
function svgPart(name, attributes, text = '') {
  const part = document.createElementNS(SVG_NAME, name);
  for (const [key, value] of Object.entries(attributes)) part.setAttribute(key, value);
  part.textContent = text;
  return part;
}

/** The direction the picture looks in, degrees from north; the 2D map always has north at the top. */
const facingNow = () => (cameraView() === 'scene' ? (-orbit.theta * 180) / Math.PI : 0);

function compassParts() {
  const rose = svgPart('g', {transform: `rotate(${-facingNow().toFixed(1)} 40 40)`});
  rose.append(
    svgPart('circle', {cx: 40, cy: 40, r: 27, class: 'navring'}),
    svgPart('path', {d: 'M40 16 47 40H33z', class: 'navneedle'}),
    svgPart('path', {d: 'M40 64 47 40H33z', class: 'navtail'}),
    svgPart('text', {x: 40, y: 10, 'text-anchor': 'middle'}, tr('С')),
  );
  return [rose];
}

/** The narrower size of a face, a parallelogram. */
function faceThickness([a, b, c]) {
  const [ux, uy] = [b[0] - a[0], b[1] - a[1]];
  const [vx, vy] = [c[0] - b[0], c[1] - b[1]];
  return Math.abs(ux * vy - uy * vx) / Math.max(Math.hypot(ux, uy), Math.hypot(vx, vy));
}

/** A face of the cube is a button: it leads to the view from that side. */
function cubeSide({id, name, corners}, points) {
  const command = COMMANDS.get(id);
  const face = svgPart('g', {class: 'navface', role: 'button', tabindex: 0});
  face.setAttribute('aria-label', tr(command.name));
  const at = corners.map((k) => points[k]);
  const middle = (axis) => at.reduce((sum, point) => sum + point[axis], 0) / 4;
  face.append(
    svgPart('title', {}, tr(command.name)),
    svgPart('polygon', {points: at.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')}),
  );
  if (faceThickness(at) >= CUBE_LETTER)
    face.append(
      svgPart('text', {x: middle(0), y: middle(1) + 4, 'text-anchor': 'middle'}, tr(name)),
    );
  face.dataset.view = id;
  return face;
}

function cubeParts() {
  const isScene = cameraView() === 'scene';
  const [theta, phi] = isScene ? [orbit.theta, orbit.phi] : [0, 0];
  const [sin, cos] = [Math.sin(theta), Math.cos(theta)];
  const points = CUBE_CORNERS.map(([east, south, up]) => {
    const aside = east * cos - south * sin;
    const near = east * sin + south * cos;
    return [40 + aside * 20, 40 - (up * Math.sin(phi) - near * Math.cos(phi)) * 20];
  });
  const isTurnedHere = ({corners: [a, b, c]}) =>
    (points[b][0] - points[a][0]) * (points[c][1] - points[b][1]) -
      (points[b][1] - points[a][1]) * (points[c][0] - points[b][0]) >
    1;
  return CUBE_SIDES.filter(isTurnedHere).map((side) => cubeSide(side, points));
}

function drawSign() {
  const box = $('navSign');
  const {sign} = cameraOptions;
  setHidden(box, sign === 'none');
  if (sign === 'none') return;
  const focused = box.ownerDocument.activeElement?.dataset?.view;
  const isCompass = sign === 'compass';
  setAttribute(box, 'aria-label', tr(isCompass ? 'Компас: север вверх' : 'Куб направлений'));
  setAttribute(box, 'role', isCompass ? 'button' : 'group');
  setAttribute(box, 'tabindex', isCompass ? '0' : '-1');
  box.replaceChildren(...(isCompass ? compassParts() : cubeParts()));
  if (focused) box.querySelector(`[data-view="${focused}"]`)?.focus({preventScroll: true});
}

function pressSign(e) {
  const isKey = e.type === 'keydown';
  if (isKey && !['Enter', ' '].includes(e.key)) return;
  const face = e.target.closest('.navface');
  if (cameraOptions.sign === 'cube' && !face) return;
  if (isKey) {
    e.preventDefault();
    e.stopPropagation();
  }
  if (face) runCommand(face.dataset.view);
  else runCommand('northUp');
}
$('navSign').addEventListener('click', pressSign);
$('navSign').addEventListener('keydown', pressSign);

/* ---------- the panel ---------- */

/** @returns {boolean} the panel has a place: a view of the world is open and nobody is walking */
const hasNavPlace = () =>
  cameraOptions.isPanelShown && isHome() && !(WALK.isOn && space === 'scene');

function syncNavPanel() {
  const panel = $('navPanel');
  if (!active) return;
  setHidden(panel, !hasNavPlace());
  if (!cameraOptions.isPanelShown) dropPlaceDrafts();
  if (panel.hidden) return;
  moveTo($(space === 'scene' ? 'sceneBody' : 'mapBody'), panel);
  for (const button of panel.querySelectorAll('[data-nav]')) {
    const command = COMMANDS.get(button.dataset.nav);
    setAttribute(button, 'aria-disabled', String(!!blockOf(command)));
    if (command.isOn) setAttribute(button, 'aria-pressed', String(isCommandOn(command)));
    setAttribute(button, 'title', commandHint(command));
  }
  showPlaceForm();
  if (!isCameraReady(cameraView())) return;
  drawSign();
  drawOverview();
}

for (const button of $('navPanel').querySelectorAll('[data-nav]'))
  button.onclick = () => runCommand(button.dataset.nav);
$('navClose').onclick = () => {
  setCameraOptions({isPanelShown: false});
  focusMap();
};

/* ---------- coordinates: kilometres from the north-western corner of the map ---------- */

/**
 * What was typed and not sent yet. X and Y are one edit: neither follows the camera until the pair is sent or dropped.
 * Each view keeps its own pair.
 * @type {{map: ?{x: string, y: string}, scene: ?{x: string, y: string}}}
 */
const placeDrafts = {map: null, scene: null};
let placeFormView = ''; // the view whose coordinates stand in the fields

function dropPlaceDrafts() {
  placeDrafts.map = placeDrafts.scene = null;
  placeFormView = '';
}

function fillPlaceField(field, text) {
  if (field.value === text) return;
  field.value = text;
  // a field in work stays selected, so the next key replaces the whole number
  if (field === field.ownerDocument.activeElement) field.select();
}

/** The coordinates of the middle of a view as the fields write them. */
function placeTexts(id) {
  if (!isCameraReady(id)) return {x: '', y: ''};
  const {x, y} = cameraPlace(id);
  return {x: (x * meta.km).toFixed(2), y: (y * meta.km).toFixed(2)};
}

/** The fields follow the camera of the active view, but never over a pair that is being typed. */
function showPlaceForm() {
  const id = cameraView();
  const draft = placeDrafts[id];
  const isSameView = placeFormView === id;
  $('navGo').classList.toggle('typed', !!draft);
  setHidden($('navCancel'), !draft);
  if (isSameView && (draft || !isCameraReady(id))) return;
  placeFormView = id;
  const {x, y} = draft || placeTexts(id);
  fillPlaceField($('navX'), x);
  fillPlaceField($('navY'), y);
}

function typePlace({target}) {
  const id = cameraView();
  if (!placeDrafts[id] && isCameraReady(id)) {
    // the other half of the pair is where the camera is at the first key
    const {x, y} = placeTexts(id);
    if (target === $('navX')) fillPlaceField($('navY'), y);
    else fillPlaceField($('navX'), x);
  }
  placeDrafts[id] = {x: $('navX').value, y: $('navY').value};
  showPlaceForm();
}

function cancelPlace() {
  placeDrafts[cameraView()] = null;
  showPlaceForm();
}

function sendPlace(e) {
  e.preventDefault();
  const id = cameraView();
  const fields = [$('navX'), $('navY')];
  const refuse = (field, reason) => {
    field.select();
    toast(reason);
  };
  const empty = fields.find((field) => Number.isNaN(field.valueAsNumber));
  if (empty) {
    refuse(empty, 'Впишите обе координаты числами, в километрах');
    return;
  }
  const slack = 0.005; // the fields round to two digits
  const outside = fields.find(({valueAsNumber: km}) => km < -slack || km > meta.km + slack);
  if (outside) {
    refuse(outside, `Такого места на карте нет: координаты — от 0 до ${+meta.km.toFixed(2)} км`);
    return;
  }
  if (!isCameraReady(id)) return; // the view is still being built: the pair waits for it
  const [x, y] = fields.map((field) => clamp(field.valueAsNumber / meta.km, 0, 1) * N);
  placeDrafts[id] = null;
  centreView(x, y);
  showPlaceForm();
}

$('navGo').onsubmit = sendPlace;
$('navGo').addEventListener('input', typePlace);
$('navGo').addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !placeDrafts[cameraView()]) return;
  e.stopPropagation(); // the first Escape drops the text, the next one leaves the field
  cancelPlace();
});
$('navCancel').onclick = () => {
  cancelPlace();
  focusMap();
};

/** A press on the overview brings that place into the middle; a drag goes on with it. */
function pressOverview(e) {
  if (e.button && e.type === 'pointerdown') return;
  if (e.type === 'pointermove' && !(e.buttons & 1)) return;
  const canvas = $('navOverview');
  if (e.type === 'pointerdown') canvas.setPointerCapture(e.pointerId);
  const box = canvas.getBoundingClientRect();
  const share = (value) => clamp(value / box.width, 0, 1) * N;
  centreView(share(e.clientX - box.left), share(e.clientY - box.top));
}
$('navOverview').addEventListener('pointerdown', pressOverview);
$('navOverview').addEventListener('pointermove', pressOverview);
