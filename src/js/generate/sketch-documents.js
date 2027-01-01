/* ================= Sketch as a document: one for the world and one for every region, each with its own work in hand ================= */
// A sketch belongs to its map and is never turned into the diagram or back. `space` tells whether it is open; `stage` is
// its step, and «model» in a file means that the map was open last, as in older editors.

/** Lists of elements a person draws; all of them go through the undo of the sketch. */
const SKETCH_LISTS = ['land', 'lines', 'marks', 'notes'];
const SKETCH_LINE_KINDS = ['ridge', 'river', 'road', 'valley', 'gorge'];
const MAX_SKETCH_TEXT = 400;
const MAX_SKETCH_LINKS = 200;
const SKETCH_PICTURE_SIDE = 2048; // px of a picture of the sketch

/**
 * @typedef {object} SketchSession what is in hand in the sketch of one map; it is not saved
 * @property {string[]} undo
 * @property {string[]} redo
 * @property {number} mark place of the selected mark
 * @property {object[]} picks selected elements
 * @property {?{kind: string, pts: number[][]}} curve an unfinished line that is put down by points
 * @property {boolean} isFresh the sketch was made by opening it: an empty one is not kept
 * @property {string} stage the step that was open last
 */
/** @type {WeakMap<object, SketchSession>} */
const sketchSessions = new WeakMap();
let skPicks = [];
let skCurve = null;

const emptySketch = (seed = meta.seed) => ({
  stage: 'sketch',
  land: [],
  marks: [],
  lines: [],
  opt: {rough: 0.5, hMul: 1, seed, foot: 0.55, valleys: 0.6},
});
const isSketchEmpty = (sk) =>
  !sk || (!sk.underlay && SKETCH_LISTS.every((list) => !sk[list]?.length));

/** A copy of an object without some of its fields. */
const withoutFields = (object, ...fields) =>
  Object.fromEntries(Object.entries(object).filter(([name]) => !fields.includes(name)));

/** @returns {SketchSession} */
function sketchSession(doc = active) {
  if (!sketchSessions.has(doc))
    sketchSessions.set(doc, {
      ...{undo: [], redo: [], mark: -1, picks: [], curve: null},
      ...{isFresh: false, stage: 'sketch'},
    });
  return sketchSessions.get(doc);
}

/** Leaves the work in hand with the map that is about to close. */
function holdSketchSession() {
  skStroke = null;
  skDrag = null;
  if (!active) return;
  Object.assign(sketchSession(), {mark: skSel, picks: skPicks, curve: skCurve});
  if (space === 'sketch') dropEmptySketch();
}

/** Takes up the work of a map. @param {boolean} [isAnew] the map has come with a project that has just been opened */
function takeSketchSession(doc, isAnew = false) {
  if (isAnew) sketchSessions.delete(doc);
  const session = sketchSession(doc);
  skUndoStack = session.undo;
  skRedoStack = session.redo;
  skSel = session.mark;
  skPicks = session.picks;
  skCurve = session.curve;
}

/** Another sketch has taken the place of this one. */
function forgetSketchSession(doc) {
  sketchSessions.delete(doc);
  if (doc === active) takeSketchSession(doc);
}

/** Undo puts other objects into the lists; the links are no part of it and stay with their elements. */
function takeSketchData(data) {
  const known = new Map(
    SKETCH_LISTS.flatMap((list) => sketch[list] || [])
      .filter(({id}) => id)
      .map((element) => [element.id, element]),
  );
  for (const element of SKETCH_LISTS.flatMap((list) => data[list] || [])) {
    const now = known.get(element.id);
    if (!now) continue;
    for (const field of ['links', 'isLinkOff', 'worldShape']) {
      if (now[field] === undefined) delete element[field];
      else element[field] = now[field];
    }
  }
  Object.assign(sketch, data);
  skPicks = [];
}

/* ---------- opening and leaving ---------- */

/** Whether a map was left in its sketch. */
const opensInSketch = () => !!(sketch && sketch.stage !== 'model' && active);

function openSketchHere() {
  const session = sketchSession();
  if (!sketch) {
    sketch = emptySketch();
    session.isFresh = true;
  }
  sketch.stage = session.stage;
}

function dropEmptySketch() {
  const session = sketchSession();
  if (session.isFresh && isSketchEmpty(sketch) && !skUndoStack.length) sketch = null;
  session.isFresh = false;
}

function closeSketchHere() {
  skStroke = null;
  skDrag = null;
  if (!sketch) return;
  sketchSession().stage = sketch.stage === 'points' ? 'points' : 'sketch';
  sketch.stage = 'model';
  dropEmptySketch();
  skCache.plan = null;
}

/** «Вернуться к эскизу»: the same sketch, on the step that shows what the generator reads. */
function openSketchPoints() {
  if (space !== 'sketch') switchSpace('sketch');
  if (inSketch()) setSkStage('points');
}

function openSketchOf(doc) {
  if (doc !== active) openDoc(doc);
  if (active === doc && space !== 'sketch') switchSpace('sketch');
}

/* ---------- the sketch of the world under the one of a region ---------- */

const hasWorldSketchUnder = () => isRegion() && !isSketchEmpty(docs.world?.sketch);

