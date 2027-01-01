/* ================= A picture under the sketch, and outlines of the land found in it ================= */
const UNDERLAY_SIDE = 1400; // px: enough to trace by, and the project file stays small
const SHEET_CONTOUR_SIDE = 400; // px of the picture that the colours are read from
const MIN_CONTOUR_SHARE = 0.02; // of the side of the map: smaller spots are not offered
const MAX_CONTOURS = 60;

let underlayImage = {src: '', image: null};
/** @type {?{doc: object, outlines: {pts: number[][], cut: boolean}[]}} found in the picture and not accepted yet */
let contourOffer = null;

/** The picture stands in the middle and keeps its proportions. */
async function loadUnderlay(file) {
  const doc = active;
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, UNDERLAY_SIDE / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff'; // a transparent picture has white paper, as in the import of maps
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    if (doc !== active || !sketch) return;
    const k = N / Math.max(canvas.width, canvas.height);
    const [w, h] = [canvas.width * k, canvas.height * k];
    const src = canvas.toDataURL('image/jpeg', 0.85);
    sketch.underlay = {src, x: (N - w) / 2, y: (N - h) / 2, w, h, opacity: 0.5};
    contourOffer = null;
    scheduleSave(false);
    renderToolBody();
  } catch {
    toast('Не получилось прочитать картинку: нужен файл PNG, JPG или WebP');
  } finally {
    URL.revokeObjectURL(url);
    needsDraw = true;
  }
}

function underlayReady() {
  const {src} = sketch.underlay;
  if (underlayImage.src !== src) {
    underlayImage = {src, image: new Image()};
    underlayImage.image.onload = () => (needsDraw = true);
    underlayImage.image.src = src;
  }
  const {image} = underlayImage;
  return image.complete && image.naturalWidth > 0;
}

function drawSketchUnderlay() {
  if (!sketch.underlay || !underlayReady()) return;
  const {x, y, w, h, opacity} = sketch.underlay;
  const [left, top] = toScreen(x, y);
  ctx.save();
  ctx.globalAlpha = clamp(opacity, 0, 1);
  ctx.drawImage(underlayImage.image, left, top, w * cam.zoom, h * cam.zoom);
  ctx.restore();
}

async function removeUnderlay() {
  const isSure = await askBox(
    'Убрать картинку из-под эскиза?',
    'Сам эскиз останется. Картинку можно будет загрузить снова.',
    'Убрать',
  );
  if (!isSure || !sketch) return;
  delete sketch.underlay;
  contourOffer = null;
  scheduleSave(false);
  renderToolBody();
  needsDraw = true;
}

/* ---------- outlines ---------- */

/** Coasts between the water and everything else, in cells of the map; nothing goes into the sketch here. */
function findContours() {
  if (!underlayReady()) return;
  const {image} = underlayImage;
  const {x, y, w, h} = sketch.underlay;
  const scale = SHEET_CONTOUR_SIDE / Math.max(image.naturalWidth, image.naturalHeight);
  const [width, height] = [image.naturalWidth, image.naturalHeight].map((side) =>
    Math.max(1, Math.round(side * scale)),
  );
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0, width, height);
  const {cls} = classifyMap(context.getImageData(0, 0, width, height).data, width, height);
  const side = Math.max(width, height) + 2; // a frame of water closes the outlines at the edge
  const land = new Float32Array(side * side);
  for (let row = 0; row < height; row++)
    for (let column = 0; column < width; column++)
      land[(row + 1) * side + column + 1] = cls[row * width + column] ? 1 : 0;
  const isLandAt = (px, py) => land[Math.floor(py) * side + Math.floor(px)] > 0.5;
  const spread = (pts) =>
    Math.max(
      ...[0, 1].map((axis) => {
        const values = pts.map((point) => point[axis]);
        return arrayMax(values) - arrayMin(values);
      }),
    );
  const loops = contourLines(boxMeanWH(land, side, side, 1), side, 0.5, () => true)
    .filter((loop) => loop.length > 8 && spread(loop) > side * MIN_CONTOUR_SHARE)
    .sort((one, other) => spread(other) - spread(one))
    .slice(0, MAX_CONTOURS);
  const toMapCells = ([px, py]) =>
    r1([clamp(x + ((px - 0.5) / width) * w, 0, N), clamp(y + ((py - 0.5) / height) * h, 0, N)]);
  const outlines = loops.map((loop) => ({
    pts: thinPts(loop, 0.8).map(toMapCells),
    cut: !isInsideLand(loop, isLandAt),
  }));
  contourOffer = {doc: active, outlines: outlines.filter(({pts}) => pts.length > 2)};
  if (!contourOffer.outlines.length) {
    contourOffer = null;
    toast('Берегов на картинке не нашлось: вода должна быть синей или голубой');
  }
  renderToolBody();
  needsDraw = true;
}
/** Whether an outline goes around land and not around a lake: looks just inside its first long edge. */
function isInsideLand(loop, isLandAt) {
  let votes = 0;
  const step = Math.max(1, Math.floor(loop.length / 24));
  for (let k = 0; k + 1 < loop.length; k += step) {
    const [[ax, ay], [bx, by]] = [loop[k], loop[k + 1]];
    const length = Math.hypot(bx - ax, by - ay) || 1;
    const [nx, ny] = [-(by - ay) / length, (bx - ax) / length];
    const [mx, my] = [(ax + bx) / 2, (ay + by) / 2];
    const side = pointInPoly(mx + nx * 0.6, my + ny * 0.6, loop) ? 1 : -1;
    votes += isLandAt(mx + nx * 1.6 * side + 0.5, my + ny * 1.6 * side + 0.5) ? 1 : -1;
  }
  return votes >= 0;
}

