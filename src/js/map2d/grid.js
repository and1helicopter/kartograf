/* ================= Coordinate grid: state, steps, coordinates and the 2D map ================= */
// One state serves the 2D map, every 3D view, the labels and the readouts. It is a setting of the
// browser: it does not belong to a project, to undo or to anything that is exported.
const GRID_KEY = 'kartograf.grid';
const GRID_STEP_MIN = 1; // metres
const GRID_STEP_MAX = 1000000;
const GRID_CHOICES = {
  kind: ['square', 'hex', 'iso', 'polar', 'custom'],
  labels: ['auto', 'm', 'km', 'none'],
  origin: ['centre', 'corner'],
  show: ['both', 'grid', 'axes'],
};
// `on` and `onScene`: the last choice for the 2D map and for the 3D view; whether it is shown says layer-registry.js
const GRID_DEFAULTS = {
  on: false,
  onScene: false,
  step: null,
  labels: 'auto',
  origin: 'centre',
  show: 'both',
  kind: 'square',
  turn: 0,
  between: 90,
  rays: 12,
};
const GRID_MAJOR_PX = 90; // the auto step makes major cells at least so long
const GRID_CROWDED_PX = 8; // major lines never come closer
const GRID_MINOR_PX = 6; // closer minor lines are left out
const GRID_FONT = '600 11px "JetBrains Mono", ui-monospace, monospace';
const GRID_SCALE_BAR = {width: 170, height: 48}; // room of drawScaleBar at the bottom of the map
const GRID_INK = {
  minor: 'rgba(255,255,255,.2)',
  major: 'rgba(255,255,255,.5)',
  x: '#e5392b',
  y: '#2fae3f',
  xText: '#ffc2b8',
  yText: '#c4f2ba',
  zText: '#bcd8ff',
};

/** Fields of the panel and the numbers they set. */
const GRID_NUMBER_FIELDS = [
  ['gridTurn', 'turn'],
  ['gridBetween', 'between'],
  ['gridRays', 'rays'],
];

const mapGrid = loadMapGrid();
let mapGridLabels = []; // of the 2D map as it was drawn last: {axis, value, text, x, y}

/** The step of the setting in metres, null for auto. */
function mapGridStep(value) {
  const step = value === null || value === '' ? NaN : Number(value);
  return Number.isFinite(step) && step > 0 ? clamp(step, GRID_STEP_MIN, GRID_STEP_MAX) : null;
}

function loadMapGrid() {
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(GRID_KEY) || 'null');
  } catch {
    // blocked storage or a broken record: the defaults apply
  }
  const state = {...GRID_DEFAULTS};
  if (!saved || typeof saved !== 'object') return state;
  state.on = saved.on === true;
  state.onScene = (saved.onScene ?? saved.on) === true; // one switch for both views in the older records
  if (typeof saved.step === 'number') state.step = mapGridStep(saved.step);
  for (const [field, choices] of Object.entries(GRID_CHOICES))
    if (choices.includes(saved[field])) state[field] = saved[field];
  for (const field of Object.keys(GRID_NUMBERS)) state[field] = gridNumberOf(field, saved[field]);
  return state;
}

/** Changes the grid everywhere at once: the settings, the map and the 3D view. */
function setMapGrid(change) {
  Object.assign(mapGrid, change);
  try {
    localStorage.setItem(GRID_KEY, JSON.stringify(mapGrid));
  } catch {
    // blocked storage: the grid works until the page is closed
  }
  syncMapGrid();
  needsDraw = true;
  refreshGrid3D();
  refreshReadout();
  WALKING.hudAt = 0;
}

function syncMapGrid() {
  $('gridStep').value = mapGrid.step ?? '';
  if ($('stripStep')) $('stripStep').value = mapGrid.step ?? '';
  $('gridShow').value = mapGrid.show;
  $('gridLabels').querySelector(`[value="${mapGrid.labels}"]`).checked = true;
  $('gridOrigin').value = mapGrid.origin;
  $('gridKind').value = mapGrid.kind;
  for (const [id, field] of GRID_NUMBER_FIELDS) $(id).value = mapGrid[field];
  for (const row of document.querySelectorAll('[data-grid-kind]'))
    row.hidden = row.dataset.gridKind !== mapGrid.kind;
}

