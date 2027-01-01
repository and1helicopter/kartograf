/* ================= Рамка и лассо: selecting objects with a rectangle or a free line ================= */
// From left to right it takes what lies inside as a whole, from right to left everything it touches. It is drawn over the
// view and not into it, so both views use the same one. Moving the camera stays with the camera: a frame is drawn while
// «Рамка» is on, and on the 2D map also with Shift where the mouse scheme leaves that to the tools. «Лассо» is the same
// press with a line drawn by hand; whether it takes what it only touches is said by an option, not by the direction.

let isFraming = false; // «Рамка» or «Лассо»; each view has its own
let frameShape = 'rect'; // 'rect' | 'lasso': which of the two is on
let isLassoTouching = false; // «И задетые»
/** @type {?{view: string, from: number[], to: number[], line: ?number[][]}} in pixels of the window that shows the view */
let marquee = null;
const LASSO_STEP_PX = 3; // between two points of the line

const marqueeBox = document.createElement('div');
marqueeBox.className = 'marquee';
marqueeBox.setAttribute('aria-hidden', 'true');
const lassoLine = document.createElementNS(SVG_NS, 'svg');
lassoLine.classList.add('lasso');
lassoLine.setAttribute('aria-hidden', 'true');
lassoLine.append(document.createElementNS(SVG_NS, 'path'));

const isFrameWanted = (e) =>
  tool === 'select' && isHome() && (isFraming || (space === 'map' && e.shiftKey));

function startMarquee(at) {
  marquee = {view: space, from: at, to: at, line: isLassoOn() ? [at] : null};
}

const isRectOn = () => isFraming && frameShape === 'rect';
const isLassoOn = () => isFraming && frameShape === 'lasso';
const isTouchingFrame = () => (marquee.line ? isLassoTouching : marquee.to[0] < marquee.from[0]);

/** The line is closed by a straight one from where the pointer is now. */
function moveLasso(at) {
  const {line, view: viewId} = marquee;
  const last = line.at(-1);
  if (Math.hypot(at[0] - last[0], at[1] - last[1]) < LASSO_STEP_PX) return;
  line.push(at);
  const pane = viewPane(viewId);
  if (lassoLine.parentElement !== pane) pane.append(lassoLine);
  const {left, top} = pane.getBoundingClientRect();
  const path = line.map(([x, y]) => `${Math.round(x - left)} ${Math.round(y - top)}`).join('L');
  lassoLine.firstChild.setAttribute('d', `M${path}Z`);
  lassoLine.dataset.takes = isTouchingFrame() ? 'touching' : 'inside';
}

function moveMarquee(at) {
  marquee.to = at;
  if (marquee.line) {
    moveLasso(at);
    syncStatus();
    return;
  }
  const pane = viewPane(marquee.view);
  if (marqueeBox.parentElement !== pane) pane.append(marqueeBox);
  const {left, top} = pane.getBoundingClientRect();
  const {x0, y0, x1, y1} = frameRect();
  Object.assign(marqueeBox.style, {
    left: `${x0 - left}px`,
    top: `${y0 - top}px`,
    width: `${x1 - x0}px`,
    height: `${y1 - y0}px`,
  });
  marqueeBox.dataset.takes = isTouchingFrame() ? 'touching' : 'inside';
  syncStatus();
}

function frameRect() {
  const [[ax, ay], [bx, by]] = [marquee.from, marquee.to];
  return {
    x0: Math.min(ax, bx),
    y0: Math.min(ay, by),
    x1: Math.max(ax, bx),
    y1: Math.max(ay, by),
  };
}

$('lassoTouch').onchange = (e) => {
  isLassoTouching = e.target.checked;
};

/** Puts the frame away; what was selected stays. @returns {boolean} whether there was one */
function dropMarquee() {
  if (!marquee) return false;
  marquee = null;
  marqueeBox.remove();
  lassoLine.remove();
  syncStatus();
  return true;
}

/**
 * Esc gives up the whole press that draws a frame: until the button goes up it moves neither a frame nor the camera, and
 * the selection stays.
 * @returns {boolean} whether there was one
 */
function giveUpFrame() {
  const isFlat = !!panning?.frameFrom;
  if (!isFlat && !orbit.isFraming) return dropMarquee();
  dropMarquee();
  if (isFlat) panning.isSpent = true;
  else orbit.isSpent = true;
  return true;
}

