/* ================= Рамка: selecting objects with a rectangle ================= */
// From left to right it takes what lies inside as a whole, from right to left everything it touches. It is drawn over the
// view and not into it, so both views use the same one. Moving the camera stays with the camera: a frame is drawn while
// «Рамка» is on, and on the 2D map also with Shift where the mouse scheme leaves that to the tools.

let isFraming = false; // «Рамка»; each view has its own
/** @type {?{view: string, from: number[], to: number[]}} in pixels of the window that shows the view */
let marquee = null;
const FRAME_POINTS_ASKED = 24; // points of an object that are asked whether the ground hides them

const marqueeBox = document.createElement('div');
marqueeBox.className = 'marquee';
marqueeBox.setAttribute('aria-hidden', 'true');

const isFrameWanted = (e) =>
  tool === 'select' && isHome() && (isFraming || (space === 'map' && e.shiftKey));

function startMarquee(at) {
  marquee = {view: space, from: at, to: at};
}

const isTouchingFrame = () => marquee.to[0] < marquee.from[0];

function moveMarquee(at) {
  marquee.to = at;
  const pane = $(marquee.view === 'scene' ? 'sceneBody' : 'mapBody');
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

/** Puts the frame away; what was selected stays. @returns {boolean} whether there was one */
function dropMarquee() {
  if (!marquee) return false;
  marquee = null;
  marqueeBox.remove();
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
  const found = isProjectBusy() ? null : refsInFrame(frameRect(), isTouchingFrame(), marquee.view);
  dropMarquee();
  if (found) changeSelection(found, selectionMode(e));
}

function setFraming(isOn) {
  isFraming = isOn;
  dropMarquee();
  if (isOn && armedTool() !== 'select') runCommand('select');
  cv.style.cursor = toolCursor(hover);
  syncRibbon();
  syncPanels();
}

/* ---------- what is in it ---------- */

const isInRect = ([x, y], {x0, y0, x1, y1}) => x >= x0 && x <= x1 && y >= y0 && y <= y1;

/** Whether a stretch of a line crosses a rectangle or lies in it. */
function crossesRect([ax, ay], [bx, by], {x0, y0, x1, y1}) {
  let [enter, exit] = [0, 1];
  for (const [from, step, low, high] of [
    [ax, bx - ax, x0, x1],
    [ay, by - ay, y0, y1],
  ]) {
    if (!step) {
      if (from < low || from > high) return false;
      continue;
    }
    const [near, far] = [(low - from) / step, (high - from) / step].sort((a, b) => a - b);
    enter = Math.max(enter, near);
    exit = Math.min(exit, far);
  }
  return enter <= exit;
}

/** @param {?number[][]} points on the screen; null for one that is behind the camera */
function touchesRect(points, isClosed, rect) {
  if (points.some((point) => point && isInRect(point, rect))) return true;
  const count = isClosed ? points.length : points.length - 1;
  for (let k = 0; k < count; k++) {
    const [a, b] = [points[k], points[(k + 1) % points.length]];
    if (a && b && crossesRect(a, b, rect)) return true;
  }
  return isClosed && points.every(Boolean) && pointInPoly(rect.x0, rect.y0, points);
}

/** Where a place of the 2D map is on the screen, in pixels of its window. */
function flatScreenPoint() {
  const {left, top} = cv.getBoundingClientRect();
  return ([x, y]) => {
    const [sx, sy] = toScreen(x, y);
    return [sx + left, sy + top];
  };
}

/** @returns {Ref[]} the objects of the shown and unlocked layers */
function refsInFrame(rect, isTouching, viewId) {
  const isScene = viewId === 'scene';
  const project = isScene ? (place) => screenPoint3D(...place) : flatScreenPoint();
  const canPick = pickTest(viewId);
  const isTownTaken = canPickTowns(viewId);
  const found = [];
  for (const [list, records] of Object.entries(objectLists()))
    for (const record of records) {
      if (!canPick(list, record) || (isTownTaken && isSignOfTown(list, record))) continue;
      const places = recordOutline(list, record);
      const points = places.map(project);
      const isTaken = isTouching
        ? touchesRect(points, isClosedList(list), rect)
        : points.every((point) => point && isInRect(point, rect));
      if (isTaken && (!isScene || isSeen3D(places, points))) found.push({list, record});
    }
  return found;
}

/** The sign of a settlement that can be selected itself stands for it and is not taken a second time. */
const isSignOfTown = (list, record) =>
  list === 'pois' && townMarker(record) && !!townAt(record.x, record.y);

/** Whether the ground leaves at least one point of an object uncovered. */
function isSeen3D(places, points) {
  const step = Math.max(1, Math.ceil(places.length / FRAME_POINTS_ASKED));
  return places.some((place, k) => k % step === 0 && points[k] && isUncovered3D(place, points[k]));
}
