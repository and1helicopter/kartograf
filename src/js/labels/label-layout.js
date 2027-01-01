/* ================= Names on the map: which of them stand where ================= */
// One function places the names of the 2D map, of 3D and of pictures. It only knows boxes: what may be tried for a name
// comes with the name. The order is the same everywhere: what is selected, what a person has pinned, what is more
// important, what is nearer.

/**
 * @typedef {number[]} NameBox left, top, right, bottom in px
 * @typedef {{box: NameBox, [key: string]: any}} NameSpot a way to write a name; the rest of it is for who draws
 *
 * @typedef {object} NameItem
 * @property {(scale: number) => NameSpot[]} spots the best one first
 * @property {(scale: number) => NameSpot[]} [leads] places farther away, joined to the object by a line
 * @property {number} rank 1 is the most important
 * @property {number} [away] the nearer one wins among equals
 * @property {boolean} [isMarked] selected
 * @property {boolean} [isPinned]
 *
 * @typedef {NameSpot & {item: NameItem, scale: number, isLed: boolean, isCrossed: boolean}} PlacedName
 */

const SHRINK_STEP = 0.1;
const areBoxesTouching = (one, other, gap) =>
  one[0] < other[2] + gap &&
  other[0] < one[2] + gap &&
  one[1] < other[3] + gap &&
  other[1] < one[3] + gap;

/**
 * @param {NameItem[]} items
 * @param {{mode: string, gap: number, least: number, order: string[]}} rules
 * @returns {{placed: PlacedName[], left: NameItem[]}} `left`: names that found no room
 */
function layoutNames(items, {mode, gap, least, order}) {
  const isFixed = ({isPinned, isMarked}) =>
    isMarked || mode === 'manual' || (isPinned && mode === 'mixed');
  const inOrder = [...items].sort(
    (a, b) =>
      !!b.isMarked - !!a.isMarked ||
      isFixed(b) - isFixed(a) ||
      a.rank - b.rank ||
      (a.away || 0) - (b.away || 0),
  );
  const placed = [];
  const left = [];
  const isFree = ({box}) => !placed.some((other) => areBoxesTouching(box, other.box, gap));
  const put = (item, spot, more = {}) =>
    placed.push({...spot, item, scale: 1, isLed: false, isCrossed: false, ...more});

  for (const item of inOrder) {
    const spots = item.spots(1);
    if (!spots.length) continue;
    if (isFixed(item)) {
      const crossed = placed.filter((other) => areBoxesTouching(spots[0].box, other.box, gap));
      if (!item.isMarked) for (const other of crossed) other.isCrossed ||= !other.item.isMarked;
      put(item, spots[0], {isCrossed: crossed.length > 0 && !item.isMarked});
      continue;
    }
    const spot = spots.find(isFree);
    const found = spot ? {spot} : roomElsewhere(item, {order, least, isFree});
    if (found) put(item, found.spot, found.more);
    else left.push(item);
  }
  return {placed, left};
}
/** What the person wants to be tried when the usual places are taken, one thing after another. */
function roomElsewhere(item, {order, least, isFree}) {
  for (const step of order) {
    if (step === 'hide') return null;
    if (step === 'leader') {
      const spot = item.leads?.(1).find(isFree);
      if (spot) return {spot, more: {isLed: true}};
      continue;
    }
    for (let scale = 1 - SHRINK_STEP; scale >= least - 0.001; scale -= SHRINK_STEP) {
      const spot = item.spots(scale).find(isFree);
      if (spot) return {spot, more: {scale}};
    }
  }
  return null;
}

/* ---------- writing ---------- */

const LINE_STEP = 1.15; // heights of a letter between two lines
const MOST_BEND = 2.6; // radians over the whole text

/** Sets up a canvas for a name. @param {NameLook} look */
function startName(c, look, scale = 1) {
  c.font =
    scale === 1 ? look.font : look.font.replace(/[\d.]+px/, `${(look.size * scale).toFixed(2)}px`);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  if ('letterSpacing' in c) c.letterSpacing = `${(look.spacing * scale).toFixed(2)}px`;
}
/** @returns {{width: number, height: number}} without the turn */
function sizeOfName(c, lines, look, scale = 1) {
  c.save();
  startName(c, look, scale);
  const width = Math.max(...lines.map((line) => c.measureText(line).width));
  c.restore();
  const height = lines.length * look.size * scale * LINE_STEP;
  const arc = Math.abs(look.bend) * MOST_BEND;
  const rise = arc > 0.01 ? (width / arc) * (1 - Math.cos(arc / 2)) : 0;
  return {width, height: height + rise};
}
/** The box of a text with its middle at a place, however it is turned. @returns {NameBox} */
function boxOfName({width, height}, [x, y], turn, pad = 2) {
  const angle = (turn * Math.PI) / 180;
  const [cos, sin] = [Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle))];
  const half = [(width * cos + height * sin) / 2 + pad, (width * sin + height * cos) / 2 + pad];
  return [x - half[0], y - half[1], x + half[0], y + half[1]];
}