const contoursOffered = () => (contourOffer?.doc === active ? contourOffer.outlines : []);

function drawContourOffer() {
  for (const {pts, cut} of contoursOffered()) {
    traceOnScreen(pts, true);
    ctx.setLineDash([7, 4]);
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = cut ? '#2f86c9' : '#12968b';
    ctx.stroke();
  }
  ctx.setLineDash([]);
}

function acceptContours() {
  const outlines = contoursOffered();
  if (!outlines.length || !mayChangeSketch(['land'])) return;
  skPush();
  sketch.land.push(...outlines.map((outline) => ({id: newStructureId(), ...outline})));
  contourOffer = null;
  skChanged();
  renderToolBody();
}
function dropContours() {
  contourOffer = null;
  renderToolBody();
  needsDraw = true;
}

/* ---------- its settings ---------- */

function underlaySection() {
  const file = buildPart('input', {
    type: 'file',
    id: 'skUnderlay',
    accept: 'image/png,image/jpeg,image/webp',
  });
  file.onchange = () => file.files[0] && loadUnderlay(file.files[0]);
  const choose = buildPart(
    'div',
    {className: 'field'},
    buildPart('label', {htmlFor: 'skUnderlay', textContent: 'Картинка-подложка'}),
    file,
  );
  if (!sketch.underlay)
    return partSection(
      'Подложка',
      choose,
      partHint('Картинка ляжет под линии, чтобы обводить по ней. В игру она не попадает.'),
    );
  const opacity = buildPart('input', {
    ...{type: 'range', id: 'skUnderlayOpacity', min: 0, max: 1, step: 0.05},
    value: sketch.underlay.opacity,
  });
  opacity.oninput = () => {
    sketch.underlay.opacity = +opacity.value;
    needsDraw = true;
  };
  opacity.onchange = () => scheduleSave(false);
  const row = buildPart(
    'div',
    {className: 'row'},
    buildPart('label', {htmlFor: opacity.id, textContent: 'Непрозрачность'}),
    opacity,
  );
  const found = contoursOffered().length;
  const actions = found
    ? [
        partHint(`Найдено контуров: ${found}. Зелёный пунктир — суша, синий — вода.`),
        buildPart(
          'div',
          {className: 'props-actions'},
          partButton('Добавить в эскиз', acceptContours, {className: 'btn small primary'}),
          partButton('Не добавлять', dropContours),
        ),
      ]
    : [
        buildPart(
          'div',
          {className: 'props-actions'},
          partButton('Найти берега', findContours),
          partButton('Убрать картинку', removeUnderlay, {className: 'btn small danger'}),
        ),
      ];
  return partSection('Подложка', row, ...actions, choose);
}