/** Pale and only to look at: lines and outlines of the world at their places in the region. */
function drawWorldSketchUnder() {
  if (!hasWorldSketchUnder() || !$('traceWorld').checked) return;
  const {land = [], lines = [], marks = []} = docs.world.sketch;
  const {x, y, size} = active.rect;
  const k = N / size;
  const place = ([px, py]) => toScreen((px - x) * k, (py - y) * k);
  ctx.save();
  ctx.beginPath();
  ctx.rect(cam.x, cam.y, N * cam.zoom, N * cam.zoom);
  ctx.clip();
  ctx.strokeStyle = 'rgba(70, 86, 120, .45)';
  ctx.fillStyle = 'rgba(70, 86, 120, .6)';
  ctx.lineWidth = 2;
  const trace = (pts, isClosed) => {
    ctx.beginPath();
    pts.forEach((point, i) => ctx[i ? 'lineTo' : 'moveTo'](...place(point)));
    if (isClosed) ctx.closePath();
    ctx.stroke();
  };
  for (const {pts} of land) trace(pts, true);
  ctx.setLineDash([8, 5]);
  for (const {pts} of lines) trace(pts, false);
  ctx.setLineDash([]);
  ctx.font = 'italic 600 13px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center';
  for (const mark of marks)
    ctx.fillText(mark.label || skKind(mark.kind).name, ...place([mark.x, mark.y]));
  ctx.restore();
}
$('traceWorld').onchange = () => (needsDraw = true);

/* ---------- pictures ---------- */

/** The whole sheet of the sketch, without the frames of what is selected. */
function sketchPicture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SKETCH_PICTURE_SIDE;
  const [screen, place] = [ctx, {...cam}];
  const held = {picks: skPicks, mark: skSel, curve: skCurve};
  try {
    ctx = canvas.getContext('2d');
    Object.assign(cam, {x: 0, y: 0, zoom: SKETCH_PICTURE_SIDE / N});
    skPicks = [];
    skSel = -1;
    skCurve = null;
    drawSketch();
  } finally {
    ctx = screen;
    Object.assign(cam, place);
    skPicks = held.picks;
    skSel = held.mark;
    skCurve = held.curve;
  }
  return new Promise((done) => canvas.toBlob(done, 'image/png'));
}

/** @returns {Promise<?Blob>} null while the 3D view has not been drawn */
function sceneImage() {
  if (!T3 || !$('load3d').hidden) {
    toast('3D-вид ещё строится: сохраните картинку, когда он появится');
    return Promise.resolve(null);
  }
  T3.renderer.render(T3.scene, T3.camera);
  return new Promise((done) => T3.renderer.domElement.toBlob(done, 'image/png'));
}

/* ---------- reading a file ---------- */

const isSketchPoint = (point) =>
  Array.isArray(point) && point.length >= 2 && point.slice(0, 2).every(Number.isFinite);
const isSketchPath = (pts) => Array.isArray(pts) && pts.length > 0 && pts.every(isSketchPoint);
const SKETCH_DEGREES = ['exact', 'approx', 'ignore'];

/** Drops the new fields of an element that cannot be used; the element itself stays. */
function cleanSketchElement(element) {
  const isGood = {
    id: isStructureId,
    nodes: isSketchPath,
    isSharp: (value) => value === true,
    isLinkOff: (value) => value === true,
    follow: (value) => SKETCH_DEGREES.includes(value),
    links: (value) =>
      Array.isArray(value) && value.length <= MAX_SKETCH_LINKS && value.every(isStructureId),
    worldShape: (value) => Array.isArray(value) && value.every(isSketchPath),
  };
  for (const [field, test] of Object.entries(isGood))
    if (element[field] !== undefined && !test(element[field])) delete element[field];
}

const isUnderlayGood = ({src, x, y, w, h, opacity}) =>
  typeof src === 'string' &&
  /^data:image\/(png|jpeg|webp);base64,/.test(src) &&
  [x, y, w, h, opacity].every(Number.isFinite);

/** Kinds that this editor does not know stay in the file and are not drawn. @returns {?object} a sketch that can be used */
function readSketch(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const listOf = (list, isGood) =>
    (Array.isArray(raw[list]) ? raw[list] : []).filter((one) => one && isGood(one));
  const sk = {
    ...raw,
    stage: ['sketch', 'points', 'model'].includes(raw.stage) ? raw.stage : 'model',
    land: listOf('land', ({pts}) => isSketchPath(pts)),
    lines: listOf('lines', ({pts}) => isSketchPath(pts)),
    marks: listOf('marks', ({x, y}) => Number.isFinite(x) && Number.isFinite(y)),
    opt: {...emptySketch().opt, ...(raw.opt && typeof raw.opt === 'object' ? raw.opt : {})},
  };
  const notes = listOf('notes', ({x, y}) => Number.isFinite(x) && Number.isFinite(y));
  for (const note of notes) note.text = String(note.text ?? '').slice(0, MAX_SKETCH_TEXT);
  if (notes.length) sk.notes = notes;
  else delete sk.notes;
  if (sk.underlay && !isUnderlayGood(sk.underlay)) delete sk.underlay;
  const layers = readSketchLayers(raw.layers);
  if (layers) sk.layers = layers;
  else delete sk.layers;
  for (const list of SKETCH_LISTS)
    for (const element of sk[list] || []) cleanSketchElement(element);
  return sk;
}