/** In the active view, and in the other one if their layers are linked. */
const toggleMapGrid = () =>
  setLayerShown('gridOn', layerView(), !isLayerShown('gridOn', layerView()));

/** The key of the grid while walking, held or not. @returns {boolean} whether the key was the grid's */
function mapGridKey(event) {
  if (commandForKey(event)?.id !== 'mapGrid') return false;
  event.preventDefault();
  if (!event.repeat) toggleMapGrid();
  return true;
}

$('gridKind').append(...Object.entries(GRID_KINDS).map(([kind, name]) => new Option(name, kind)));
$('gridKind').onchange = (event) => setMapGrid({kind: event.target.value});
for (const [id, field] of GRID_NUMBER_FIELDS)
  $(id).onchange = ({target}) => {
    const typed = target.value === '' ? NaN : Number(target.value);
    setMapGrid({[field]: gridNumberOf(field, typed)});
  };
$('gridStep').onchange = (event) => setMapGrid({step: mapGridStep(event.target.value)});
$('gridShow').onchange = (event) => setMapGrid({show: event.target.value});
$('gridLabels').onchange = (event) => setMapGrid({labels: event.target.value});
$('gridOrigin').onchange = (event) => setMapGrid({origin: event.target.value});
syncMapGrid();
i18nHooks.push(() => {
  needsDraw = true;
  refreshGrid3D();
  if (isLayerShown('gridOn', layerView())) refreshReadout();
});

/* ---------- steps and coordinates ---------- */

/** The smallest 1, 2 or 5 with zeros that is not below a length. */
function gridLengthAbove(length) {
  const ten = 10 ** Math.floor(Math.log10(length));
  const factor = [1, 2, 5, 10].find((k) => k * ten >= length * (1 - 1e-9));
  return Number((factor * ten).toPrecision(6));
}

/**
 * Steps of the grid in metres at a scale of the picture.
 * @param {number} mpp metres per CSS pixel
 * @returns {{major: number, minor: number, parts: number, auto: number}} minor is 0 when its lines
 *   would be too close; auto is the major step without the setting
 */
function mapGridSteps(mpp) {
  const auto = gridLengthAbove(GRID_MAJOR_PX * mpp);
  let major = mapGrid.step ?? auto;
  while (major < GRID_CROWDED_PX * mpp) major *= 10;
  const parts = String(Number(major.toPrecision(6))).replace(/[0.]/g, '')[0] === '2' ? 4 : 5,
    minor = major / parts;
  const isFine = hasFineLines() && minor >= GRID_MINOR_PX * mpp;
  return {major, minor: isFine ? minor : 0, parts, auto};
}

/** Metres from the north-west corner to the origin, the same to the east and to the south. */
const mapGridOrigin = () => (mapGrid.origin === 'centre' ? meta.km * 500 : 0);
/** Direction in which y grows: -1 to the north, 1 to the south. */
const mapGridNorth = () => (mapGrid.origin === 'centre' ? -1 : 1);

/**
 * Coordinates of a place in the convention of the grid.
 * @param {number} east @param {number} south metres from the north-west corner of the map
 */
function mapGridPoint(east, south) {
  const origin = mapGridOrigin();
  return {x: east - origin, y: (south - origin) * mapGridNorth()};
}

/**
 * The crossing of the grid that is nearest to a place. It follows the step and the origin and not the picture: the grid
 * may be hidden, and lines that would be too close together are left out of the picture only.
 * @param {[number, number]} place in cells @param {number} shownMpp metres per CSS pixel, for the auto step
 * @returns {[number, number]}
 */
function gridNodeNear(place, shownMpp) {
  const mpp = mppNow();
  const step = (mapGrid.step ?? mapGridSteps(shownMpp).auto) / mpp;
  const origin = mapGridOrigin() / mpp;
  const inSteps = place.map((v) => (v - origin) / step);
  return gridCrossingNear(inSteps).map((v) => origin + v * step);
}

/** A number with a true minus and the decimal separator of the language, without spare zeros. */
function gridNumber(value, digits) {
  const text = String(Number(Math.abs(value).toFixed(digits)));
  if (text === '0') return text;
  return (value < 0 ? '−' : '') + (lang() === 'ru' ? text.replace('.', ',') : text);
}