/**
 * Writes a name with its middle at a place.
 * @param {CanvasRenderingContext2D} c @param {string[]} lines @param {NameLook} look
 * @param {{at: number[], scale?: number, colour?: string}} place `colour` of a selected name
 */
function writeName(c, lines, look, {at, scale = 1, colour = ''}) {
  c.save();
  c.translate(...at);
  c.rotate((look.turn * Math.PI) / 180);
  c.globalAlpha *= look.alpha;
  startName(c, look, scale);
  const step = look.size * scale * LINE_STEP;
  if (look.back) {
    const {width, height} = sizeOfName(c, lines, look, scale);
    c.fillStyle = look.back;
    c.beginPath();
    c.roundRect(-width / 2 - 5, -height / 2 - 2, width + 10, height + 4, 4);
    c.fill();
  }
  lines.forEach((line, k) => {
    const y = (k - (lines.length - 1) / 2) * step;
    const letters = look.bend
      ? lettersOnArc(c, line, look.bend, y)
      : [{text: line, x: 0, y, turn: 0}];
    writeLetters(c, letters, look, {scale, colour});
  });
  c.restore();
}
/** The halo of all letters goes first, or it would cover the letter before. */
function writeLetters(c, letters, look, {scale = 1, colour = ''}) {
  const pass = (paint) => {
    for (const {text, x, y, turn} of letters) {
      c.save();
      c.translate(x, y);
      if (turn) c.rotate(turn);
      paint(text);
      c.restore();
    }
  };
  if (look.shadow) {
    c.shadowBlur = look.shadow;
    c.shadowColor = '#17252a';
  }
  if (look.halo && look.haloWidth > 0.1) {
    c.lineWidth = look.haloWidth * scale;
    c.strokeStyle = look.halo;
    pass((text) => c.strokeText(text, 0, 0));
  }
  c.fillStyle = colour || look.colour;
  pass((text) => c.fillText(text, 0, 0));
}
function lettersOnArc(c, line, bend, y) {
  const letters = [...line];
  const widths = letters.map((letter) => c.measureText(letter).width);
  const whole = widths.reduce((sum, width) => sum + width, 0) || 1;
  const arc = bend * MOST_BEND;
  const radius = whole / arc;
  const sag = radius * (1 - Math.cos(arc / 2));
  let passed = 0;
  return letters.map((text, k) => {
    const turn = ((passed + widths[k] / 2) / whole - 0.5) * arc;
    passed += widths[k];
    return {
      ...{text, turn, x: Math.sin(turn) * radius},
      y: y + radius * (1 - Math.cos(turn)) - sag / 2,
    };
  });
}

/**
 * The stretches of a line that are long and straight enough to write along, the straightest first.
 * @param {number[][]} line px @param {number} width of the text @param {number} aside px from the line
 * @returns {{at: number[], points: (share: number) => {x: number, y: number, turn: number}}[]}
 */
function stretchesFor(line, width, aside) {
  const lengths = [0];
  for (let k = 1; k < line.length; k++)
    lengths.push(
      lengths[k - 1] + Math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1]),
    );
  const whole = lengths.at(-1);
  if (whole < width * 1.15) return [];
  const pointAt = (length) => {
    let k = 1;
    while (k < line.length - 1 && lengths[k] < length) k++;
    const share = (length - lengths[k - 1]) / (lengths[k] - lengths[k - 1] || 1);
    return [0, 1].map((axis) => lerp(line[k - 1][axis], line[k][axis], share));
  };
  const stretches = [0.5, 0.3, 0.7, 0.15, 0.85].map((middle) => {
    const start = clamp(middle * whole - width / 2, 0, whole - width);
    const [from, to] = [pointAt(start), pointAt(start + width)];
    const straight = Math.hypot(to[0] - from[0], to[1] - from[1]) / width;
    const isBack = to[0] < from[0]; // the text has to be read from the left
    const points = (along) => {
      const length = start + (isBack ? width - along : along);
      const [a, b] = [pointAt(Math.max(0, length - 8)), pointAt(Math.min(whole, length + 8))];
      const turn = Math.atan2(b[1] - a[1], b[0] - a[0]) + (isBack ? Math.PI : 0);
      const [x, y] = pointAt(length);
      return {x: x + Math.sin(turn) * aside, y: y - Math.cos(turn) * aside, turn};
    };
    return {straight, points};
  });
  return stretches.filter(({straight}) => straight > 0.8).sort((a, b) => b.straight - a.straight);
}