/** @param {{shiftKey: boolean, ctrlKey: boolean}} e the keys count at the end of the press */
function endMarquee(e) {
  if (!marquee) return;
  const shape = marquee.line || cornersOfRect(frameRect());
  const isDrawn = shape.length > 2 && !isProjectBusy();
  const found = isDrawn ? refsInFrame(shape, isTouchingFrame(), marquee.view) : null;
  dropMarquee();
  if (found) changeSelection(found, selectionMode(e));
}

/** @param {boolean} isOn @param {'rect'|'lasso'} [shape] */
function setFraming(isOn, shape = 'rect') {
  isFraming = isOn;
  frameShape = shape;
  dropMarquee();
  if (isOn && armedTool() !== 'select') runCommand('select');
  cv.style.cursor = toolCursor(hover);
  syncRibbon();
  syncPanels();
}

/* ---------- what is in it ---------- */

const cornersOfRect = ({x0, y0, x1, y1}) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]; // prettier-ignore

/** On which side of the line from `a` to `b` a point lies: -1, 1, or 0 when it is on it. */
const sideOfLine = ([ax, ay], [bx, by], [x, y]) =>
  Math.sign((bx - ax) * (y - ay) - (by - ay) * (x - ax));

/** Whether two stretches cross or meet. */
function areCrossing(a, b, c, d) {
  const [ofA, ofB] = [sideOfLine(c, d, a), sideOfLine(c, d, b)];
  const [ofC, ofD] = [sideOfLine(a, b, c), sideOfLine(a, b, d)];
  if (ofA || ofB || ofC || ofD) return ofA * ofB <= 0 && ofC * ofD <= 0;
  // all on one line: they meet where their boxes do
  return [0, 1].every(
    (k) =>
      Math.max(a[k], b[k]) >= Math.min(c[k], d[k]) && Math.max(c[k], d[k]) >= Math.min(a[k], b[k]),
  );
}

/** Whether a line of an object crosses the border of a frame. @param {?number[][]} points null: behind the camera */
function crossesShape(points, isClosed, shape) {
  const count = isClosed ? points.length : points.length - 1;
  for (let k = 0; k < count; k++) {
    const [a, b] = [points[k], points[(k + 1) % points.length]];
    if (!a || !b) continue;
    if (shape.some((corner, i) => areCrossing(a, b, corner, shape[(i + 1) % shape.length])))
      return true;
  }
  return false;
}

/** @param {?number[][]} points on the screen; null for one that is behind the camera */
function touchesShape(points, isClosed, shape) {
  if (points.some((point) => point && pointInPoly(...point, shape))) return true;
  if (crossesShape(points, isClosed, shape)) return true;
  return isClosed && points.every(Boolean) && pointInPoly(...shape[0], points);
}

/** A line drawn by hand may bend in between two points of an object that both lie inside. */
const isInsideShape = (points, isClosed, shape) =>
  points.every((point) => point && pointInPoly(...point, shape)) &&
  !crossesShape(points, isClosed, shape);

/** Where a place of the 2D map is on the screen, in pixels of its window. */
function flatScreenPoint() {
  const {left, top} = cv.getBoundingClientRect();
  return ([x, y]) => {
    const [sx, sy] = toScreen(x, y);
    return [sx + left, sy + top];
  };
}

/**
 * @param {number[][]} shape the corners of a frame or the points of a lasso, in pixels of the window
 * @returns {Ref[]} the objects of the shown and unlocked layers
 */
function refsInFrame(shape, isTouching, viewId) {
  const isScene = viewId === 'scene';
  const project = isScene ? (place) => screenPoint3D(...place) : flatScreenPoint();
  const canPick = pickTest(viewId);
  const found = [];
  for (const [list, records] of Object.entries(objectLists()))
    for (const record of records) {
      if (!canPick(list, record) || isSignOfTown(list, record, canPick)) continue;
      const places = recordOutline(list, record);
      const points = places.map(project);
      const isTaken = (isTouching ? touchesShape : isInsideShape)(
        points,
        isClosedList(list),
        shape,
      );
      if (isTaken && (!isScene || isReached3D(places, points))) found.push({list, record});
    }
  return found;
}

/** The sign of a settlement that can be selected itself stands for it and is not taken a second time. */
function isSignOfTown(list, record, canPick) {
  const town = list === 'pois' && townMarker(record) ? townAt(record.x, record.y) : null;
  return !!town && canPick('towns', town);
}