const isGridInKm = (metres) =>
  mapGrid.labels === 'km' || (mapGrid.labels !== 'm' && Math.abs(metres) >= 1000);

/** Text of a label: «−1,5 км», «500 м», «0». */
function gridLabel(metres) {
  if (Math.abs(metres) < 1e-6) return '0';
  return isGridInKm(metres) ? `${gridNumber(metres / 1000, 6)} км` : `${gridNumber(metres, 3)} м`;
}

/** Both coordinates of a point of the map for the footer, metres from the north-west corner. */
function gridReadout(east, south) {
  const {x, y} = mapGridPoint(east, south);
  const text = (metres) => {
    const isKm = isGridInKm(metres),
      number = isKm
        ? gridNumber(metres / 1000, 2)
        : gridNumber(metres, Math.abs(metres) < 10 ? 1 : 0);
    return number === '0' ? number : `${number} ${isKm ? 'км' : 'м'}`;
  };
  return `${text(x)} · ${text(y)}`;
}

/** Numbers of the first and the last multiple of a step within a range; last < first without any. */
const gridRange = (from, to, step) => [Math.ceil(from / step - 1e-6), Math.floor(to / step + 1e-6)];

/**
 * Multiples of a step within a range, both measured from the origin.
 * @returns {number[]} their numbers: position = number × step
 */
function gridMarks(from, to, step) {
  const [first, last] = gridRange(from, to, step),
    count = last - first + 1;
  return Array.from({length: Math.max(0, count)}, (_, k) => first + k);
}

/* ---------- 2D map ---------- */

/** Draws the grid over the map. @param {{width: number, height: number}} canvasSize CSS pixels */
function drawMapGrid(canvasSize) {
  mapGridLabels = [];
  if (!isLayerShown('gridOn', 'map')) return;
  const mpp = mppNow() / cam.zoom,
    steps = mapGridSteps(mpp),
    side = N * cam.zoom,
    origin = mapGridOrigin() / mpp;
  const frame = {
    left: Math.max(0, cam.x),
    top: Math.max(0, cam.y),
    right: Math.min(canvasSize.width, cam.x + side),
    bottom: Math.min(canvasSize.height, cam.y + side),
    // the origin on the screen
    x: cam.x + origin,
    y: cam.y + origin,
    mpp,
  };
  if (frame.right <= frame.left || frame.bottom <= frame.top) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(frame.left, frame.top, frame.right - frame.left, frame.bottom - frame.top);
  ctx.clip();
  if (mapGrid.show !== 'axes' && mapGrid.kind !== 'square') strokeGridKind(frame, steps);
  else if (mapGrid.show !== 'axes') {
    if (steps.minor) strokeGridLines(frame, steps.minor, steps.parts, GRID_INK.minor);
    strokeGridLines(frame, steps.major, 0, GRID_INK.major);
  }
  if (mapGrid.show !== 'grid') strokeGridAxes(frame);
  if (mapGrid.labels !== 'none') {
    writeGridLabels(frame, steps.major);
  }
  ctx.restore();
}

/** @param {number} skipped every line with a number divisible by it belongs to the coarser grid */
function strokeGridLines(frame, step, skipped, colour) {
  const {left, right, top, bottom, x, y, mpp} = frame,
    pixels = step / mpp,
    isDrawn = (k) => !skipped || k % skipped !== 0;
  ctx.beginPath();
  for (const k of gridMarks(left - x, right - x, pixels).filter(isDrawn)) {
    const at = Math.floor(x + k * pixels) + 0.5;
    ctx.moveTo(at, top);
    ctx.lineTo(at, bottom);
  }
  for (const k of gridMarks(top - y, bottom - y, pixels).filter(isDrawn)) {
    const at = Math.floor(y + k * pixels) + 0.5;
    ctx.moveTo(left, at);
    ctx.lineTo(right, at);
  }
  ctx.strokeStyle = colour;
  ctx.lineWidth = 1;
  ctx.stroke();
}

