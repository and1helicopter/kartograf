/* ================= Footprint of an edit ================= */
// An edit reshapes only the ground it was applied to. Rain, scree and river valleys do not know that border: droplets
// run downhill and dig wherever they get. So every touch-up of an edit runs freely and its result is then kept only
// inside the footprint, fading out towards the edge.

// How far a touch-up can write beyond the box of its edit: the longest life of a droplet (48 steps of one cell) + the
// radius of the droplet's brush (3) + the softening pass (1), rounded up.
const TOUCH_UP_REACH = 56;
const MAX_FEATHER = 4;

/**
 * Runs a touch-up of `elev` and takes back everything it did outside the footprint.
 * @param {object} footprint
 * @param {number[]} footprint.box [x0, y0, x1, y1] in cells, both ends included; may reach beyond the map
 * @param {(i: number, x: number, y: number) => boolean} footprint.isInside asked before the touch-up runs
 * @param {?(i: number, x: number, y: number) => number} [footprint.guard] the share of the touch-up that a cell takes
 * @param {number} [footprint.feather] width of the fade inside the edge, in cells
 * @param {() => void} touchUp
 */
function keepInFootprint({box, isInside, guard = null, feather}, touchUp) {
  const x0 = Math.max(0, box[0] - TOUCH_UP_REACH);
  const y0 = Math.max(0, box[1] - TOUCH_UP_REACH);
  const w = Math.min(N - 1, box[2] + TOUCH_UP_REACH) - x0 + 1;
  const h = Math.min(N - 1, box[3] + TOUCH_UP_REACH) - y0 + 1;
  if (w <= 0 || h <= 0) return; // the brush is far off the map
  const raw = new Float32Array(w * h);
  const mask = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = (y0 + y) * N + x0;
    raw.set(elev.subarray(row, row + w), y * w);
    for (let x = 0; x < w; x++) {
      const isKept = guard && guard(row + x, x0 + x, y0 + y) <= 0;
      mask[y * w + x] = !isKept && isInside(row + x, x0 + x, y0 + y) ? 1 : 0;
    }
  }

  touchUp();

  // a small footprint gets a narrow fade, or nothing of the touch-up would be left
  const shortSide = Math.min(box[2] - box[0], box[3] - box[1]);
  const fade = feather ?? clamp(Math.round(shortSide / 4), 1, MAX_FEATHER);
  const blurred = boxBlurWH(mask, w, h, fade);
  // Between these two values of the blurred mask the touch-up grows from nothing to full. It starts from zero in the
  // outermost cells of a straight edge; the fade alone would fill a tiny footprint, so there the start is lower and the
  // deepest cells count as the middle.
  let full = 1;
  let start = (fade + 1) / (2 * fade + 1);
  if (fade === 1) {
    full = 0;
    for (let j = 0; j < mask.length; j++) if (mask[j]) full = Math.max(full, blurred[j]);
    start = full / 3;
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const j = y * w + x;
      const i = (y0 + y) * N + x0 + x;
      // squared for a flat start: in the notches between brush circles the blur is higher than at a straight edge
      const share = guard && mask[j] ? guard(i, x0 + x, y0 + y) : 1;
      const weight = mask[j] ? share * smooth((blurred[j] - start) / (full - start)) ** 2 : 0;
      // the old height itself, not an interpolation: outside it must stay exact to the last bit
      elev[i] = weight > 0 ? lerp(raw[j], elev[i], weight) : raw[j];
    }
}

/**
 * The same for an edit that has just changed `elev` after its own pushUndo(): the footprint is what it changed.
 * @param {number[]} box [x0, y0, x1, y1], holds every changed cell
 * @param {() => void} touchUp
 * @param {?Function} [guard] see `makeBrushGuard`
 */
function keepInLastEdit(box, touchUp, guard = null) {
  const before = mapBeforeStep().elev;
  keepInFootprint({box, isInside: (i) => elev[i] !== before[i], guard}, touchUp);
}

/** «Доводка» of a finished brush stroke, drawn in 2D or in 3D. */
function touchUpStroke(box, guard = null) {
  const isGrown = (tool === 'raise' || tool === 'terrain') && brush.natural !== false;
  const touchUp = () => {
    // a new hill or range: its rivers cut valleys and spurs into it, then rain does the fine work
    const hasValleys = isGrown && growReliefLocal(...box, mapBeforeStep().elev);
    naturalize(...box, hasValleys ? ero.autoStr * 0.5 : ero.autoStr);
  };
  keepInLastEdit(box, touchUp, guard);
}