/** Red to the east and green along y: solid on the positive half, dotted on the negative one. */
function strokeGridAxes({left, right, top, bottom, x, y}) {
  const row = Math.floor(y) + 0.5,
    column = Math.floor(x) + 0.5,
    isNorth = mapGridNorth() < 0;
  const line = (from, to, isSolid) => {
    ctx.setLineDash(isSolid ? [] : [2, 4]);
    // the dots keep their places on the map when it is moved
    ctx.lineDashOffset = Math.abs(from[0] - column) + Math.abs(from[1] - row);
    ctx.beginPath();
    ctx.moveTo(...from);
    ctx.lineTo(...to);
    ctx.stroke();
  };
  ctx.lineWidth = 2;
  ctx.strokeStyle = GRID_INK.x;
  if (right > column) line([Math.max(left, column), row], [right, row], true);
  if (left < column) line([Math.min(right, column), row], [left, row], false);
  ctx.strokeStyle = GRID_INK.y;
  if (top < row) line([column, Math.min(bottom, row)], [column, top], isNorth);
  if (bottom > row) line([column, Math.max(top, row)], [column, bottom], !isNorth);
  ctx.setLineDash([]);
}

/** Places over the map that belong to the scale bar, buttons and panels, in pixels of the canvas. */
function gridObstacles() {
  const stage = cv.getBoundingClientRect();
  const scaleBar = {
    left: (stage.width - GRID_SCALE_BAR.width) / 2,
    right: (stage.width + GRID_SCALE_BAR.width) / 2,
    top: stage.height - GRID_SCALE_BAR.height,
    bottom: stage.height,
  };
  const panels = [...document.querySelectorAll('.stage :is(.floating, .north)')]
    .map((element) => element.getBoundingClientRect())
    .filter((box) => box.width)
    .map((box) => ({
      left: box.left - stage.left,
      right: box.right - stage.left,
      top: box.top - stage.top,
      bottom: box.bottom - stage.top,
    }));
  return [scaleBar, ...panels];
}

/** Coordinates of the major lines along the bottom and the left edge of the visible map. */
function writeGridLabels(frame, step) {
  const {left, right, top, bottom, x, y, mpp} = frame,
    pixels = step / mpp,
    taken = gridObstacles();
  ctx.font = GRID_FONT;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(12,24,32,.75)';
  const write = ({axis, value, atX, atY, colour}) => {
    const text = gridLabel(value),
      width = ctx.measureText(text).width;
    const box = {left: atX - 2, right: atX + width + 2, top: atY - 7, bottom: atY + 7};
    const isOutside = box.left < left || box.right > right || box.top < top || box.bottom > bottom,
      isHidden = taken.some(
        (other) =>
          box.left < other.right &&
          box.right > other.left &&
          box.top < other.bottom &&
          box.bottom > other.top,
      );
    if (isOutside || isHidden) return;
    taken.push(box);
    ctx.strokeText(text, atX, atY);
    ctx.fillStyle = colour;
    ctx.fillText(text, atX, atY);
    mapGridLabels.push({axis, value, text: tr(text), x: atX, y: atY});
  };
  write({axis: 'origin', value: 0, atX: x + 5, atY: y + 10, colour: '#ffffff'});
  if (mapGrid.kind !== 'square') {
    writeGridDistances(frame, step, write);
    return;
  }
  for (const k of gridMarks(top - y, bottom - y, pixels).filter(Boolean)) {
    const atY = y + k * pixels - 9;
    const value = k * step * mapGridNorth();
    write({axis: 'y', value, atX: left + 5, atY, colour: GRID_INK.yText});
  }
  for (const k of gridMarks(left - x, right - x, pixels).filter(Boolean))
    write({
      axis: 'x',
      value: k * step,
      atX: x + k * pixels + 5,
      atY: bottom - 10,
      colour: GRID_INK.xText,
    });
}

/** State and what is written at present, for scripts and tests. */
function mapGridInfo() {
  const is3D = view === '3d',
    mpp = is3D ? gridScale3D() : mppNow() / cam.zoom;
  const on = isLayerShown('gridOn', layerView());
  const written = is3D ? gridLabels3D() : mapGridLabels;
  return {...mapGrid, on, ...mapGridSteps(mpp), mpp, written};
}
